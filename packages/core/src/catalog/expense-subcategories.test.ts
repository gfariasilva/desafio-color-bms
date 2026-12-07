import { describe, expect, it } from "vitest";
import {
  createExpenseSubcategoryInputSchema,
  EXPENSE_SUBCATEGORY_TEXTS,
  findSubcategoryWithSameName,
  updateExpenseSubcategoryInputSchema,
} from "./expense-subcategories";

const list = [
  { id: 1, expenseCategoryId: 4, name: "Limpeza" },
  { id: 2, expenseCategoryId: 4, name: "Manutenção" },
  { id: 3, expenseCategoryId: 6, name: "Gasolina" },
];

describe("expense subcategories (FR-38, RN-17)", () => {
  it("FR-38: a name is unique inside its category, ignoring case and accents", () => {
    expect(findSubcategoryWithSameName(list, 4, "limpeza")?.id).toBe(1);
    expect(findSubcategoryWithSameName(list, 4, "  MANUTENCAO ")?.id).toBe(2);
  });

  it("FR-38: the same name is accepted in another category", () => {
    expect(findSubcategoryWithSameName(list, 6, "Limpeza")).toBeUndefined();
  });

  it("FR-38: a rename may keep its own name in another case", () => {
    expect(findSubcategoryWithSameName(list, 4, "LIMPEZA", 1)).toBeUndefined();
    expect(findSubcategoryWithSameName(list, 4, "Limpeza", 2)?.id).toBe(1);
  });

  it("FR-38: creating needs a category and a name (normalized)", () => {
    expect(
      createExpenseSubcategoryInputSchema.parse({ expenseCategoryId: 4, name: "  Limpeza  " }),
    ).toEqual({ expenseCategoryId: 4, name: "Limpeza" });
    const missing = createExpenseSubcategoryInputSchema.safeParse({ name: "Limpeza" });
    expect(missing.success).toBe(false);
    expect(missing.error?.issues[0]?.message).toBe("Escolha a categoria.");
  });

  it("RN-17: an update cannot move a subcategory to another category", () => {
    const parsed = updateExpenseSubcategoryInputSchema.safeParse({ expenseCategoryId: 6 });
    expect(parsed.success).toBe(false);
    expect(parsed.error?.issues[0]?.message).toBe("Uma subcategoria não muda de categoria.");
    expect(updateExpenseSubcategoryInputSchema.parse({ active: false })).toEqual({
      active: false,
    });
  });

  it('FR-21: "Sem subcategoria" is reserved for the report line, in any case or accent', () => {
    for (const name of ["Sem subcategoria", "  SEM SUBCATEGÓRIA "]) {
      const created = createExpenseSubcategoryInputSchema.safeParse({ expenseCategoryId: 4, name });
      expect(created.error?.issues[0]?.message).toBe(EXPENSE_SUBCATEGORY_TEXTS.reservedName);
      const renamed = updateExpenseSubcategoryInputSchema.safeParse({ name });
      expect(renamed.error?.issues[0]?.message).toBe(EXPENSE_SUBCATEGORY_TEXTS.reservedName);
    }
    expect(
      createExpenseSubcategoryInputSchema.parse({ expenseCategoryId: 4, name: "Sem nota" }).name,
    ).toBe("Sem nota");
  });
});
