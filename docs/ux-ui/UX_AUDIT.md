# Registro de auditorías UX/UI — SIM

> La entrada más reciente va primero. Auditoría anterior (29-10-2026, 43 hallazgos, resuelta en PR #6): informe en los archivos del proyecto `sim/auditoria-ux-2026-10-29/informe.md`.

## AUD-2026-12-05 · Fases nuevas: caja con ofertas, club de clientes y responsive

- **Alcance**: toda la app, con foco en lo nuevo desde la auditoría anterior: ofertas en la caja (PR #16), club de clientes y socio en la caja (PR #17), Ofertas, Club, Ajustes y Códigos. Se pidió revisar que todo funcione, sea responsivo, agradable, sencillo y fácil de usar.
- **Tipo**: auditoría + intervención.
- **Método**: demo local (SQLite, 10 productos, 3 ofertas —3×2, 2 por $3.990 y 20 % solo socios—, 2 socios y 5 ventas); Playwright + axe-core (WCAG 2.0/2.1/2.2 A y AA + buenas prácticas) en 11 pantallas × 360, 390, 768 y 1280 px, más 320 px y celular en horizontal (740 × 360); recorridos completos en celular 360 × 740 con zona horaria de Chile: vender con ofertas, socio, efectivo y vuelto; crear oferta con errores; abrir el detalle de un socio. Contraste calculado con la fórmula WCAG.
- **Commit base**: `d2b50f2` + rama de la auditoría anterior (`claude/project-thread-o1feyv`, PR #15, aún sin mergear).

| ID | Sev. | Dónde | Problema | Evidencia / criterio | Estado |
|---|---|---|---|---|---|
| UX-117 | P1 | Caja (resumen de ofertas) | El verde de las ofertas aplicadas sobre su fondo verde claro tenía 4,13:1. | axe `color-contrast` (grave), 4 nodos; WCAG 1.4.3 pide 4,5:1 | Resuelto: `--ok` #1f7a4d → #17633d (5,64:1 sobre el fondo verde, 7,27:1 sobre blanco) |
| UX-118 | P2 | Club de clientes | Cada socio se veía centrado y angosto, con el gris de "abrir" solo bajo el texto; no se notaba que la fila abre el detalle. | `antes-club.png`; la grilla del botón tomaba el ancho del texto (`justify-content: center` heredado) | Resuelto: fila de ancho completo, alineada a la izquierda, con flecha que gira al abrir |
| UX-119 | P2 | Cabecera en tablet (768 px) y celular en horizontal | Con 6 secciones la navegación ocupaba dos líneas (~98 px). En horizontal (360 px de alto) la cabecera pegada arriba se comía más de un cuarto de la pantalla. | `antes-celular-horizontal.png`; medición | Resuelto: entre 721 y 1100 px usa los nombres cortos ("Mercado") y cabe en una línea (37 px); con menos de 480 px de alto no queda pegada |
| UX-120 | P2 | Barra inferior en 320 px | "Inventario" no cabía y se montaba sobre "Ofertas". | `antes-menu-320px.png`; WCAG 1.4.10 (reflujo) | Resuelto: letra y relleno algo menores bajo 360 px |
| UX-121 | P2 | Caja (cobrar y venta registrada) | Al tocar "Cobrar" y al confirmar, el botón desaparecía y el foco caía al inicio de la página: con teclado o lector de pantalla había que recorrer todo de nuevo. | `document.activeElement` = `body` tras confirmar; WCAG 2.4.3 | Resuelto: el foco pasa al cobro y luego al aviso "Venta registrada" (sin abrir el teclado del celular) |
| UX-122 | P2 | Nueva oferta | El error aparecía al final del formulario, lejos del campo, sin marcar el campo y con el foco en "Crear oferta". | `antes-oferta-error.png`; WCAG 3.3.1 | Resuelto: el mensaje va bajo el campo, con `aria-invalid`/`aria-describedby`, y el foco salta a ese campo |
| UX-113 | P2 (antes P3) | Caja, Ofertas, Ventas, Club | El nombre repetía la marca o el tamaño ya escritos ("Coca-Cola Original 1,5 L Coca-Cola"). Ahora se ve en más pantallas. | `antes-caja-carro.png` | Resuelto: `product_label` (API) y `productTitle` (app) no agregan lo que el nombre ya dice. Las ventas antiguas guardan el nombre con que se vendieron |
| UX-123 | P3 | Caja (socio) | El celular del socio se cortaba en dos líneas ("+56 9 / 1234 5678"). | `flujo-360-4-socio-ok` | Resuelto (`white-space: nowrap`) |
| UX-124 | P3 | Ajustes → Club, Usuarios, Categorías | Solo Códigos tenía "← Ajustes", y medía 16 px de alto. | Medición; consistencia (heurística) | Resuelto: "← Ajustes" en las cuatro subpantallas, 44 px de alto |
| UX-125 | P3 | Caja (cobrar) | Al cobrar desaparecía el socio de la vista: no se podía confirmar a quién se asociaba la compra. | Recorrido | Resuelto: "Socio: nombre" en el panel de cobro |
| UX-126 | P3 | Caja | Sin socio indicado, la caja no avisaría que un producto del carro tiene oferta "solo socios". | Recorrido incompleto | Descartado: ya existe ("Si es socio del club ahorra $398 más.", `caja-aviso-socio.png`); el recorrido inicial no lo mostró porque el chocolate se agregó con socio |
| UX-127 | P3 | Caja e Inventario en 320 px | El texto de ayuda de los buscadores queda cortado ("Nombre o có", "…marca o có"). | `despues-menu-320px.png` | Resuelto (aprobado por Ivan el 05-12-2026): Inventario dice "Nombre, marca o código"; en la caja, bajo 340 px el botón se ve "+ Monto" (el nombre accesible sigue siendo "+ Monto libre") |

### Cambios realizados
- `admin.css`: `--ok` más oscuro; bloque "Auditoría UX 05-12-2026" con navegación de tablet, cabecera no pegada en horizontal, barra inferior en ≤ 360 px, `.back-link` y foco de `.pos-done` / `.pos-checkout`.
- `offers.css`: fila del socio a todo el ancho con flecha; celular sin cortes.
- `PosPage.tsx`: foco al panel de cobro y al aviso de venta registrada; socio visible al cobrar.
- `OffersPage.tsx`: `toInput` devuelve `{ field, message }`; error bajo el campo y foco al campo.
- `ClubPage.tsx`, `UsersPage.tsx`, `CategoriesPage.tsx`: enlace "← Ajustes".
- `format.ts` (`productTitle`) y `backend/app/services/pos.py` (`product_label`): sin partes repetidas. Pruebas nuevas en `format.test.ts` y `backend/tests/test_pos_label.py`.

### Verificación (antes → después)
- axe en 11 pantallas × 4 anchos: sin violaciones graves ni críticas (antes 0 en pantallas vacías, pero 1 grave con el carro con ofertas). Queda `page-has-heading-one` (UX-112) y `empty-table-header` menor en Mercado.
- Recorridos en celular: carro, socio y cobro sin violaciones (antes `color-contrast` grave); foco tras confirmar en "Venta registrada" (antes `body`); error de oferta con foco en "Nombre" (antes en el botón).
- Sin scroll horizontal en 320, 360, 390, 768, 1280 px ni en horizontal; navegación en una línea a 740 y 768 px (antes dos); ningún rótulo cortado a 320 px.
- Pruebas: Vitest 70/70, pytest 177/177, Playwright E2E 6 pasan y 2 omitidas (igual que antes), `tsc -b` y `eslint` sin errores.
- No probado: lector de pantalla real, Lighthouse, la app publicada (requiere sesión) y la vista de un vendedor con sesión real (en local todos entran como administrador).

### Pendiente
UX-112 y UX-114, ver `UX_ROADMAP.md`.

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
