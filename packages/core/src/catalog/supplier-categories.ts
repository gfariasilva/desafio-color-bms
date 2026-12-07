import { z } from "zod";
import {
  activeSchema,
  categoryNameKey,
  categoryNameSchema,
  INVALID_BODY,
  saleCategorySchema,
  somethingToChange,
} from "./categories";

/**
 * FR-39 / RN-18: supplier categories ("categorias de fornecedores", spec §3): what a supplier
 * sells (e.g. Toners, Papelaria). They follow the list rules of FR-14: create, rename,
 * deactivate, reactivate, reorder, and delete only if no supplier uses one. Names are unique
 * in the list, ignoring case and accents (`categoryNameKey`).
 *
 * - Only suppliers (expense categories of the Fornecedores de materiais group) have one: at
 *   most one, optional. Moving a supplier to Geral clears it.
 * - Reports group the suppliers by their **current** supplier category, so changing it
 *   regroups the supplier's whole history; the totals never change (RN-08).
 * - No link to the sale tabs (Q-11, A-08). None is seeded (RN-12 1.1, Q-12).
 */

/** FR-21: the block of the suppliers without a supplier category (RN-18). */
export const WITHOUT_SUPPLIER_CATEGORY_LABEL = "Sem categoria";

/** FR-39 messages beyond the FR-14 ones (`CATEGORY_TEXTS.supplier_category`). */
export const SUPPLIER_CATEGORY_TEXTS = {
  onlySuppliers:
    "Só os fornecedores (grupo Fornecedores de materiais) têm categoria de fornecedor.",
  notActive: "Escolha uma categoria de fornecedor ativa.",
  reservedName: `"${WITHOUT_SUPPLIER_CATEGORY_LABEL}" é o nome do grupo dos fornecedores sem categoria. Escolha outro nome.`,
} as const;

/**
 * FR-21: a supplier category name. "Sem categoria" (in any case or accent) is refused: it is
 * the report's block for the suppliers without one, and two blocks with that name could not be
 * told apart.
 */
const supplierCategoryNameSchema = categoryNameSchema.refine(
  (name) => categoryNameKey(name) !== categoryNameKey(WITHOUT_SUPPLIER_CATEGORY_LABEL),
  SUPPLIER_CATEGORY_TEXTS.reservedName,
);

/** Same fields as a sale tab: id, name, display order (1-based) and active. */
export const supplierCategorySchema = saleCategorySchema;
export type SupplierCategory = z.infer<typeof supplierCategorySchema>;

/** Response of GET /api/supplier-categories, in display order. */
export const supplierCategoryListResponseSchema = z.object({
  categories: z.array(supplierCategorySchema),
});
export type SupplierCategoryListResponse = z.infer<typeof supplierCategoryListResponseSchema>;

/** Body of POST /api/supplier-categories. */
export const createSupplierCategoryInputSchema = z.object(
  { name: supplierCategoryNameSchema },
  INVALID_BODY,
);
export type CreateSupplierCategoryInput = z.infer<typeof createSupplierCategoryInputSchema>;

/** Body of PATCH /api/supplier-categories/:id: rename and/or (de)activate. */
export const updateSupplierCategoryInputSchema = z
  .object(
    { name: supplierCategoryNameSchema.optional(), active: activeSchema.optional() },
    INVALID_BODY,
  )
  .refine(somethingToChange.check, somethingToChange.message);
export type UpdateSupplierCategoryInput = z.infer<typeof updateSupplierCategoryInputSchema>;
