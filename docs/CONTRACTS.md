# Contratos `agentcore/v1`

Los esquemas formales están en [`packages/contracts/schemas`](../packages/contracts/schemas). Este documento los resume. Los cambios incompatibles requieren una nueva `apiVersion`.

## 1. Archivos de un workspace

```
.agentcore/
  workspace.yaml        Workspace       (workspace.schema.json)
  policy.yaml           Policy          (policy.schema.json)
  agents/<id>.yaml      AgentSpec       (agent.schema.json)
  entities.yaml         EntityTypes     (entity-types.schema.json)
  presentation.yaml     Presentation    (presentation.schema.json)
```

### Workspace

| Campo | Descripción |
|---|---|
| `apiVersion` | `agentcore/v1` |
| `id` | slug único; define `~/.agentcore/<id>/` |
| `engine` | rango semver aceptado del motor |
| `runtime.claudeConfigDir` / `runtime.dataDir` | rutas de aislamiento (admiten `~`) |
| `runtime.maxParallelRuns`, `runtime.defaultModel`, `runtime.dailyRunBudget` | límites globales |
| `paths.read[]` / `paths.write[]` | carpetas externas que los agentes pueden leer / escribir |
| `skills[]` | skills referenciadas: `{ name, source: user\|path\|org, path? }` (nunca se copian) |
| `connectors[]` | conectores MCP esperados: `{ id, match, required }` |
| `sensors[]` | `{ id, kind: deterministic\|llm\|cron, schedule, ... }` |
| `goals[]` | objetivos del workspace (texto libre para los agentes) |

### AgentSpec

| Campo | Descripción |
|---|---|
| `id`, `name`, `enabled` | identidad; `enabled: false` = definido pero inactivo |
| `objective` | qué busca lograr el agente |
| `instructions` | prompt de sistema del agente (o `instructionsFile`) |
| `triggers[]` | `{ on: sensor:<id>\|cron:<expr>\|event:<name>\|decision:<kind>, when?, intent }` |
| `responsibilities[]`, `limits[]`, `doneCriteria[]` | contrato de comportamiento |
| `skills[]` | nombres de skills declaradas en el workspace |
| `tools.allow[]` / `tools.deny[]` | reglas de permisos al estilo Claude Code (`Read`, `Bash(git log *)`, `mcp__…`) |
| `connectors[]` | ids de conectores que puede usar (solo lectura salvo vía `propose_action`) |
| `actions[]` | clases de acción que puede proponer: `{ class, level: A0..A4 }` |
| `model`, `maxTurns`, `dailyRunBudget` | límites por agente |
| `canDelegateTo[]` | agentes a los que puede crear tareas |

### Policy

```yaml
apiVersion: agentcore/v1
defaults: { internal: A1, external: A2 }
never: [ "git.merge", "git.push.protected", "deploy.*", "*.prod.*" ]   # A4
actionClasses:
  linear.comment: A2
graduation: { suggestAfterApprovals: 10, requireNoEdits: true }
guard:
  deny:
    - { tool: "Bash", pattern: "git\\s+push", reason: "push requiere aprobación" }
```

## 2. Objetos en ejecución

| Objeto | Campos clave |
|---|---|
| **Task** | `id, workspaceId, agentId, intent, dedupeKey, priority (0–100), dependsOn[], parentTaskId, depth, status (queued\|running\|blocked\|waiting_human\|done\|failed\|cancelled), input, output` |
| **Decision** | `id, taskId, agentId, kind (approval\|choice\|input), title, context, options[], proposedAction?, status (open\|approved\|rejected\|edited\|expired), resolvedBy, resolvedAt` |
| **ProposedAction** | `class, tool, args, rationale, reversible, undoHint?` |
| **Run** | `id, taskId, agentId, model, startedAt, endedAt, turns, inputTokens, outputTokens, costUsdEstimate, permissionDenials[], exit` |
| **Event** | `type, ts, workspaceId, agentId?, taskId?, payload` |

Tipos de evento estándar: `agent.state`, `task.created`, `task.updated`, `decision.created`, `decision.resolved`, `run.started`, `run.finished`, `sensor.diff`, `budget.warning`, `guard.denied`.

Estados de agente (para la UI): `idle · working · thinking · collaborating · waiting · needs_approval · completed · error`.

## 3. Herramientas MCP del core (servidor `agentcore`)

| Tool | Efecto | Nivel |
|---|---|---|
| `create_task { agentId, intent, input, priority, dependsOn?, dedupeKey }` | Crea una tarea (respeta profundidad y dedupe) | A1 |
| `handoff { toAgentId, intent, input, waitForResult }` | Delegación con dependencia | A1 |
| `propose_action { class, tool, args, rationale, reversible }` | Pasa por el Policy Engine | según política |
| `request_decision { kind, title, context, options }` | Bandeja humana | — |
| `record_entity { type, id?, data, links[] }` / `query_entities { type, filter }` | Entidades definidas por el workspace | A1 |
| `remember { scope: workspace\|agent, key, value }` / `recall { scope, query }` | Memoria persistente | A1 |
| `emit_event { name, payload }` | Dispara triggers `event:<name>` | A1 |

## 4. API HTTP local del core

- `GET /events` (SSE), `GET /agents`, `GET /tasks`, `GET /decisions`, `POST /decisions/:id/resolve`, `GET /runs`, `GET /usage`.
- Solo escucha en `127.0.0.1`, con token local guardado en `dataDir`.

## 5. Compatibilidad

- Semver del motor. Un workspace fija `engine: "^0.1"`.
- Campos nuevos opcionales = versión menor. Cambios de significado o eliminación = nueva `apiVersion`.
- El core valida cada manifiesto al arrancar y se niega a correr con errores, mostrando la ruta exacta del campo inválido.
