# Roadmap UX/UI — SIM

> Prioridad = severidad × alcance ÷ esfuerzo. Última actualización: 28-11-2026.

## Ahora
| ID | Mejora | Sev. | Esfuerzo | Notas |
|---|---|---|---|---|
| UX-106 | Confirmar en sim.eunomi.cl que la hora de las ventas coincide con la hora real | P2 | S | El arreglo ya cubre ambos casos; falta mirarlo con sesión. |

## Después
| ID | Mejora | Sev. | Esfuerzo | Notas |
|---|---|---|---|---|
| UX-113 | No repetir la marca en el nombre del producto en caja y listas | P3 | S | `productTitle` en `format.ts`. |
| UX-112 | Título de cada pantalla como `h1` y subtítulos un nivel abajo | P3 | M | Toca 14 pantallas y pruebas que buscan `level: 2`. |
| UX-114 | Botones para ordenar columnas de al menos 44 px de alto | P3 | S | |

## Requiere decisión o fuera de este repositorio
| ID | Mejora | Sev. | Notas |
|---|---|---|---|
| UX-115 | Destacar y filtrar productos sin stock o con poco stock | P2 | Es una función nueva: definir qué es "poco" (¿por producto?). |
| UX-116 | Nombre en la cabecera: "Inventario y precios" ya no describe la caja | P3 | Cambio de marca: decide Ivan. |

## Hecho
| Fecha | ID | Cambio | Commit |
|---|---|---|---|
| 28-11-2026 | UX-101 a UX-111, UX-116 (README) | Ver `UX_AUDIT.md`, AUD-2026-11-28 | rama `claude/project-thread-o1feyv` |
