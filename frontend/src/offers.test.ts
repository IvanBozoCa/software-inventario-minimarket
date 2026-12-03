import { describe, expect, it } from "vitest";
import { computeOffers } from "./offers";
import type { OfferRule } from "./offers";

type OfferCase = {
  name: string;
  rules: OfferRule[];
  lines: { product_id: string; unit_price: number; quantity: string; whole: boolean }[];
  expected: { promotion_id: string; amount_clp: number }[];
};

// Se lee con import.meta.glob para que la compilación no dependa de la carpeta del backend.
const files = import.meta.glob<OfferCase[]>("../../backend/tests/data/offer_cases.json", {
  eager: true,
  import: "default",
});
const cases = Object.values(files)[0] ?? [];

// Mismos ejemplos que backend/tests/test_promotions_service.py: la caja y el
// servidor tienen que llegar al mismo total.
describe("ofertas en la caja", () => {
  it("encuentra los casos compartidos con el servidor", () => {
    expect(cases.length).toBeGreaterThan(5);
  });
  for (const testCase of cases) {
    it(testCase.name, () => {
      const lines = testCase.lines.map((line) => ({
        product_id: line.product_id,
        unit_price: line.unit_price,
        milli: Math.round(Number(line.quantity) * 1000),
        whole: line.whole,
      }));
      const applied = computeOffers(lines, testCase.rules);
      expect(applied.map(({ promotion_id, amount_clp }) => ({ promotion_id, amount_clp }))).toEqual(testCase.expected);
    });
  }
});
