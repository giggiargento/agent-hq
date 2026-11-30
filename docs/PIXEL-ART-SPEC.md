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
| Tamaño visual de la ballenita | esfera de ~51 px de alto × ~49 px de ancho (cuerpo) + cola; el chorro (capa aparte) suma ~16 px sobre la cabeza |
| Escala de render | Entera. El zoom mínimo es el menor entero con el que la vista cabe **dentro del interior** (en 1600×960 → ×2, inmersivo); máximo = max(3, mínimo+1). Sin suavizado (`pixelArt: true`) |
| Cámara | Siempre **dentro de la oficina**: el encuadre sigue la forma de rombo de la sala (como mucho un poco de techo sobre las paredes y un poco más allá del borde del piso). Fuera de la sala se dibuja el interior en sombra (techo y laterales `#00103D` / `#06155E`); el océano solo se ve por las ventanas. Corales y algas fijos a los bordes de la pantalla enmarcan la escena (tamaño constante en pantalla) |
| Composición (pase 5, según `docs/art/concept-reference.webp`) | Paredes de **144 px** de piedra azul oscura con ventanales arqueados (océano profundo con silueta de ballena, columnas hundidas y cardumen); piso de **pizarra azul-gris** sin madera; café + pizarra "COFFEE & CODE" arriba a la izquierda con puesto de barista; letrero neón "WHALEMATE AGENT HQ" con la mascota; ballena de neón y tableros grandes AGENT POD / MISSION LOG (texto 2×, legible al zoom por defecto) en la pared derecha; **sin consola central**: el Orchestrator trabaja en un escritorio normal bajo los tableros; escritorios en 3 grupos de pares juntos, cada uno con libros, lámpara o vela, planta y taza, y pilas de libros y velas entre ellos; corales en macetas en el alféizar; bombillas cálidas colgando del borde superior (fijas a la pantalla); bibliotecas a lo largo del borde derecho; lounge con puffs violetas, alfombra, mesita, caracola y estrella de mar abajo a la izquierda; sala de reuniones abajo a la derecha; buzón de aprobaciones cerca de la entrada; pared frontal bajo la pasarela con ojo de buey animado con peces (`porthole-fish/{0..7}`, 5 fps). Todo definido en `world/layout.ts` |

> **Decisión de resolución (Fase 2)**: para conservar la riqueza de la referencia (sombreado, brillos, mejillas, accesorios legibles) se adopta **64 × 64 por personaje y tile de 64 × 32**. La app incluye un **Sprite Lab** (Ajustes → Sprite Lab) que muestra la misma ballenita a 32, 48 y 64 px junto a una sección de oficina, para validar antes de producir el set completo. Si se eligiera 48 × 48, todo lo demás de esta especificación se mantiene escalando las medidas por 0,75.

> **Decisión de resolución (iteración de calidad de arte)**: la ballenita pasa a **80 × 80** (el tile del mundo sigue en 64 × 32). Comparando el mismo generador a 64 y 80 px: a 64 los ojos quedan en 3×4 px y los anteojos/antiparras los aplastan; a 80 los ojos son 4×5 con brillo de 1 px, el rubor es un óvalo, los aros de los accesorios conservan la redondez y la cara sigue legible con cualquier accesorio. La ballenita queda un poco más grande respecto de los escritorios, más cerca de la referencia. El Sprite Lab muestra 32 / 48 / 64 (escala de tile equivalente) y 80 (tamaño del juego, junto al tile real 64 × 32). Todas las medidas de diseño se expresan en un espacio de 64 unidades y se rasterizan a 80 px (factor 1,25).
| Grilla de objetos | Huella (*footprint*) en tiles: 1×1, 2×1, 2×2, 3×2… |
| Luz | Desde arriba a la izquierda. Caras izquierdas más claras, caras derechas más oscuras, sombra de contacto al pie |

Regla de oro: **un píxel del asset es siempre un píxel del mundo**. No se escalan assets por separado.

## 2. Paleta

Paleta limitada de 36 colores (archivo fuente: `art/palette/underwater-36.gpl`; también `.ase` y `.hex`). Todos los assets usan solo estos colores, salvo las variantes de cuerpo de las ballenitas, que se generan por intercambio de paleta (ver §6).

| Grupo | Colores |
|---|---|
| **Azules Whalemate** (columna vertebral de los tonos fríos) | primary darker `#00103D` · secondary darker `#091A7A` · primary dark `#0921CA` · secondary dark `#1939B7` · **primary main `#002DF0`** · secondary main `#0266F2` · primary light `#89B3F8` · primary lighter `#E3EFFF` |
| Info (cian) Whalemate | `#003768` `#006C9C` `#00B8D9` `#7DDFF0` `#CAFBFD` |
| Océano profundo (claves `o0…o7`) | `#00103D` `#06155E`* `#091A7A` `#1939B7` `#2453D6`* `#0266F2` `#89B3F8` `#E3EFFF` (*intermedios derivados) |
| Agua y algas (`w0…w3` = info) | `#003768` `#006C9C` `#00B8D9` `#7DDFF0` · algas `#2E7D4F` `#5DBB63` |
| Coral y violeta | `#3A1F5C` `#5A2A7A` `#8A3FB0` `#C46BE0` `#F08AC8` `#FF6F91` `#FFB3C7` |
| Luz cálida | `#FFE27A` `#FFB347` `#F27A2E` |
| Madera | `#3B2422` `#6B4130` `#A8704A` `#D39A68` |
| Neutros (gris azulado derivado) | `#0B1238` `#1D2A66` `#3A4D96` `#7690D4` `#B9CDF3` `#E3EFFF` `#FFFFFF` |
| Corales (pase 6) | Generador propio `assets/corals.ts`, estilo concepto: coral ramificado grueso con puntas redondeadas y poros (rosa/magenta), arbustos de lóbulos redondos (violeta/lavanda/periwinkle, algunos con centro brillante), kelp segmentado con hojas y puntas amarillas brillantes (verde/turquesa) y tubos pequeños de acento; cada pieza sombreada en 3–4 tonos (luz arriba-izquierda, interior oscuro) con contorno profundo y apoyada en roca de arrecife sólida (sin bases hexagonales). Ubicación: masas densas y mezcladas que **enmarcan** la pantalla (columna izquierda, borde derecho, esquinas inferiores) y racimos pequeños pegados a paredes/esquinas; adentro solo corales en maceta (alféizar, escritorios `deco-coral`, `pot-coral-01/02`). Nunca corales sueltos en el piso del centro ni en los pasillos. Hoja de inspección: `office-dev.html?view=corals` y `docs/art/corals-sheet.png` |
| Piso de pizarra azul-gris (bajo contraste) | `#4D5D93` (junta de 1 px) `#5869A1` (base) `#5F70A8` `#53649B` (variación suave por baldosa) |
| **Rampa de cuerpo** (reservada, periwinkle de la mascota, **igual para todas las ballenitas**) | `#2A3A8E` (contorno) `#6280DA` `#7F9BE8` `#B0C4F6` · panza `#F8FAFF` · sombra de panza `#DCE4F8` (6 colores). Las variantes `teal/lilac/navy/coral` son solo leves corrimientos de tono: los agentes se distinguen por accesorios y nombre |
| Chorro de agua | `#CAFBFD` (relleno) `#7DDFF0` (borde) `#00B8D9` (contorno inferior/derecho) + brillo blanco |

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

## 4b. Escala, apoyos y diseño de nivel (pase 6)

**Escala de referencia** (desde la ballenita, celda 80×80, ~48 px de alto): tile 64×32; escritorio 2×1 tiles con tapa a **19,5 px** (a la altura de la panza de la ballenita sentada, que se eleva 5 px en la silla); silla 1 tile, respaldo 25–27 px; monitor 18 px sobre la tapa; biblioteca 1×2 tiles y 74 px (≈1,5 ballenitas); maceta 12 px; farol de piso 21 px; pared 144 px (≈3 ballenitas).

**Reglas de anclaje y apoyo**
- Todo objeto se apoya en una superficie física: piso (z = 0), tapa de escritorio (objetos `deco-*` dibujados a 19,5 px dentro de su frame) o el piso con `z: -19` para esos mismos objetos en el suelo (pilas de libros, velas). Nada flota en el alféizar: las plantas bajo las ventanas son **jardineras** de piso.
- Pivot de objeto = vértice inferior de su huella; pivot de personaje = pies. Las sombras de contacto se anclan en el centro de la huella (`addContactShadow`), también en sillas, puffs, taburetes y faroles.
- Los props de varias celdas se cortan en franjas con la profundidad de su fila más adelantada; los objetos sobre el escritorio llevan `depthBias` ≥ 17 para quedar sobre todas las franjas.
- Cada brillo tiene una fuente visible: faroles de piso (pozo cálido + brillo), lámparas de escritorio y velas, pantallas, carteles y bombillas que cuelgan del techo (fuera de cuadro). Las celdas de los faroles no son caminables; la decoración nunca invade pasillos.
- **Vista de depuración** (solo dev, apagada por defecto): `office-dev.html?debug=1`, botón *debug view* o tecla **G**. Muestra pivots (rojo), huellas (verde), altura de apoyo de objetos elevados (amarillo), celdas bloqueadas (tinte rojo), puntos de interacción y orientación (azul), fuentes de luz (naranja) y, por ballenita, pivot de pies, anclajes por frame y área de clic (cian).

**Zonas** (asimétricas pero balanceadas, circulación A* libre): café + barista (arriba izquierda); centro de operaciones (escritorio del Orchestrator bajo los tableros AGENT POD / MISSION LOG y la ballena de neón); grupos de escritorios con pasillos entre ellos (par izquierdo, par derecho, par inferior y par de expansión); biblioteca (borde derecho); lounge con puffs (abajo izquierda); reuniones (abajo derecha); buzón de aprobaciones cerca de la entrada. Arquitectura: paredes de piedra con **pilares** entre los ventanales panorámicos, vigas de techo, pared frontal con ojo de buey apoyada en **cimientos de roca sobre el fondo marino**.

**Arrecife** (`assets/corals.ts`, `assets/reef.ts`): familias ramificado, cerebro, abanico, anémona, lóbulos, kelp y tubos. Cada grupo (`reefGroup`) se genera con su propia semilla (silueta, tamaño, orientación y color distintos, sin repeticiones regulares) sobre roca. Capas: **fondo** (océano y siluetas por las ventanas), **medio** (fondo marino con cimientos y grupos de arrecife alrededor de la oficina, rayos de luz desde la superficie, partículas), **frente** (masas de arrecife únicas fijas a los bordes de la pantalla). Adentro los corales solo viven en macetas, jardineras y acuarios.

**Técnica**: además de primitivas, máscaras rasterizadas por pieza con sombreado por píxel (3–4 tonos, luz arriba-izquierda, contorno profundo), semillas deterministas, sprites de **matriz de píxeles diseñada a mano** (farol de piso) y lienzos grandes pre-rasterizados (fondo marino) registrados como texturas. **Corte vertical** de validación: `office-dev.html?view=slice` (`docs/art/slice-v1.png`).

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

**Diseño basado en la mascota Whalemate** (pixel art): cuerpo casi esférico y rellenito, azul brillante y algo translúcido (rampa de la mascota) con un gran brillo especular suave arriba a la izquierda y un borde más claro del lado opuesto a la luz; contorno azul profundo (nunca negro). Cara: dos ojos **grandes** ovalados negros (6×8 px a 80) con brillo blanco de 2×2, bien separados, y una sonrisa curva simple; variante feliz con boca abierta y lengua rosa (`talk`, `celebrate`). Mejillas rosadas suaves (arte conceptual). Panza: óvalo blanco perla grande en la mitad inferior delantera con una sombra fría tenue abajo. Aletas laterales cortas y redondeadas. Cola con dos lóbulos redondeados levantada atrás. **Chorro** (firma de la mascota): capa aparte `whale-base/spout_{idle|big|tiny}/{nn}` (4 frames; idle 5 fps, big 10 fps en `celebrate`, tiny 2 fps en `sleep`), anclada en `head`; se oculta con gorros (`cap`, `beanie`, `captain-hat`) y se congela con movimiento reducido. Globos y badges se ubican por encima del chorro.

**Anclajes de accesorios (celda 80×80, frame de reposo)**: `head` = cima de la esfera, ≈ (42, 21) en SE y (38, 21) en NE; `eyes` = punto medio entre los ojos, ≈ (50, 45) en SE (ojos a ±7 unidades de diseño); `fin` = punta de la aleta cercana (varía por frame). Los gorros se apoyan sobre la esfera por encima de la línea de los ojos y las lentes de anteojos/antiparras son transparentes: nunca tapan los ojos.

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

- **Variantes de cuerpo**: se dibuja una sola vez con la rampa reservada (§2); el motor genera las variantes reemplazando esos colores exactos al cargar. Cada variante es un mapeo de 6 colores; desde el pase 5 todas son el mismo periwinkle de la mascota con corrimientos mínimos (el avatar de la UI, `WhaleAvatar`, usa los mismos colores).
- **Escritorio (pase 5)**: el monitor está en el extremo izquierdo del escritorio, girado hacia la ballenita sentada detrás: la pantalla (cara +u) la ven tanto la ballenita como la cámara; teclado y mouse del lado de la ballenita.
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
