import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import { api } from "../api";
import type { CatalogItem, Promotion, PromotionInput, PromotionKind, PromotionStatus } from "../api";
import { Alert } from "../components/Alert";
import { foldText, formatClp, formatDate, parseLocaleNumber, todayIso } from "../format";
import { KIND_LABEL, offerSummary } from "../offers";
import { useAutoClear } from "../useAutoClear";
import "./offers.css";

type Draft = {
  id: string | null;
  name: string;
  kind: PromotionKind;
  percent: string;
  price: string;
  take: string;
  pay: string;
  startsOn: string;
  endsOn: string;
  active: boolean;
  membersOnly: boolean;
  products: { id: string; name: string; sale_price_clp: number | null; weight: boolean }[];
};

const STATUS_LABEL: Record<PromotionStatus, string> = {
  ACTIVE: "Vigente",
  SCHEDULED: "Programada",
  PAUSED: "Pausada",
  ENDED: "Terminada",
};

const STATUS_CHIP: Record<PromotionStatus, string> = {
  ACTIVE: "ok",
  SCHEDULED: "info",
  PAUSED: "warn",
  ENDED: "",
};

const KIND_HELP: Record<PromotionKind, string> = {
  PERCENT: "Ej.: 20 % en todas las galletas.",
  PRICE: "Ej.: Coca-Cola 3 L a $2.990 (vale por unidad o por kilo).",
  BUNDLE_PRICE: "Ej.: 2 néctares por $3.000. Se pueden mezclar los productos elegidos.",
  TAKE_PAY: "Ej.: 2x1 o 3x2. La unidad más barata de cada grupo sale gratis.",
};

function emptyDraft(): Draft {
  return {
    id: null,
    name: "",
    kind: "PERCENT",
    percent: "",
    price: "",
    take: "2",
    pay: "1",
    startsOn: todayIso(),
    endsOn: "",
    active: true,
    membersOnly: false,
    products: [],
  };
}

function toDraft(promotion: Promotion, catalog: CatalogItem[]): Draft {
  const byId = new Map(catalog.map((item) => [item.id, item]));
  return {
    id: promotion.id,
    name: promotion.name,
    kind: promotion.kind,
    percent: promotion.percent ? String(Number(promotion.percent)).replace(".", ",") : "",
    price: promotion.price_clp ? String(promotion.price_clp) : "",
    take: promotion.take_quantity ? String(promotion.take_quantity) : "2",
    pay: promotion.pay_quantity ? String(promotion.pay_quantity) : "1",
    startsOn: promotion.starts_on,
    endsOn: promotion.ends_on ?? "",
    active: promotion.active,
    membersOnly: promotion.members_only,
    products: promotion.products.map((product) => {
      const item = byId.get(product.id);
      return {
        ...product,
        weight: item ? item.sale_mode === "WEIGHT" || item.stock_unit !== "UNIT" : false,
      };
    }),
  };
}

function wholeNumber(text: string): number | null {
  const digits = text.replace(/\D/g, "");
  return digits ? Number(digits) : null;
}

type OfferField = "name" | "value" | "startsOn" | "endsOn" | "products";
/** Error de validación junto al campo que lo causa (UX-122). */
type FormProblem = { field?: OfferField; message: string };

function problem(field: OfferField, message: string): FormProblem {
  return { field, message };
}

function isProblem(value: PromotionInput | FormProblem): value is FormProblem {
  return "message" in value;
}

/** Arma lo que se envía al servidor o devuelve el error para mostrar. */
function toInput(draft: Draft): PromotionInput | FormProblem {
  if (!draft.name.trim()) return problem("name", "Escribe un nombre para la oferta (ej.: 2x1 en jabones).");
  if (draft.products.length === 0) return problem("products", "Elige al menos un producto.");
  if (!draft.startsOn) return problem("startsOn", "Elige desde qué día vale la oferta.");
  if (draft.endsOn && draft.endsOn < draft.startsOn) return problem("endsOn", "La fecha de término no puede ser anterior a la de inicio.");
  const base: PromotionInput = {
    name: draft.name.trim(),
    kind: draft.kind,
    percent: null,
    price_clp: null,
    take_quantity: null,
    pay_quantity: null,
    starts_on: draft.startsOn,
    ends_on: draft.endsOn || null,
    active: draft.active,
    members_only: draft.membersOnly,
    product_ids: draft.products.map((product) => product.id),
  };
  if (draft.kind === "PERCENT") {
    const parsed = parseLocaleNumber(draft.percent);
    const value = parsed ? Number(parsed) : NaN;
    if (!(value > 0 && value < 100)) return problem("value", "El descuento debe ser un porcentaje entre 1 y 99 (ej.: 20).");
    return { ...base, percent: String(Math.round(value * 100) / 100) };
  }
  const price = wholeNumber(draft.price);
  if (draft.kind === "PRICE") {
    if (!price) return problem("value", "Escribe el precio oferta.");
    return { ...base, price_clp: price };
  }
  const take = wholeNumber(draft.take);
  if (!take || take < 2) return problem("value", "La oferta debe ser de al menos 2 unidades.");
  if (draft.kind === "BUNDLE_PRICE") {
    if (!price) return problem("value", "Escribe el precio del pack.");
    return { ...base, take_quantity: take, price_clp: price };
  }
  const pay = wholeNumber(draft.pay);
  if (!pay || pay >= take) return problem("value", "Debe pagar menos unidades de las que lleva (ej.: lleva 2, paga 1).");
  return { ...base, take_quantity: take, pay_quantity: pay };
}

/** Avisos que no impiden guardar, pero conviene revisar. */
function draftWarnings(draft: Draft): string[] {
  const warnings: string[] = [];
  const price = wholeNumber(draft.price);
  if (draft.kind === "PRICE" && price) {
    const higher = draft.products.filter((product) => product.sale_price_clp !== null && product.sale_price_clp <= price);
    if (higher.length > 0) {
      warnings.push(
        `El precio oferta no es menor que el precio normal de: ${higher.map((product) => product.name).join(", ")}. A esos no se les descontará nada.`,
      );
    }
  }
  if ((draft.kind === "BUNDLE_PRICE" || draft.kind === "TAKE_PAY") && draft.products.some((product) => product.weight)) {
    warnings.push("Los productos por kilo no entran en ofertas por unidades (packs o NxM).");
  }
  const take = wholeNumber(draft.take);
  if (draft.kind === "BUNDLE_PRICE" && price && take) {
    const cheapest = Math.min(...draft.products.map((product) => product.sale_price_clp ?? Infinity));
    if (Number.isFinite(cheapest) && cheapest * take <= price) {
      warnings.push(`Llevar ${take} del más barato cuesta ${formatClp(cheapest * take)} sin oferta: el pack no le ahorra nada a ese producto.`);
    }
  }
  if (draft.products.some((product) => product.sale_price_clp === null)) {
    warnings.push("Hay productos sin precio en SIM: la oferta no se les aplica hasta que tengan precio.");
  }
  return warnings;
}

function dateRange(promotion: Promotion): string {
  const start = formatDate(promotion.starts_on);
  return promotion.ends_on ? `Del ${start} al ${formatDate(promotion.ends_on)}` : `Desde el ${start}, sin fecha de término`;
}

export default function OffersPage() {
  const [promotions, setPromotions] = useState<Promotion[]>([]);
  const [catalog, setCatalog] = useState<CatalogItem[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  const [formError, setFormError] = useState<FormProblem | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [showEnded, setShowEnded] = useState(false);
  const clearNotice = useCallback(() => setNotice(""), []);
  useAutoClear(notice, clearNotice);

  const reload = useCallback(async () => {
    try {
      setPromotions(await api.promotions());
      setError("");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    api
      .promotions()
      .then(setPromotions)
      .catch((err: Error) => setError(err.message))
      .finally(() => setLoaded(true));
    api
      .posCatalog()
      .then(setCatalog)
      .catch(() => undefined);
  }, []);

  const results = useMemo(() => {
    const text = foldText(search);
    if (!draft || text.length < 2) return [];
    const chosen = new Set(draft.products.map((product) => product.id));
    const words = text.split(/\s+/);
    return catalog
      .filter((item) => !chosen.has(item.id))
      .filter((item) => {
        const haystack = foldText(`${item.label} ${item.category_name ?? ""} ${item.barcode ?? ""}`);
        return words.every((word) => haystack.includes(word));
      })
      .slice(0, 8);
  }, [catalog, draft, search]);

  function addProduct(item: CatalogItem) {
    if (!draft) return;
    setDraft({
      ...draft,
      products: [
        ...draft.products,
        {
          id: item.id,
          name: item.label,
          sale_price_clp: item.sale_price_clp,
          weight: item.sale_mode === "WEIGHT" || item.stock_unit !== "UNIT",
        },
      ],
    });
    setSearch("");
  }

  function addCategory(category: string) {
    if (!draft) return;
    const chosen = new Set(draft.products.map((product) => product.id));
    const extra = catalog
      .filter((item) => item.category_name === category && !chosen.has(item.id))
      .map((item) => ({
        id: item.id,
        name: item.label,
        sale_price_clp: item.sale_price_clp,
        weight: item.sale_mode === "WEIGHT" || item.stock_unit !== "UNIT",
      }));
    setDraft({ ...draft, products: [...draft.products, ...extra] });
    setSearch("");
  }

  const categoryMatches = useMemo(() => {
    const text = foldText(search);
    if (text.length < 3) return [];
    const names = new Set(catalog.map((item) => item.category_name).filter((name): name is string => !!name));
    return [...names].filter((name) => foldText(name).includes(text)).slice(0, 3);
  }, [catalog, search]);

  /** Marca el campo con error y lo asocia al mensaje (WCAG 3.3.1). */
  function fieldProps(field: OfferField) {
    const invalid = formError?.field === field;
    return {
      "data-field": field,
      "aria-invalid": invalid || undefined,
      "aria-describedby": invalid ? "offer-error" : undefined,
    };
  }

  function errorFor(field: OfferField) {
    return formError?.field === field ? (
      <p className="field-error" id="offer-error" role="alert">
        {formError.message}
      </p>
    ) : null;
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!draft) return;
    const input = toInput(draft);
    if (isProblem(input)) {
      setFormError(input);
      // Lleva el foco al campo con el error para corregirlo de inmediato.
      formRef.current?.querySelector<HTMLElement>(`[data-field="${input.field}"]`)?.focus();
      return;
    }
    setBusy(true);
    setFormError(null);
    try {
      if (draft.id) {
        await api.updatePromotion(draft.id, input);
        setNotice(`Oferta «${input.name}» actualizada.`);
      } else {
        await api.createPromotion(input);
        setNotice(
          input.starts_on > todayIso()
            ? `Oferta «${input.name}» programada desde el ${formatDate(input.starts_on)}.`
            : `Oferta «${input.name}» creada: la caja ya la aplica.`,
        );
      }
      setDraft(null);
      await reload();
    } catch (err) {
      setFormError({ message: (err as Error).message });
    } finally {
      setBusy(false);
    }
  }

  async function setActive(promotion: Promotion, active: boolean) {
    const input = toInput({ ...toDraft(promotion, catalog), active });
    if (isProblem(input)) return setError(input.message);
    setBusy(true);
    try {
      await api.updatePromotion(promotion.id, input);
      setNotice(active ? `«${promotion.name}» vuelve a aplicarse.` : `«${promotion.name}» quedó pausada.`);
      await reload();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function remove(promotion: Promotion) {
    setBusy(true);
    setConfirmingId(null);
    try {
      await api.deletePromotion(promotion.id);
      setNotice(`Oferta «${promotion.name}» borrada.`);
      await reload();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const visible = promotions.filter((promotion) => showEnded || promotion.status !== "ENDED");
  const endedCount = promotions.length - promotions.filter((promotion) => promotion.status !== "ENDED").length;
  const warnings = draft ? draftWarnings(draft) : [];

  return (
    <section className="offers">
      <div className="page-header">
        <div>
          <h2>Ofertas</h2>
          <p className="page-intro">
            Ofertas propias del minimarket. La caja las aplica sola al escanear; si dos calzan con el mismo
            producto, se usa la que más le conviene al cliente (no se suman).
          </p>
        </div>
        {!draft && (
          <button
            type="button"
            className="primary"
            onClick={() => {
              setDraft(emptyDraft());
              setFormError(null);
            }}
          >
            Nueva oferta
          </button>
        )}
      </div>

      {error && <Alert kind="danger">{error}</Alert>}
      {notice && <Alert kind="ok">{notice}</Alert>}

      {draft && (
        <form className="card offer-form" onSubmit={save} noValidate ref={formRef}>
          <h3>{draft.id ? "Editar oferta" : "Nueva oferta"}</h3>
          <label className="field">
            Nombre (se ve en la caja)
            <input
              value={draft.name}
              maxLength={120}
              autoComplete="off"
              placeholder="Ej.: 2x1 en jabones"
              {...fieldProps("name")}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            />
          </label>
          {errorFor("name")}

          <fieldset className="offer-kinds">
            <legend>Tipo de oferta</legend>
            <div className="pos-methods" role="radiogroup" aria-label="Tipo de oferta">
              {(Object.keys(KIND_LABEL) as PromotionKind[]).map((kind) => (
                <button
                  key={kind}
                  type="button"
                  role="radio"
                  aria-checked={draft.kind === kind}
                  className={draft.kind === kind ? "selected" : ""}
                  onClick={() => setDraft({ ...draft, kind })}
                >
                  {KIND_LABEL[kind]}
                </button>
              ))}
            </div>
            <p className="hint">{KIND_HELP[draft.kind]}</p>
          </fieldset>

          <div className="offer-values">
            {draft.kind === "PERCENT" && (
              <label className="field">
                Descuento (%)
                <input
                  inputMode="decimal"
                  value={draft.percent}
                  {...fieldProps("value")}
                  placeholder="20"
                  onChange={(e) => setDraft({ ...draft, percent: e.target.value })}
                />
              </label>
            )}
            {(draft.kind === "BUNDLE_PRICE" || draft.kind === "TAKE_PAY") && (
              <label className="field">
                {draft.kind === "TAKE_PAY" ? "Lleva" : "Unidades"}
                <input
                  inputMode="numeric"
                  value={draft.take}
                  {...fieldProps("value")}
                  onChange={(e) => setDraft({ ...draft, take: e.target.value.replace(/\D/g, "").slice(0, 2) })}
                />
              </label>
            )}
            {draft.kind === "TAKE_PAY" && (
              <label className="field">
                Paga
                <input
                  inputMode="numeric"
                  value={draft.pay}
                  {...fieldProps("value")}
                  onChange={(e) => setDraft({ ...draft, pay: e.target.value.replace(/\D/g, "").slice(0, 2) })}
                />
              </label>
            )}
            {(draft.kind === "PRICE" || draft.kind === "BUNDLE_PRICE") && (
              <label className="field">
                {draft.kind === "PRICE" ? "Precio oferta ($)" : "Precio del pack ($)"}
                <input
                  inputMode="numeric"
                  value={draft.price}
                  {...fieldProps("value")}
                  placeholder="2990"
                  onChange={(e) => setDraft({ ...draft, price: e.target.value.replace(/\D/g, "").slice(0, 9) })}
                />
              </label>
            )}
          </div>
          {errorFor("value")}

          <div className="offer-dates">
            <label className="field">
              Desde
              <input
                type="date"
                value={draft.startsOn}
                {...fieldProps("startsOn")}
                onChange={(e) => setDraft({ ...draft, startsOn: e.target.value })}
              />
            </label>
            <label className="field">
              Hasta (opcional)
              <input
                type="date"
                value={draft.endsOn}
                min={draft.startsOn}
                {...fieldProps("endsOn")}
                onChange={(e) => setDraft({ ...draft, endsOn: e.target.value })}
              />
            </label>
          </div>
          {errorFor("startsOn")}
          {errorFor("endsOn")}
          <p className="hint">Los días se cuentan en hora de Chile y ambos días se incluyen.</p>

          <label className="check">
            <input
              type="checkbox"
              checked={draft.membersOnly}
              onChange={(e) => setDraft({ ...draft, membersOnly: e.target.checked })}
            />
            Solo para socios del club (se aplica cuando en la caja se indica el celular del socio)
          </label>

          <div className="offer-products">
            <label className="field">
              Productos de la oferta
              <input
                type="search"
                value={search}
                placeholder="Buscar producto o categoría"
                {...fieldProps("products")}
                enterKeyHint="search"
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    if (results.length === 1) addProduct(results[0]);
                  }
                }}
              />
            </label>
            {(results.length > 0 || categoryMatches.length > 0) && (
              <ul className="pos-results" aria-label="Productos encontrados">
                {categoryMatches.map((category) => (
                  <li key={`cat-${category}`}>
                    <button type="button" onClick={() => addCategory(category)}>
                      <span>Toda la categoría {category}</span>
                      <span className="pos-result-price">
                        {catalog.filter((item) => item.category_name === category).length} productos
                      </span>
                    </button>
                  </li>
                ))}
                {results.map((item) => (
                  <li key={item.id}>
                    <button type="button" onClick={() => addProduct(item)}>
                      <span>{item.label}</span>
                      <span className="pos-result-price">
                        {item.sale_price_clp === null ? "Sin precio" : formatClp(item.sale_price_clp)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {errorFor("products")}
            {draft.products.length === 0 ? (
              <p className="hint">Todavía no hay productos. Busca por nombre, código o categoría.</p>
            ) : (
              <ul className="offer-chosen" aria-label="Productos elegidos">
                {draft.products.map((product) => (
                  <li key={product.id}>
                    <span>{product.name}</span>
                    <span className="muted">{product.sale_price_clp === null ? "sin precio" : formatClp(product.sale_price_clp)}</span>
                    <button
                      type="button"
                      className="link"
                      aria-label={`Quitar ${product.name}`}
                      onClick={() =>
                        setDraft({ ...draft, products: draft.products.filter((item) => item.id !== product.id) })
                      }
                    >
                      ✕
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {warnings.map((warning) => (
            <Alert key={warning} kind="warn">
              {warning}
            </Alert>
          ))}
          {formError && !formError.field && <Alert kind="danger">{formError.message}</Alert>}

          <div className="actions">
            <button type="submit" className="primary" disabled={busy}>
              {busy ? "Guardando…" : draft.id ? "Guardar cambios" : "Crear oferta"}
            </button>
            <button type="button" disabled={busy} onClick={() => setDraft(null)}>
              Cancelar
            </button>
          </div>
        </form>
      )}

      <div className="offer-list">
        {loaded && promotions.length === 0 && !draft && (
          <p className="empty card">Todavía no hay ofertas. Crea la primera con «Nueva oferta».</p>
        )}
        {visible.map((promotion) => (
          <article key={promotion.id} className={`card offer-card${promotion.status === "ENDED" ? " inactive" : ""}`}>
            <div className="offer-head">
              <div>
                <h3>{promotion.name}</h3>
                <p className="muted">{dateRange(promotion)}</p>
              </div>
              <div className="chips">
                <span className="chip info">{offerSummary(promotion, (value) => formatClp(value))}</span>
                {promotion.members_only && <span className="chip warn">Solo socios</span>}
                <span className={`chip ${STATUS_CHIP[promotion.status]}`}>{STATUS_LABEL[promotion.status]}</span>
              </div>
            </div>
            <p className="offer-products-line">
              {promotion.products.slice(0, 4).map((product) => product.name).join(" · ")}
              {promotion.products.length > 4 && ` y ${promotion.products.length - 4} más`}
            </p>
            <p className="hint">
              {promotion.times_used === 0
                ? "Todavía no se usa en ventas."
                : `Usada en ${promotion.times_used} ${promotion.times_used === 1 ? "venta" : "ventas"} · ${formatClp(promotion.discount_total_clp)} descontados.`}
            </p>
            <div className="actions">
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setDraft(toDraft(promotion, catalog));
                  setFormError(null);
                  window.scrollTo?.({ top: 0, behavior: "smooth" });
                }}
              >
                Editar
              </button>
              {promotion.status !== "ENDED" &&
                (promotion.active ? (
                  <button type="button" disabled={busy} onClick={() => void setActive(promotion, false)}>
                    Pausar
                  </button>
                ) : (
                  <button type="button" disabled={busy} onClick={() => void setActive(promotion, true)}>
                    Reanudar
                  </button>
                ))}
              {promotion.times_used === 0 && (
                <button type="button" className="link danger-link" disabled={busy} onClick={() => setConfirmingId(promotion.id)}>
                  Borrar
                </button>
              )}
            </div>
            {confirmingId === promotion.id && (
              <Alert kind="warn">
                ¿Borrar «{promotion.name}»?{" "}
                <button type="button" className="danger" onClick={() => void remove(promotion)}>
                  Sí, borrar
                </button>{" "}
                <button type="button" onClick={() => setConfirmingId(null)}>
                  No
                </button>
              </Alert>
            )}
          </article>
        ))}
        {endedCount > 0 && (
          <button type="button" className="link" onClick={() => setShowEnded((value) => !value)}>
            {showEnded ? "Ocultar terminadas" : `Ver ${endedCount} ${endedCount === 1 ? "terminada" : "terminadas"}`}
          </button>
        )}
      </div>
    </section>
  );
}
