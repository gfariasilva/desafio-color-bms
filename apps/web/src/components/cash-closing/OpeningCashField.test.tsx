import { useState } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { formatCents, type DayOpeningCash } from "@color-bms/core";
import { OpeningCashField, type OpeningCashDraft } from "./OpeningCashField";

const DATE = "2026-12-05";
const LABEL = "Saldo inicial do caixa (R$)";
/** Testing Library collapses formatCents' non-breaking space into a normal space. */
const money = (cents: number) => formatCents(cents).replace(/\s/g, " ");

function openingCash(overrides: Partial<DayOpeningCash> = {}): DayOpeningCash {
  return {
    date: DATE,
    openingCashCents: null,
    suggestedOpeningCashCents: 15000,
    suggestedFrom: "2026-12-04",
    readOnly: null,
    ...overrides,
  };
}

/**
 * The field as a page uses it: `onSave` answers like PUT /api/days/:date/opening-cash and the
 * page shows the saved value it got back.
 */
function Harness({
  initial,
  save = (cents) => Promise.resolve({ ...initial, openingCashCents: cents }),
  onSaved,
  showMismatch,
}: {
  initial: DayOpeningCash;
  save?: (cents: number) => Promise<DayOpeningCash>;
  onSaved?: () => void;
  showMismatch?: boolean;
}) {
  const [value, setValue] = useState(initial);
  return (
    <OpeningCashField
      id="opening"
      value={value}
      onSave={async (cents) => setValue(await save(cents))}
      onSaved={onSaved}
      showMismatch={showMismatch}
    />
  );
}

const field = () => screen.getByLabelText(LABEL);

describe("FR-35: OpeningCashField", () => {
  it("FR-35: with nothing saved, shows the last count as a suggestion, not saved (A-12)", () => {
    const save = vi.fn();
    render(<Harness initial={openingCash()} save={save} />);
    expect(field()).toHaveValue("150,00");
    expect(screen.getByText("sugerido do fechamento de 04/12")).toBeInTheDocument();
    expect(save).not.toHaveBeenCalled();
  });

  it("FR-08: on the first day the field is empty and asks for the value", () => {
    render(
      <Harness initial={openingCash({ suggestedOpeningCashCents: null, suggestedFrom: null })} />,
    );
    expect(field()).toHaveValue("");
    expect(screen.getByText("Primeiro dia: digite o saldo inicial.")).toBeInTheDocument();
  });

  it("FR-35: Enter saves the typed value and shows it in reais", async () => {
    const save = vi.fn((cents: number) =>
      Promise.resolve(openingCash({ openingCashCents: cents })),
    );
    const onSaved = vi.fn();
    render(<Harness initial={openingCash()} save={save} onSaved={onSaved} />);
    fireEvent.change(field(), { target: { value: "200" } });
    fireEvent.keyDown(field(), { key: "Enter" });

    await waitFor(() => expect(save).toHaveBeenCalledWith(20000));
    expect(await screen.findByRole("button", { name: LABEL })).toHaveTextContent(money(20000));
    expect(onSaved).toHaveBeenCalledTimes(1);
  });

  it("FR-35: Enter on the untouched suggestion confirms it (saves it)", async () => {
    const save = vi.fn((cents: number) =>
      Promise.resolve(openingCash({ openingCashCents: cents })),
    );
    render(<Harness initial={openingCash()} save={save} />);
    fireEvent.keyDown(field(), { key: "Enter" });
    await waitFor(() => expect(save).toHaveBeenCalledWith(15000));
  });

  it("FR-35: leaving the field saves an edited value, but never the untouched suggestion", async () => {
    const save = vi.fn((cents: number) =>
      Promise.resolve(openingCash({ openingCashCents: cents })),
    );
    render(<Harness initial={openingCash()} save={save} />);
    fireEvent.blur(field());
    expect(save).not.toHaveBeenCalled();

    fireEvent.change(field(), { target: { value: "180,50" } });
    fireEvent.blur(field());
    await waitFor(() => expect(save).toHaveBeenCalledWith(18050));
  });

  it("FR-35: a click, Enter or F2 on the saved value makes it editable again; Esc cancels", async () => {
    render(<Harness initial={openingCash({ openingCashCents: 20000 })} />);
    const shown = screen.getByRole("button", { name: LABEL });
    expect(shown).toHaveTextContent(money(20000));

    fireEvent.keyDown(shown, { key: "F2" });
    expect(field()).toHaveValue("200,00");
    expect(field()).toHaveFocus();
    fireEvent.change(field(), { target: { value: "1" } });
    fireEvent.keyDown(field(), { key: "Escape" });
    expect(screen.getByRole("button", { name: LABEL })).toHaveTextContent(money(20000));

    fireEvent.click(screen.getByRole("button", { name: LABEL }));
    expect(field()).toHaveValue("200,00");
    fireEvent.change(field(), { target: { value: "250" } });
    fireEvent.keyDown(field(), { key: "Enter" });
    expect(await screen.findByRole("button", { name: LABEL })).toHaveTextContent(money(25000));
  });

  it("FR-35: a negative or malformed value is refused before saving", () => {
    const save = vi.fn();
    render(<Harness initial={openingCash()} save={save} />);
    fireEvent.change(field(), { target: { value: "-10" } });
    fireEvent.keyDown(field(), { key: "Enter" });
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Valor inválido. Digite, por exemplo, 150,00.",
    );
    fireEvent.change(field(), { target: { value: "" } });
    fireEvent.keyDown(field(), { key: "Enter" });
    expect(screen.getByRole("alert")).toHaveTextContent("Informe o saldo inicial do caixa.");
    expect(save).not.toHaveBeenCalled();
  });

  it("FR-35: shows the server's refusal and stays editable", async () => {
    render(
      <Harness
        initial={openingCash()}
        save={() =>
          Promise.reject(
            new Error("Dia 05/12/2026 fechado: o saldo inicial do caixa não pode ser alterado."),
          )
        }
      />,
    );
    fireEvent.keyDown(field(), { key: "Enter" });
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Dia 05/12/2026 fechado: o saldo inicial do caixa não pode ser alterado.",
    );
    expect(field()).toHaveValue("150,00");
  });

  it("RN-14: on a closed day the value is read-only", () => {
    render(
      <Harness
        initial={openingCash({
          openingCashCents: 12500,
          readOnly: "Dia 05/12/2026 fechado: o saldo inicial do caixa não pode ser alterado.",
        })}
      />,
    );
    expect(field()).toHaveValue(formatCents(12500));
    expect(field()).toHaveAttribute("readonly");
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(
      screen.getByText("Dia 05/12/2026 fechado: o saldo inicial do caixa não pode ser alterado."),
    ).toBeInTheDocument();
  });

  it("FR-35: with showMismatch, warns when the saved value differs from the last count", () => {
    render(<Harness initial={openingCash({ openingCashCents: 20000 })} showMismatch />);
    expect(
      screen.getByText("Diferente do dinheiro contado no fechamento de 04/12/2026 (R$ 150,00).", {
        normalizer: (text) => text.replace(/\s+/g, " ").trim(),
      }),
    ).toBeInTheDocument();
  });

  it("FR-35: a value saved elsewhere replaces the untouched suggestion", () => {
    const { rerender } = render(
      <OpeningCashField id="opening" value={openingCash()} onSave={vi.fn()} />,
    );
    rerender(
      <OpeningCashField
        id="opening"
        value={openingCash({ openingCashCents: 30000 })}
        onSave={vi.fn()}
      />,
    );
    expect(screen.getByRole("button", { name: LABEL })).toHaveTextContent(money(30000));
  });

  it("NFR-05: after a refused save, the focus stays in the field to try again", async () => {
    render(<Harness initial={openingCash()} save={() => Promise.reject(new Error("Falhou."))} />);
    field().focus();
    fireEvent.change(field(), { target: { value: "200" } });
    fireEvent.keyDown(field(), { key: "Enter" });
    expect(await screen.findByRole("alert")).toHaveTextContent("Falhou.");
    expect(field()).toHaveFocus();
  });

  it("FR-35: a value changed elsewhere does not end an edit the owner just started", () => {
    const { rerender } = render(
      <OpeningCashField
        id="opening"
        value={openingCash({ openingCashCents: 10000 })}
        onSave={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: LABEL }));
    expect(field()).toHaveFocus();
    rerender(
      <OpeningCashField
        id="opening"
        value={openingCash({ openingCashCents: 12000 })}
        onSave={vi.fn()}
      />,
    );
    expect(screen.getByRole("textbox", { name: LABEL })).toHaveFocus();
  });

  it("FR-35: leaving an edit without typing shows the saved value again", () => {
    const save = vi.fn();
    render(<Harness initial={openingCash({ openingCashCents: 15000 })} save={save} />);
    fireEvent.click(screen.getByRole("button", { name: LABEL }));
    fireEvent.blur(field());
    expect(screen.getByRole("button", { name: LABEL })).toHaveTextContent(money(15000));
    expect(save).not.toHaveBeenCalled();
  });

  it("FR-35: right after a save, the field shows the new value even before the page updates", async () => {
    const drafts: OpeningCashDraft[] = [];
    // The page has not taken the new value yet: `value` stays the old one.
    render(
      <OpeningCashField
        id="opening"
        value={openingCash({ openingCashCents: 10000 })}
        onSave={() => Promise.resolve()}
        onDraftChange={(draft) => drafts.push(draft)}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: LABEL }));
    fireEvent.change(field(), { target: { value: "150" } });
    fireEvent.keyDown(field(), { key: "Enter" });
    expect(await screen.findByRole("button", { name: LABEL })).toHaveTextContent(money(15000));
    // From the moment the save starts, the old value is never reported again.
    const afterSave = drafts.slice(drafts.findIndex((draft) => draft.saving));
    expect(afterSave).not.toContainEqual(expect.objectContaining({ cents: 10000 }));
    expect(drafts.at(-1)).toEqual({ cents: 15000, saving: false, failed: false });
  });
});
