import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import {
  cashDifferenceCents,
  cashDifferenceLabel,
  closeDayInputSchema,
  expectedCashCents,
  formatCents,
  parseMoneyText,
  type CloseDayInput,
  type DayCashClosingResponse,
} from "@color-bms/core";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { CashLine } from "./CashLine";
import { DifferenceBadge } from "./DifferenceBadge";
import { OpeningCashField, type OpeningCashDraft } from "./OpeningCashField";

interface CashClosingFormProps {
  /** An open day with movement (FR-08). The page keys this form by date. */
  day: DayCashClosingResponse;
  /** Saves the closing; rejects with an Error whose message is pt-BR (shown in the alert). */
  onClose: (input: CloseDayInput) => Promise<unknown>;
  /** FR-35: saves the day's opening cash (PUT); rejects with a pt-BR Error. */
  onSaveOpeningCash: (cents: number) => Promise<unknown>;
  /** FR-36: the day's rate field on the investment card (a save in flight, a typed rate not saved). */
  investmentRate?: InvestmentRateDraft;
}

/** FR-36: what the investment card reports about its rate field. */
export interface InvestmentRateDraft {
  saving: boolean;
  unsaved: boolean;
}

const NO_RATE_DRAFT: InvestmentRateDraft = { saving: false, unsaved: false };

/** Text typed in a money field → cents; undefined when blank, null when malformed. */
function readMoney(text: string): number | null | undefined {
  if (text.trim() === "") return undefined;
  return parseMoneyText(text);
}

/**
 * FR-08: the cash closing form. RN-07 is shown line by line and recomputed as the owner types:
 * Saldo inicial do caixa (the day's saved value, FR-35; else the last count as a suggestion,
 * A-12; empty on the first day) + Vendas em dinheiro − Despesas pagas do caixa − Sangrias =
 * Dinheiro esperado; then Dinheiro contado and the Diferença.
 *
 * Keyboard (NFR-05, CS-4): focus starts on Saldo inicial (text selected, so typing replaces
 * it; Enter saves it and goes on) → Tab → Dinheiro contado → Enter. With no difference the
 * day closes. With a difference the form asks to confirm: the difference is highlighted, focus
 * goes to Observação (optional) and Enter closes anyway; Esc goes back to Dinheiro contado.
 */
export function CashClosingForm({
  day,
  onClose,
  onSaveOpeningCash,
  investmentRate = NO_RATE_DRAFT,
}: CashClosingFormProps) {
  // FR-35: what the Saldo inicial field shows (saved value, suggestion or what is typed).
  const [opening, setOpening] = useState<OpeningCashDraft>(() => ({
    cents:
      day.openingCash.openingCashCents ?? day.openingCash.suggestedOpeningCashCents ?? undefined,
    saving: false,
    failed: false,
  }));
  const [counted, setCounted] = useState("");
  const [note, setNote] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The error was found here, before any request (not a refusal from the server), so fixing
  // the values clears it.
  const localError = useRef(false);
  const [pending, setPending] = useState(false);
  const countedField = useRef<HTMLInputElement>(null);
  const noteField = useRef<HTMLInputElement>(null);
  const form = useRef<HTMLFormElement>(null);
  // FR-08: Enter while the opening cash (or, FR-36, the day's investment rate) is still being
  // saved closes once the save is done, on the saved value (never on one the server does not
  // hold yet). A failed opening-cash save cancels it: the field shows why, and the owner fixes
  // it and closes again. A failed rate save leaves the rate unsaved, which the submit refuses.
  const [submitAfterSave, setSubmitAfterSave] = useState(false);
  useEffect(() => {
    if (!submitAfterSave || opening.saving || investmentRate.saving) return;
    setSubmitAfterSave(false);
    if (!opening.failed) form.current?.requestSubmit();
  }, [submitAfterSave, opening.saving, opening.failed, investmentRate.saving]);

  // The day's records or its opening cash changed (a refetch, a save): a difference confirmed
  // on the old terms is not confirmed any more (FR-08).
  useEffect(() => {
    setConfirming(false);
  }, [day.cashSalesCents, day.tillExpensesCents, day.withdrawalsCents, opening.cents]);

  // A message about the values typed (e.g. "Informe o saldo inicial do caixa.") goes once
  // the opening cash changes; a refusal from the server stays until the next try.
  useEffect(() => {
    if (localError.current) setError(null);
  }, [opening.cents, investmentRate.unsaved]);

  // RN-07, live: "—" until the values can be read.
  const openingCents = opening.cents;
  const countedCents = readMoney(counted);
  const expected =
    typeof openingCents === "number"
      ? expectedCashCents({
          openingCashCents: openingCents,
          cashSalesCents: day.cashSalesCents,
          tillExpensesCents: day.tillExpensesCents,
          withdrawalsCents: day.withdrawalsCents,
        })
      : null;
  const difference =
    expected !== null && typeof countedCents === "number"
      ? cashDifferenceCents(countedCents, expected)
      : null;

  /** A change in the amounts needs a new confirmation of the difference. */
  function changeAmount(setter: (value: string) => void, value: string) {
    setter(value);
    setConfirming(false);
    setError(null);
  }

  function failHere(message: string) {
    localError.current = true;
    setError(message);
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    // FR-08: never close on an opening cash that is still being saved.
    if (pending) return;
    if (opening.saving || investmentRate.saving) {
      setSubmitAfterSave(true);
      return;
    }
    // FR-36: the closing stamps the saved rate, so a rate typed but not saved must not be lost.
    if (investmentRate.unsaved) {
      failHere("Salve a taxa do dia (Enter no campo Taxa do dia) antes de fechar.");
      return;
    }
    if (openingCents === null || countedCents === null) {
      failHere("Valor inválido. Digite, por exemplo, 150,00.");
      return;
    }
    // The same schema as the server, so its pt-BR messages show before any request.
    const parsed = closeDayInputSchema.safeParse({
      openingCashCents: openingCents,
      countedCashCents: countedCents,
      note,
      // The server refuses the closing if its own RN-07 result differs from what is on screen.
      ...(expected === null ? {} : { expectedCashCents: expected }),
      // FR-36: and if the investment rate it would stamp is not the one on screen.
      investmentRatePpm: day.investmentReserve.ratePpm,
    });
    if (!parsed.success) {
      failHere(parsed.error.issues[0]?.message ?? "Dados inválidos.");
      return;
    }
    setError(null);
    // FR-08: a difference is shown in highlight and confirmed before closing.
    if (difference !== 0 && !confirming) {
      setConfirming(true);
      noteField.current?.focus();
      return;
    }
    setPending(true);
    onClose(parsed.data).catch((failure: unknown) => {
      // The server may still refuse (e.g. the day was closed elsewhere): say why.
      localError.current = false;
      setPending(false);
      setConfirming(false);
      setError(failure instanceof Error ? failure.message : "Erro inesperado. Tente de novo.");
    });
  }

  function backOnEscape(event: KeyboardEvent) {
    if (event.key === "Escape" && confirming) {
      event.preventDefault();
      setConfirming(false);
      countedField.current?.focus();
    }
  }

  return (
    <Card className="max-w-xl">
      <CardContent className="p-4">
        <form
          ref={form}
          onSubmit={submit}
          onKeyDown={backOnEscape}
          noValidate
          aria-label="Fechar o dia"
        >
          <OpeningCashField
            id="closing-opening"
            className="border-b py-1"
            value={day.openingCash}
            onSave={onSaveOpeningCash}
            onSaved={() => countedField.current?.focus()}
            onDraftChange={setOpening}
            showMismatch
            autoFocus
          />
          <CashLine sign="+" label="Vendas em dinheiro (líquidas de estornos)" testId="cash-sales">
            {formatCents(day.cashSalesCents)}
          </CashLine>
          <CashLine sign="−" label="Despesas pagas do caixa" testId="till-expenses">
            {formatCents(day.tillExpensesCents)}
          </CashLine>
          <CashLine sign="−" label="Sangrias" testId="withdrawals">
            {formatCents(day.withdrawalsCents)}
          </CashLine>
          <CashLine sign="=" label="Dinheiro esperado" testId="expected-cash" strong>
            {expected === null ? "—" : formatCents(expected)}
          </CashLine>
          <CashLine label={<label htmlFor="closing-counted">Dinheiro contado (R$)</label>} strong>
            <Input
              id="closing-counted"
              ref={countedField}
              inputMode="decimal"
              autoComplete="off"
              placeholder="0,00"
              className="w-36 text-right tabular-nums"
              value={counted}
              onChange={(event) => changeAmount(setCounted, event.target.value)}
            />
          </CashLine>
          <CashLine label="Diferença" testId="difference">
            <DifferenceBadge differenceCents={difference} />
          </CashLine>

          <div className="mt-3 space-y-1.5">
            <label htmlFor="closing-note" className="text-sm font-medium">
              Observação
            </label>
            <Input
              id="closing-note"
              ref={noteField}
              autoComplete="off"
              placeholder="opcional, ex.: troco dado a mais"
              value={note}
              onChange={(event) => setNote(event.target.value)}
            />
          </div>

          {confirming && difference !== null ? (
            <div
              role="alert"
              className={cn(
                "mt-3 rounded-md border-2 p-3 text-sm",
                difference < 0 ? "border-destructive" : "border-rainbow-green",
              )}
            >
              <p className="text-base font-semibold">{cashDifferenceLabel(difference)}</p>
              <p className="text-muted-foreground">
                Confira a contagem. Se estiver certa, escreva uma observação (opcional) e feche
                mesmo assim com Enter. Esc volta ao dinheiro contado.
              </p>
            </div>
          ) : null}
          {error ? (
            <p role="alert" className="mt-3 text-sm text-destructive">
              {error}
            </p>
          ) : null}

          <div className="mt-4 flex gap-2">
            <Button type="submit" disabled={pending}>
              {confirming ? "Fechar mesmo assim" : "Fechar o dia"}
            </Button>
            {confirming ? (
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  setConfirming(false);
                  countedField.current?.focus();
                }}
              >
                Voltar
              </Button>
            ) : null}
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
