import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  formatCents,
  formatInvestmentRate,
  investmentReserveLabel,
  parseInvestmentRateInput,
  type DayInvestmentReserveResponse,
} from "@color-bms/core";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { CashLine } from "./CashLine";

interface InvestmentReserveCardProps {
  reserve: DayInvestmentReserveResponse;
  /**
   * FR-36: saves the day's rate (null: back to the default) and resolves with the server's
   * answer, which the page also puts into `reserve`; rejects with a pt-BR Error.
   */
  onSave: (ratePpm: number | null) => Promise<DayInvestmentReserveResponse>;
  /** FR-36: tells the closing form about a save in flight or a typed rate not saved yet. */
  onDraftChange?: (draft: { saving: boolean; unsaved: boolean }) => void;
}

/** The rate as the owner types it, without "%": 30000 → "3", 35000 → "3,5". */
const rateText = (ratePpm: number) => formatInvestmentRate(ratePpm).slice(0, -1);

/**
 * FR-36 / RN-16: the day's investment reserve on Fechamento: the day's net, the rate (editable
 * on an open day: Enter saves it, "Usar taxa padrão" drops the day's own rate) and the reserve.
 * Only a calculation: it never enters the cash (RN-07).
 *
 * It comes after the closing form and the totals in the page, so the closing's keyboard path
 * (Saldo inicial → Contado → Enter, CS-4) does not change. On a closed day it is read-only and
 * says why (RN-14: reopen the day to change the rate, FR-09).
 */
export function InvestmentReserveCard({
  reserve,
  onSave,
  onDraftChange,
}: InvestmentReserveCardProps) {
  const [text, setText] = useState(() => rateText(reserve.ratePpm));
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  // The saved answer not yet in `reserve`: the page's cache update reaches the props a moment
  // after the request ends, and until then the closing would still see the old rate.
  const awaited = useRef<DayInvestmentReserveResponse | null>(null);
  // The latest props, read after the request (the closure's `reserve` may be older).
  const latest = useRef(reserve);
  latest.current = reserve;
  const shows = (target: DayInvestmentReserveResponse) =>
    latest.current.ratePpm === target.ratePpm && latest.current.ownRatePpm === target.ownRatePpm;
  useEffect(() => {
    const answer = awaited.current;
    if (answer && answer.ratePpm === reserve.ratePpm && answer.ownRatePpm === reserve.ownRatePpm) {
      awaited.current = null;
      setPending(false);
    }
  }, [reserve.ratePpm, reserve.ownRatePpm]);

  // A saved rate, a new default or another day: show the rate in effect.
  useEffect(() => {
    setText(rateText(reserve.ratePpm));
  }, [reserve.ratePpm, reserve.date]);

  const readOnly = reserve.readOnly !== null;
  // Unsaved: what is typed is not the rate in effect (an invalid text counts as unsaved).
  const unsaved = !readOnly && parseInvestmentRateInput(text) !== reserve.ratePpm;
  useEffect(() => {
    onDraftChange?.({ saving: pending, unsaved });
  }, [onDraftChange, pending, unsaved]);

  async function save(ratePpm: number | null) {
    setPending(true);
    setError(null);
    setSaved(null);
    try {
      const answer = await onSave(ratePpm);
      setSaved(ratePpm === null ? "Taxa padrão em uso neste dia." : "Taxa do dia salva.");
      // Still "saving" for the closing until `reserve` shows the answer (see `awaited`).
      if (shows(answer)) setPending(false);
      else awaited.current = answer;
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Erro inesperado. Tente de novo.");
      setPending(false);
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    const ratePpm = parseInvestmentRateInput(text);
    if (ratePpm === null) {
      setSaved(null);
      setError("Taxa inválida: digite de 0 a 100, por exemplo 3 ou 3,5.");
      return;
    }
    // Unchanged: nothing to save (Enter on the default never pins it to the day).
    if (ratePpm === reserve.ratePpm) {
      setText(rateText(ratePpm));
      return;
    }
    void save(ratePpm);
  }

  const source = readOnly
    ? null
    : reserve.ownRatePpm === null
      ? `Taxa padrão (${formatInvestmentRate(reserve.defaultRatePpm)}), definida em Configurações.`
      : "Taxa própria deste dia.";

  return (
    <Card className="w-full max-w-sm">
      <CardContent className="p-4">
        <h3 className="mb-2 text-sm font-semibold">Reserva para investimentos</h3>
        <CashLine label="Líquido do dia">{formatCents(reserve.netCents)}</CashLine>
        {readOnly ? (
          <CashLine label="Taxa do dia">{formatInvestmentRate(reserve.ratePpm)}</CashLine>
        ) : (
          <form onSubmit={submit} noValidate aria-label="Taxa de investimento do dia">
            <CashLine label={<label htmlFor="investment-rate">Taxa do dia (%)</label>}>
              <div className="flex items-center gap-2">
                <Input
                  id="investment-rate"
                  inputMode="decimal"
                  autoComplete="off"
                  className="w-20 text-right tabular-nums"
                  value={text}
                  readOnly={pending}
                  aria-busy={pending}
                  aria-describedby="investment-rate-source"
                  onChange={(event) => {
                    setText(event.target.value);
                    setError(null);
                    setSaved(null);
                  }}
                />
                <Button type="submit" size="sm" variant="outline" disabled={pending}>
                  Salvar
                </Button>
              </div>
            </CashLine>
          </form>
        )}
        <CashLine
          label={investmentReserveLabel(reserve.ratePpm)}
          testId="investment-reserve"
          strong
        >
          {formatCents(reserve.reserveCents)}
        </CashLine>

        <p id="investment-rate-source" className="mt-2 text-sm text-muted-foreground">
          {readOnly ? reserve.readOnly : source}{" "}
          {reserve.netCents < 0 ? "Líquido negativo: reserva de R$ 0,00." : null}
        </p>
        {!readOnly && reserve.ownRatePpm !== null ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="mt-1 px-0"
            disabled={pending}
            onClick={() => void save(null)}
          >
            Usar taxa padrão ({formatInvestmentRate(reserve.defaultRatePpm)})
          </Button>
        ) : null}
        <p className="mt-2 text-xs text-muted-foreground">
          Só um cálculo: não é despesa e não sai do caixa.
        </p>
        {/* aria-live, not role="status": the page has its own status line for the day. */}
        <p aria-live="polite" className="min-h-5 text-sm text-muted-foreground">
          {saved}
        </p>
        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}
