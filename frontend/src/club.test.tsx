// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App";

const jsonResponse = (body: unknown, status = 200) =>
  Promise.resolve(new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }));

function mockApi(handlers: Record<string, (init?: RequestInit, url?: URL) => Promise<Response>>) {
  const calls: { key: string; init?: RequestInit; url: URL }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(typeof input === "string" ? input : input.toString());
      const key = `${init?.method ?? "GET"} ${url.pathname}`;
      calls.push({ key, init, url });
      const handler = handlers[key];
      return handler ? handler(init, url) : jsonResponse({ detail: `Sin respuesta simulada para ${key}` }, 500);
    }),
  );
  return calls;
}

const SELLER = {
  required: false,
  authenticated: true,
  expires_at: null,
  mode: "none",
  role: "SELLER",
  name: "Papá",
  email: "papa@gmail.com",
  can_edit_prices: false,
};

const FANTA = {
  id: "11111111-1111-4111-8111-111111111111",
  label: "Fanta 3 L",
  name: "Fanta",
  brand: null,
  variant: null,
  barcode: "7801234567890",
  category_name: "Bebidas",
  sale_price_clp: 3000,
  sale_mode: "UNIT",
  stock_unit: "UNIT",
  track_stock: true,
  quantity: "10",
};

const MEMBERS_ONLY = {
  id: "p1",
  name: "Socios: 10% en Fanta",
  kind: "PERCENT",
  percent: "10.00",
  price_clp: null,
  take_quantity: null,
  pay_quantity: null,
  members_only: true,
  product_ids: [FANTA.id],
};

describe("Socio del club en la caja", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.localStorage.setItem("sim-pos-camera", "false");
    window.location.hash = "#/caja";
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("inscribe un socio nuevo por celular y aplica la oferta solo para socios", async () => {
    const calls = mockApi({
      "GET /auth/status": () => jsonResponse(SELLER),
      "GET /pos/catalog": () => jsonResponse([FANTA]),
      "GET /pos/promotions": () => jsonResponse([MEMBERS_ONLY]),
      "GET /pos/customers": () => jsonResponse(null),
      "POST /pos/customers": () =>
        jsonResponse({ id: "c1", name: "Juanita", phone: "+56912345678", active: true }, 201),
      "POST /pos/sales": (init) => {
        const body = JSON.parse(String(init?.body));
        return jsonResponse(
          {
            id: "s1",
            status: "COMPLETED",
            subtotal_clp: 6000,
            discount_clp: 600,
            total_clp: body.expected_total_clp,
            payment_method: "CASH",
            cash_received_clp: null,
            change_clp: null,
            seller_id: null,
            seller_name: "Papá",
            customer_id: "c1",
            customer_name: "Juanita",
            completed_at: "2026-12-03T15:00:00Z",
            voided_at: null,
            void_reason: null,
            voided_by_name: null,
            lines: [],
            discounts: [],
            warnings: [],
          },
          201,
        );
      },
    });
    render(<App />);
    const search = await screen.findByLabelText("Buscar producto");
    await waitFor(() => expect(calls.some((call) => call.key === "GET /pos/promotions")).toBe(true));
    fireEvent.change(search, { target: { value: "7801234567890" } });
    fireEvent.keyDown(search, { key: "Enter" });
    fireEvent.click(await screen.findByRole("button", { name: "Una más de Fanta 3 L" }));

    expect(await screen.findByText("Si es socio del club ahorra $600 más.")).toBeInTheDocument();
    expect(document.querySelector(".pos-total")).toHaveTextContent("$6.000");

    fireEvent.click(screen.getByRole("button", { name: "+ Socio del club" }));
    fireEvent.change(screen.getByLabelText("Celular del socio"), { target: { value: "9 1234 5678" } });
    fireEvent.click(screen.getByRole("button", { name: "Buscar socio" }));
    fireEvent.change(await screen.findByLabelText("Nombre"), { target: { value: "Juanita" } });
    fireEvent.click(screen.getByLabelText("Acepta que le avisemos ofertas a este celular"));
    fireEvent.click(screen.getByRole("button", { name: "Inscribir socio" }));

    expect(await screen.findByText("Juanita")).toBeInTheDocument();
    expect(document.querySelector(".pos-total")).toHaveTextContent("$5.400");
    const enroll = calls.find((call) => call.key === "POST /pos/customers")!;
    expect(JSON.parse(String(enroll.init?.body))).toEqual({ phone: "9 1234 5678", name: "Juanita", marketing_consent: true });

    fireEvent.click(screen.getByRole("button", { name: "Cobrar" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirmar venta" }));
    expect(await screen.findByText("Socio: Juanita")).toBeInTheDocument();
    const saleCall = calls.find((call) => call.key === "POST /pos/sales")!;
    const body = JSON.parse(String(saleCall.init?.body));
    expect(body.customer_id).toBe("c1");
    expect(body.expected_total_clp).toBe(5400);
  });
});
