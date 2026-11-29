# Fase 1 — Motor funcional + MVP Product Design

**Estado**: completada en modo controlado (2026-11-29). Sin autorización corporativa todavía para operación continua: solo ciclos manuales y ninguna acción externa aplicada (`applyEnabled: false`).

## Entregado

| Área | Implementación |
|---|---|
| Store | SQLite integrado en Node (`node:sqlite`, WAL): tareas, dependencias, decisiones, corridas, eventos, memoria, sensores, overrides, estado en vivo |
| Tareas | Prioridad, dependencias, profundidad de delegación, `dedupeKey` + enfriamiento, máximo de tareas creadas por corrida, cancelación |
| Sensores | `command` y `http` deterministas (0 tokens), `llm` (Haiku, solo lectura), `cron`; snapshot + diff; línea base sin disparar; datos reutilizables por agentes (`get_sensor_items`) |
| Disparadores | `sensor:*`, `event:*`, `decision:*`, `cron:*` por agente; sin auto-bucles; límite de profundidad |
| Ejecutor | Claude Code headless con prompt compilado del AgentSpec, permisos exactos (sin Write/Edit), MCP del core, guardia, estado en vivo desde el stream |
| MCP `agentcore` | 17 herramientas: contexto, tareas, delegación, `propose_action`, `request_decision`, entidades, documentos, memoria, eventos, datos de sensores, escalado de modelo, cierre de tarea |
| Autonomía | A0–A4 por clase de acción; `never` bloquea A4 aunque haya override; sugerencia de graduación tras N aprobaciones sin edición; Applier aislado (una sola tool) preparado pero deshabilitado |
| Consumo | Presupuestos diarios por workspace y agente (corridas y costo estimado), pausa por límite de suscripción, `maxParallelRuns`, un agente a la vez, horario activo, modelos prohibidos (`fable`), escalado con tope diario, aborto si aparece una API key |
| Modelos | Por agente y por tipo de tarea; editables desde el dashboard (overrides) sin tocar YAML |
| Conocimiento | Entidades markdown con frontmatter validado y trazabilidad (`_createdBy`, `_updatedBy`, `_history`); documentos con cabecera de procedencia |
| API + dashboard | `127.0.0.1` con token local y control de Host; SSE; vistas Agentes, Bandeja, Tareas, Consumo, Conocimiento, Actividad, Configuración; chat directo con cada agente |
| CLI | `acore status · serve · tick · sensors · task · queue · decisions · decide · config · stop/start · resume · usage` |

## Verificación de modelos (plan Team)

Haiku 5.5, Sonnet 5.5 y Opus 5.5 disponibles, sin créditos adicionales (`fallback_credit: null`). Configuración inicial: Orchestrator, UX Research, Strategy, Design System y Frontend en Sonnet; Product Ops y QA rutinario en Haiku; escalado solo a Opus (máx. 2/día); Fable prohibido.

## Pruebas

### Automáticas (sin tokens): 21/21
`npm test`: dedupe y enfriamiento, router de modelos, niveles de autonomía, presupuestos y pausa por límite, sensores → disparadores → tareas sin duplicados, cron, herramientas MCP (límites de delegación, propuestas sin duplicar, validación de entidades, escape de rutas), protocolo MCP stdio, guardia y política real de Whalemate (13 casos).

### Demostración controlada con datos reales (solo lectura)

| # | Qué | Resultado |
|---|---|---|
| 1 | Sensores deterministas (Storybook prod, refs de whalemate-ui, respuestas de Discovery) | Línea base: 261 historias, 2 ramas, 7 cuestionarios. Segunda pasada: sin cambios → 0 tareas, 0 tokens |
| 2 | Sensores LLM (Linear, Calendar, Granola) | 71 issues como línea base; 0 reuniones con clientes en 48 h; 1 reunión externa reciente → disparó Research automáticamente |
| 3 | Product Ops (Haiku) | Revisó 14 issues con relaciones de bloqueo; 4 comentarios propuestos + 1 decisión en la bandeja; 0 escrituras en Linear (verificado en la auditoría de la guardia) |
| 4 | UX Research (Sonnet) | Transcripción completa de "Whalemate escucha": 5 evidencias clasificadas (`observed_behavior`/`opinion`, fuerza, cliente) + resumen |
| 5 | Design System (Sonnet) | Auditoría acotada de 3 componentes: 2 hallazgos medios con archivo y regla; delegó a Product Ops |
| 6 | Colaboración | Product Ops (tarea delegada) verificó duplicados en Linear y propuso el ticket faltante |
| 7 | Orchestrator (Sonnet) | Resumen diario con prioridades, bloqueos y decisiones pendientes |
| 8 | Chat directo desde el dashboard | Mensaje a UX Research → tarea → respuesta y entidades nuevas |
| 9 | Frenos | Presupuesto agotado → `paused_budget` sin corrida; kill switch → ciclo bloqueado; override a `fable` → ignorado |

Consumo de la demostración: ver dashboard → Consumo (corridas con modelo, turnos, tokens, costo estimado y denegaciones).

## Hallazgos

- El agente de Design System no usó `WebFetch` para Storybook; se resolvió reutilizando el índice que ya descarga el sensor (`get_sensor_items`), sin costo extra.
- La cuenta de `gh` disponible no tiene acceso al repo `Whalemate/whalemate-ui` y `git ls-remote` no tiene credenciales no interactivas: el sensor de repo lee referencias locales (cambia cuando el clon se actualiza).
- Cada corrida carga ~30k tokens de contexto: la palanca de consumo principal es la cantidad de corridas.

## Bloqueantes para Fase 2

1. **Autorización corporativa** para operación continua y para aplicar acciones aprobadas (`mode: continuous`, `applyEnabled: true`).
2. **Token de Linear de solo lectura** para reemplazar el sensor LLM de Linear por uno determinista cada 20 min (0 tokens).
3. **Acceso de lectura al repo de whalemate-ui** (credenciales no interactivas o una cuenta de `gh` con acceso) para detectar commits sin depender del clon local.
4. Decidir si se instala el CLI independiente de Claude Code (ruta estable) para el arranque automático.
