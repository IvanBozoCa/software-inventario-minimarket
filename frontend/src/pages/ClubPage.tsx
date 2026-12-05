import { useCallback, useEffect, useState } from "react";
import { api } from "../api";
import type { ClubSummary, Customer, CustomerDetail } from "../api";
import { Alert } from "../components/Alert";
import { formatClp, formatDate, formatPhone } from "../format";
import { useAutoClear } from "../useAutoClear";
import "./offers.css";

function lastVisit(value: string | null): string {
  if (!value) return "sin compras todavía";
  const days = Math.floor((Date.now() - new Date(value).getTime()) / 86_400_000);
  if (days <= 0) return "compró hoy";
  if (days === 1) return "compró ayer";
  return `última compra hace ${days} días`;
}

function quantity(value: number): string {
  return value.toLocaleString("es-CL", { maximumFractionDigits: 3 });
}

function whatsappLink(phone: string): string {
  return `https://wa.me/${phone.replace(/\D/g, "")}`;
}

function MemberDetail({ id, onChanged }: { id: string; onChanged: (message: string, removed?: boolean) => void }) {
  const [detail, setDetail] = useState<CustomerDetail | null>(null);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState<{ name: string; phone: string } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api
      .member(id)
      .then(setDetail)
      .catch((err: Error) => setError(err.message));
  }, [id]);

  async function update(changes: Parameters<typeof api.updateMember>[1], message: string) {
    setBusy(true);
    setError("");
    try {
      await api.updateMember(id, changes);
      setDetail(await api.member(id));
      setEditing(null);
      onChanged(message);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    try {
      await api.deleteMember(id);
      onChanged(`Se borraron los datos de ${detail?.name ?? "el socio"}. Sus compras quedan sin nombre.`, true);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  if (error && !detail) return <Alert kind="danger">{error}</Alert>;
  if (!detail) return <p className="muted">Cargando…</p>;

  return (
    <div className="club-detail">
      {error && <Alert kind="danger">{error}</Alert>}
      <dl className="club-figures">
        <div>
          <dt>Compras</dt>
          <dd>{detail.visits}</dd>
        </div>
        <div>
          <dt>Ha gastado</dt>
          <dd>{formatClp(detail.total_clp)}</dd>
        </div>
        <div>
          <dt>Boleta promedio</dt>
          <dd>{formatClp(detail.average_ticket_clp)}</dd>
        </div>
        <div>
          <dt>Ahorró en ofertas</dt>
          <dd>{formatClp(detail.discount_clp)}</dd>
        </div>
      </dl>

      {detail.top_products.length > 0 && (
        <>
          <h4>Lo que más lleva</h4>
          <ul className="club-top">
            {detail.top_products.map((product) => (
              <li key={product.name}>
                <span>{product.name}</span>
                <span className="muted">
                  {product.times} {product.times === 1 ? "vez" : "veces"} · {quantity(product.quantity)} en total
                </span>
              </li>
            ))}
          </ul>
        </>
      )}

      {detail.recent_sales.length > 0 && (
        <>
          <h4>Últimas compras</h4>
          <ul className="club-top">
            {detail.recent_sales.map((sale) => (
              <li key={sale.id} className={sale.voided ? "muted" : ""}>
                <span>
                  {formatDate(sale.completed_at)} · {sale.items} {sale.items === 1 ? "producto" : "productos"}
                  {sale.voided && " · anulada"}
                </span>
                <span>
                  {formatClp(sale.total_clp)}
                  {sale.discount_clp > 0 && <span className="muted"> (−{formatClp(sale.discount_clp)})</span>}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}

      <p className="hint">
        Socio desde el {formatDate(detail.created_at)}
        {detail.created_by_name ? `, lo inscribió ${detail.created_by_name}` : ""}.{" "}
        {detail.marketing_consent
          ? `Aceptó recibir ofertas${detail.consent_at ? ` el ${formatDate(detail.consent_at)}` : ""}.`
          : "No ha aceptado recibir ofertas: no le escribas para promociones."}
      </p>

      {editing ? (
        <div className="club-edit">
          <label className="field">
            Nombre
            <input value={editing.name} maxLength={80} onChange={(e) => setEditing({ ...editing, name: e.target.value })} />
          </label>
          <label className="field">
            Celular
            <input
              type="tel"
              inputMode="tel"
              value={editing.phone}
              onChange={(e) => setEditing({ ...editing, phone: e.target.value })}
            />
          </label>
          <div className="actions">
            <button
              type="button"
              className="primary"
              disabled={busy}
              onClick={() => void update({ name: editing.name, phone: editing.phone }, "Datos del socio guardados.")}
            >
              Guardar
            </button>
            <button type="button" disabled={busy} onClick={() => setEditing(null)}>
              Cancelar
            </button>
          </div>
        </div>
      ) : (
        <div className="actions">
          {detail.marketing_consent && (
            <a className="button" href={whatsappLink(detail.phone)} target="_blank" rel="noreferrer">
              Escribir por WhatsApp
            </a>
          )}
          <button type="button" disabled={busy} onClick={() => setEditing({ name: detail.name, phone: formatPhone(detail.phone) })}>
            Editar
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              void update(
                { marketing_consent: !detail.marketing_consent },
                detail.marketing_consent ? "Ya no recibirá ofertas." : "Ahora acepta recibir ofertas.",
              )
            }
          >
            {detail.marketing_consent ? "Ya no quiere avisos" : "Acepta avisos"}
          </button>
          <button type="button" className="link danger-link" disabled={busy} onClick={() => setConfirmDelete(true)}>
            Borrar sus datos
          </button>
        </div>
      )}
      {confirmDelete && (
        <Alert kind="warn">
          ¿Borrar el nombre y el celular de {detail.name}? Sus compras se conservan en las ventas, pero sin su nombre.
          Esto no se puede deshacer.{" "}
          <button type="button" className="danger" disabled={busy} onClick={() => void remove()}>
            Sí, borrar
          </button>{" "}
          <button type="button" onClick={() => setConfirmDelete(false)}>
            No
          </button>
        </Alert>
      )}
    </div>
  );
}

export default function ClubPage() {
  const [data, setData] = useState<ClubSummary | null>(null);
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const clearNotice = useCallback(() => setNotice(""), []);
  useAutoClear(notice, clearNotice);

  const reload = useCallback(() => {
    api
      .club()
      .then((summary) => {
        setData(summary);
        setError("");
      })
      .catch((err: Error) => setError(err.message));
  }, []);

  useEffect(() => {
    api
      .club()
      .then(setData)
      .catch((err: Error) => setError(err.message));
  }, []);

  const text = search.trim().toLowerCase();
  const digits = text.replace(/\D/g, "");
  const rows: Customer[] = (data?.customers ?? []).filter(
    (row) => !text || row.name.toLowerCase().includes(text) || (digits.length >= 3 && row.phone.includes(digits)),
  );

  return (
    <section className="club">
      <div className="page-header">
        <div>
          <a href="#/ajustes" className="muted back-link">
            ← Ajustes
          </a>
          <h2>Club de clientes</h2>
          <p className="page-intro">
            Los socios se inscriben en la caja con su celular. Aquí ves quiénes vuelven, cuánto gastan y qué
            llevan. Para ofertas solo para socios, marca «Solo para socios» al crear la oferta.
          </p>
        </div>
      </div>

      {error && <Alert kind="danger">{error}</Alert>}
      {notice && <Alert kind="ok">{notice}</Alert>}

      {data && (
        <dl className="club-figures club-summary">
          <div className="card">
            <dt>Socios</dt>
            <dd>{data.members}</dd>
          </div>
          <div className="card">
            <dt>Compraron en 30 días</dt>
            <dd>{data.active_last_30_days}</dd>
          </div>
          <div className="card">
            <dt>Aceptan avisos</dt>
            <dd>{data.with_consent}</dd>
          </div>
        </dl>
      )}

      {data && data.customers.length > 0 && (
        <input
          type="search"
          className="club-search"
          value={search}
          placeholder="Buscar por nombre o celular"
          aria-label="Buscar socio"
          onChange={(e) => setSearch(e.target.value)}
        />
      )}

      {data && data.customers.length === 0 && (
        <p className="empty card">
          Todavía no hay socios. En la <a href="#/caja">caja</a>, toca «+ Socio del club» y escribe el celular del
          cliente.
        </p>
      )}

      <ul className="club-list" aria-label="Socios">
        {rows.map((row) => {
          const expanded = open === row.id;
          return (
            <li key={row.id} className={`card club-row${row.active ? "" : " inactive"}`}>
              <button type="button" className="club-head" aria-expanded={expanded} onClick={() => setOpen(expanded ? null : row.id)}>
                <span>
                  <strong>{row.name}</strong>
                  <span className="muted"> {formatPhone(row.phone)}</span>
                </span>
                <span className="muted">
                  {row.visits} {row.visits === 1 ? "compra" : "compras"} · {formatClp(row.total_clp)} · {lastVisit(row.last_purchase_at)}
                </span>
              </button>
              {expanded && (
                <MemberDetail
                  id={row.id}
                  onChanged={(message, removed) => {
                    setNotice(message);
                    if (removed) setOpen(null);
                    reload();
                  }}
                />
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
