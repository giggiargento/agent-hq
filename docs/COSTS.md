# Control de consumo y costos

Objetivo: aprovechar la suscripción Team sin costos adicionales no autorizados y sin agotar la cuota compartida (ventanas de 5 h y semanal).

## Hechos medidos (Fase 0/1, plan Team)

| Modelo | Disponible | Costo de lista de una corrida trivial* |
|---|---|---|
| Haiku 5.5 | ✅ | ~USD 0,003 |
| Sonnet 5.5 | ✅ | ~USD 0,05 |
| Opus 5.5 | ✅ | ~USD 0,33 |

\* Cada corrida carga ~30k tokens de contexto base (instrucciones, tools). Con suscripción el costo no se factura: es una medida relativa de cuota. Conclusión: **la palanca principal es la cantidad de corridas**.

## Mecanismos

| Mecanismo | Dónde | Comportamiento |
|---|---|---|
| Idle sin tokens | Scheduler | Sin tareas en cola no se lanza ningún proceso de Claude |
| Disparadores por cambios | Sensores | Snapshot + diff; sin diff no hay tarea. Sensores deterministas (0 tokens) preferidos a sensores LLM (Haiku) |
| Dedupe | Task store | `dedupeKey` único entre tareas abiertas y ventana de enfriamiento tras completar |
| Ejecuciones simultáneas | Scheduler | `runtime.maxParallelRuns` (default 2) |
| Presupuestos | Budget guard | Diarios por workspace y por agente: corridas y costo estimado (USD de lista). Al alcanzarlos: tareas en `paused_budget`, evento `budget.exceeded` |
| Límite de la suscripción | Runner | Si Claude responde con límite de uso, pausa global hasta la hora de reinicio (o 1 h) |
| Router de modelos | Model policy | Modelo por agente y por tipo de tarea (intent), editable desde la app. Escalado a un modelo superior solo si la tarea lo pide, el modelo está en `allowed` y queda presupuesto |
| Modelos prohibidos | Model policy | `forbidden` (por defecto `fable`) nunca se usa sin autorización explícita |
| Sin API keys | Runtime | Se eliminan `ANTHROPIC_API_KEY`/`ANTHROPIC_AUTH_TOKEN` del entorno; si una corrida informa `apiKeySource` distinto de `none`, se aborta y se pausa |
| Turnos máximos | Runner | `maxTurns` por agente |
| Horario activo | Scheduler | Fuera de `activeHours` no se lanzan corridas (salvo pedido manual) |
| Kill switch | Scheduler + guardia | Archivo `STOP` o botón del dashboard |
| Registro | Ledger | Cada corrida: modelo, turnos, tokens, costo estimado, denegaciones; agregado por día/agente en el dashboard |
