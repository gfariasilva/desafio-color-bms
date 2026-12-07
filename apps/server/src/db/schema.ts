import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  sqliteTable,
  text,
  uniqueIndex,
  type AnySQLiteColumn,
} from "drizzle-orm/sqlite-core";

/**
 * Key/value application settings (spec §6.1 "Configuração", FR-33).
 * Example keys (added by later features): OneDrive folder, cash-difference alert limit.
 */
export const settings = sqliteTable("settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  /** ISO-8601 UTC instant of the last change. */
  updatedAt: text("updated_at").notNull(),
});

/**
 * Audit log (spec §6.1 "RegistroAuditoria", FR-18). Insert-only: the API has no route to
 * edit or delete rows. Every business write adds its row in the same transaction
 * (see `recordAudit` in src/modules/audit/audit.repository.ts).
 */
export const auditLog = sqliteTable(
  "audit_log",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    /** ISO-8601 UTC instant of the action. */
    at: text("at").notNull(),
    /** One of AUDIT_ENTITIES from @color-bms/core, e.g. "sale". */
    entity: text("entity").notNull(),
    /** Text so it also fits a day ("2026-11-18"), a month ("2026-11") or a setting key. */
    entityId: text("entity_id").notNull(),
    /** One of AUDIT_ACTIONS from @color-bms/core, e.g. "update". */
    action: text("action").notNull(),
    /** JSON object with the record before the action; null on creation. Money in cents. */
    beforeJson: text("before_json"),
    /** JSON object with the record after the action; null on deletion. Money in cents. */
    afterJson: text("after_json"),
    reason: text("reason"),
  },
  (table) => [
    index("audit_log_at_idx").on(table.at),
    index("audit_log_entity_at_idx").on(table.entity, table.at),
  ],
);

/**
 * Sale tabs, "abas" (spec §6.1 "CategoriaVenda", FR-14). Seeded with RN-12 by the
 * `seed_categories` migration. Sales reference a tab by id, so renaming keeps the history.
 */
export const saleCategories = sqliteTable(
  "sale_categories",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    name: text("name").notNull(),
    /**
     * `categoryNameKey(name)` from @color-bms/core: unique, ignoring case and accents.
     * A stored copy: if that rule changes, a data migration must recompute this column.
     */
    nameKey: text("name_key").notNull(),
    /** Display order, 1-based. */
    sortOrder: integer("sort_order").notNull(),
    /** Inactive tabs are hidden from the sale form but stay in reports (FR-14). */
    active: integer("active", { mode: "boolean" }).notNull().default(true),
  },
  (table) => [uniqueIndex("sale_categories_name_key_unique").on(table.nameKey)],
);

/**
 * Supplier categories (spec §6.1 "CategoriaFornecedor", FR-39, RN-18): what a supplier sells
 * (Toners, Papelaria…), used to group the suppliers in the reports. Same list rules as the
 * categories (FR-14). None is seeded (RN-12 1.1, Q-12).
 */
export const supplierCategories = sqliteTable(
  "supplier_categories",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    name: text("name").notNull(),
    /** `categoryNameKey(name)` from @color-bms/core: unique, ignoring case and accents. */
    nameKey: text("name_key").notNull(),
    /** Display order, 1-based. */
    sortOrder: integer("sort_order").notNull(),
    /** Inactive ones are not offered to the suppliers but stay in reports (FR-14). */
    active: integer("active", { mode: "boolean" }).notNull().default(true),
  },
  (table) => [uniqueIndex("supplier_categories_name_key_unique").on(table.nameKey)],
);

/**
 * General-expense categories (spec §6.1 "CategoriaDespesa", FR-14), in two groups:
 * `general` (Geral) and `suppliers` (Fornecedores de materiais). Seeded with RN-12.
 */
export const expenseCategories = sqliteTable(
  "expense_categories",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    name: text("name").notNull(),
    /**
     * `categoryNameKey(name)` from @color-bms/core: unique, ignoring case and accents.
     * A stored copy: if that rule changes, a data migration must recompute this column.
     */
    nameKey: text("name_key").notNull(),
    /** One of EXPENSE_CATEGORY_GROUPS from @color-bms/core. */
    group: text("category_group", { enum: ["general", "suppliers"] }).notNull(),
    /** Display order, 1-based, across both groups. */
    sortOrder: integer("sort_order").notNull(),
    /** Inactive categories are hidden from the expense form but stay in reports (FR-14). */
    active: integer("active", { mode: "boolean" }).notNull().default(true),
    /**
     * FR-39 / RN-18: a supplier's category, optional. Null in the Geral group: checked in the
     * repository and by a trigger (`add_supplier_category_triggers`).
     */
    supplierCategoryId: integer("supplier_category_id").references(() => supplierCategories.id),
  },
  (table) => [
    uniqueIndex("expense_categories_name_key_unique").on(table.nameKey),
    index("expense_categories_supplier_category_idx").on(table.supplierCategoryId),
  ],
);

/**
 * Expense subcategories (spec §6.1 "SubcategoriaDespesa", FR-38, RN-17): an optional, one-level
 * split of a **Geral** category. Seeded with RN-12 (version 1.1) by `seed_expense_subcategories`.
 * A subcategory never changes category: a trigger (`add_expense_subcategory_triggers`) refuses
 * an update of `expense_category_id`, and another one refuses an expense whose subcategory is
 * of another category.
 */
export const expenseSubcategories = sqliteTable(
  "expense_subcategories",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    /** The Geral category it belongs to (RN-17); never changes. */
    expenseCategoryId: integer("expense_category_id")
      .notNull()
      .references(() => expenseCategories.id),
    name: text("name").notNull(),
    /** `categoryNameKey(name)` from @color-bms/core: unique inside the category (FR-38). */
    nameKey: text("name_key").notNull(),
    /** Display order, 1-based, across all subcategories; each category shows its own. */
    sortOrder: integer("sort_order").notNull(),
    /** Inactive subcategories are hidden from the expense form but stay in reports (FR-38). */
    active: integer("active", { mode: "boolean" }).notNull().default(true),
  },
  (table) => [
    uniqueIndex("expense_subcategories_category_name_key_unique").on(
      table.expenseCategoryId,
      table.nameKey,
    ),
  ],
);

/**
 * Payment methods, "formas de pagamento" (spec §6.1 "FormaPagamento", FR-15). Seeded with
 * RN-12 by the `seed_payments` migration. Same list rules as the categories (FR-14).
 */
export const paymentMethods = sqliteTable(
  "payment_methods",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    name: text("name").notNull(),
    /** `categoryNameKey(name)` from @color-bms/core: unique, ignoring case and accents. */
    nameKey: text("name_key").notNull(),
    /** One of MACHINE_USAGES from @color-bms/core (FR-01 "Maquininha"). */
    machineUsage: text("machine_usage", {
      enum: ["required", "optional", "not_applicable"],
    }).notNull(),
    /** Whether a sale can be split into 1–12 installments (FR-01 "Parcelas"). */
    allowsInstallments: integer("allows_installments", { mode: "boolean" }).notNull(),
    /**
     * RN-07: sales in this method are cash in the till (Dinheiro). Set by a migration on the
     * seeded "Dinheiro", so renaming it changes nothing; not editable in the UI yet.
     */
    isCash: integer("is_cash", { mode: "boolean" }).notNull().default(false),
    /** Display order, 1-based. */
    sortOrder: integer("sort_order").notNull(),
    /** Inactive methods are hidden from the sale form but stay in reports. */
    active: integer("active", { mode: "boolean" }).notNull().default(true),
  },
  (table) => [uniqueIndex("payment_methods_name_key_unique").on(table.nameKey)],
);

/**
 * Card machines, "maquininhas" (spec §6.1 "Maquininha", FR-15). Seeded with RN-12.
 * Same list rules as the categories (FR-14).
 */
export const cardMachines = sqliteTable(
  "card_machines",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    name: text("name").notNull(),
    /** `categoryNameKey(name)` from @color-bms/core: unique, ignoring case and accents. */
    nameKey: text("name_key").notNull(),
    /** Display order, 1-based. */
    sortOrder: integer("sort_order").notNull(),
    /** Inactive machines are hidden from the sale form but stay in reports. */
    active: integer("active", { mode: "boolean" }).notNull().default(true),
  },
  (table) => [uniqueIndex("card_machines_name_key_unique").on(table.nameKey)],
);

/**
 * The fee table, "tabela de taxas" (spec §6.1 "TaxaMaquininha", FR-15): one row per
 * machine × payment method × installment range, with the rate and its "vigente desde".
 * RN-01 (`findFeeInForce` in @color-bms/core) picks the row for a sale.
 * Overlapping ranges for the same machine, method and date are blocked by the repository.
 */
export const cardFees = sqliteTable(
  "card_fees",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    cardMachineId: integer("card_machine_id")
      .notNull()
      .references(() => cardMachines.id),
    paymentMethodId: integer("payment_method_id")
      .notNull()
      .references(() => paymentMethods.id),
    /** First installment count of the range, 1..12. */
    installmentsFrom: integer("installments_from").notNull(),
    /** Last installment count of the range, inclusive. */
    installmentsTo: integer("installments_to").notNull(),
    /** Percent × 10,000 (3,79% → 37900), ADR 0001. */
    ratePpm: integer("rate_ppm").notNull(),
    /** Civil date "YYYY-MM-DD" (RN-15) from which the rate applies. */
    validFrom: text("valid_from").notNull(),
  },
  (table) => [
    index("card_fees_lookup_idx").on(table.cardMachineId, table.paymentMethodId, table.validFrom),
    index("card_fees_payment_method_idx").on(table.paymentMethodId),
  ],
);

/**
 * Business days, "dias" (spec §6.1 "Dia"). **No row means the day is open**: the cash
 * closing (FR-08) inserts or updates the row. RN-14: nothing can be written with a date of a
 * closed day. The cash fields are the **stored** closing (spec §6.3): a new closing after a
 * reopening (FR-09) recomputes them.
 */
export const days = sqliteTable("days", {
  /** Civil date "YYYY-MM-DD" in São Paulo (RN-15). */
  date: text("date").primaryKey(),
  status: text("status", { enum: ["open", "closed"] }).notNull(),
  /** ISO-8601 UTC instant of the last closing; null while open. */
  closedAt: text("closed_at"),
  /** FR-08 / FR-35: saldo inicial do caixa, integer cents, saved during the day. */
  openingCashCents: integer("opening_cash_cents"),
  /** RN-07: dinheiro esperado at closing time, integer cents (may be negative). */
  expectedCashCents: integer("expected_cash_cents"),
  /** FR-08: dinheiro contado, integer cents. */
  countedCashCents: integer("counted_cash_cents"),
  /** RN-07: counted − expected (> 0 sobra, < 0 falta), integer cents. */
  differenceCents: integer("difference_cents"),
  /** FR-08: optional note, e.g. explaining a difference. */
  note: text("note"),
  /**
   * FR-36 / RN-16: the day's investment rate, percent × 10,000 (30000 = 3%). Set when the owner
   * changes it, and always at the closing (the rate in effect). Null: an open day that follows
   * the current default (FR-33). The reserve itself is never stored (spec §6.3).
   */
  investmentRatePpm: integer("investment_rate_ppm"),
});

/**
 * Months, "meses" (spec §6.1 "Mês"). **No row means the month is open**: the month closing
 * (#14) and the fixed-expense generation (#12) write it. RN-14: a closed month locks its days.
 */
export const months = sqliteTable("months", {
  /** "YYYY-MM". */
  yearMonth: text("year_month").primaryKey(),
  status: text("status", { enum: ["open", "closed"] }).notNull(),
  fixedExpensesGenerated: integer("fixed_expenses_generated", { mode: "boolean" })
    .notNull()
    .default(false),
  /** ISO-8601 UTC instant of the last closing; null while open. */
  closedAt: text("closed_at"),
});

/**
 * Sales and refunds, "vendas" (spec §6.1 "Venda", FR-01 to FR-04). The rate, fee and net
 * value are a **copy** made when the sale is saved (FR-02, spec §6.3): the fee table can
 * change without touching them. Daily and monthly totals are never stored (spec §6.3).
 */
export const sales = sqliteTable(
  "sales",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    /** Civil date "YYYY-MM-DD" of the sale in São Paulo (RN-15). */
    date: text("date").notNull(),
    /** ISO-8601 UTC instant when it was registered. */
    createdAt: text("created_at").notNull(),
    /** One of SALE_TYPES from @color-bms/core; refunds come in #6. */
    type: text("type", { enum: ["sale", "refund"] }).notNull(),
    saleCategoryId: integer("sale_category_id")
      .notNull()
      .references(() => saleCategories.id),
    paymentMethodId: integer("payment_method_id")
      .notNull()
      .references(() => paymentMethods.id),
    /** Null for methods without a machine (Dinheiro, Boleto) and PIX paid directly. */
    cardMachineId: integer("card_machine_id").references(() => cardMachines.id),
    /** 1..12 for methods that allow installments (Crédito); null for the others. */
    installments: integer("installments"),
    /** Integer cents; negative for refunds (#6). */
    grossCents: integer("gross_cents").notNull(),
    /** Rate copied from the fee table: percent × 10,000 (ADR 0001). 0 without a fee. */
    feeRatePpm: integer("fee_rate_ppm").notNull(),
    /** RN-02: round(gross × rate), half-up, per sale. */
    feeCents: integer("fee_cents").notNull(),
    /** RN-03: gross − fee. */
    netCents: integer("net_cents").notNull(),
    /** The refunded sale (#6). */
    originalSaleId: integer("original_sale_id").references((): AnySQLiteColumn => sales.id),
    /** Required on refunds (#6). */
    reason: text("reason"),
    note: text("note"),
  },
  (table) => [
    index("sales_date_idx").on(table.date),
    index("sales_sale_category_idx").on(table.saleCategoryId),
    index("sales_payment_method_idx").on(table.paymentMethodId),
    index("sales_card_machine_idx").on(table.cardMachineId),
    index("sales_original_sale_idx").on(table.originalSaleId),
    // RN-03 as a last line of defence: a stored sale always adds up.
    check("sales_net_check", sql`${table.netCents} = ${table.grossCents} - ${table.feeCents}`),
  ],
);

/**
 * Expenses, "despesas" (spec §6.1 "Despesa"): general expenses (FR-06, `type: "general"`,
 * born `paid`) and fixed expenses (`type: "fixed"`, FR-11: generated pending every month
 * from the templates, or added one-off).
 * Totals are never stored (spec §6.3).
 */
export const expenses = sqliteTable(
  "expenses",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    /** One of EXPENSE_TYPES from @color-bms/core. */
    type: text("type", { enum: ["general", "fixed"] }).notNull(),
    /** One of EXPENSE_STATUSES; general expenses are always "paid". */
    status: text("status", { enum: ["pending", "paid", "dismissed"] }).notNull(),
    /** General expenses: exactly one category (RN-08, A-08). Null on fixed expenses. */
    expenseCategoryId: integer("expense_category_id").references(() => expenseCategories.id),
    /**
     * General expenses (FR-06, RN-17): optional subcategory, always of `expenseCategoryId`
     * (checked in the repository and by a trigger). Null on fixed expenses.
     */
    expenseSubcategoryId: integer("expense_subcategory_id").references(
      () => expenseSubcategories.id,
    ),
    description: text("description"),
    /** Integer cents paid. Null while a fixed expense is pending. */
    amountCents: integer("amount_cents"),
    /** Civil date "YYYY-MM-DD" of the payment (RN-08, RN-09, A-06). Null while pending. */
    paymentDate: text("payment_date"),
    /** One of EXPENSE_PAYMENT_MEANS (A-14). Null while a fixed expense is pending. */
    paymentMeans: text("payment_means", {
      enum: ["cash", "pix", "card", "boleto", "bank_transfer"],
    }),
    /** FR-06: paid with cash from the till (only with "cash"); reduces expected cash (RN-07). */
    paidFromTill: integer("paid_from_till", { mode: "boolean" }).notNull().default(false),
    /** Fixed expenses (FR-11): the month "YYYY-MM" the bill belongs to. */
    referenceMonth: text("reference_month"),
    /** Fixed expenses (FR-11): civil date due; may be in the future (RN-15). Null: none yet. */
    dueDate: text("due_date"),
    /** Fixed expenses (FR-11): expected amount in integer cents, from the template. */
    expectedAmountCents: integer("expected_amount_cents"),
    /** Fixed expenses (FR-13): the loan installment this entry pays ("parcela n de N"). */
    installmentNumber: integer("installment_number"),
    /** ISO-8601 UTC instant when it was registered. */
    createdAt: text("created_at").notNull(),
    /**
     * Fixed expenses (FR-11): the template the entry was generated from; null on one-off
     * entries ("avulsas"), whose name is in `description`.
     */
    fixedExpenseTemplateId: integer("fixed_expense_template_id").references(
      () => fixedExpenseTemplates.id,
    ),
    /** Fixed expenses: Gerais or Taxas governo, copied from the template (FR-22 groups by it). */
    fixedExpenseGroup: text("fixed_expense_group", { enum: ["general", "government_fees"] }),
  },
  (table) => [
    index("expenses_payment_date_idx").on(table.paymentDate),
    index("expenses_expense_category_idx").on(table.expenseCategoryId),
    index("expenses_expense_subcategory_idx").on(table.expenseSubcategoryId),
    index("expenses_reference_month_idx").on(table.referenceMonth),
    // Spec §6.2: at most one entry per template and reference month (one-offs excepted), so
    // generating a month twice can never duplicate a bill (FR-11).
    uniqueIndex("expenses_template_month_unique")
      .on(table.fixedExpenseTemplateId, table.referenceMonth)
      .where(sql`${table.fixedExpenseTemplateId} is not null`),
    // FR-06: a general expense is paid, has one category, an amount > 0, a date and a means.
    check(
      "expenses_general_check",
      sql`${table.type} <> 'general' or (${table.status} = 'paid' and ${table.expenseCategoryId} is not null and ${table.amountCents} > 0 and ${table.paymentDate} is not null and ${table.paymentMeans} is not null)`,
    ),
    // FR-06: only cash can come from the till.
    check(
      "expenses_paid_from_till_check",
      sql`${table.paidFromTill} = 0 or ${table.paymentMeans} = 'cash'`,
    ),
  ],
);

/**
 * Sangrias, cash withdrawals (spec §6.1 "Sangria", FR-07): cash taken out of the till. Not an
 * expense: they only reduce the day's expected cash (RN-07). Totals are never stored.
 */
export const cashWithdrawals = sqliteTable(
  "cash_withdrawals",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    /** Civil date "YYYY-MM-DD" in São Paulo (RN-15). */
    date: text("date").notNull(),
    /** Integer cents taken out, > 0. */
    amountCents: integer("amount_cents").notNull(),
    /** Optional note, e.g. "depósito no banco". */
    note: text("note"),
    /** ISO-8601 UTC instant when it was registered. */
    createdAt: text("created_at").notNull(),
  },
  (table) => [
    index("cash_withdrawals_date_idx").on(table.date),
    check("cash_withdrawals_amount_check", sql`${table.amountCents} > 0`),
  ],
);

/**
 * Fixed-expense templates, "modelos de despesa fixa" (spec §6.1 "ModeloDespesaFixa", FR-10).
 * Seeded with RN-12 by the `seed_fixed_expense_templates` migration. #12 generates one
 * fixed expense per active template every month. Never deleted: deactivated instead.
 */
export const fixedExpenseTemplates = sqliteTable(
  "fixed_expense_templates",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    name: text("name").notNull(),
    /**
     * `fixedExpenseTemplateNameKey()` from @color-bms/core (subgroup + name, ignoring case and
     * accents): unique. A stored copy: if that rule changes, a data migration must recompute it.
     */
    nameKey: text("name_key").notNull(),
    /** One of FIXED_EXPENSE_GROUPS from @color-bms/core: Gerais or Taxas governo. */
    group: text("template_group", { enum: ["general", "government_fees"] }).notNull(),
    /** Optional subgroup, e.g. "Telefonia". */
    subgroup: text("subgroup"),
    /** 1..31. Null only on seeded templates until the owner fills it in (Q-05). */
    dueDay: integer("due_day"),
    /** Expected amount in integer cents; optional. */
    expectedAmountCents: integer("expected_amount_cents"),
    /** Loans ("Empréstimos") count their installments down (FR-13). */
    isLoan: integer("is_loan", { mode: "boolean" }).notNull().default(false),
    /** Loans only: total installments; null while still to be filled in (Q-06). */
    installmentsTotal: integer("installments_total"),
    /** Loans only: installments left, 0..total; null while still to be filled in (Q-06). */
    installmentsRemaining: integer("installments_remaining"),
    /** Display order, 1-based, across both groups. */
    sortOrder: integer("sort_order").notNull(),
    /** Inactive templates are not generated (FR-10) but their past entries stay. */
    active: integer("active", { mode: "boolean" }).notNull().default(true),
  },
  (table) => [
    uniqueIndex("fixed_expense_templates_name_key_unique").on(table.nameKey),
    check(
      "fixed_expense_templates_due_day_check",
      sql`${table.dueDay} is null or ${table.dueDay} between 1 and 31`,
    ),
    check(
      "fixed_expense_templates_expected_amount_check",
      sql`${table.expectedAmountCents} is null or ${table.expectedAmountCents} > 0`,
    ),
    // FR-10: only loans have installments, both or neither, and 0 <= remaining <= total.
    check(
      "fixed_expense_templates_installments_check",
      sql`(${table.installmentsTotal} is null and ${table.installmentsRemaining} is null) or (${table.isLoan} = 1 and ${table.installmentsTotal} >= 1 and ${table.installmentsRemaining} between 0 and ${table.installmentsTotal})`,
    ),
  ],
);

/**
 * The export queue (spec §6.1 "ItemFilaExportação", FR-30). One row per file to write to the
 * OneDrive folder: the daily spreadsheet (FR-28, #21), later the monthly one (FR-29, #28) and
 * the DB backup (FR-31, #22). A failed item keeps its error and is retried every 5 minutes and
 * at startup. Done items stay as history. System state, not business data: no audit rows.
 */
export const exportQueue = sqliteTable(
  "export_queue",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    kind: text("kind", {
      enum: ["daily_spreadsheet", "monthly_spreadsheet", "db_backup"],
    }).notNull(),
    /** Civil date "YYYY-MM-DD" (daily) or "YYYY-MM" (monthly) the file is about. */
    reference: text("reference").notNull(),
    status: text("status", { enum: ["pending", "done", "failed"] }).notNull(),
    attempts: integer("attempts").notNull().default(0),
    /** pt-BR message of the last failure, shown on Início; null once done. */
    lastError: text("last_error"),
    /** Why it failed ("file_in_use" | "folder" | "other"), so the UI points to the fix (§7.4). */
    lastErrorCause: text("last_error_cause", { enum: ["file_in_use", "folder", "other"] }),
    /** ISO-8601 UTC instants. */
    createdAt: text("created_at").notNull(),
    lastAttemptAt: text("last_attempt_at"),
    doneAt: text("done_at"),
  },
  (table) => [
    // At most one open item per file: closing a day again reuses it (FR-28).
    uniqueIndex("export_queue_open_item_unique")
      .on(table.kind, table.reference)
      .where(sql`${table.status} <> 'done'`),
    index("export_queue_status_idx").on(table.status),
  ],
);
