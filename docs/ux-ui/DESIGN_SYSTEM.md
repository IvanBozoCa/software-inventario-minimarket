# Sistema de diseño — SIM

> Fuente de verdad de tokens: `frontend/src/admin.css` (bloques `:root` y `@media (prefers-color-scheme: dark)`). `frontend/src/index.css` es la plantilla de Vite y `admin.css` la sobrescribe. Última revisión: 05-12-2026.

## 1. Identidad
- Marca: cuadro "SIM" + "Caja e inventario" (antes "Inventario y precios", cambiado el 03-12-2026). Tono: español de Chile, tuteo, frases cortas ("Vendes como…", "Cobrar", "Volver al carro").
- Montos en pesos chilenos sin decimales (`formatClp`); horas en hora de Chile, formato 24 h (`formatTime`).

## 2. Tokens
| Token | Claro | Oscuro | Uso |
|---|---|---|---|
| `--app-bg` | #f4f4f7 | #0f1014 | Fondo de página |
| `--surface` | #ffffff | #18191f | Tarjetas y campos |
| `--border` | #e3e2e8 | #2c2e38 | Bordes decorativos (tarjetas, separadores) |
| `--field-border` | #858091 | #77738a | Borde de campos (`input`, `select`, `textarea`) |
| `--text` | #5d5867 | #a3a6b1 | Texto secundario |
| `--accent-text` | #7a1fc2 | #d8b4fe | Acción principal, foco, activo |
| `--ok` / `--warn` / `--danger` | #17633d / #9a5b00 / #b3261e | — | Estados y chips (`--ok` oscurecido el 05-12-2026 para pasar 4,5:1 sobre `--ok-bg`) |
| `--radius` | 12px | | Tarjetas |

Contraste medido (WCAG): `--text`/`--surface` 6,87:1 · `--text`/`--app-bg` 6,26:1 · `--accent-text`/blanco 7,49:1 · `--ok`/blanco 7,27:1 y /`--ok-bg` sobre `--app-bg` 5,64:1 · `--warn` 5,43:1 · `--danger` 6,54:1 · `--field-border`/blanco 3,82:1 y /`--app-bg` 3,48:1 · `--border`/blanco 1,29:1 (solo decorativo, no usar para límites de controles).

Tipografía base 16 px, interlineado 1,5. Puntos de quiebre: ≤ 360 px barra inferior compacta · ≤ 720 px cabecera de una línea y barra de navegación inferior fija · 721–1100 px navegación con nombres cortos (`nav-short`) · alto ≤ 480 px cabecera no pegada.

## 3. Componentes
| Componente | Archivo / clase | Notas |
|---|---|---|
| Alerta | `components/Alert.tsx` | `kind` ok/danger; anunciada |
| Edición rápida | `components/QuickEdit.tsx`, `.quick-edit` | El nombre accesible incluye el valor visible |
| Escáner de una lectura | `components/BarcodeScanner.tsx` | Cámara + opción de foto |
| Escáner continuo | `components/ContinuousScanner.tsx`, `.pos-camera` | Sin opción de foto: pasar `fallback` con la alternativa de esa pantalla |
| Chips de filtro | `FilterChip` en `InventoryPage.tsx`, `.filter-tabs` | `aria-pressed`; contador con paréntesis ocultos |
| Volver a la sección | `a.back-link` ("← Ajustes", "← Inventario") | Arriba del título en subpantallas; 44 px de alto |
| Error de campo | `.field-error` + `aria-invalid` + `aria-describedby` | Bajo el campo; al enviar, el foco va al campo (ver `OffersPage.tsx`) |
| Texto solo para lector | `.visually-hidden` | El contenedor debe tener `position: relative` si hace scroll |

## 4. Patrones de contenido
- Errores: qué pasó y qué hacer ("No se encontró una cámara en este equipo. Busca los productos por nombre.").
- Nada de `aria-label` que reemplace un texto visible distinto (WCAG 2.5.3); si hace falta más contexto, el nombre debe empezar o contener lo visible.

## 5. Brechas conocidas
- No hay `h1` (UX-112). Botones de ordenar columnas pequeños (UX-114). Otros formularios aún muestran errores solo al final (aplicar el patrón de Ofertas).
