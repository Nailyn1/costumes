import { describe, expect, it } from "vitest";
import {
  costumeFormSchema,
  costumeToFormValues,
  emptyCostumeFormValues,
  formValuesToRequest,
} from "./costumeForm";
import { formatCostumeTraits, formatHeightRange, formatParts } from "./costumeTraits";

const valid = () => ({ ...emptyCostumeFormValues("Кавказский") });

describe("costume form", () => {
  it("starts with the default parts and nothing else", () => {
    expect(emptyCostumeFormValues("Эльза")).toEqual({
      name: "Эльза",
      categoryId: null,
      gender: null,
      heightFrom: "",
      heightTo: "",
      sizeLabel: "",
      parts: [{ name: "Головной убор", qty: 1 }],
    });
  });

  it("accepts a costume that has only a name", () => {
    expect(costumeFormSchema.safeParse(valid()).success).toBe(true);
  });

  it("rejects a short name, a height outside 50–200 and from > to", () => {
    const messages = (values: object) =>
      costumeFormSchema.safeParse(values).error?.issues.map((issue) => issue.message) ?? [];

    expect(messages({ ...valid(), name: "а" })).toContain("Слишком короткое название костюма");
    expect(messages({ ...valid(), heightFrom: 30 })).toContain("Рост от 50 до 200 см");
    expect(messages({ ...valid(), heightFrom: 120, heightTo: 104 })).toContain("«До» не может быть меньше «от»");
    expect(messages({ ...valid(), heightFrom: 104, heightTo: 104 })).toEqual([]);
  });

  it("rejects duplicate parts regardless of case", () => {
    const parts = [
      { name: "Накидка", qty: 1 },
      { name: "накидка", qty: 2 },
    ];
    const issues = costumeFormSchema.safeParse({ ...valid(), parts }).error?.issues ?? [];
    expect(issues.map((issue) => issue.message)).toContain("Часть «накидка» указана дважды");
  });

  it("builds a request that clears empty fields with null and trims text", () => {
    expect(
      formValuesToRequest({
        name: " Кавказский ",
        categoryId: "11",
        gender: "girl",
        heightFrom: 104,
        heightTo: "",
        sizeLabel: " Р32 ",
        parts: [{ name: " Накидка ", qty: 2 }],
      }),
    ).toEqual({
      name: "Кавказский",
      categoryId: 11,
      gender: "girl",
      heightFrom: 104,
      heightTo: null,
      sizeLabel: "Р32",
      parts: [{ name: "Накидка", qty: 2 }],
    });
    expect(formValuesToRequest(valid())).toMatchObject({
      categoryId: null,
      gender: null,
      heightFrom: null,
      sizeLabel: null,
    });
  });

  it("restores form values from a costume", () => {
    expect(
      costumeToFormValues({
        costumeId: 1,
        name: "Эльза",
        category: { id: 11, name: "Кавказские", parentId: 1, parentName: "Национальные" },
        gender: "girl",
        heightFrom: 104,
        heightTo: 116,
        sizeLabel: "Р32",
        parts: [{ name: "Корона", qty: 1 }],
      }),
    ).toEqual({
      name: "Эльза",
      categoryId: "11",
      gender: "girl",
      heightFrom: 104,
      heightTo: 116,
      sizeLabel: "Р32",
      parts: [{ name: "Корона", qty: 1 }],
    });
  });
});

describe("costume traits", () => {
  it("formats the height range", () => {
    expect(formatHeightRange(104, 116)).toBe("104–116 см");
    expect(formatHeightRange(104, null)).toBe("104 см");
    expect(formatHeightRange(null, null)).toBe("");
  });

  it("shows only the filled traits", () => {
    expect(
      formatCostumeTraits({
        category: { id: 11, name: "Кавказские", parentId: 1, parentName: "Национальные" },
        gender: "girl",
        heightFrom: 104,
        heightTo: 116,
        sizeLabel: "Р32",
      }),
    ).toBe("Кавказские · Д · 104–116 см · Р32");
    expect(formatCostumeTraits({})).toBe("");
  });

  it("lists parts with quantities", () => {
    expect(formatParts([{ name: "Фартук", qty: 1 }, { name: "Пояс", qty: 2 }])).toBe("Фартук · Пояс ×2");
    expect(formatParts(undefined)).toBe("");
  });
});
