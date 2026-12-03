# Registro de auditorías UX/UI — SIM

> La entrada más reciente va primero. Auditoría anterior (29-10-2026, 43 hallazgos, resuelta en PR #6): informe en los archivos del proyecto `sim/auditoria-ux-2026-10-29/informe.md`.

## AUD-2026-11-28 · Auditoría general tras caja, ventas y códigos

- **Alcance**: toda la app web (Inventario, Nuevo producto, Caja, Ventas, Mercado, Ajustes, Categorías, Usuarios, Códigos), con foco en lo nuevo desde la auditoría anterior (caja, ventas del día, usuarios, códigos de barra).
- **Tipo**: auditoría + intervención.
- **Método**: demo local (SQLite + categorías y referencias precargadas + 7 productos y ventas de prueba); Playwright + axe-core (WCAG 2.0/2.1/2.2 A y AA) en 360, 768 y 1280 px; recorrido de venta completo en celular 360 × 740 con zona horaria de Chile; revisión de código; contraste calculado con la fórmula WCAG.
- **Commit base**: `354c7e3`.

| ID | Sev. | Dónde | Problema | Evidencia / criterio | Estado |
|---|---|---|---|---|---|
| UX-101 | P2 | Caja, Códigos | Sin cámara quedaba un recuadro gris vacío de ~220 px que empujaba el carro hacia abajo, y el aviso decía "Usa una foto" aunque en la caja no hay opción de foto. | `antes-caja-sin-camara.png`; heurística: lenguaje del usuario y ayuda para recuperarse | Resuelto |
| UX-102 | P1 | Inventario (filtros por estado) | El nombre accesible de los filtros ("Todos (7)") no contenía el texto visible ("Todos7"); quien usa control por voz no podía decir lo que ve. | axe `label-content-name-mismatch`, 12 nodos; WCAG 2.5.3 | Resuelto |
| UX-103 | P1 | Cabecera (logo) | El enlace del logo se anunciaba "SIM, ir al inventario" pero muestra "SIM Inventario y precios". | axe `label-content-name-mismatch`; WCAG 2.5.3 | Resuelto |
| UX-104 | P1 | Caja (buscador) | La lista de resultados tenía `role="listbox"` sin opciones: lectores de pantalla la anunciaban rota. | axe `aria-required-children` (crítico) y `listitem`; WCAG 4.1.2 | Resuelto |
| UX-105 | P1 | Todos los formularios | El borde de los campos (#e3e2e8) tenía 1,29:1 contra la tarjeta: los campos vacíos casi no se distinguen. | Contraste calculado; WCAG 1.4.11 exige 3:1 | Resuelto |
| UX-106 | P2 | Ventas, Usuarios, historiales | Con la base local (SQLite) la API manda la hora sin zona y la app la leía como hora local: una venta de las 21:13 aparecía a las "12:13 a. m.". | `antes-ventas-hora.png`. En producción (Postgres) la hora viene con zona: **Por verificar** en sim.eunomi.cl | Resuelto |
| UX-107 | P1 | Ventas | "Hoy" se calculaba con la zona del equipo y el servidor cuenta el día en hora de Chile: un equipo fuera de Chile (o en UTC) veía $0 y "No hay ventas hoy" desde las 21:00. Causaba la prueba E2E de caja fallida y la prueba "Ventas del día" intermitente. | E2E `caja.spec.ts` fallaba en el commit base a las 21 h de Chile | Resuelto |
| UX-108 | P2 | Inventario (celular) | El filtro de categoría quedaba cortado ("Todas las cate"). | `antes-inventario-filtros.png` | Resuelto |
| UX-109 | P2 | Caja (celular) | El texto de ayuda del buscador quedaba cortado ("Buscar producto p"). | `antes-caja-sin-camara.png` | Resuelto |
| UX-110 | P2 | Inventario | Botón de cantidad anunciado "Cambiar cantidad de X" sin el número visible. | axe `label-content-name-mismatch`, 7 nodos; WCAG 2.5.3 | Resuelto |
| UX-111 | P3 | Caja (carro) | La cantidad de cada línea era un `span` con `aria-label` (no se anuncia al cambiar). | Revisión de código; WCAG 4.1.2 / 4.1.3 | Resuelto (`<output>`) |
| UX-112 | P3 | Todas | No hay `h1`: el título de cada pantalla es `h2`. | axe `page-has-heading-one` (buena práctica) | Abierto |
| UX-113 | P3 | Caja (carro) | El nombre repite la marca cuando ya está en el nombre ("Coca-Cola Coca-Cola Original 1,5 L"). | `despues-caja-sin-camara.png` | Abierto |
| UX-114 | P3 | Inventario (escritorio) | Botones para ordenar columnas de 17 px de alto. | Medición; cumple 2.5.8 por espaciado, bajo la meta de 44 px | Abierto |
| UX-115 | P2 | Inventario | Los productos con cantidad 0 o muy baja no se destacan ni se pueden filtrar (p. ej. "Sin stock"). | Recorrido; ahora que hay caja, el stock cambia solo | Resuelto (Ivan aprobó el 03-12-2026): chips "Sin stock" (≤ 0) y "Quedan pocas" (≤ 3 unidades) y filtro "Sin stock o pocas" |
| UX-116 | P3 | README / cabecera | El README dice "SIM no es un POS" y la marca dice "Inventario y precios", pero la app ya tiene caja y ventas. | README línea 7 | Resuelto: README al día y cabecera "Caja e inventario" (aprobado por Ivan el 03-12-2026) |

### Cambios realizados
- **UX-101**: `CameraUnavailableError` separa el motivo (`reason`) de la sugerencia de foto; `ContinuousScanner` acepta `fallback` ("Busca los productos por nombre." en Caja, "Escribe el código aquí abajo." en Códigos) y anuncia el aviso con `role="status"`; sin cámara se oculta el video vacío.
- **UX-102**: los filtros por estado ya no usan `aria-label`; el contador lleva paréntesis visualmente ocultos (`.visually-hidden`), así el nombre sigue siendo "Todos (7)".
- **UX-103**: el logo ya no tiene `aria-label`; su nombre es el texto visible.
- **UX-104**: lista de resultados como `ul` normal con botones.
- **UX-105**: nuevo token `--field-border` (#858091 claro, #77738a oscuro) para `input`, `select` y `textarea`.
- **UX-106**: `parseInstant`, `formatTime` y `formatDateTime` en `format.ts` leen como UTC las fechas sin zona y muestran hora de Chile en 24 h.
- **UX-107**: `todayIso()` usa la fecha de Chile (`America/Santiago`).
- **UX-108/109**: el selector de categoría baja a su propia línea si no cabe; buscador de caja con texto "Nombre o código".
- **UX-110**: "Cambiar cantidad de X: 20".
- **UX-111**: cantidad del carro en `<output>`.
- **UX-116**: README actualizado para describir la caja.
- Prueba existente con espera insuficiente (`pos.test.tsx`, "un vendedor ve solo sus ventas") pasó a `findByRole`.

### Verificación (antes → después)
- axe (WCAG A/AA 2.0–2.2) en 9 pantallas × 3 anchos: 3 reglas graves/críticas → 0. Queda solo `page-has-heading-one` (UX-112, buena práctica).
- Sin scroll horizontal en 360, 390, 768 y 1280 px; sin errores de consola.
- Flujo de venta en celular (buscar, agregar, +1, cobrar, confirmar, ver en Ventas): correcto, hora 21:13 en vez de 12:13 a. m.
- Pruebas: Vitest 54/54 (nuevas en `format.test.ts`), `pos.test.tsx` 6/6 corridas seguidas sin fallar (antes fallaba 6 de 8), Playwright E2E 6 pasan y 2 omitidas (antes 1 fallaba), `tsc -b` y `eslint` sin errores, `npm run build` correcto.
- No probado: lector de pantalla real (NVDA/VoiceOver), Lighthouse y la app publicada (requiere sesión).

### Pendiente
UX-112 a UX-116, ver `UX_ROADMAP.md`.
