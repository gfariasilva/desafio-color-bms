import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import {
  formatCents,
  formatMoneyInput,
  OPENING_CASH_TEXTS,
  openingCashMismatch,
  openingCashSuggestionLabel,
  parseMoneyText,
  saveOpeningCashInputSchema,
  type DayOpeningCash,
} from "@color-bms/core";
import { AlertTriangle } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

/** What the field shows right now, for a form that computes with it (Fechamento, RN-07). */
export interface OpeningCashDraft {
  /** Cents of the value on screen; undefined when blank, null when malformed. */
  cents: number | null | undefined;
  /** A save is running: the closing must wait for it (FR-08). */
  saving: boolean;
  /** The last save (or its check) failed: the value on screen is not the saved one. */
  failed: boolean;
}

interface OpeningCashFieldProps {
  /** The input's id (the label points to it in every state). */
  id: string;
  /** The day's opening cash, from GET/PUT /api/days/:date/opening-cash or the closing. */
  value: DayOpeningCash;
  /**
   * Saves the value (PUT); resolves once the page holds the saved state, rejects with an Error
   * whose message is pt-BR.
   */
  onSave: (cents: number) => Promise<unknown>;
  /** After a save with Enter: where the focus goes next (Valor on Vendas, Contado on Fechamento). */
  onSaved?: () => void;
  onDraftChange?: (draft: OpeningCashDraft) => void;
  /** Fechamento only: warn when the saved value differs from the last count (FR-35). */
  showMismatch?: boolean;
  autoFocus?: boolean;
  /** "line": label left, value right (a line of the closing); "stacked": label above (Vendas). */
  layout?: "line" | "stacked";
  className?: string;
}

const LABEL = "Saldo inicial do caixa (R$)";
const INVALID = "Valor inválido. Digite, por exemplo, 150,00.";

/** The text the input starts with: the saved value, else the suggestion (A-12), else empty. */
function initialText(value: DayOpeningCash): string {
  const cents = value.openingCashCents ?? value.suggestedOpeningCashCents;
  return cents === null ? "" : formatMoneyInput(cents);
}

/** Text typed in a money field → cents; undefined when blank, null when malformed. */
function readMoney(text: string): number | null | undefined {
  if (text.trim() === "") return undefined;
  return parseMoneyText(text);
}

/**
 * FR-35: the opening cash ("saldo inicial do caixa") of a day, the same field on Vendas and on
 * Fechamento.
 *
 * - Nothing saved: an input with the last count as a suggestion ("sugerido do fechamento de
 *   dd/mm", A-12), empty on the first day. Enter saves (confirming the suggestion); leaving the
 *   field saves only a value the owner typed, so the suggestion is never saved by accident.
 * - Saved: the value in reais (R$ 150,00) on a button; a click, Enter or F2 edits it again
 *   (Enter saves, Esc cancels).
 * - Closed day (RN-14) or future date (RN-15): read-only text with the reason.
 */
export function OpeningCashField({
  id,
  value,
  onSave,
  onSaved,
  onDraftChange,
  showMismatch = false,
  autoFocus = false,
  layout = "line",
  className,
}: OpeningCashFieldProps) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(() => initialText(value));
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The value this field just saved, shown until the page's `value` catches up with it (the
  // page updates a moment later), so the old value never flashes or reaches the closing.
  const [committed, setCommitted] = useState<number | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const shown = useRef<HTMLButtonElement>(null);
  // Read inside callbacks and effects that must see the latest value without re-running.
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  const editingRef = useRef(editing);
  editingRef.current = editing;
  const savingRef = useRef(false);
  const onDraftChangeRef = useRef(onDraftChange);
  onDraftChangeRef.current = onDraftChange;
  // Where the focus goes once React has swapped the input and the button.
  const focusNext = useRef<"input" | "shown" | null>(null);
  useEffect(() => {
    if (focusNext.current === "input" && input.current) {
      input.current.focus();
      input.current.select();
      focusNext.current = null;
    } else if (focusNext.current === "shown" && shown.current) {
      shown.current.focus();
      focusNext.current = null;
    }
  });

  const saved = committed ?? value.openingCashCents;
  const readOnly = value.readOnly !== null;
  const showInput = !readOnly && (editing || saved === null);

  // The page now holds a newer value (this save or one made elsewhere): show it.
  useEffect(() => {
    setCommitted(null);
  }, [value.openingCashCents]);

  // A value saved elsewhere (the other screen, a closing, a reopening) replaces what is on
  // screen, unless the owner is editing it.
  useEffect(() => {
    if (dirtyRef.current || editingRef.current) return;
    setText(initialText(value));
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the values change
  }, [value.openingCashCents, value.suggestedOpeningCashCents]);

  // The form beside it (Fechamento) computes RN-07 with the value on screen.
  const draftCents = showInput ? readMoney(text) : (saved ?? undefined);
  const failed = error !== null;
  useEffect(() => {
    onDraftChangeRef.current?.({ cents: draftCents, saving, failed });
  }, [draftCents, saving, failed]);

  useEffect(() => {
    if (autoFocus) (input.current ?? shown.current)?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- on mount only
  }, []);

  function startEditing() {
    if (readOnly) return;
    setText(saved === null ? initialText(value) : formatMoneyInput(saved));
    setDirty(false);
    setError(null);
    setEditing(true);
    focusNext.current = "input";
  }

  function cancelEditing() {
    setText(initialText(value));
    setDirty(false);
    setError(null);
    setEditing(false);
    focusNext.current = "shown";
  }

  /** Validates and saves what is typed; `afterEnter` moves the focus on (onSaved). */
  async function commit(afterEnter: boolean) {
    if (savingRef.current) return;
    const cents = readMoney(text);
    if (cents === undefined) return setError(OPENING_CASH_TEXTS.required);
    if (cents === null) return setError(INVALID);
    // The same schema as the server, so its pt-BR messages show before any request.
    const parsed = saveOpeningCashInputSchema.safeParse({ openingCashCents: cents });
    if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? INVALID);
    setError(null);
    if (cents !== saved) {
      savingRef.current = true;
      setSaving(true);
      try {
        await onSave(cents);
      } catch (failure) {
        setError(failure instanceof Error ? failure.message : "Erro inesperado. Tente de novo.");
        // Still focused (the input is only read-only while saving): fix it and try again.
        return;
      } finally {
        savingRef.current = false;
        setSaving(false);
      }
      setCommitted(cents);
    }
    // Updated at once, so the blur caused by onSaved below does not save a second time.
    dirtyRef.current = false;
    editingRef.current = false;
    setDirty(false);
    setEditing(false);
    if (afterEnter) onSaved?.();
  }

  function onInputKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter") {
      // Never submits the form around it (the sale or the closing).
      event.preventDefault();
      void commit(true);
    } else if (event.key === "Escape" && saved !== null) {
      event.preventDefault();
      event.stopPropagation();
      cancelEditing();
    }
  }

  function onShownKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key === "F2") {
      event.preventDefault();
      startEditing();
    }
    // Enter and Space click the button, which edits too.
  }

  const captionId = `${id}-caption`;
  const mismatch = showMismatch && !showInput ? openingCashMismatch(value) : null;
  let caption: string | null = null;
  if (readOnly) caption = value.readOnly;
  else if (saving) caption = "Salvando…";
  else if (!showInput) caption = mismatch ? null : "Salvo. Clique ou F2 para alterar.";
  else if (saved !== null) caption = "Enter salva · Esc cancela.";
  else if (dirty) caption = "Enter salva.";
  else if (value.suggestedFrom !== null) caption = openingCashSuggestionLabel(value.suggestedFrom);
  else caption = "Primeiro dia: digite o saldo inicial.";

  const control = readOnly ? (
    // A value fixed by the day's lock: a read-only input with the reason in its help line
    // (design system), so screen readers still announce label, value and reason.
    <Input
      id={id}
      readOnly
      aria-describedby={captionId}
      className="w-36 border-transparent text-right font-medium tabular-nums"
      value={saved === null ? "—" : formatCents(saved)}
    />
  ) : showInput ? (
    <Input
      id={id}
      ref={input}
      inputMode="decimal"
      autoComplete="off"
      placeholder="0,00"
      aria-describedby={captionId}
      aria-invalid={error ? true : undefined}
      className="w-36 text-right tabular-nums"
      value={text}
      // Read-only, not disabled, while saving: a disabled field would lose the focus.
      readOnly={saving}
      aria-busy={saving || undefined}
      onFocus={(event) => event.target.select()}
      onChange={(event) => {
        if (savingRef.current) return;
        setText(event.target.value);
        setDirty(true);
        setError(null);
      }}
      onKeyDown={onInputKeyDown}
      onBlur={() => {
        // Leaving the field saves a typed value; the untouched suggestion is not saved (FR-35).
        if (dirtyRef.current) void commit(false);
        // Leaving an edit of a saved value without typing shows the saved value again.
        else if (editingRef.current && !savingRef.current) setEditing(false);
      }}
    />
  ) : (
    <button
      id={id}
      ref={shown}
      type="button"
      title="Clique, Enter ou F2 para alterar"
      aria-describedby={captionId}
      className="h-9 w-36 rounded-md border border-transparent px-3 text-right font-semibold tabular-nums hover:border-input focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
      onClick={startEditing}
      onKeyDown={onShownKeyDown}
    >
      {formatCents(saved ?? 0)}
    </button>
  );

  const help = (
    <div id={captionId} className="text-xs">
      {error ? (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      ) : caption ? (
        <p className="text-muted-foreground">{caption}</p>
      ) : null}
      {mismatch ? (
        <p className="flex items-center gap-1 text-foreground">
          <AlertTriangle className="size-3.5 shrink-0 text-rainbow-orange" aria-hidden />
          {mismatch}
        </p>
      ) : null}
    </div>
  );

  if (layout === "stacked") {
    return (
      <div className={cn("space-y-1", className)}>
        <label htmlFor={id} className="block text-sm font-medium">
          {LABEL}
        </label>
        {control}
        {help}
      </div>
    );
  }
  return (
    <div className={cn("flex min-h-9 items-center justify-between gap-4", className)}>
      <div className="flex items-center gap-2">
        <span className="w-3" aria-hidden />
        <div>
          <label htmlFor={id}>{LABEL}</label>
          {help}
        </div>
      </div>
      <div className="whitespace-nowrap text-right">{control}</div>
    </div>
  );
}
