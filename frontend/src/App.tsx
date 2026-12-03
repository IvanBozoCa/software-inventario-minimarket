import { useEffect, useState } from "react";
import "./admin.css";
import { api, OFFLINE_EVENT, ONLINE_EVENT, setAccessToken, UNAUTHORIZED_EVENT } from "./api";
import type { AccessStatus } from "./api";
import { applySession, supabaseClient } from "./auth/supabase";
import CategoriesPage from "./pages/CategoriesPage";
import InventoryPage from "./pages/InventoryPage";
import LoginPage from "./pages/LoginPage";
import MarketPage from "./pages/MarketPage";
import CodesPage from "./pages/CodesPage";
import PosPage from "./pages/PosPage";
import OffersPage from "./pages/OffersPage";
import ClubPage from "./pages/ClubPage";
import ProductDetailPage from "./pages/ProductDetailPage";
import ProductFormPage from "./pages/ProductFormPage";
import SalesPage from "./pages/SalesPage";
import SettingsPage from "./pages/SettingsPage";
import UsersPage from "./pages/UsersPage";
import InstallBanner from "./components/InstallBanner";
import { LOCAL_ADMIN, ROLE_LABEL, SessionContext } from "./session";
import type { SessionUser } from "./session";
import { parseRoute } from "./router";
import type { Route } from "./router";

function useRoute(): Route {
  const [route, setRoute] = useState<Route>(() => parseRoute(window.location.hash));
  useEffect(() => {
    const onChange = () => setRoute(parseRoute(window.location.hash));
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);
  return route;
}

// "checking": consultando el backend · "ok": listo · "login": el backend exige
// acceso y no hay sesión · "offline": el backend no responde.
type Access = "checking" | "ok" | "login" | "offline";

const OPEN_STATUS: AccessStatus = { required: false, authenticated: true, expires_at: null, mode: "none" };

function hasSupabase(status: AccessStatus): status is AccessStatus & {
  supabase_url: string;
  supabase_anon_key: string;
} {
  return status.mode === "supabase" && !!status.supabase_url && !!status.supabase_anon_key;
}

const PAGE_TITLE: Record<Route["page"], string> = {
  inventory: "Inventario",
  "product-new": "Nuevo producto",
  "product-edit": "Editar producto",
  product: "Ficha del producto",
  categories: "Categorías y márgenes",
  market: "Precios de mercado",
  users: "Usuarios",
  pos: "Caja",
  codes: "Códigos de barra",
  sales: "Ventas",
  offers: "Ofertas",
  club: "Club de clientes",
  settings: "Ajustes",
};

function sessionFrom(status: AccessStatus): SessionUser {
  if (!status.role) return LOCAL_ADMIN;
  return {
    name: status.name ?? status.email ?? "Usuario",
    email: status.email ?? null,
    role: status.role,
    canEditPrices: status.can_edit_prices ?? status.role === "ADMIN",
  };
}

// Íconos de la barra inferior en el celular (trazos de 24 px).
const NAV_ICONS = {
  inventory: "M3 7.5 12 3l9 4.5v9L12 21l-9-4.5v-9Zm0 0 9 4.5m0 0 9-4.5M12 12v9",
  market: "M3 12V4h8l10 10-8 8L3 12Zm4.5-4.5h.01",
  pos: "M3 4h2l2.4 11.2a1 1 0 0 0 1 .8h9.2a1 1 0 0 0 1-.76L20.5 8H6.2M9 20.5h.01M17 20.5h.01",
  sales: "M6 3h12v18l-3-2-3 2-3-2-3 2V3Zm3 5h6m-6 4h6m-6 4h3",
  offers: "M19 5 5 19M7.5 9a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Zm9 9a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Z",
  settings: "M4 6h10m4 0h2M4 12h4m4 0h8M4 18h12m4 0h0M16 4v4M10 10v4M18 16v4",
};

function App() {
  const route = useRoute();
  const [access, setAccess] = useState<Access>("checking");
  const [status, setStatus] = useState<AccessStatus>(OPEN_STATUS);
  const [loginNotice, setLoginNotice] = useState<string | null>(null);
  // Cambia para volver a consultar el servidor (botón Reintentar o reintento automático).
  const [attempt, setAttempt] = useState(0);
  // La conexión se perdió después de entrar: la pantalla sigue, pero la cabecera lo dice.
  const [connectionLost, setConnectionLost] = useState(false);
  // Se entró al menos una vez: las pantallas se mantienen montadas (ocultas)
  // si la sesión vence, para no perder lo que se estaba escribiendo.
  const [hasEntered, setHasEntered] = useState(false);

  if (access === "ok" && !hasEntered) setHasEntered(true);

  useEffect(() => {
    document.title = `${PAGE_TITLE[route.page]} · SIM`;
  }, [route.page]);

  useEffect(() => {
    const onOffline = () => setConnectionLost(true);
    const onOnline = () => setConnectionLost(false);
    window.addEventListener(OFFLINE_EVENT, onOffline);
    window.addEventListener(ONLINE_EVENT, onOnline);
    return () => {
      window.removeEventListener(OFFLINE_EVENT, onOffline);
      window.removeEventListener(ONLINE_EVENT, onOnline);
    };
  }, []);

  // Sin conexión al abrir: se reintenta solo cada 10 segundos.
  useEffect(() => {
    if (access !== "offline") return;
    const timer = setTimeout(() => setAttempt((value) => value + 1), 10000);
    return () => clearTimeout(timer);
  }, [access, attempt]);

  useEffect(() => {
    let cancelled = false;
    let unsubscribe = () => {};

    // En modo Supabase el JWT de la sesión es el token de la API; tras obtenerlo
    // se vuelve a consultar /auth/status para confirmar que el correo está autorizado.
    const verifySupabaseSession = async (initial: AccessStatus) => {
      const supabase = supabaseClient(initial.supabase_url!, initial.supabase_anon_key!);
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (cancelled) return;
      if (session) {
        applySession(session);
        const confirmed = await api.accessStatus();
        if (cancelled) return;
        if (confirmed.authenticated) {
          setStatus(confirmed);
          setAccess("ok");
        } else {
          setLoginNotice(
            `El correo ${session.user?.email ?? "usado"} no está autorizado para entrar a SIM.`,
          );
          await supabase.auth.signOut();
          setAccessToken(null);
          setAccess("login");
        }
      } else {
        setAccess("login");
      }

      const {
        data: { subscription },
      } = supabase.auth.onAuthStateChange((event, newSession) => {
        if (event === "SIGNED_OUT") {
          setAccessToken(null);
          setAccess("login");
          return;
        }
        if (newSession && (event === "SIGNED_IN" || event === "TOKEN_REFRESHED")) {
          applySession(newSession);
          if (event === "SIGNED_IN") {
            void verifySupabaseSession(initial);
          }
        }
      });
      unsubscribe();
      unsubscribe = () => subscription.unsubscribe();
    };

    api
      .accessStatus()
      .then((initial) => {
        if (cancelled) return;
        setStatus(initial);
        if (initial.authenticated) {
          setAccess("ok");
          return;
        }
        if (hasSupabase(initial)) {
          return verifySupabaseSession(initial).catch(() => !cancelled && setAccess("login"));
        }
        setAccess("login");
      })
      .catch(() => !cancelled && setAccess("offline"));

    const onUnauthorized = () => {
      setAccessToken(null);
      setStatus((current) => ({ ...current, required: true, authenticated: false }));
      setLoginNotice(
        "Tu sesión venció y el último cambio no se guardó. Vuelve a entrar: lo que estabas escribiendo se conserva para que lo guardes de nuevo.",
      );
      setAccess("login");
    };
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
    return () => {
      cancelled = true;
      unsubscribe();
      window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
    };
  }, [attempt]);

  const logout = () => {
    setAccessToken(null);
    setLoginNotice(null);
    setHasEntered(false);
    setAccess("login");
    if (hasSupabase(status)) {
      void supabaseClient(status.supabase_url, status.supabase_anon_key).auth.signOut();
    }
  };

  const user = sessionFrom(status);
  const isAdmin = user.role === "ADMIN";

  // Orden según el uso diario: la caja primero; el inventario (buscar, escanear,
  // ajustar precio y cantidad) después; lo que se configura pocas veces va en Ajustes.
  const allNavItems: { path: string; label: string; short: string; icon: string; active: boolean; admin?: boolean }[] = [
    { path: "#/caja", label: "Caja", short: "Caja", icon: NAV_ICONS.pos, active: route.page === "pos" },
    { path: "#/ventas", label: "Ventas", short: "Ventas", icon: NAV_ICONS.sales, active: route.page === "sales" },
    {
      path: "#/",
      label: "Inventario",
      short: "Inventario",
      icon: NAV_ICONS.inventory,
      active: ["inventory", "product", "product-new", "product-edit"].includes(route.page),
    },
    { path: "#/ofertas", label: "Ofertas", short: "Ofertas", icon: NAV_ICONS.offers, active: route.page === "offers", admin: true },
    { path: "#/mercado", label: "Precios de mercado", short: "Mercado", icon: NAV_ICONS.market, active: route.page === "market", admin: true },
    {
      path: "#/ajustes",
      label: "Ajustes",
      short: "Ajustes",
      icon: NAV_ICONS.settings,
      active: ["settings", "categories", "users", "codes", "club"].includes(route.page),
      admin: true,
    },
  ];
  const navItems = allNavItems.filter((item) => isAdmin || !item.admin);
  const adminOnlyPage = ["categories", "market", "offers", "club", "users", "settings", "codes", "product-new", "product-edit"].includes(route.page);

  return (
    <SessionContext.Provider value={user}>
    <div className={`admin-shell${access === "ok" && navItems.length > 1 ? " with-nav" : ""}`}>
      <header className="admin-header">
        <div className="admin-header-inner">
          <a className="admin-brand" href="#/" aria-label="SIM, ir al inventario">
            <span className="admin-brand-mark" aria-hidden="true">
              SIM
            </span>
            <span className="admin-brand-name">Inventario y precios</span>
          </a>
          {access === "ok" && navItems.length > 1 && (
            <nav aria-label="Secciones" className="admin-nav">
              {navItems.map((item) => (
                <a
                  key={item.path}
                  href={item.path}
                  className={item.active ? "active" : ""}
                  aria-current={item.active ? "page" : undefined}
                >
                  <svg className="nav-icon" viewBox="0 0 24 24" aria-hidden="true">
                    <path d={item.icon} />
                  </svg>
                  <span className="nav-long">{item.label}</span>
                  <span className="nav-short" aria-hidden="true">
                    {item.short}
                  </span>
                </a>
              ))}
            </nav>
          )}
          <div className="admin-header-end">
            <span
              className={`backend-status backend-${access === "ok" && connectionLost ? "warn" : access}`}
              role="status"
            >
              {access === "checking" && "Conectando…"}
              {access === "ok" && (connectionLost ? "Sin conexión" : "Conectado")}
              {access === "login" && "Sesión requerida"}
              {access === "offline" && "Sin conexión con el servidor"}
            </span>
            {access === "ok" && status.required && (
              <button
                type="button"
                className="link"
                onClick={logout}
                aria-label={status.email ? `Cerrar sesión (${status.email})` : "Cerrar sesión"}
                title={`${user.name} · ${ROLE_LABEL[user.role]}`}
              >
                Cerrar sesión
                {status.email && <span className="logout-email"> ({user.name})</span>}
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="admin-main">
        {access === "checking" && <p className="loading-screen">Cargando SIM…</p>}
        {access === "offline" && (
          <section className="card">
            <h2>No se pudo conectar con el servidor de SIM</h2>
            <p>
              Revisa tu conexión a Internet. SIM vuelve a intentarlo solo cada 10 segundos, o
              puedes intentarlo ahora.
            </p>
            <button type="button" className="primary" onClick={() => setAttempt((value) => value + 1)}>
              Reintentar
            </button>
          </section>
        )}
        {access === "login" && (
          <LoginPage
            status={status}
            notice={loginNotice}
            onLoggedIn={() => {
              setLoginNotice(null);
              setAccess("ok");
            }}
          />
        )}
        {(access === "ok" || hasEntered) && (
          <div hidden={access !== "ok"}>
            {access === "ok" && route.page === "inventory" && <InstallBanner />}
            {!isAdmin && adminOnlyPage ? (
              <section className="card">
                <h2>Esta sección es solo para administradores</h2>
                <p>
                  Entraste como {ROLE_LABEL[user.role].toLowerCase()}. Si necesitas hacer este cambio, pídeselo a un
                  administrador.
                </p>
                <a className="button primary" href="#/">
                  Ir al inventario
                </a>
              </section>
            ) : (
              <>
            {route.page === "inventory" && <InventoryPage />}
            {route.page === "product-new" && (
              <ProductFormPage key={route.barcode ?? ""} initialBarcode={route.barcode} />
            )}
            {route.page === "product-edit" && <ProductFormPage key={route.id} productId={route.id} />}
            {route.page === "product" && <ProductDetailPage key={route.id} productId={route.id} />}
            {route.page === "categories" && <CategoriesPage />}
            {route.page === "market" && <MarketPage />}
            {route.page === "users" && <UsersPage />}
            {route.page === "settings" && <SettingsPage />}
            {route.page === "pos" && <PosPage />}
            {route.page === "codes" && <CodesPage key={window.location.hash} />}
            {route.page === "sales" && <SalesPage />}
            {route.page === "offers" && <OffersPage />}
            {route.page === "club" && <ClubPage />}
              </>
            )}
          </div>
        )}
      </main>
    </div>
    </SessionContext.Provider>
  );
}

export default App;
