import { Fragment } from "react";
import { Link } from "react-router-dom";
import { formatCents, type DayPaymentTotals as Totals, type SaleTotals } from "@color-bms/core";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";

/** Gross (main value), fee and net cells of one line; zero values are muted. */
function ValueCells({ totals, sub }: { totals: SaleTotals; sub?: boolean }) {
  const cell = (cents: number, main: boolean) => (
    <TableCell
      className={cn(
        "whitespace-nowrap text-right",
        main && !sub && "font-semibold",
        (!main || sub) && "text-muted-foreground",
        cents === 0 && "text-muted-foreground",
      )}
    >
      {formatCents(cents)}
    </TableCell>
  );
  return (
    <>
      {cell(totals.grossCents, true)}
      {cell(totals.feeCents, false)}
      {cell(totals.netCents, false)}
    </>
  );
}

/**
 * FR-37: the day's totals per payment method on Fechamento, read-only (A-24), to check against
 * the card machine and bank apps before closing: one line per method (gross in bold, fee and
 * net beside it, refunds included, RN-05) and, under a method with sales that uses a machine,
 * one sub-line per machine and "Sem maquininha". The links open the day report and Vendas on
 * the same date, to find and fix a wrong sale.
 *
 * It comes after the closing form in the page, so the closing's keyboard path (Saldo inicial →
 * Contado → Enter, CS-4) does not change. On a closed day the sales are locked (RN-14): the
 * second link only shows them ("Ver vendas") and a line says to reopen the day first (FR-09).
 */
export function DayPaymentTotals({
  date,
  totals,
  closed,
}: {
  date: string;
  totals: Totals;
  /** The day is closed (RN-14): its sales can only be fixed after a reopening. */
  closed: boolean;
}) {
  return (
    <section aria-labelledby="payment-totals-title" className="min-w-0 max-w-xl flex-[1_1_24rem]">
      <Card>
        <CardContent className="p-4">
          <h3 id="payment-totals-title" className="mb-1 text-sm font-semibold">
            Total do dia por forma de pagamento
          </h3>
          <p className="mb-2 text-xs text-muted-foreground">
            Confira cada forma com o aplicativo da maquininha ou do banco.
          </p>
          <Table aria-label="Total do dia por forma de pagamento">
            <TableHeader>
              <TableRow>
                <TableHead>Forma de pagamento</TableHead>
                <TableHead className="text-right">Bruto</TableHead>
                <TableHead className="text-right">Taxa</TableHead>
                <TableHead className="text-right">Líquido</TableHead>
              </TableRow>
            </TableHeader>
            {/* One body for all methods, so each method's last row keeps its divider. */}
            <TableBody>
              {totals.methods.map((method) => (
                <Fragment key={method.paymentMethodId}>
                  <TableRow className={cn(method.machines.length > 0 && "border-b-0")}>
                    <TableHead scope="row" className="font-medium text-foreground">
                      <span className="flex items-center gap-2">
                        {method.name}
                        {method.active ? null : <Badge variant="outline">Inativa</Badge>}
                      </span>
                    </TableHead>
                    <ValueCells totals={method} />
                  </TableRow>
                  {method.machines.map((machine, index) => (
                    <TableRow
                      key={machine.cardMachineId ?? "none"}
                      className={cn("text-xs", index < method.machines.length - 1 && "border-b-0")}
                    >
                      <TableHead scope="row" className="h-7 py-1 pl-8 font-normal">
                        {/* Screen readers hear "Cartão de débito · PagSeguro". */}
                        <span className="sr-only">{method.name} · </span>
                        {machine.name}
                        {machine.active ? null : (
                          <span className="text-muted-foreground"> (inativa)</span>
                        )}
                      </TableHead>
                      <ValueCells totals={machine} sub />
                    </TableRow>
                  ))}
                </Fragment>
              ))}
            </TableBody>
            <tfoot className="border-t-2 bg-muted/30">
              <TableRow>
                <TableHead scope="row" className="font-medium text-foreground">
                  Total do dia
                </TableHead>
                <ValueCells totals={totals.total} />
              </TableRow>
            </tfoot>
          </Table>
          <p className="mt-3 text-xs text-muted-foreground">
            Um estorno conta no dia em que é registrado, o que pode não coincidir com o relatório da
            maquininha.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button asChild variant="outline" size="sm">
              <Link to={`/relatorios/dia?data=${date}`}>Ver relatório do dia</Link>
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link to={`/vendas?data=${date}`}>{closed ? "Ver vendas" : "Corrigir vendas"}</Link>
            </Button>
          </div>
          {closed ? (
            <p className="mt-2 text-xs text-muted-foreground">
              Para corrigir uma venda deste dia, reabra o dia primeiro.
            </p>
          ) : null}
        </CardContent>
      </Card>
    </section>
  );
}
