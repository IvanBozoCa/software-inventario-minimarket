# Estándar UX/UI — SIM

## 1. Cuándo aplica
Al auditar, mejorar, rediseñar u optimizar cualquier pantalla de `frontend/`. No para cambios solo de backend, despliegue o datos.

## 2. Principios
Lo del día a día a uno o dos toques (caja, inventario); claridad sobre adorno; nunca perder lo escrito; el sistema no decide precios por el administrador.

## 3. Proceso (8 pasos)
1 Contexto · 2 Estado actual en navegador · 3 Hallazgos con evidencia (`UX-###`) · 4 Priorizar · 5 Implementar con tokens existentes · 6 Probar · 7 Verificar antes/después · 8 Documentar en `UX_AUDIT.md`, `UX_ROADMAP.md` y `DESIGN_SYSTEM.md`.

## 4. Severidad
P0 impide un flujo principal · P1 lo dificulta o incumple WCAG 2.2 AA · P2 fricción visible · P3 pulido. Estados: Abierto, Por verificar, Resuelto, Descartado.

## 5. Usuarios y flujos críticos
- **Administrador** (Ivan): celular y computador; inventario, precios, márgenes, mercado, usuarios.
- **Vendedor**: celular en el mesón, a menudo con una mano; solo Caja, Ventas propias e Inventario (sin editar precios si no tiene permiso).
- Flujos críticos: entrar (enlace mágico) · vender en Caja (escanear o buscar → carro → cobrar → confirmar) · ver Ventas del día · cambiar precio o cantidad desde Inventario · crear producto · asignar códigos de barra.

## 6–15. Listas de verificación
Usar las de la skill `ux-ui-audit` (visual, responsive 360–1440 px, WCAG 2.2 AA, sistema de diseño, estados, formularios, navegación, microinteracciones, rendimiento, contenido). Reglas propias de SIM:
- Números: todo campo numérico pasa por `parseLocaleNumber` / `readNumberField` y los decimales de la API por `toNumberInput` (`format.ts`).
- Fechas y horas de la API con `parseInstant` / `formatTime` / `formatDateTime`; "hoy" con `todayIso()` (hora de Chile).
- Nada de `aria-label` en los enlaces de navegación (rompe `getByLabel` en E2E) ni que contradiga el texto visible.
- Navegación: Caja · Ventas · Inventario · Mercado · Ajustes; en ≤ 720 px barra inferior fija.

## 16. Pruebas
```bash
# Demo local
cd backend && MINIMARKET_DATABASE_URL=sqlite:///./demo.db .venv/bin/alembic upgrade head \
  && .venv/bin/python scripts/seed_categories.py && .venv/bin/python scripts/seed_market_references.py \
  && MINIMARKET_DATABASE_URL=sqlite:///./demo.db .venv/bin/uvicorn app.main:app --port 8010
cd frontend && npx vite --port 5173
# Pruebas
cd frontend && npm test && npx tsc -b && npm run lint && npx playwright test --trace off
```
- axe-core + Playwright desde una carpeta temporal (no agregar dependencias al proyecto). Usar `timezoneId: "America/Santiago"` y `locale: "es-CL"`.
- No funciona en local: acceso con Supabase (local corre sin acceso restringido) y la cámara (Playwright no tiene cámara: se prueba el estado "sin cámara").

## 17. Límites
Sin autorización explícita no cambiar: cálculos de precio y margen, reglas de stock y ventas, permisos por rol, contratos de la API, autenticación, la marca (nombre, colores, logo). No publicar ni mergear sin que Ivan lo pida.

## 18. Documentación
Cada intervención agrega una entrada `AUD-AAAA-MM-DD` arriba en `UX_AUDIT.md`, mueve ítems en `UX_ROADMAP.md` y guarda capturas en `docs/capturas/<tema>-AAAA-MM-DD/`. Commits de UX empiezan con `UX:` y citan los IDs.
