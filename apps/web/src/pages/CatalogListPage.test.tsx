import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  CardMachine,
  ExpenseCategory,
  ExpenseSubcategory,
  PaymentMethod,
  SaleCategory,
  SupplierCategory,
} from "@color-bms/core";
import { AppRoutes, ROUTER_FUTURE } from "@/App";

function renderAt(path: string) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[path]} future={ROUTER_FUTURE}>
        <AppRoutes />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const saleTabs: SaleCategory[] = [
  { id: 1, name: "Toner", order: 1, active: true },
  { id: 2, name: "Serviços de copiadora", order: 2, active: true },
  { id: 3, name: "Recargas", order: 3, active: false },
];

const expenseCategories: ExpenseCategory[] = [
  {
    id: 1,
    name: "Alimentação",
    group: "general",
    order: 1,
    active: true,
    supplierCategoryId: null,
  },
  { id: 2, name: "Kalunga", group: "suppliers", order: 2, active: true, supplierCategoryId: 11 },
  { id: 3, name: "Casa Forte", group: "suppliers", order: 3, active: true, supplierCategoryId: 13 },
  { id: 4, name: "Suzano", group: "suppliers", order: 4, active: true, supplierCategoryId: null },
];

// FR-39: Kalunga is in Toners, Casa Forte in the inactive "Antiga", Suzano in none.
const supplierCategories: SupplierCategory[] = [
  { id: 11, name: "Toners", order: 1, active: true },
  { id: 12, name: "Papelaria", order: 2, active: true },
  { id: 13, name: "Antiga", order: 3, active: false },
  { id: 14, name: "Velha", order: 4, active: false },
];

const expenseSubcategories: ExpenseSubcategory[] = [
  { id: 5, expenseCategoryId: 1, name: "Lanches", order: 1, active: true },
];

const paymentMethods: PaymentMethod[] = [
  {
    id: 1,
    name: "Dinheiro",
    order: 1,
    active: true,
    machineUsage: "not_applicable",
    allowsInstallments: false,
  },
  {
    id: 3,
    name: "Cartão de crédito",
    order: 2,
    active: true,
    machineUsage: "required",
    allowsInstallments: true,
  },
];

const cardMachines: CardMachine[] = [
  { id: 1, name: "PagSeguro", order: 1, active: true },
  { id: 2, name: "Mercado Pago", order: 2, active: true },
];

interface Call {
  method: string;
  url: string;
  body: unknown;
}

const calls: Call[] = [];
/** Answer for non-GET requests; GET returns the lists above. */
let writeResponse: () => Response;

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  calls.length = 0;
  writeResponse = () => new Response(JSON.stringify(saleTabs[0]), { status: 200 });
  fetchMock.mockReset();
  fetchMock.mockImplementation(async (input, init) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    calls.push({ method, url, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    if (method === "GET") {
      if (url.startsWith("/api/payment-methods")) {
        return new Response(JSON.stringify({ paymentMethods }), { status: 200 });
      }
      if (url.startsWith("/api/expense-subcategories")) {
        return new Response(JSON.stringify({ subcategories: expenseSubcategories }), {
          status: 200,
        });
      }
      if (url.startsWith("/api/supplier-categories")) {
        return new Response(JSON.stringify({ categories: supplierCategories }), { status: 200 });
      }
      if (url.startsWith("/api/card-machines")) {
        return new Response(JSON.stringify({ cardMachines }), { status: 200 });
      }
      const categories = url.startsWith("/api/expense-categories") ? expenseCategories : saleTabs;
      return new Response(JSON.stringify({ categories }), { status: 200 });
    }
    return writeResponse();
  });
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function writes(): Call[] {
  return calls.filter((call) => call.method !== "GET");
}

describe("Cadastros (FR-14)", () => {
  it("FR-14: Cadastros links to sale tabs and expense categories", () => {
    renderAt("/cadastros");
    expect(screen.getByRole("link", { name: /Abas de venda/ })).toHaveAttribute(
      "href",
      "/cadastros/abas",
    );
    expect(screen.getByRole("link", { name: /Categorias de despesa/ })).toHaveAttribute(
      "href",
      "/cadastros/categorias-despesa",
    );
  });

  it("FR-14: lists the tabs and marks the inactive one", async () => {
    renderAt("/cadastros/abas");
    const row = (await screen.findByText("Recargas")).closest("tr");
    expect(row).not.toBeNull();
    expect(within(row as HTMLElement).getByText("Inativa")).toBeInTheDocument();
    expect(within(row as HTMLElement).getByRole("button", { name: /Reativar/ })).toBeVisible();
  });

  it("FR-14: Enter creates a tab and focus returns to the name field", async () => {
    writeResponse = () =>
      new Response(JSON.stringify({ id: 4, name: "Encadernação", order: 4, active: true }), {
        status: 201,
      });
    renderAt("/cadastros/abas");
    await screen.findByText("Toner");
    const field = screen.getByLabelText("Nova aba");
    fireEvent.change(field, { target: { value: "Encadernação" } });
    fireEvent.submit(field.closest("form") as HTMLFormElement);

    await waitFor(() =>
      expect(writes()).toEqual([
        { method: "POST", url: "/api/sale-categories", body: { name: "Encadernação" } },
      ]),
    );
    await waitFor(() => expect(field).toHaveValue(""));
    expect(field).toHaveFocus();
  });

  it("FR-14: blocks a duplicate name (case and accents ignored) before calling the server", async () => {
    renderAt("/cadastros/abas");
    await screen.findByText("Toner");
    const field = screen.getByLabelText("Nova aba");
    fireEvent.change(field, { target: { value: "SERVICOS DE COPIADORA" } });
    fireEvent.submit(field.closest("form") as HTMLFormElement);

    expect(await screen.findByRole("alert")).toHaveTextContent("Já existe uma aba com esse nome.");
    expect(writes()).toEqual([]);
  });

  it("FR-14: shows the server's pt-BR error", async () => {
    writeResponse = () =>
      new Response(JSON.stringify({ error: "Já existe uma aba com esse nome." }), { status: 409 });
    renderAt("/cadastros/abas");
    await screen.findByText("Toner");
    const field = screen.getByLabelText("Nova aba");
    fireEvent.change(field, { target: { value: "Nova" } });
    fireEvent.submit(field.closest("form") as HTMLFormElement);
    expect(await screen.findByRole("alert")).toHaveTextContent("Já existe uma aba com esse nome.");
  });

  it("FR-14: renames inline with Enter", async () => {
    renderAt("/cadastros/abas");
    fireEvent.click(await screen.findByRole("button", { name: "Renomear Serviços de copiadora" }));
    const input = screen.getByLabelText("Novo nome de Serviços de copiadora");
    expect(input).toHaveFocus();
    fireEvent.change(input, { target: { value: "Cópias e impressões" } });
    fireEvent.submit(input.closest("form") as HTMLFormElement);
    await waitFor(() =>
      expect(writes()).toEqual([
        { method: "PATCH", url: "/api/sale-categories/2", body: { name: "Cópias e impressões" } },
      ]),
    );
  });

  it("FR-14: Esc cancels a rename and focus returns to its Renomear button", async () => {
    renderAt("/cadastros/abas");
    fireEvent.click(await screen.findByRole("button", { name: "Renomear Toner" }));
    fireEvent.keyDown(screen.getByLabelText("Novo nome de Toner"), { key: "Escape" });
    expect(screen.queryByLabelText("Novo nome de Toner")).not.toBeInTheDocument();
    expect(writes()).toEqual([]);
    expect(screen.getByRole("button", { name: "Renomear Toner" })).toHaveFocus();
  });

  it("FR-14: after a rename is saved, focus returns to its Renomear button", async () => {
    renderAt("/cadastros/abas");
    fireEvent.click(await screen.findByRole("button", { name: "Renomear Toner" }));
    const input = screen.getByLabelText("Novo nome de Toner");
    fireEvent.change(input, { target: { value: "Toners" } });
    fireEvent.submit(input.closest("form") as HTMLFormElement);
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Renomear Toner" })).toHaveFocus(),
    );
  });

  it("FR-14: moving a tab down sends the new order", async () => {
    renderAt("/cadastros/abas");
    fireEvent.click(await screen.findByRole("button", { name: "Mover Toner para baixo" }));
    await waitFor(() =>
      expect(writes()).toEqual([
        { method: "PUT", url: "/api/sale-categories/order", body: { ids: [2, 1, 3] } },
      ]),
    );
  });

  it("FR-14: deleting a used tab is blocked and offers to deactivate it", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    writeResponse = () =>
      new Response(
        JSON.stringify({
          error: "Esta aba já tem lançamentos e não pode ser excluída. Desative-a.",
          code: "category_in_use",
        }),
        { status: 409 },
      );
    renderAt("/cadastros/abas");
    fireEvent.click(await screen.findByRole("button", { name: "Excluir Toner" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("não pode ser excluída");
    writeResponse = () => new Response(JSON.stringify(saleTabs[0]), { status: 200 });
    fireEvent.click(within(alert).getByRole("button", { name: "Desativar Toner" }));
    await waitFor(() =>
      expect(writes().at(-1)).toEqual({
        method: "PATCH",
        url: "/api/sale-categories/1",
        body: { active: false },
      }),
    );
  });

  it("FR-14: expense categories are shown by group, and a new one takes a group", async () => {
    writeResponse = () =>
      new Response(
        JSON.stringify({ id: 3, name: "Tilibra", group: "suppliers", order: 3, active: true }),
        { status: 201 },
      );
    renderAt("/cadastros/categorias-despesa");
    expect(await screen.findByRole("heading", { name: "Geral" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Fornecedores de materiais" })).toBeInTheDocument();

    const field = screen.getByLabelText("Nova categoria");
    fireEvent.change(field, { target: { value: "Tilibra" } });
    fireEvent.change(screen.getByLabelText("Grupo"), { target: { value: "suppliers" } });
    fireEvent.submit(field.closest("form") as HTMLFormElement);
    await waitFor(() =>
      expect(writes()).toEqual([
        {
          method: "POST",
          url: "/api/expense-categories",
          body: { name: "Tilibra", group: "suppliers" },
        },
      ]),
    );
  });
});

describe("Subcategorias de despesa (FR-38)", () => {
  it("FR-38: only Geral categories have a Subcategorias button, with their count", async () => {
    renderAt("/cadastros/categorias-despesa");
    expect(
      await screen.findByRole("button", { name: "Subcategorias de Alimentação" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Subcategorias de Kalunga" })).toBeNull();
    expect(await screen.findByText(/1 subcategoria$/)).toBeInTheDocument();
  });

  it("FR-38: manages a category's subcategories in place; duplicates are blocked inside the category", async () => {
    writeResponse = () =>
      new Response(
        JSON.stringify({ id: 6, expenseCategoryId: 1, name: "Bebidas", order: 2, active: true }),
        { status: 201 },
      );
    renderAt("/cadastros/categorias-despesa");
    const toggle = await screen.findByRole("button", { name: "Subcategorias de Alimentação" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");

    const field = await screen.findByLabelText("Nova subcategoria em Alimentação");
    expect(field).toHaveFocus();
    expect(screen.getByRole("button", { name: "Renomear Lanches" })).toBeInTheDocument();

    fireEvent.change(field, { target: { value: "LANCHES" } });
    fireEvent.submit(field.closest("form") as HTMLFormElement);
    expect(
      await screen.findByText("Já existe uma subcategoria com esse nome nesta categoria."),
    ).toBeInTheDocument();
    expect(writes()).toEqual([]);

    fireEvent.change(field, { target: { value: "Bebidas" } });
    fireEvent.submit(field.closest("form") as HTMLFormElement);
    await waitFor(() =>
      expect(writes()).toEqual([
        {
          method: "POST",
          url: "/api/expense-subcategories",
          body: { expenseCategoryId: 1, name: "Bebidas" },
        },
      ]),
    );
  });
});

describe("Categorias de fornecedores (FR-39)", () => {
  it("FR-39: Cadastros links to the supplier categories", () => {
    renderAt("/cadastros");
    expect(screen.getByRole("link", { name: /Categorias de fornecedores/ })).toHaveAttribute(
      "href",
      "/cadastros/categorias-fornecedor",
    );
  });

  it("FR-39: lists them with the FR-14 tools; Enter creates one and blocks duplicates", async () => {
    writeResponse = () =>
      new Response(JSON.stringify({ id: 15, name: "Papéis", order: 5, active: true }), {
        status: 201,
      });
    renderAt("/cadastros/categorias-fornecedor");
    expect(
      await screen.findByRole("heading", { name: "Categorias de fornecedores" }),
    ).toBeInTheDocument();
    const row = (await screen.findByText("Antiga")).closest("tr") as HTMLElement;
    expect(within(row).getByText("Inativa")).toBeInTheDocument();

    const field = screen.getByLabelText("Nova categoria de fornecedor");
    fireEvent.change(field, { target: { value: "TONERS" } });
    fireEvent.submit(field.closest("form") as HTMLFormElement);
    expect(
      await screen.findByText("Já existe uma categoria de fornecedor com esse nome."),
    ).toBeInTheDocument();
    expect(writes()).toEqual([]);

    fireEvent.change(field, { target: { value: "Papéis" } });
    fireEvent.submit(field.closest("form") as HTMLFormElement);
    await waitFor(() =>
      expect(writes()).toEqual([
        { method: "POST", url: "/api/supplier-categories", body: { name: "Papéis" } },
      ]),
    );
    await waitFor(() => expect(field).toHaveFocus());
  });

  it("FR-39: the Fornecedores table has a Categoria column; the Geral table has none", async () => {
    renderAt("/cadastros/categorias-despesa");
    const kalunga = (await screen.findByText("Kalunga")).closest("tr") as HTMLElement;
    await waitFor(() => expect(within(kalunga).getByText("Toners")).toBeInTheDocument());
    const casaForte = screen.getByText("Casa Forte").closest("tr") as HTMLElement;
    expect(within(casaForte).getByText("Antiga (inativa)")).toBeInTheDocument();
    const suzano = screen.getByText("Suzano").closest("tr") as HTMLElement;
    expect(within(suzano).getByText("—")).toBeInTheDocument();

    const [general, suppliers] = screen.getAllByRole("table");
    expect(
      within(general as HTMLElement)
        .getAllByRole("columnheader")
        .map((cell) => cell.textContent),
    ).toEqual(["Nome", "Situação", "Ações"]);
    expect(
      within(suppliers as HTMLElement)
        .getAllByRole("columnheader")
        .map((cell) => cell.textContent),
    ).toEqual(["Nome", "Categoria", "Situação", "Ações"]);
  });

  it("FR-39: sets a supplier's category from its row (active ones and its own inactive one)", async () => {
    writeResponse = () =>
      new Response(JSON.stringify({ ...expenseCategories[2], supplierCategoryId: 12 }), {
        status: 200,
      });
    renderAt("/cadastros/categorias-despesa");
    await screen.findByText("Casa Forte");
    await waitFor(() => expect(screen.getByText("Antiga (inativa)")).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: "Renomear Casa Forte" }));
    const select = screen.getByLabelText("Categoria de fornecedor de Casa Forte");
    expect(select).toHaveValue("13");
    expect(
      within(select)
        .getAllByRole("option")
        .map((option) => option.textContent),
    ).toEqual(["Sem categoria", "Toners", "Papelaria", "Antiga (inativa)"]);

    fireEvent.change(select, { target: { value: "12" } });
    fireEvent.submit(select.closest("form") as HTMLFormElement);
    await waitFor(() =>
      expect(writes()).toEqual([
        { method: "PATCH", url: "/api/expense-categories/3", body: { supplierCategoryId: 12 } },
      ]),
    );
  });

  it("FR-39: when the supplier categories fail to load, says so and keeps the current one", async () => {
    const answer = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation(async (input, init) =>
      String(input).startsWith("/api/supplier-categories")
        ? new Response(JSON.stringify({ error: "Falha no servidor." }), { status: 500 })
        : answer(input, init),
    );
    renderAt("/cadastros/categorias-despesa");
    expect(
      await screen.findByText(/Não foi possível carregar as categorias de fornecedor/),
    ).toBeVisible();
    const kalunga = screen.getByText("Kalunga").closest("tr") as HTMLElement;
    expect(within(kalunga).getByText("…")).toBeInTheDocument();
    const suzano = screen.getByText("Suzano").closest("tr") as HTMLElement;
    expect(within(suzano).getByText("—")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Renomear Kalunga" }));
    const select = screen.getByLabelText("Categoria de fornecedor de Kalunga");
    expect(select).toHaveValue("11");
    // Saving a rename keeps the category: nothing about it is sent.
    const input = screen.getByLabelText("Novo nome de Kalunga");
    fireEvent.change(input, { target: { value: "Kalunga SP" } });
    fireEvent.submit(input.closest("form") as HTMLFormElement);
    await waitFor(() =>
      expect(writes()).toEqual([
        { method: "PATCH", url: "/api/expense-categories/2", body: { name: "Kalunga SP" } },
      ]),
    );
  });

  it("FR-39: clears a supplier's category with Sem categoria; moving it to Geral hides the field", async () => {
    renderAt("/cadastros/categorias-despesa");
    fireEvent.click(await screen.findByRole("button", { name: "Renomear Kalunga" }));
    const select = await screen.findByLabelText("Categoria de fornecedor de Kalunga");
    await waitFor(() => expect(select).toHaveValue("11"));
    fireEvent.change(screen.getByLabelText("Grupo de Kalunga"), { target: { value: "general" } });
    expect(screen.queryByLabelText("Categoria de fornecedor de Kalunga")).toBeNull();
    fireEvent.change(screen.getByLabelText("Grupo de Kalunga"), {
      target: { value: "suppliers" },
    });
    fireEvent.change(screen.getByLabelText("Categoria de fornecedor de Kalunga"), {
      target: { value: "" },
    });
    fireEvent.submit(
      screen.getByLabelText("Novo nome de Kalunga").closest("form") as HTMLFormElement,
    );
    await waitFor(() =>
      expect(writes()).toEqual([
        { method: "PATCH", url: "/api/expense-categories/2", body: { supplierCategoryId: null } },
      ]),
    );
  });
});

describe("Formas de pagamento e maquininhas (FR-15)", () => {
  it("FR-15: lists payment methods with machine usage and installments", async () => {
    renderAt("/cadastros/formas-pagamento");
    const row = (await screen.findByText("Cartão de crédito")).closest("tr") as HTMLElement;
    expect(within(row).getByText("Obrigatória")).toBeInTheDocument();
    expect(within(row).getByText("Sim")).toBeInTheDocument();
    const cash = screen.getByText("Dinheiro").closest("tr") as HTMLElement;
    expect(within(cash).getByText("Não se aplica")).toBeInTheDocument();
  });

  it("FR-15: Enter creates a payment method with its machine usage and installments", async () => {
    writeResponse = () => new Response(JSON.stringify(paymentMethods[0]), { status: 201 });
    renderAt("/cadastros/formas-pagamento");
    await screen.findByText("Dinheiro");
    const field = screen.getByLabelText("Nova forma de pagamento");
    fireEvent.change(field, { target: { value: "Vale-presente" } });
    fireEvent.change(screen.getByLabelText("Maquininha"), { target: { value: "not_applicable" } });
    fireEvent.submit(field.closest("form") as HTMLFormElement);
    await waitFor(() =>
      expect(writes()).toEqual([
        {
          method: "POST",
          url: "/api/payment-methods",
          body: {
            name: "Vale-presente",
            machineUsage: "not_applicable",
            allowsInstallments: false,
          },
        },
      ]),
    );
    await waitFor(() => expect(field).toHaveFocus());
  });

  it("FR-15: changes a method's installments inline", async () => {
    renderAt("/cadastros/formas-pagamento");
    fireEvent.click(await screen.findByRole("button", { name: "Renomear Dinheiro" }));
    fireEvent.change(screen.getByLabelText("Parcelas em Dinheiro"), { target: { value: "true" } });
    fireEvent.submit(
      screen.getByLabelText("Novo nome de Dinheiro").closest("form") as HTMLFormElement,
    );
    await waitFor(() =>
      expect(writes()).toEqual([
        { method: "PATCH", url: "/api/payment-methods/1", body: { allowsInstallments: true } },
      ]),
    );
  });

  it("FR-15: blocks a duplicate machine name before calling the server", async () => {
    renderAt("/cadastros/maquininhas");
    await screen.findByText("PagSeguro");
    const field = screen.getByLabelText("Nova maquininha");
    fireEvent.change(field, { target: { value: "mercado pago" } });
    fireEvent.submit(field.closest("form") as HTMLFormElement);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Já existe uma maquininha com esse nome.",
    );
    expect(writes()).toEqual([]);
    expect(screen.getByRole("link", { name: /Tabela de taxas/ })).toHaveAttribute(
      "href",
      "/cadastros/taxas",
    );
  });
});
