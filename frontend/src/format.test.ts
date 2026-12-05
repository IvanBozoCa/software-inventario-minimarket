import { describe, expect, it } from "vitest";
import { CameraUnavailableError } from "./scanner";
import { formatTime, parseInstant, productTitle, todayIso } from "./format";

describe("fechas de la API (UX-106)", () => {
  it("lee como UTC una fecha sin zona, igual que una con zona", () => {
    expect(parseInstant("2026-11-28T00:13:53.989407").toISOString()).toBe("2026-11-28T00:13:53.989Z");
    expect(parseInstant("2026-11-28T00:13:53+00:00").toISOString()).toBe("2026-11-28T00:13:53.000Z");
  });

  it("muestra la hora de una venta en hora de Chile, en formato 24 horas", () => {
    // 00:13 UTC del 28 de noviembre = 21:13 del 27 en Chile (verano, UTC−3).
    expect(formatTime("2026-11-28T00:13:53")).toBe("21:13");
    expect(formatTime("2026-11-28T00:13:53+00:00")).toBe("21:13");
  });
});

describe("cámara no disponible (UX-101)", () => {
  it("separa el motivo de la sugerencia de usar una foto", () => {
    const error = new CameraUnavailableError("No se encontró una cámara en este equipo.");
    expect(error.reason).toBe("No se encontró una cámara en este equipo.");
    expect(error.message).toBe("No se encontró una cámara en este equipo. Usa una foto.");
  });
});

describe("hoy en hora de Chile (UX-107)", () => {
  it("usa el día de Chile aunque el equipo esté en UTC", () => {
    // 00:13 UTC del 28 = 21:13 del 27 en Chile.
    expect(todayIso(new Date("2026-11-28T00:13:00Z"))).toBe("2026-11-27");
    expect(todayIso(new Date("2026-11-28T12:00:00Z"))).toBe("2026-11-28");
  });
});

describe("nombre del producto (UX-113)", () => {
  it("no repite la marca ni el contenido que ya están en el nombre", () => {
    expect(
      productTitle({ name: "Coca-Cola Original 1,5 L", brand: "Coca-Cola", variant: null, content_amount: "1.5", content_unit: "L" }),
    ).toBe("Coca-Cola Original 1,5 L");
  });
  it("agrega la marca cuando el nombre no la trae", () => {
    expect(productTitle({ name: "Leche entera", brand: "Colún", variant: null, content_amount: null, content_unit: null })).toBe(
      "Leche entera · Colún",
    );
  });
});
