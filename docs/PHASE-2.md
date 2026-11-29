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
