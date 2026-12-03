/**
 * Ofertas en la caja: el mismo cálculo que hace el servidor al cobrar
 * (backend/app/services/promotions.py). Si se cambia aquí, hay que cambiarlo
 * allá; ambos se prueban con backend/tests/data/offer_cases.json.
 *
 * - Una unidad recibe como máximo una oferta (no se suman).
 * - Se aplica primero la que más descuenta, luego la siguiente con lo que queda.
 * - Los packs ("N por $X", "lleva N paga M") solo cuentan productos por unidad,
 *   ordenados de la unidad más cara a la más barata.
 * - Los productos sin precio en SIM no entran en ofertas.
 */
import type { PromotionKind } from "./api";

export type OfferRule = {
  id: string;
  name: string;
  kind: PromotionKind;
  product_ids: string[];
  percent?: string | number | null;
  price_clp?: number | null;
  take_quantity?: number | null;
  pay_quantity?: number | null;
};

export type OfferLine = {
  product_id: string;
  unit_price: number;
  // Cantidad en milésimas (1 unidad = 1000; 0,25 kg = 250).
  milli: number;
  whole: boolean;
};

export type AppliedOffer = { promotion_id: string; name: string; amount_clp: number; product_ids: string[] };

/** Pesos de una cantidad en milésimas por un precio, redondeando la mitad hacia arriba. */
function money(milli: number, price: number): number {
  return Math.floor((milli * price + 500) / 1000);
}

function evaluate(rule: OfferRule, pool: Map<string, OfferLine>): { amount: number; used: Map<string, number> } {
  const ids = new Set(rule.product_ids);
  const eligible = [...pool.values()].filter((item) => ids.has(item.product_id) && item.milli > 0);
  const used = new Map<string, number>();
  let amount = 0;

  if (rule.kind === "PERCENT" && rule.percent !== null && rule.percent !== undefined) {
    const base = eligible.reduce((sum, item) => sum + money(item.milli, item.unit_price), 0);
    const hundredths = Math.round(Number(rule.percent) * 100);
    amount = Math.floor((base * hundredths + 5000) / 10000);
    for (const item of eligible) used.set(item.product_id, item.milli);
  } else if (rule.kind === "PRICE" && rule.price_clp) {
    for (const item of eligible) {
      if (item.unit_price <= rule.price_clp) continue;
      amount += money(item.milli, item.unit_price) - money(item.milli, rule.price_clp);
      used.set(item.product_id, item.milli);
    }
  } else if ((rule.kind === "BUNDLE_PRICE" || rule.kind === "TAKE_PAY") && rule.take_quantity) {
    const size = rule.take_quantity;
    const units: [number, string][] = [];
    for (const item of eligible) {
      if (!item.whole) continue;
      for (let i = 0; i < Math.floor(item.milli / 1000); i += 1) units.push([item.unit_price, item.product_id]);
    }
    units.sort((a, b) => b[0] - a[0] || (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0));
    for (let start = 0; start + size <= units.length; start += size) {
      const group = units.slice(start, start + size);
      const regular = group.reduce((sum, [price]) => sum + price, 0);
      let saving: number;
      if (rule.kind === "BUNDLE_PRICE") {
        saving = regular - (rule.price_clp ?? regular);
      } else {
        const free = size - (rule.pay_quantity ?? size);
        saving = free > 0 ? group.slice(size - free).reduce((sum, [price]) => sum + price, 0) : 0;
      }
      if (saving <= 0) continue;
      amount += saving;
      for (const [, pid] of group) used.set(pid, (used.get(pid) ?? 0) + 1000);
    }
  }
  return { amount: Math.max(amount, 0), used };
}

export function computeOffers(lines: OfferLine[], rules: OfferRule[]): AppliedOffer[] {
  const pool = new Map<string, OfferLine>();
  for (const line of lines) {
    const current = pool.get(line.product_id);
    if (current) current.milli += line.milli;
    else pool.set(line.product_id, { ...line });
  }
  const applied: AppliedOffer[] = [];
  const pending = [...rules];
  while (pending.length > 0) {
    let best: { amount: number; index: number; used: Map<string, number> } | null = null;
    pending.forEach((rule, index) => {
      const result = evaluate(rule, pool);
      if (result.amount > 0 && (best === null || result.amount > best.amount)) best = { ...result, index };
    });
    if (best === null) break;
    const { amount, index, used } = best as { amount: number; index: number; used: Map<string, number> };
    const [rule] = pending.splice(index, 1);
    for (const [pid, milli] of used) pool.get(pid)!.milli -= milli;
    applied.push({ promotion_id: rule.id, name: rule.name, amount_clp: amount, product_ids: [...used.keys()].sort() });
  }
  return applied;
}

export const KIND_LABEL: Record<PromotionKind, string> = {
  PERCENT: "Descuento %",
  PRICE: "Precio oferta",
  BUNDLE_PRICE: "N por $X",
  TAKE_PAY: "Lleva N, paga M",
};

/** Texto corto de la oferta: "20 % dcto.", "$2.990 c/u", "2 por $3.000", "3x2". */
export function offerSummary(
  rule: Pick<OfferRule, "kind" | "percent" | "price_clp" | "take_quantity" | "pay_quantity">,
  formatClp: (value: number) => string): string {
  switch (rule.kind) {
    case "PERCENT":
      return `${Number(rule.percent).toLocaleString("es-CL", { maximumFractionDigits: 2 })} % dcto.`;
    case "PRICE":
      return `${formatClp(rule.price_clp ?? 0)} c/u`;
    case "BUNDLE_PRICE":
      return `${rule.take_quantity} por ${formatClp(rule.price_clp ?? 0)}`;
    case "TAKE_PAY":
      return `${rule.take_quantity}x${rule.pay_quantity}`;
  }
}
