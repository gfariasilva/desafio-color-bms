import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { formatCents, type DayCashClosingResponse } from "@color-bms/core";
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

const TODAY = "2026-11-18";

/**
 * formatCents for page text: Testing Library collapses whitespace in the page (formatCents'
 * non-breaking space becomes a normal space), so the expected text uses a normal space too.
 */
const money = (cents: number) => formatCents(cents).replace(/\s/g, " ");

const line = (grossCents: number, feeCents = 0) => ({
  grossCents,
  feeCents,
  netCents: grossCents - feeCents,
});

/** FR-37: debit R$ 100,00 on PagSeguro and R$ 50,00 on Mercado Pago, PIX straight to the bank. */
const PAYMENT_TOTALS: DayCashClosingResponse["paymentTotals"] = {
  methods: [
    { paymentMethodId: 1, name: "Dinheiro", active: true, ...line(4000), machines: [] },
    {
      paymentMethodId: 2,
      name: "Cartão de débito",
      active: true,
      ...line(15000, 299),
      machines: [
        { cardMachineId: 1, name: "PagSeguro", active: true, ...line(10000, 199) },
        { cardMachineId: 2, name: "Mercado Pago", active: true, ...line(5000, 100) },
      ],
    },
    { paymentMethodId: 3, name: "Cartão de crédito", active: true, ...line(0), machines: [] },
    {
      paymentMethodId: 4,
      name: "PIX/Depósito",
      active: true,
      ...line(3000),
      machines: [
        { cardMachineId: 1, name: "PagSeguro", active: true, ...line(0) },
        { cardMachineId: 2, name: "Mercado Pago", active: true, ...line(0) },
        { cardMachineId: null, name: "Sem maquininha", active: true, ...line(3000) },
      ],
    },
  ],
  total: line(22000, 299),
};

/** The full day of the server tests: RN-07 expects 125,00 + 40,00 − 45,00 − 30,00 = 90,00. */
function openDay(overrides: Partial<DayCashClosingResponse> = {}): DayCashClosingResponse {
  return {
    date: TODAY,
    status: "open",
    hasMovement: true,
    blocked: null,
    reopenBlocked: null,
    suggestedOpeningCashCents: 12500,
    suggestedFrom: "2026-11-17",
    cashSalesCents: 4000,
    tillExpensesCents: 4500,
    withdrawalsCents: 3000,
    paymentTotals: PAYMENT_TOTALS,
    closing: null,
    ...overrides,
  };
}

function closedDay(body: { openingCashCents: number; countedCashCents: number; note?: string }) {
  const expected = body.openingCashCents + 4000 - 4500 - 3000;
  return openDay({
    status: "closed",
    blocked: "O dia 18/11/2026 já está fechado.",
    closing: {
      openingCashCents: body.openingCashCents,
      expectedCashCents: expected,
      countedCashCents: body.countedCashCents,
      differenceCents: body.countedCashCents - expected,
      note: body.note ?? null,
      closedAt: "2026-11-18T21:30:00.000Z",
    },
  });
}

let day: DayCashClosingResponse;
const posts: { url: string; body: unknown }[] = [];
/** FR-09: when set, POST …/reopen answers with this error instead of reopening. */
let reopenError: { status: number; body: unknown } | null = null;
const fetchMock = vi.fn<typeof fetch>();
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

beforeEach(() => {
  posts.length = 0;
  reopenError = null;
  day = openDay();
  fetchMock.mockReset();
  fetchMock.mockImplementation(async (input, init) => {
    const url = String(input);
    // FR-16: the "Fechamento do mês" section below the day (its own tests are in
    // MonthClosingPanel.test.tsx).
    if (url.startsWith("/api/months/")) {
      return json({
        yearMonth: "2026-11",
        status: "open",
        closedAt: null,
        lastDate: "2026-11-30",
        pendingDays: [],
        pendingFixedExpenses: [],
        closeBlocked:
          "O mês 11/2026 ainda não terminou. Ele pode ser fechado a partir de 30/11/2026.",
      });
    }
    if (init?.method === "POST" && url.endsWith("/reopen")) {
      posts.push({ url, body: JSON.parse(String(init.body)) });
      if (reopenError) return json(reopenError.body, reopenError.status);
      day = openDay();
      return json(day);
    }
    if (init?.method === "POST") {
      const body = JSON.parse(String(init.body)) as Parameters<typeof closedDay>[0];
      posts.push({ url, body });
      day = closedDay(body);
      return json(day);
    }
    if (/^\/api\/days\/[\d-]+\/cash-closing/.test(url)) return json(day);
    if (url.startsWith("/api/today")) return json({ date: TODAY });
    return json({ error: "not found" }, 404);
  });
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** The day's section (the month's section below has its own status line). */
const daySection = () => within(screen.getByRole("region", { name: "Fechamento de caixa" }));
const opening = () => screen.getByLabelText("Troco inicial (R$)");
const counted = () => screen.getByLabelText("Dinheiro contado (R$)");
const note = () => screen.getByLabelText("Observação");

async function openPage(path = "/fechamento") {
  renderAt(path);
  await screen.findByRole("form", { name: "Fechar o dia" });
}

function submit() {
  fireEvent.submit(screen.getByRole("form", { name: "Fechar o dia" }));
}

describe("FR-08: close the day (Fechamento page)", () => {
  it("FR-08: shows the RN-07 terms, with the opening cash pre-filled from the last count", async () => {
    await openPage();
    expect(opening()).toHaveValue("125,00");
    expect(opening()).toHaveFocus();
    expect(screen.getByText("Contado no fechamento de 17/11/2026.")).toBeInTheDocument();
    expect(screen.getByTestId("cash-sales")).toHaveTextContent(money(4000));
    expect(screen.getByTestId("till-expenses")).toHaveTextContent(money(4500));
    expect(screen.getByTestId("withdrawals")).toHaveTextContent(money(3000));
    expect(screen.getByTestId("expected-cash")).toHaveTextContent(money(9000));

    // The opening cash is editable; the expected cash follows it.
    fireEvent.change(opening(), { target: { value: "100,00" } });
    expect(screen.getByTestId("expected-cash")).toHaveTextContent(money(6500));
  });

  it("FR-08: first day of use: the opening cash starts empty and must be typed", async () => {
    day = openDay({ suggestedOpeningCashCents: null, suggestedFrom: null });
    await openPage();
    expect(opening()).toHaveValue("");
    expect(screen.getByText("Primeiro fechamento: digite o troco inicial.")).toBeInTheDocument();

    fireEvent.change(counted(), { target: { value: "90,00" } });
    submit();
    expect(await screen.findByRole("alert")).toHaveTextContent("Informe o troco inicial.");
    expect(posts).toEqual([]);
  });

  it("FR-08: with no difference, Enter closes the day at once", async () => {
    await openPage();
    fireEvent.change(counted(), { target: { value: "90,00" } });
    expect(screen.getByTestId("difference")).toHaveTextContent("Sem diferença");
    submit();

    await waitFor(() =>
      expect(posts).toEqual([
        {
          url: `/api/days/${TODAY}/close`,
          body: {
            openingCashCents: 12500,
            countedCashCents: 9000,
            expectedCashCents: 9000,
            note: null,
          },
        },
      ]),
    );
    expect(await daySection().findByRole("status")).toHaveTextContent("Dia 18/11/2026 fechado.");
    expect(await screen.findByText("Dia fechado")).toBeInTheDocument();
  });

  it("FR-08: a non-zero difference is highlighted and asks for confirmation and an optional note", async () => {
    await openPage();
    fireEvent.change(counted(), { target: { value: "85,00" } });
    expect(screen.getByTestId("difference")).toHaveTextContent(`Falta de ${money(500)}`);

    submit();
    const warning = await screen.findByRole("alert");
    expect(warning).toHaveTextContent(`Falta de ${money(500)}`);
    expect(note()).toHaveFocus();
    expect(screen.getByRole("button", { name: "Fechar mesmo assim" })).toBeInTheDocument();
    expect(posts).toEqual([]);

    fireEvent.change(note(), { target: { value: "faltou troco" } });
    submit();
    await waitFor(() =>
      expect(posts.map((post) => post.body)).toEqual([
        {
          openingCashCents: 12500,
          countedCashCents: 8500,
          expectedCashCents: 9000,
          note: "faltou troco",
        },
      ]),
    );
  });

  it("FR-08: a surplus is shown as sobra; changing a value asks for confirmation again", async () => {
    await openPage();
    fireEvent.change(counted(), { target: { value: "91,00" } });
    expect(screen.getByTestId("difference")).toHaveTextContent(`Sobra de ${money(100)}`);
    submit();
    await screen.findByRole("button", { name: "Fechar mesmo assim" });

    fireEvent.change(counted(), { target: { value: "92,00" } });
    expect(screen.queryByRole("button", { name: "Fechar mesmo assim" })).not.toBeInTheDocument();
    submit();
    await screen.findByRole("button", { name: "Fechar mesmo assim" });
    expect(posts).toEqual([]);
  });

  it("FR-08: Esc leaves the confirmation and returns to the counted cash", async () => {
    await openPage();
    fireEvent.change(counted(), { target: { value: "85,00" } });
    submit();
    await screen.findByRole("button", { name: "Fechar mesmo assim" });
    fireEvent.keyDown(note(), { key: "Escape" });
    expect(screen.queryByRole("button", { name: "Fechar mesmo assim" })).not.toBeInTheDocument();
    expect(counted()).toHaveFocus();
  });

  it("FR-08: the counted cash is required", async () => {
    await openPage();
    submit();
    expect(await screen.findByRole("alert")).toHaveTextContent("Informe o dinheiro contado.");
    expect(posts).toEqual([]);
  });

  it("FR-08: a closed day shows the stored closing, read-only", async () => {
    day = closedDay({ openingCashCents: 12500, countedCashCents: 8500, note: "faltou troco" });
    renderAt("/fechamento");
    expect(await screen.findByText("Dia fechado")).toBeInTheDocument();
    expect(screen.queryByRole("form", { name: "Fechar o dia" })).not.toBeInTheDocument();
    expect(screen.getByTestId("expected-cash")).toHaveTextContent(money(9000));
    expect(screen.getByTestId("counted-cash")).toHaveTextContent(money(8500));
    expect(screen.getByTestId("difference")).toHaveTextContent(`Falta de ${money(500)}`);
    expect(screen.getByText("faltou troco")).toBeInTheDocument();
    expect(screen.getByText(/Fechado em 18\/11\/2026 18:30/)).toBeInTheDocument();
  });

  it("A-15: a day without movement says why it is not closed", async () => {
    day = openDay({
      hasMovement: false,
      blocked: "Este dia não tem movimento e não precisa ser fechado.",
    });
    renderAt("/fechamento");
    expect(
      await screen.findByText("Este dia não tem movimento e não precisa ser fechado."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("form", { name: "Fechar o dia" })).not.toBeInTheDocument();
  });

  it("FR-27: opens the day given in the link (?data=)", async () => {
    await openPage("/fechamento?data=2026-11-16");
    expect(screen.getByLabelText("Data")).toHaveValue("2026-11-16");
    expect(fetchMock).toHaveBeenCalledWith("/api/days/2026-11-16/cash-closing", expect.anything());
  });
});

describe("FR-09: reopen a day (Fechamento page)", () => {
  const reason = () => screen.getByLabelText("Motivo da reabertura");

  async function openClosedDay() {
    day = closedDay({ openingCashCents: 12500, countedCashCents: 8500 });
    renderAt("/fechamento");
    fireEvent.click(await screen.findByRole("button", { name: "Reabrir dia" }));
    return screen.getByRole("form", { name: "Reabrir o dia" });
  }

  it("FR-09: 'Reabrir dia' asks for confirmation and a reason, with focus on the reason", async () => {
    const form = await openClosedDay();
    expect(form).toHaveTextContent("Tem certeza?");
    expect(form).toHaveTextContent("O dia 18/11/2026 volta a aberto");
    expect(reason()).toHaveFocus();
    expect(posts).toEqual([]);
  });

  it("FR-09: the reason is required", async () => {
    const form = await openClosedDay();
    fireEvent.submit(form);
    expect(await screen.findByRole("alert")).toHaveTextContent("Informe o motivo da reabertura.");
    expect(posts).toEqual([]);
  });

  it("FR-09: confirming with a reason reopens the day and shows the closing form again", async () => {
    const form = await openClosedDay();
    fireEvent.change(reason(), { target: { value: "venda esquecida" } });
    fireEvent.submit(form);

    await waitFor(() =>
      expect(posts).toEqual([
        { url: `/api/days/${TODAY}/reopen`, body: { reason: "venda esquecida" } },
      ]),
    );
    expect(await daySection().findByRole("status")).toHaveTextContent(
      "Dia 18/11/2026 reaberto. Corrija os lançamentos e feche o dia de novo.",
    );
    // FR-09: a new closing is required (FR-08).
    expect(await screen.findByRole("form", { name: "Fechar o dia" })).toBeInTheDocument();
    expect(screen.queryByText("Dia fechado")).not.toBeInTheDocument();
  });

  it("A-12: after a reopening, the opening cash is the one the day was closed with", async () => {
    day = openDay({ suggestedOpeningCashCents: 10000, suggestedFrom: TODAY });
    await openPage();
    expect(opening()).toHaveValue("100,00");
    expect(screen.getByText("Troco do fechamento anterior deste dia.")).toBeInTheDocument();
  });

  it("FR-09: Esc cancels and returns focus to 'Reabrir dia'", async () => {
    await openClosedDay();
    fireEvent.keyDown(reason(), { key: "Escape" });
    expect(screen.queryByRole("form", { name: "Reabrir o dia" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reabrir dia" })).toHaveFocus();
  });

  it("FR-09: shows the server's refusal", async () => {
    reopenError = {
      status: 409,
      body: { error: "O mês 11/2026 está fechado. Reabra o mês antes de reabrir o dia." },
    };
    const form = await openClosedDay();
    fireEvent.change(reason(), { target: { value: "venda esquecida" } });
    fireEvent.submit(form);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "O mês 11/2026 está fechado. Reabra o mês antes de reabrir o dia.",
    );
  });

  it("FR-09: in a closed month, the page says to reopen the month first (FR-17), without the button", async () => {
    day = {
      ...closedDay({ openingCashCents: 12500, countedCashCents: 8500 }),
      reopenBlocked: "O mês 11/2026 está fechado. Reabra o mês antes de reabrir o dia.",
    };
    renderAt("/fechamento");
    expect(
      await screen.findByText("O mês 11/2026 está fechado. Reabra o mês antes de reabrir o dia."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reabrir dia" })).not.toBeInTheDocument();
  });
});

describe("FR-37: day totals per payment method (Fechamento page)", () => {
  /** The section's table (FR-37). */
  const totalsTable = () =>
    within(screen.getByRole("region", { name: "Total do dia por forma de pagamento" })).getByRole(
      "table",
    );
  /** The cells of the row whose header is `name` (method or machine sub-line). */
  const rowOf = (name: string) =>
    within(totalsTable()).getByRole("rowheader", { name }).closest("tr") as HTMLTableRowElement;

  it("FR-37: Cartão de débito R$ 150,00 with sub-lines PagSeguro R$ 100,00 and Mercado Pago R$ 50,00", async () => {
    await openPage();
    expect(rowOf("Cartão de débito")).toHaveTextContent(money(15000));
    expect(rowOf("Cartão de débito")).toHaveTextContent(money(299));
    expect(rowOf("Cartão de débito")).toHaveTextContent(money(14701));
    expect(rowOf("Cartão de débito · PagSeguro")).toHaveTextContent(money(10000));
    expect(rowOf("Cartão de débito · Mercado Pago")).toHaveTextContent(money(5000));
    // Every active method is listed, even at R$ 0,00.
    expect(rowOf("Cartão de crédito")).toHaveTextContent(money(0));
    expect(rowOf("PIX/Depósito · Sem maquininha")).toHaveTextContent(money(3000));
    expect(rowOf("Total do dia")).toHaveTextContent(money(22000));
  });

  it("FR-37: warns that a refund counts on the day it is registered", async () => {
    await openPage();
    expect(
      screen.getByText(
        "Um estorno conta no dia em que é registrado, o que pode não coincidir com o relatório da maquininha.",
      ),
    ).toBeInTheDocument();
  });

  it('FR-37: "Ver relatório do dia" and "Corrigir vendas" open the same date', async () => {
    day = openDay({ date: "2026-11-16" });
    await openPage("/fechamento?data=2026-11-16");
    expect(screen.getByRole("link", { name: "Ver relatório do dia" })).toHaveAttribute(
      "href",
      "/relatorios/dia?data=2026-11-16",
    );
    expect(screen.getByRole("link", { name: "Corrigir vendas" })).toHaveAttribute(
      "href",
      "/vendas?data=2026-11-16",
    );
  });

  it("FR-37: the section is not in the closing's keyboard path (CS-4)", async () => {
    await openPage();
    // Troco → Contado → Enter: the links come after the form's button in document order.
    const button = within(screen.getByRole("form", { name: "Fechar o dia" })).getAllByRole(
      "button",
    );
    const link = screen.getByRole("link", { name: "Ver relatório do dia" });
    for (const element of button) {
      expect(element.compareDocumentPosition(link) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
  });

  it("FR-37: a closed day shows the same lines in its summary, with Ver vendas", async () => {
    day = closedDay({ openingCashCents: 12500, countedCashCents: 9000 });
    renderAt("/fechamento");
    expect(await screen.findByText("Dia fechado")).toBeInTheDocument();
    expect(rowOf("Cartão de débito")).toHaveTextContent(money(15000));
    expect(rowOf("Cartão de débito · PagSeguro")).toHaveTextContent(money(10000));
    // RN-14: the day's sales are locked, so the link only shows them, with the way out (FR-09).
    expect(screen.queryByRole("link", { name: "Corrigir vendas" })).not.toBeInTheDocument();
    const fix = screen.getByRole("link", { name: "Ver vendas" });
    expect(fix).toHaveAttribute("href", `/vendas?data=${TODAY}`);
    expect(
      screen.getByText("Para corrigir uma venda deste dia, reabra o dia primeiro."),
    ).toBeInTheDocument();
    // FR-09: "Reabrir dia" stays the first stop after Data; the links come after it.
    const reopenButton = screen.getByRole("button", { name: "Reabrir dia" });
    expect(
      reopenButton.compareDocumentPosition(fix) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("FR-37: a day without movement has no totals section", async () => {
    day = openDay({
      hasMovement: false,
      blocked: "Este dia não tem movimento e não precisa ser fechado.",
    });
    renderAt("/fechamento");
    await screen.findByText("Este dia não tem movimento e não precisa ser fechado.");
    expect(
      screen.queryByRole("region", { name: "Total do dia por forma de pagamento" }),
    ).not.toBeInTheDocument();
  });
});
