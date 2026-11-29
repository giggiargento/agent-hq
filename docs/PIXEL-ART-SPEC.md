# Pixel Art Design System — Underwater Office

Especificación para producir e integrar los recursos visuales de la oficina submarina. Todo asset que la cumpla puede reemplazar a uno provisional **sin tocar código**: mismo nombre, mismo formato, mismos puntos de anclaje.

Herramientas recomendadas: **Aseprite** (sprites y animaciones) y **Tiled** (mapas de salas). Las fuentes viven en `art/` y los exportados en `apps/hq/public/assets/`.

---

## 1. Proyección y escala

| Parámetro | Valor |
|---|---|
| Proyección | Isométrica **2:1** (dimétrica de pixel art): las líneas diagonales avanzan 2 px en X por cada 1 px en Y |
| Tile de piso | **64 × 32 px** (rombo) |
| Altura de pared | 96 px por encima del borde del tile (3 "pisos" de 32 px) |
| Celda de personaje | **80 × 80 px** por frame (espacio de diseño de 64 unidades × 1,25) |
| Tamaño visual de la ballenita | ~48 px de alto y ~44 px de ancho (cuerpo), ~58 px con la cola dentro de la celda |
| Escala de render | Entera, **×1 o ×2** según la ventana (zoom de cámara 1–3). Sin suavizado (`pixelArt: true`) |

> **Decisión de resolución (Fase 2)**: para conservar la riqueza de la referencia (sombreado, brillos, mejillas, accesorios legibles) se adopta **64 × 64 por personaje y tile de 64 × 32**. La app incluye un **Sprite Lab** (Ajustes → Sprite Lab) que muestra la misma ballenita a 32, 48 y 64 px junto a una sección de oficina, para validar antes de producir el set completo. Si se eligiera 48 × 48, todo lo demás de esta especificación se mantiene escalando las medidas por 0,75.

> **Decisión de resolución (iteración de calidad de arte)**: la ballenita pasa a **80 × 80** (el tile del mundo sigue en 64 × 32). Comparando el mismo generador a 64 y 80 px: a 64 los ojos quedan en 3×4 px y los anteojos/antiparras los aplastan; a 80 los ojos son 4×5 con brillo de 1 px, el rubor es un óvalo, los aros de los accesorios conservan la redondez y la cara sigue legible con cualquier accesorio. La ballenita queda un poco más grande respecto de los escritorios, más cerca de la referencia. El Sprite Lab muestra 32 / 48 / 64 (escala de tile equivalente) y 80 (tamaño del juego, junto al tile real 64 × 32). Todas las medidas de diseño se expresan en un espacio de 64 unidades y se rasterizan a 80 px (factor 1,25).
| Grilla de objetos | Huella (*footprint*) en tiles: 1×1, 2×1, 2×2, 3×2… |
| Luz | Desde arriba a la izquierda. Caras izquierdas más claras, caras derechas más oscuras, sombra de contacto al pie |

Regla de oro: **un píxel del asset es siempre un píxel del mundo**. No se escalan assets por separado.

## 2. Paleta

Paleta limitada de 36 colores (archivo fuente: `art/palette/underwater-36.gpl`; también `.ase` y `.hex`). Todos los assets usan solo estos colores, salvo las variantes de cuerpo de las ballenitas, que se generan por intercambio de paleta (ver §6).

| Grupo | Colores |
|---|---|
| Océano profundo | `#0B1030` `#121A4A` `#1B2B6B` `#23408F` `#2F5FB8` `#3E86D6` `#5CB3EA` `#9BDCF5` |
| Agua y algas | `#0F5E6B` `#1A8C8C` `#39C2B0` `#8EF0D8` `#2E7D4F` `#5DBB63` |
| Coral y violeta | `#3A1F5C` `#5A2A7A` `#8A3FB0` `#C46BE0` `#F08AC8` `#FF6F91` `#FFB3C7` |
| Luz cálida | `#FFE27A` `#FFB347` `#F27A2E` |
| Madera | `#3B2422` `#6B4130` `#A8704A` `#D39A68` |
| Neutros | `#14162A` `#2C3150` `#4A5275` `#7A84A8` `#B4BEDC` `#E4ECF7` `#FFFFFF` |
| Piso (bajo contraste) | `#424A6C` (junta de 1 px) `#4F587C` `#465079` (variación suave por baldosa) |
| **Rampa de cuerpo** (reservada) | `#1B2450` (contorno) `#3F6FD8` `#6E9BF0` `#A9C6FF` · panza `#F2F6FF` |

- **Contorno**: los personajes llevan contorno de color oscuro de su rampa (no negro puro). Los objetos usan contorno selectivo.
- **Colores de interfaz** (fuera del arte): el primario Whalemate `#002DF0` se usa solo para selección y foco de la UI dentro de la escena; alerta `#FF5630`; éxito `#22C55E`.
- **Modos**: Rest y Sandbox se logran con overlays de iluminación (§3), no con versiones redibujadas de cada asset.

## 3. Capas de profundidad (orden de dibujo)

| # | Capa | Contenido | Orden interno |
|---|---|---|---|
| 0 | `ocean_far` | Fondo de océano (parallax 0.2) | fijo |
| 1 | `ocean_mid` | Peces y ballenas lejanas, ruinas (parallax 0.5) | fijo |
| 2 | `walls_back` | Paredes traseras y ventanales | por tile |
| 3 | `floor` | Tiles de piso | por tile |
| 4 | `floor_decor` | Alfombras, sombras pintadas, marcas | por tile |
| 5 | `world` | **Objetos y personajes**, ordenados por la Y del punto de anclaje (y-sort) | dinámico |
| 6 | `walls_front` | Barandas y paredes delanteras (se vuelven translúcidas si tapan a una ballenita) | por tile |
| 7 | `fx` | Burbujas, partículas, destellos | dinámico |
| 8 | `world_ui` | Globos, nombres, anillo de selección | dinámico |
| 9 | `lighting` | Overlay de modo (día, noche, sandbox, detenido) y luces puntuales | fijo |
| — | HUD | Interfaz React por encima del canvas (fuera del arte) | — |

## 4. Puntos de anclaje

| Tipo | Anclaje (pivot) |
|---|---|
| Personaje | **Pie, centrado**: píxel (40, 72) de la celda de 80×80 (punto de diseño 32, 58). Es el punto que toca el piso y define el y-sort |
| Objeto | **Vértice inferior del rombo de su huella** (punto más bajo en pantalla) |
| Tile de piso | Vértice superior del rombo (convención de Tiled) |
| Globo / nombre | 8 px por encima del punto `head` del personaje |

En Aseprite, el pivot se marca con un **slice** llamado `pivot` (1×1 px). Se exporta automáticamente al JSON.

### Puntos de accesorios (por frame)
Para no redibujar cada accesorio en cada frame, cada frame de la ballenita marca dónde se apoyan. Se usa una capa `anchors` (oculta en el export de imagen y exportada como datos) con píxeles marcadores:

| Punto | Color marcador | Uso |
|---|---|---|
| `head` | `#FF0000` | Gorros, auriculares |
| `eyes` | `#00FF00` | Anteojos, antiparras, visor |
| `fin` | `#0000FF` | Objetos en la aleta: taza, portapapeles, laptop |
| `back` | `#FFFF00` | Mochila o tanque (dibujado detrás del cuerpo) |

## 5. Animaciones de la ballenita

Direcciones isométricas: **SE, SW, NE, NW**. Se dibujan **SE y NE**; SW y NW se obtienen por espejo horizontal. Hay que evitar detalles asimétricos en el cuerpo; si un accesorio los necesita, se dibujan las 4 direcciones.

| Animación | Frames | FPS | Loop | Direcciones | Uso (estado del motor) |
|---|---|---|---|---|---|
| `idle` | 8 | 5 | sí | SE, NE | idle (respiración + parpadeo + vaivén de cola) |
| `walk` | 6 | 10 | sí | SE, NE | desplazamiento (saltitos con squash & stretch) |
| `sit` | 3 | 8 | no | SE, NE | transición a sentarse |
| `type` | 4 | 10 | sí | SE (hacia la cámara, detrás del escritorio), NE | working (toques de aleta) |
| `think` | 6 | 4 | sí | SE, NE | thinking (inclina la cabeza, mira arriba, aleta al mentón) |
| `talk` | 4 | 6 | sí | SE, NE | collaborating |
| `wait` | 4 | 4 | sí | SE, NE | waiting (golpecitos de cola) |
| `raise_fin` | 4 | 6 | sí | SE | needs_approval |
| `celebrate` | 8 | 12 | no → idle | SE | completed (anticipación, salto, aterrizaje, destellos) |
| `sad` | 2 | 3 | sí | SE | error |
| `sleep` | 4 | 2 | sí | SE (en puf) | Rest |
| `read` | 4 | 4 | sí | SE, NE | biblioteca (idle) |
| `sip` | 4 | 4 | sí | SE | café (idle) |

Total de la base: **100 frames** (con 2 direcciones dibujadas).

**Escritorios**: la ballenita se sienta **detrás** del escritorio mirando a la cámara (SW = espejo de SE); el monitor está sobre la mitad izquierda del escritorio, la silla queda detrás de la ballenita (respaldo trasero `chair-office-back-n`, o `chair-office-back-w` en la consola de operaciones, donde el Orchestrator mira al SE). El respaldo nunca tapa la cara. `sleep` incluye las "z" flotantes dentro del frame.

**Anclajes de accesorios (celda 80×80, frame de reposo)**: `head` = cima de la cúpula, ≈ (41, 26) en SE y (39, 26) en NE; `eyes` = punto medio entre los ojos, ≈ (51, 46) en SE; `fin` = punta de la aleta cercana (varía por frame). Los accesorios de cabeza se apoyan sobre la cúpula por encima de la línea de los ojos y las lentes de anteojos/antiparras son transparentes: nunca tapan ojos ni rubor.

**Expresiones** (opcional, capa `face`): `neutral`, `happy`, `focused`, `worried`, `sleepy`. Se combinan con cualquier animación.

## 6. Personalización y accesorios

La apariencia es independiente del rol y se define en `presentation.yaml`:

```yaml
avatar:
  body: blue            # blue | teal | lilac | navy | coral (intercambio de la rampa de cuerpo)
  head: headset         # none | headset | cap | beanie | captain-hat | goggles-up
  eyes: glasses         # none | glasses | round-glasses | goggles | visor
  fin: mug              # none | mug | clipboard | laptop | book
  back: none            # none | oxygen-tank | backpack
  desk: { theme: plants, items: [lamp, books] }
```

- **Variantes de cuerpo**: se dibuja una sola vez con la rampa reservada (§2); el motor genera las variantes reemplazando esos colores exactos al cargar. Cada variante es un mapeo de 5 colores definido en `art/palette/body-variants.json`.
- **Accesorios**: un sprite por accesorio y dirección (SE, NE), anclado al punto correspondiente del frame. Animación propia opcional (por ejemplo, el vapor de la taza).
- **Escritorio personalizable**: base de escritorio común + ítems decorativos en ranuras.

## 7. Formato de exportación

| Ítem | Formato |
|---|---|
| Imagen | PNG RGBA de 8 bits, sin compresión con pérdida, sin alfa premultiplicado |
| Atlas | **JSON Hash** (compatible con Phaser), exportado desde Aseprite: *Sheet type: Packed*, *Trim: off* para personajes, *on* para objetos, *Border padding 1*, *Shape padding 1*, *Extrude 1* para tiles |
| Tags | Cada tag de Aseprite es una animación: `{animacion}_{direccion}` (ej. `walk_se`) |
| Tamaño máx. de atlas | 2048 × 2048 |
| Fuente | `.aseprite` versionado en `art/source/` |
| Mapas | Tiled `.tmx` (isométrico, tile 64×32) exportado a `.json` |

## 8. Convenciones de nombres y estructura

```
art/
  palette/       underwater-36.gpl · underwater-36.ase · body-variants.json
  source/
    characters/  whale-base.aseprite
    accessories/ head-headset.aseprite · eyes-glasses.aseprite · fin-mug.aseprite …
    props/       desk-basic.aseprite · chair-office.aseprite · plant-coral-01.aseprite …
    tiles/       floor-tiles.aseprite · walls.aseprite
    fx/          bubbles.aseprite · zzz.aseprite · sparkle.aseprite
    ui/          bubble-icons.aseprite · selection-ring.aseprite
  maps/          room-desks-4.tmx · room-meeting.tmx · room-library.tmx · room-lounge.tmx
                 room-ops-center.tmx · room-coffee.tmx · corridor.tmx · expansion-desks-4.tmx · office.tmx
apps/hq/public/assets/
  characters/whale-base.png + .json
  accessories/accessories.png + .json
  props/props.png + .json
  tiles/tiles.png + .json
  fx/fx.png + .json
  ui/world-ui.png + .json
  maps/*.json
```

- Archivos y frames en **kebab-case**; animaciones en **snake_case** con sufijo de dirección: `whale-base` · `walk_se` · `raise_fin_se`.
- Nombre de frame en el atlas: `{asset}/{animacion}_{direccion}/{nn}` → `whale-base/walk_se/03`.
- Props: `{categoria}-{nombre}-{variante}` → `plant-coral-02`, `desk-basic`, `screen-mission-log`.
- Objetos de Tiled con propiedades: `sprite` (frame), `footprint` (`2x1`), `interact` (`desk_slot`, `seat`, `meeting_seat`, `rest_spot`, `coffee_spot`, `approval_box`, `library_spot`, `door`, `expansion_zone`) y `dir` (dirección de uso).

## 9. Mapas (Tiled)

- Orientación **isométrica**, tile 64×32, render order *right-down*.
- Capas: `floor`, `floor_decor`, `walls_back`, `collision` (tiles invisibles: caminable o no), `objects` (capa de objetos con props), `walls_front`, `points` (puntos de interacción).
- **Salas como prefabs** que se ensamblan en `office.tmx`. Una sala nueva se agrega sin modificar las demás.
- Cada `desk_slot` lleva `id` y orientación; la app asigna slots a agentes y habilita `expansion_zone` cuando no quedan libres.

---

## 10. Inventario de assets

Prioridad: **P0** = necesario para la primera versión (hoy con provisionales), **P1** = completa la experiencia, **P2** = enriquecimiento.

### Personajes
| Asset | Contenido | Prioridad |
|---|---|---|
| `whale-base` | 13 animaciones × 2 direcciones (§5), capa `anchors` | P0 |
| `whale-face` | 5 expresiones | P2 |
| `body-variants.json` | 5 variantes de cuerpo | P1 |

### Accesorios (2 direcciones c/u)
| Slot | Ítems | Prioridad |
|---|---|---|
| head | headset, cap, beanie, captain-hat, goggles-up | P1 |
| eyes | glasses, round-glasses, goggles, **visor (Sandbox)** | P1 (visor P0) |
| fin | mug (animado), clipboard, laptop, book | P1 |
| back | oxygen-tank, backpack | P2 |

### Tiles y estructura
| Asset | Variantes | Prioridad |
|---|---|---|
| Piso | baldosa azul ×3, alfombra ×2, madera ×2, rejilla de borde | P0 |
| Paredes | pared trasera, esquinas, columna, pared delantera baja | P0 |
| Ventanales | ventanal grande (3 tiles), arco, ojo de buey | P0 |
| Barandas y pasarela | baranda recta, esquina, escalera | P1 |

### Mobiliario y objetos (huella entre paréntesis)
| Asset | Prioridad |
|---|---|
| `desk-basic` (2×1) + `chair-office` (1×1) + `monitor` (estados: apagado, código, gráfico, alerta) | P0 |
| `ops-center-console` (3×2) del Orchestrator con pantallas | P0 |
| `meeting-table` (2×2) + 4 asientos | P0 |
| `beanbag` ×3 colores (1×1) | P0 |
| `bookshelf` ×2 (2×1), `reading-armchair` | P1 |
| `coffee-bar` (3×1), `coffee-machine`, `stool` | P1 |
| `approval-box` (buzón, 1×1, estados: vacío / con pendientes) | P0 |
| `screen-agent-pod` y `screen-mission-log` (pantallas de pared con texto dinámico) | P1 |
| Plantas: corales ×4, algas ×3 (animadas 4 frames), macetas ×2 | P1 |
| Lámparas colgantes (animación de brillo 2 frames) | P1 |
| Acuario o pecera, cofre, concha decorativa | P2 |
| Cartel "WHALEMATE AGENT HQ", cartel "SANDBOX" | P1 |
| Sticker `PRUEBA` (overlay para objetos de sandbox) | P0 |

### Ambiente y efectos
| Asset | Frames | Prioridad |
|---|---|---|
| Océano: fondo lejano (1024×512 tileable) y medio | — | P0 |
| Peces ×3 especies (nado 4f), ballena lejana (8f) | — | P1 |
| Burbujas (6f), destello (4f), zzz (4f), pasos de agua (3f) | — | P1 |
| Overlays de iluminación: día, noche, sandbox, detenido | — | P0 (generados por código en v1) |

### UI dentro del mundo
| Asset | Prioridad |
|---|---|
| Globo base (9-slice) | P0 |
| Íconos de globo 16×16: pensar, código, Linear, calendario, Figma, documento, búsqueda, delegar, espera, alerta, check, zzz, aprobación | P0 |
| Anillo de selección (animado 4f), sombra de contacto, etiqueta de nombre (9-slice) | P0 |

**Estimación**: ≈ 80 frames de ballenita + ≈ 40 de accesorios + ≈ 35 props + ≈ 25 tiles + ≈ 40 de efectos e íconos.

## 11. Provisionales

La app incluye assets provisionales generados por código con estos mismos nombres, tamaños y anclajes (formas simples, paleta oficial), marcados con un punto magenta en una esquina. Reemplazar un PNG/JSON en `apps/hq/public/assets/` por el definitivo no requiere cambios de código. Checklist de entrega por asset:

- [ ] Usa solo colores de la paleta (las variantes de cuerpo, solo con la rampa reservada)
- [ ] Celda, huella y pivot según §1 y §4
- [ ] Tags de animación y frames según §5
- [ ] Capa `anchors` presente (personajes)
- [ ] Exportado con el preset de §7 y con el nombre de §8
