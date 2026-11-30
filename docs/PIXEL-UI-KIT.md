# Pixel UI Kit — Agent HQ

Sistema de interfaz propio de Agent HQ. **Única referencia artística**: la ilustración de la oficina submarina (cozy, pixel art, oceánica, adorable, inmersiva). No hereda nada del Design System de Whalemate, de MUI ni de whalemate-ui. La interfaz es una extensión de la oficina: un videojuego cozy que funciona como herramienta de productividad.

Implementación: `apps/hq/src/ui/` (`theme.css`, `kit.tsx`, `icons.tsx`). Sin librerías de UI de terceros.

## 1. Principios
1. **Mismo mundo**: ventanas, botones e íconos parecen objetos de la oficina (paneles de vidrio marino, marcos de madera oscura, luz cálida de lámpara).
2. **Pixel honesto**: bordes con esquinas escalonadas, sin redondeos ni sombras difusas; una unidad de pixel (`--px` = 3 px de pantalla).
3. **Legible primero**: la fuente pixel se usa en tamaños donde se lee sin esfuerzo; datos largos (JSON, logs) en monoespaciada.
4. **Estados reales**: color y animación de un estado siempre corresponden a un estado del motor.
5. **Accesible**: foco visible (línea punteada amarilla), navegación por teclado, `prefers-reduced-motion`, contraste AA para texto.

## 2. Tokens
| Grupo | Tokens |
|---|---|
| Superficies | `--abyss` fondo, `--deep` panel, `--panel-2` tarjeta, `--panel-inset` campos y áreas hundidas |
| Bordes | `--line` (#2F5FB8) luz, `--line-lo` (#14162A) sombra, `--sky` brillo interior |
| Texto | `--pearl` principal, `--haze` secundario, `--mist` apagado |
| Acentos | `--lamp` (#FFE27A) primario/selección · `--teal` éxito · `--coral` peligro · `--amber` advertencia · `--orchid` replay · `--mint` sandbox |
| Estados de agente | idle `--haze` · working `--aqua` · thinking `--orchid` · collaborating `--lamp` · waiting `--amber` · needs_approval `--coral` · completed `--teal` · error `--ember` |
| Movimiento | `--t-fast` 120 ms, `--t-med` 220 ms, siempre con `steps()` (animación por cuadros) |

La paleta completa es la de [PIXEL-ART-SPEC.md](PIXEL-ART-SPEC.md) §2.

## 3. Tipografía
| Uso | Fuente | Tamaño |
|---|---|---|
| Títulos (`.h1`, `.h2`), pestañas y dock | **Pixelify Sans** (400/600/700) | 15–26 px |
| Texto, etiquetas, botones, formularios y tablas | **Nunito** (400/600/700/800), legible en tamaños chicos | 13–17 px |
| Etiquetas y rótulos | **Silkscreen** (mayúsculas, tracking +1) | 11 px |
| Datos técnicos | monoespaciada del sistema | 13 px |

Ambas fuentes se sirven localmente (npm `@fontsource/*`), sin llamadas a internet.

## 4. Componentes
| Componente | Clase / componente | Notas |
|---|---|---|
| Marco pixel | `.px-frame`, `.px-frame.thick` | Esquinas escalonadas con sombras apiladas; `thick` agrega contorno y sombra de caída |
| Área hundida | `.px-inset` | Campos, logs, contenido largo |
| Textura | `.px-texture` | Burbujas sutiles en paneles |
| Ventana | `<Window>` | Barra de título degradé mar, ícono en lámpara, cierre con Esc, animación `pop` por pasos |
| Botones | `.btn` + `primary` `ok` `danger` `violet` `ghost` `on` `sm` `icon` | Bisel claro/oscuro, se hunde al presionar |
| Pestañas | `<Tabs>` | Seleccionada en amarillo lámpara, con badge |
| Formularios | `.input` `.select` `.textarea` `<Toggle>` | Hundidos; foco amarillo |
| Chips y estados | `.chip`, `<StatePill>` | El punto parpadea en working/thinking/collaborating |
| Medidores | `<Meter>` | Segmentados; cambian a ámbar ≥70 % y coral ≥90 % |
| Globos y chat | `.bubble`, `.bubble.me`, `.bubble.sys` | Mismo lenguaje que los globos de la oficina |
| Tooltips | `data-tip` | Caja tinta con borde lámpara |
| Notificaciones | `<ToastProvider>` | Entrada lateral por pasos |
| Banners de modo | `.banner.sandbox/.rest/.replay/.stopped/.locked` | Siempre visibles bajo la barra superior |
| Confirmación | `<Confirm>` | Para acciones con consecuencias (detener, cerrar) |
| Íconos | `<Icon name>` | Grillas 12×12 → SVG nítido; dos colores (`currentColor` + acento) |
| Avatar | `<WhaleAvatar>` | Ballenita de UI, independiente de los sprites de la oficina |

## 5. Layout
La **oficina es la pantalla principal** y ocupa toda la ventana. La interfaz es un HUD de juego:
- **Barra superior**: placa "Whalemate Agent HQ", selector de modo (Working 🔒 / Sandbox / Rest, con duración), consumo del día, bandeja con badge, detener/reanudar, cerrar.
- **Banners**: estado del modo, replay, pausa o freno de emergencia.
- **Ventana lateral**: secciones (Bandeja, Tareas, Agentes, Iniciativas, Conocimiento, Consumo, Actividad, Ajustes) o el panel de la ballenita seleccionada.
- **Dock inferior**: accesos a las secciones, como una barra de herramientas de juego.
- **Objetos de la oficina** abren secciones: buzón → Bandeja, biblioteca → Conocimiento, pantalla Mission Log → Tareas.

## 6. Microinteracciones
- Hover: brillo +12 % y elevación de 1 px. Presión: el botón baja `--px`.
- Aparición de ventanas y toasts en 4 pasos.
- Estados activos con parpadeo en 2 pasos (deshabilitado con movimiento reducido).
- Sin transiciones suaves continuas: todo avanza en pasos, como sprites.

## 7. Assets de interfaz a producir (para reemplazar lo generado por código)
| Asset | Formato | Prioridad |
|---|---|---|
| Marco de ventana 9-slice (madera/vidrio marino) | PNG 48×48, borde 12 px | P1 |
| Botón 9-slice (normal, hover, presionado, deshabilitado) × variantes | PNG 24×24, borde 6 px | P1 |
| Set de íconos 16×16 (los 30 actuales + específicos de herramientas) | Atlas PNG + JSON | P1 |
| Placa de título "Whalemate Agent HQ" (cartel de la referencia) | PNG | P1 |
| Cursor pixel (normal, puntero, arrastre) | PNG 32×32 | P2 |
| Fondos de panel con textura de burbujas | PNG tileable 64×64 | P2 |

El kit usa CSS para todo esto hoy, así que reemplazarlo por PNG 9-slice es opcional y progresivo (`border-image`).
