import { describe, expect, it } from "vitest";
import { CATEGORY_KINDS, CATEGORY_TEXTS, findCategoryWithSameName } from "./categories";
import {
  createSupplierCategoryInputSchema,
  SUPPLIER_CATEGORY_TEXTS,
  updateSupplierCategoryInputSchema,
  WITHOUT_SUPPLIER_CATEGORY_LABEL,
} from "./supplier-categories";
import { updateExpenseCategoryInputSchema } from "./categories";

describe("supplier categories (FR-39, RN-18)", () => {
  it("FR-39: a third list of the FR-14 categories, with its own pt-BR texts", () => {
    expect(CATEGORY_KINDS).toContain("supplier_category");
    expect(CATEGORY_TEXTS.supplier_category.duplicate).toBe(
      "Já existe uma categoria de fornecedor com esse nome.",
    );
  });

  it("FR-14 / FR-39: a name is unique in the list, ignoring case and accents", () => {
    const list = [
      { id: 1, name: "Toners" },
      { id: 2, name: "Papelaria" },
    ];
    expect(findCategoryWithSameName(list, "  TONERS ")?.id).toBe(1);
    expect(findCategoryWithSameName(list, "papelária")?.id).toBe(2);
    expect(findCategoryWithSameName(list, "Toners", 1)).toBeUndefined();
  });

  it("FR-39: creating needs a name (normalized); an update renames and/or (de)activates", () => {
    expect(createSupplierCategoryInputSchema.parse({ name: "  Toners  " })).toEqual({
      name: "Toners",
    });
    expect(createSupplierCategoryInputSchema.safeParse({}).success).toBe(false);
    expect(updateSupplierCategoryInputSchema.parse({ active: false })).toEqual({ active: false });
    const empty = updateSupplierCategoryInputSchema.safeParse({});
    expect(empty.error?.issues[0]?.message).toBe("Nada para alterar.");
  });

  it('RN-18: "Sem categoria" is reserved for the report line, in any case or accent', () => {
    expect(WITHOUT_SUPPLIER_CATEGORY_LABEL).toBe("Sem categoria");
    for (const name of ["Sem categoria", "  SEM CATEGÓRIA "]) {
      const created = createSupplierCategoryInputSchema.safeParse({ name });
      expect(created.error?.issues[0]?.message).toBe(SUPPLIER_CATEGORY_TEXTS.reservedName);
      const renamed = updateSupplierCategoryInputSchema.safeParse({ name });
      expect(renamed.error?.issues[0]?.message).toBe(SUPPLIER_CATEGORY_TEXTS.reservedName);
    }
    expect(createSupplierCategoryInputSchema.parse({ name: "Sem nota" }).name).toBe("Sem nota");
  });

  it("FR-39: an expense category's update may set or clear its supplier category", () => {
    expect(updateExpenseCategoryInputSchema.parse({ supplierCategoryId: 3 })).toEqual({
      supplierCategoryId: 3,
    });
    expect(updateExpenseCategoryInputSchema.parse({ supplierCategoryId: null })).toEqual({
      supplierCategoryId: null,
    });
    const invalid = updateExpenseCategoryInputSchema.safeParse({ supplierCategoryId: 0 });
    expect(invalid.error?.issues[0]?.message).toBe("Categoria de fornecedor inválida.");
  });
});
