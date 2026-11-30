# Fase 2 — Primera versión (2026-11-29)

Primera versión utilizable de **Whalemate Agent HQ**: aplicación 100 % pixel art con la oficina submarina como pantalla principal, conectada al motor real. Actividad laboral real pausada durante el desarrollo.

## Cómo usarla
- **Abrir**: acceso directo **Agent HQ** (Escritorio o menú Inicio → Whalemate). Levanta el motor oculto y abre la app en su propia ventana.
- **Cerrar**: botón ✕ en la barra superior, o acceso directo **Cerrar Agent HQ**. Las ejecuciones en curso se interrumpen de forma segura y se re-encolan.
- Reinstalar accesos: `scripts/windows/install-shortcuts.ps1`.

## Entregado
| Área | Estado |
|---|---|
| Modos Working / Sandbox / Rest | ✅ Selector global con duración (hasta el próximo cambio, hasta una hora, indefinido) y vuelta al horario. Working bloqueado sin `authorization.working` |
| Horarios | ✅ Zona horaria y modo por día (Working automático/bajo demanda, Sandbox, Rest), fuera de horario → Rest. Editables en Ajustes |
| Transiciones seguras | ✅ Drenado al cambiar de modo; "Detener" interrumpe y re-encola (`interrupted`); cierre seguro |
| Sandbox | ✅ Instancia aislada (base, conocimiento, presupuesto 10/día), datos `[PRUEBA]`, guardia que solo permite herramientas de agent-core. **Replay** sin tokens por defecto |
| App `apps/hq` | ✅ React + Phaser + Pixel UI Kit propio. Oficina como inicio; HUD con selector de modo, consumo, bandeja, detener, cerrar; dock con 8 secciones; banners de estado |
| Oficina | ✅ Escena isométrica modular (salas por datos), ballenitas con estados reales, movimiento A*, colaboración solo ante delegaciones reales, modos visuales, objetos interactivos, Sprite Lab 32/48/64 |
| Panel de agente | ✅ Ahora, Tareas, Resultados, Chat, Aprobaciones, Config (modelo por agente y por tarea, skills, niveles A2/A3, presupuesto, activo) |
| Fase 1 | ✅ Bandeja, tareas (detalle, cancelar, cola, ciclo), agentes, consumo, conocimiento, entidades con trazabilidad, actividad, modelos, presupuestos, sensores, kill switch. El dashboard anterior sigue en `/legacy` |
| Inicio/cierre en Windows | ✅ Accesos directos con ícono de ballenita |

## Pruebas
- **Automáticas (sin tokens)**: 25/25 (`npm test`), más el chequeo de tipos de la app.
- **API**: arranque en Sandbox; Working rechazado sin autorización; datos de prueba separados de los reales; escribirle a agentes reales en Sandbox → rechazado; Replay de 167 eventos.
- **Aislamiento real del sandbox** (1 corrida Haiku manual, USD 0,02 estimado): el agente intentó Linear y Bash → **bloqueados por la guardia**; trabajó solo sobre datos `[PRUEBA]`; el consumo quedó en el registro del sandbox y el de trabajo real no cambió.
- **Visual** (1600×960): oficina en Sandbox, panel de agente, Rest (noche), Replay (borde y rótulo).
- **Windows**: cierre seguro → motor apagado; arranque oculto → motor en Sandbox; accesos directos creados.

## Pendiente / conocido
- Assets **provisionales** generados por código (con los nombres y anclajes de la especificación). Validar el tamaño con el **Sprite Lab** (Ajustes → Oficina) antes de producir el set definitivo.
- Zoom inicial ×1 en pantallas de ~1600 px (rueda o +/− para acercar).
- Sin transición `sit`, expresiones ni accesorios de espalda; la pantalla Mission Log es decorativa; desde el 9.º agente no hay escritorio asignado.
- El bundle de la app pesa ~1,8 MB (Phaser incluido); carga local, sin impacto en red.

## Iteración artística (2026-11-29, tarde)
Proceso iterativo de render → captura → comparación con la referencia → corrección (9 rondas), sin assets externos. Capturas en [docs/art/](art/).
- **Ballenitas**: generador reescrito. Silueta de "poroto" orgánica, pancita crema, ojitos con brillo, rubor, aletas redondeadas, cola reconocible, sombreado limpio de 3–4 tonos con brillo y luz de borde, contorno selectivo. Animaciones con personalidad (respiración, parpadeo, saltitos con squash & stretch, festejo con chispas, sueño con z). Accesorios rehechos sin tapar la cara.
- **Resolución**: celda de personaje **80×80** (tile 64×32). A 64 px los ojos y anteojos perdían legibilidad; el Sprite Lab compara 32/48/64/80.
- **Escritorios**: las ballenitas trabajan **mirando a cámara** detrás del escritorio; respaldo detrás; monitor, teclado, libros, tazas, plantas y objetos distintos en cada puesto.
- **Entorno**: sin dithering ni ruido; piso con juntas suaves; ventanales grandes con océano en capas; guirnaldas de luces y lámparas cálidas; muebles más orgánicos (pufs, sillón, barra de café con tazas); corales exteriores grandes y variados.
- **Interfaz**: Pixel UI Kit v2 (unidad de 2 px, bordes y biseles refinados, sombras que siguen la forma, títulos crema, banners con acento lateral, etiquetas legibles sin mayúsculas diminutas).

Pendiente visual: el resplandor de alguna lámpara lava un poco a la ballenita de abajo; los globos quedan algo altos sobre las ballenitas sentadas; el sillón todavía es algo abstracto; faltan carteles de pared con checks como en la referencia.

## Pase de arte 5 — más cerca del concepto (2026-11-29)
Referencia: [docs/art/concept-reference.webp](art/concept-reference.webp). Capturas actualizadas en [docs/art/](art/).
- **Ballenitas**: todas comparten el periwinkle de la mascota (`#7F9BE8`), con panza blanca, mejillas rosadas, ojos grandes con brillo y sonrisa; se distinguen solo por accesorios y nombre. El avatar de la UI usa los mismos colores.
- **Escritorios**: la ballenita se sienta detrás, en silla azul oscuro; el monitor (extremo izquierdo, girado hacia ella) muestra el código verde/turquesa tanto a la ballenita como a la cámara; teclado y mouse de su lado; cada puesto con libros, lámpara o vela, planta y taza.
- **Sala**: piso de pizarra azul-gris (sin madera), paredes de piedra azul oscura de 144 px, ventanales con ballena, ruinas y cardumen; corales dentro de la sala y en macetas sobre el alféizar; sin consola central (el Orchestrator usa un escritorio bajo los tableros); barra de café con barista; puffs violetas con ballenita lectora; bibliotecas a la derecha; ojo de buey con peces abajo.
- **Tableros**: AGENT POD (agentes reales con punto de estado), MISSION LOG (casillas), ballena de neón, letrero WHALEMATE AGENT HQ y pizarra COFFEE & CODE, con texto 2× legible al zoom por defecto.
- **Luz**: ambiente azul frío con muchos puntos cálidos (lámparas de escritorio, velas, bombillas colgantes del borde superior, guirnaldas), brillo turquesa suave de las pantallas en las caras.
- **Cámara**: zoom por defecto un paso más cerca que el límite de alejamiento (×3 en ~1600 px); el límite de alejamiento no cambia.
- **Globos**: blancos y redondeados con contorno oscuro e ícono de color (`</>`, check, lupa, lamparita…), mapeados a los estados reales; `zzz` al dormir.

Pendiente frente al concepto: la baranda inferior es recta (no curva) y el ojo de buey no muestra un nivel inferior; los íconos de gráfico y destello del concepto no existen en el contrato de globos (se usan los actuales); la ballenita barista/lectora aparece solo cuando un agente ocioso elige ese lugar; los whales del concepto no tienen chorro (se mantiene por pedido previo de diseño).

## Pase de arte 6 — diseño de entorno y de nivel (2026-11-29)
Primero un **corte vertical** de máxima calidad (`office-dev.html?view=slice`, [slice-v1](art/slice-v1.png)): ventanal panorámico entre pilares, puesto completo con ballenita trabajando, farol y lámpara cálidos, jardineras y acuario, arrecife exterior integrado. Luego el mismo estándar en toda la oficina.
- **Composición**: la oficina ya no flota: su pared frontal se apoya en cimientos de roca sobre un fondo marino con arrecife orgánico (capa media), con océano y siluetas por las ventanas (fondo) y masas de arrecife únicas en los bordes (frente). Pilares de piedra entre ventanales, vigas de techo y zonas diferenciadas (café, operaciones, grupos de escritorios, biblioteca, lounge, reuniones, aprobaciones).
- **Escala y apoyos**: escala de referencia desde la ballenita; todo apoyado en superficies (jardineras de piso en vez de macetas flotando en el alféizar), sombras de contacto bajo todos los muebles, faroles de piso como fuente visible de cada pozo de luz (sus celdas no son caminables). Vista de depuración opcional (`?debug=1` o tecla G) con pivots, huellas, apoyos, colisiones y anclajes ([captura](art/office-debug.png)).
- **Arrecife**: nuevas familias (cerebro, abanico, anémona, roca irregular) y grupos generados por semilla, sin repeticiones ([hoja](art/corals-sheet.png)).
- **Técnica**: máscaras con sombreado por píxel, sprite de matriz de píxeles hecha a mano (farol), lienzo pre-rasterizado (fondo marino) y texturas únicas por posición para el marco.

Pendiente: los escritorios siguen teniendo una sola orientación (varía el agrupamiento y la decoración, no la geometría); la baranda inferior sigue recta; el corte vertical requiere zoom ×4 por el tamaño de la sala y su captura es un compuesto de dos encuadres.
