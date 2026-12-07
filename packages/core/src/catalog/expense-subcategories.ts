import { z } from "zod";
import {
  activeSchema,
  categoryNameKey,
  categoryNameSchema,
  INVALID_BODY,
  somethingToChange,
} from "./categories";

/**
 * FR-38 / RN-17: expense subcategories ("subcategorias de despesa", spec §3). An optional,
 * one-level split of a category of the **Geral** group (e.g. "Limpeza" in "Despesas gerais
 * (loja)"). They follow the list rules of FR-14: create, rename, deactivate, reactivate,
 * reorder, and delete only if never used.
 *
 * - The name is unique **inside its category**, ignoring case and accents (`categoryNameKey`).
 * - A subcategory never changes category, and an expense's subcategory is always of that
 *   expense's category.
 * - Fornecedores de materiais categories have none (A-23).
 * - They only detail a category's total (RN-17); the RN-08 total never changes.
 */

/** RN-12 (version 1.1): the initial subcategories, seeded by a migration. */
export const INITIAL_EXPENSE_SUBCATEGORIES: readonly { category: string; name: string }[] = [
  { category: "Despesas gerais (loja)", name: "Limpeza" },
];

/** FR-21: the line of a category's expenses that have no subcategory (RN-17). */
export const WITHOUT_SUBCATEGORY_LABEL = "Sem subcategoria";

export const EXPENSE_SUBCATEGORY_TEXTS = {
  notFound: "Subcategoria de despesa não encontrada.",
  duplicate: "Já existe uma subcategoria com esse nome nesta categoria.",
  inUse:
    "Esta subcategoria já tem lançamentos e não pode ser excluída. Desative-a para que não apareça mais no lançamento de despesas.",
  categoryNotFound: "Categoria de despesa não encontrada.",
  onlyGeneral: "Só as categorias do grupo Geral têm subcategorias.",
  categoryHasSubcategories:
    "Esta categoria tem subcategorias e não pode passar para o grupo Fornecedores de materiais.",
  notOfCategory: "Escolha uma subcategoria ativa da categoria escolhida.",
  reservedName: `"${WITHOUT_SUBCATEGORY_LABEL}" é o nome da linha das despesas sem subcategoria. Escolha outro nome.`,
} as const;

/**
 * FR-38: another subcategory of the **same category** with the same name (by
 * `categoryNameKey`). `exceptId` is the subcategory being renamed.
 */
export function findSubcategoryWithSameName<
  T extends { id: number; expenseCategoryId: number; name: string },
>(
  subcategories: readonly T[],
  expenseCategoryId: number,
  name: string,
  exceptId?: number,
): T | undefined {
  const key = categoryNameKey(name);
  return subcategories.find(
    (subcategory) =>
      subcategory.id !== exceptId &&
      subcategory.expenseCategoryId === expenseCategoryId &&
      categoryNameKey(subcategory.name) === key,
  );
}

/**
 * FR-21: a subcategory name. "Sem subcategoria" (in any case or accent) is refused: it is the
 * report's line for the expenses without one, and two lines with that name could not be told
 * apart.
 */
const subcategoryNameSchema = categoryNameSchema.refine(
  (name) => categoryNameKey(name) !== categoryNameKey(WITHOUT_SUBCATEGORY_LABEL),
  EXPENSE_SUBCATEGORY_TEXTS.reservedName,
);

export const expenseSubcategorySchema = z.object({
  id: z.number().int().positive(),
  /** The Geral category it belongs to; never changes (RN-17). */
  expenseCategoryId: z.number().int().positive(),
  name: z.string(),
  /** Display order, 1-based, across all subcategories; shown per category. */
  order: z.number().int(),
  active: z.boolean(),
});
export type ExpenseSubcategory = z.infer<typeof expenseSubcategorySchema>;

/** Response of GET /api/expense-subcategories, in display order. */
export const expenseSubcategoryListResponseSchema = z.object({
  subcategories: z.array(expenseSubcategorySchema),
});
export type ExpenseSubcategoryListResponse = z.infer<typeof expenseSubcategoryListResponseSchema>;

/** Body of POST /api/expense-subcategories. */
export const createExpenseSubcategoryInputSchema = z.object(
  {
    expenseCategoryId: z
      .number({ message: "Escolha a categoria." })
      .int("Escolha a categoria.")
      .positive("Escolha a categoria."),
    name: subcategoryNameSchema,
  },
  INVALID_BODY,
);
export type CreateExpenseSubcategoryInput = z.infer<typeof createExpenseSubcategoryInputSchema>;

/**
 * Body of PATCH /api/expense-subcategories/:id: rename and/or (de)activate. There is no
 * category field: a subcategory never changes category (RN-17), so `.strict()` refuses one.
 */
export const updateExpenseSubcategoryInputSchema = z
  .object({ name: subcategoryNameSchema.optional(), active: activeSchema.optional() }, INVALID_BODY)
  .strict("Uma subcategoria não muda de categoria.")
  .refine(somethingToChange.check, somethingToChange.message);
export type UpdateExpenseSubcategoryInput = z.infer<typeof updateExpenseSubcategoryInputSchema>;
