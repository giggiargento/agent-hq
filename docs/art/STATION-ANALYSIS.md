# Estación submarina: análisis y plan de reconstrucción

Este documento acompaña el punto de aprobación de la reconstrucción visual. Compara la referencia (`docs/art/concept-reference.webp`) con la escena rechazada (`docs/art/office-working.png`) y describe la nueva composición (`apps/hq/src/office/station/**`, vista `office-dev.html?view=station`).

Capturas:
- `station-v1.png`: render completo, 640×640 nativo escalado ×2 con vecino más cercano.
- `station-vs-concept.png`: comparación lado a lado.
- `station-round-{1,3,5}.png`: rondas intermedias.
- `station-nav-debug.png`: grilla de navegación sobre el arte.

## 1. Diferencias estructurales (referencia vs. escena actual)

| Aspecto | Referencia | Escena actual (rechazada) |
|---|---|---|
| **Arquitectura** | Sala habitable con volúmenes distintos. A la izquierda, un saliente de roca/árbol cubierto de coral sobre el café. Al fondo, un ventanal panorámico **curvo** (vidrio cilíndrico) con marcos gruesos y parteluces que se curvan con el arco. A la derecha, un muro de piedra **curvo** con un entrepiso (pasarela con baranda) encima y una segunda abertura en arco. Al frente, un borde lobulado con baranda curva y un nivel inferior. | Plataforma rombo rectangular con paredes rectas de vidrio y piedra. Todo el borde es una línea recta isométrica. |
| **Perímetro** | El piso termina en un borde **curvo en S** (dos lóbulos) con un bordillo de luz, una baranda redondeada y, debajo, un muro de roca con un ojo de buey grande, bahías abiertas con cardúmenes y faroles. | Baranda recta y pared frontal plana con un ojo de buey chico. |
| **Cámara / encuadre** | Casi cuadrado, cámara **dentro** de la sala, cerca y algo picada. La sala llena el cuadro de borde a borde y no se ve vacío exterior. Arriba están los ventanales, a la izquierda el café, a la derecha los tableros y estantes, y abajo la baranda y el nivel inferior. | Encuadre apaisado y alejado, con la plataforma flotando y mucho piso vacío. |
| **Proporciones** | Escritorios grandes y gruesos (≈ 2,7 anchos de ballena, altura ≈ 0,8 ballena). Las ballenas son grandes y redondas, ≈ 60×48 px nativos. Hay pocos pasillos vacíos y mucha densidad. | Escritorios finos tipo losa, ballenas chicas y altas, mucho piso vacío. |
| **Zonas** | Café arriba a la izquierda (barra curva, espresso, taburetes, pizarra COFFEE & CODE, neón WHALEMATE AGENT HQ). Repisa bajo el ventanal. Escritorios en grupos orgánicos con orientaciones distintas. Tableros AGENT POD / MISSION LOG y ballena de neón en el muro derecho. Bibliotecas a la derecha. Puffs violetas y una mesita junto a la baranda abajo a la izquierda. | Filas idénticas de escritorios y zonas como rectángulos de alfombra. |
| **Arrecife** | Masas únicas que **enmarcan** los bordes: coral sobre el saliente arriba a la izquierda, kelp y coral a la izquierda, masas grandes en ambas esquinas inferiores y crecimiento en el pilar derecho y arriba a la derecha. Hay corales en macetas integrados al mobiliario y arrecife también detrás del vidrio. | El mismo sprite de coral repetido alrededor de la plataforma. |
| **Iluminación** | Agua turquesa luminosa. Luz cálida localizada en fuentes visibles: bombillas colgantes, lámparas, faroles y velas. Pantallas y neones fríos. Piso pulido con reflejos. | Interior oscuro y uniforme con poco contraste de fuentes. |
| **Mobiliario** | Escritorios de madera con pedestales de cajones o estantes con libros, monitores con código, lámparas, tazas, plantas y libros. Sillas de oficina de buen tamaño. | Losas delgadas con pocos objetos. |
| **Escala de ballena** | Cuerpo redondo y **horizontal**, poco más alto que el escritorio. | Ballena más alta que ancha y chica respecto del set. |

**Validación de la huella con el diagrama** (`docs/art/structure-diagram.png`): validé la huella contra el panel "Lo que queremos". El piso **no** es un rombo. Es una mancha con lóbulos: el borde frontal en S, el muro derecho que se curva, el ventanal cilíndrico y el café metido bajo el saliente. Los muros siguen el contorno curvo con bordes iluminados (bordillo frontal y canto del saliente), los escritorios están sueltos y no en grilla, y la vegetación varía en altura y espaciado. Como indicó el usuario, el encuadre final es el del concepto: cámara interior y sala de borde a borde. Por eso no reproduje la vista exterior del diagrama ni el montículo de fondo marino.

## 2. Pila de capas y técnica

Resolución de arte nativa **640×640** (≈ 1254 px de la referencia / 1,96), mostrada a ×2 con vecino más cercano. Un píxel de arte equivale a un píxel del mundo y el tile del motor sigue en 64×32. Todo se genera con código propio, sin assets externos.

| # | Capa | Módulo | Contenido |
|---|---|---|---|
| 1 | océano | `ocean.ts` | Agua en bandas tramadas, rayos de luz, ruinas lejanas con perspectiva atmosférica, crestas, arrecife detrás del vidrio, ballena en silueta, cardúmenes y nieve marina |
| 2 | arquitectura trasera | `back.ts` | Saliente rocoso, muro de piedra del café con letrero de neón, pizarra y estantes, muro derecho curvo (hileras que se curvan), entrepiso con baranda, pilar, repisa del ventanal, tableros AGENT POD / MISSION LOG y ballena de neón. El vidrio queda transparente |
| 3 | ventanas | `windows.ts` | Marco grueso biselado del arco, parteluces y travesaños curvos, remaches, brillo del vidrio, poste estructural y bombillas colgantes |
| 4 | piso | `floor.ts` | Pizarra azul acero en baldosas 64×32 alineadas con la grilla de navegación, recortada por los muros y el borde lobulado, con reflejo del ventanal. Encima, `floorDecor` con sombras de contacto y la estrella de mar |
| 5–6 | muebles + ballenas | `scene.ts`, `kit.ts`, `actors.ts` | Sprites recortados con clave de profundidad (y del punto de apoyo más adelantado) y ordenados por y |
| 7 | arquitectura frontal | `fore.ts` | Bordillo con luz, baranda curva, muro inferior, ojo de buey grande con remaches, bahías con peces y faroles |
| 8 | vegetación frontal | `reef.ts` | Racimos colocados a mano: arbustos de burbujas, coral cuerno de ciervo, kelp con puntas luminosas, orbes cálidos y concha. Cada uno tiene su propia semilla y forma |
| 9 | luz y ambiente | `light.ts` | `shade` (oclusión y viñeta, mezcla alfa) y `light` (aditiva) solo desde fuentes visibles, con charcos cálidos en superficies |
| 10 | UI | `actors.ts` | Globos de diálogo sin iluminar |

**Técnica**:
- Máscaras de 1 bit rasterizadas desde polígonos, elipses, béziers y splines Catmull-Rom, y trazos gruesos con radio variable (`raster.ts`).
- Sombreado por material con rampas de 4 a 6 tonos (`materials.ts`), luz desde arriba a la izquierda (bisel y esferas), contorno oscuro selectivo y trama ordenada solo en transiciones.
- Volúmenes isométricos con pintores por cara (`iso.ts`): tablones, cajones con tiradores, estantes con lomos y pantallas con líneas de código.
- Texto con la fuente pixel del proyecto, cizallado al plano del muro.
- Ballenas: se reutiliza el generador de la mascota (`assets/whale.ts`, periwinkle #7F9BE8, panza blanca, mejillas rosas, ojos brillantes) y los accesorios existentes. Se renderizan a 96 px con proporción horizontal (sx 1,13 / sy 0,9) aplicada sobre cada pose.
- Render sin navegador: `node apps/hq/scripts/render-station.mjs [salida.png] [--debug] [--layers=dir]` empaqueta el módulo con el esbuild de Vite y escribe PNG con zlib.

## 3. Mapeo de la grilla de navegación

La grilla del motor no dicta el aspecto: se superpone al arte.

- **Origen**: `GRID_O = (312, 168)` es la pantalla del vértice superior de la celda (0, 0). Las juntas de la pizarra se pintan con este mismo origen, así que celda y baldosa coinciden.
- **Ventana de celdas**: `NAV_MIN = -7` y `NAV_N = 22`.
- **Piso caminable**: celdas cuyo centro cae dentro de la máscara del piso pintado (`floorMask`: debajo de las bases de los muros y por encima del borde lobulado `FLOOR_EDGE`) y fuera de toda huella de mueble.
- **Huellas**: las genera la escena, con el cuadrilátero isométrico de cada escritorio y elipses para sillas, taburetes y puffs. A eso se suman los bloqueos estáticos de `nav.ts` (barra del café, macetero, gabinete, estantes, mesita y plantas).
- **Puntos de trabajo y descanso**: las 10 posiciones de `WHALES` (`desk_slot:D1…D7b`, `coffee_spot`, `rest_spot`, de pie) en píxeles y celda. Las ballenas sentadas llevan `lift` (altura del asiento) para asomar sobre el escritorio.
- **Puntos de interacción** (`INTERACT`):
  - tableros AGENT POD → `activity` y MISSION LOG → `tasks`;
  - bibliotecas → `knowledge`;
  - barra de café;
  - concha (buzón de aprobaciones) → `inbox`.
- **Vista de depuración**: `?view=station&debug=1` o la tecla G, y `docs/art/station-nav-debug.png`. Muestra en verde las celdas caminables, en rojo las bloqueadas, en amarillo las huellas, en azul los puntos y en rosa los objetivos de clic.

## 4. Pendiente para conectar con la oficina en vivo

1. **Navegación**: reemplazar las salas rectangulares de `world/layout.ts` por una disposición generada desde `buildNav()` (caminables, puntos y orientación). Habría que confirmar el pathfinding A* sobre la ventana `NAV_MIN..` y recalcular la asignación de puestos y la zona de expansión.
2. **Profundidad**:
   - El y-sort actual sirve para muebles y ballenas, porque los escritorios ya son sprites con clave de profundidad.
   - Los escritorios grandes necesitan cortarse en franjas, o tener la clave en la arista frontal, para que una ballena que camina por delante y a un costado no quede detrás.
   - Las capas `fore`, `reef`, `shade` y `light` están siempre por encima de los personajes. Se necesita una máscara de oclusión (por ejemplo, baranda y arrecife translúcidos cuando tapan una ballena seleccionada).
3. **Tintes de modo**: sandbox, descanso/noche, detenido y replay. La vista de desarrollo ya prueba un rectángulo de tinte por encima de la iluminación con mezcla normal o multiplicar, y la capa de luz aditiva se atenúa o se mantiene según el modo. En la versión real, la noche debería apagar pantallas y encender más lámparas, lo que pide dos capas de luz conmutables. Replay sería un overlay adicional, igual que hoy.
4. **Objetivos de clic**: zonas de entrada a partir de `INTERACT` (polígonos de tableros y estantes) que llamen a `onOpen`. Para las ballenas, el área de clic actual en la posición de pies + `lift`.
5. **Animación**: la vista anima las ballenas con las tablas de animación existentes y la proporción de la estación. Para el juego hay que generar el atlas con `STATION_SHAPE` y tamaño 96, y revisar los anclajes de los accesorios a esa escala.

## 5. Conexión con la oficina en vivo (hecha)

- **Escena por defecto**: `station/LiveStationScene.ts` reemplaza a la oficina rectangular. `contract.ts` y la API de `mountOffice` no cambiaron.
- **Fallback a la oficina anterior**: `?office=legacy` o `localStorage.office = 'legacy'`. La vista `office-dev.html?view=slice` también usa la escena anterior.
- **Navegación** (`station/live.ts`):
  - grilla 0-based de 22×22 celdas de 64×32; mundo = estación + `OFFSET`;
  - A* sobre el piso pintado menos las huellas;
  - puntos: 8 puestos (el del Orchestrator es `ops`; el de expansión está junto a D2), café con 3 taburetes, 4 de descanso (puffs y piso), biblioteca, buzón y reuniones;
  - cada punto tiene una posición fina dentro de la celda (`fu`/`fv`), a la que la ballena llega con un último paso corto.
  - Chequeo offline: `node apps/hq/scripts/render-station.mjs out.png --live-check` (lista los puntos inalcanzables).
- **Ballenas**: atlas de 96 px con la proporción de la estación (`STATION_SHAPE`) y accesorios a 96 px. Las áreas de clic y la altura de globos y etiquetas escalan con el tamaño del frame.
- **Profundidad**:
  - Cada mueble se corta en franjas de 8 px. Cada franja ordena por su borde frontal (el píxel opaco más bajo de sus columnas), limitado por la clave del mueble. Sillas y taburetes ordenan 10 px más arriba, para que la ballena sentada se dibuje encima.
  - Baranda, arrecife frontal y sombra van en bloques de 40 px que se vuelven translúcidos sobre una ballena cercana o la seleccionada.
- **Modos**: los da el overlay de `Lighting`. Además, dos capas de luz horneadas: día (pantallas, tableros, ventanal) y noche (pantallas apagadas, lámparas más fuertes), con fundido en Rest. En Stopped la luz baja y las ballenas se congelan. Sandbox muestra visores y el cartel. Replay mantiene el marco y la etiqueta.
- **Clics**: ballenas → selección; AGENT POD → `activity`; MISSION LOG → `tasks`; bibliotecas → `knowledge`; buzón → `inbox`; café → vapor.
- **AGENT POD**: se repinta con los nombres reales y el color de estado de cada agente.
- **Cámara**:
  - El zoom de ajuste muestra toda la estación entre la barra superior y el dock (por ejemplo, 1,25 en 1600×960). Puede ser fraccional.
  - La rueda pasa a zoom 2 y 3.
  - Paneles de roca y coral (`surround.ts`) cubren los márgenes en ventanas anchas o altas.
- **Capturas**: `station-live-*.png`.
