# Arquitectura de agent-core

## 1. Tres capas

| Capa | Qué contiene | Dónde vive | Qué NO contiene |
|---|---|---|---|
| **Agent Core** | Tareas, dependencias, prioridades, programador, sensores, ejecutor de agentes, motor de políticas, bandeja de decisiones, memoria, registro de consumo, API de eventos | Este repo, distribuido como paquete versionado | Roles, skills, datos o credenciales de ningún workspace |
| **Workspace** | Agentes, objetivos, skills referenciadas, conectores, sensores, entidades propias, política de autonomía, presentación | `.agentcore/` dentro del repo del proyecto que lo usa | Código del motor |
| **Presentation** | UI, personajes, sprites, animaciones, personalidad visual | Cualquier cliente de la API de eventos (`ui-shell` es la referencia) | Lógica de agentes |

## 2. Aislamiento

Cada workspace corre en **su propia instancia** del core:

```
~/.agentcore/<workspace-id>/
  claude/     CLAUDE_CONFIG_DIR propio → credenciales, conectores, settings, plugins
  data/       core.db (SQLite), memory/, logs/, snapshots/ de sensores, STOP (kill switch)
```

- Credenciales: cada workspace inicia sesión en Claude por separado (por ej., cuenta corporativa vs. personal).
- Datos y memoria: nunca se leen entre workspaces. El core rechaza rutas fuera de `workspaceRoot`, `dataDir` y los `paths.read` declarados.
- No hay multi-tenancy: si dos workspaces deben comunicarse, lo hacen por un export explícito, nunca por memoria compartida.

## 3. Componentes del core

```
            sensores (diff)  cron  eventos internos  decisiones resueltas
                   │          │          │                  │
                   ▼          ▼          ▼                  ▼
              ┌──────────────── Trigger Router ────────────────┐
              │  dedupeKey · cooldown · presupuesto · STOP     │
              └───────────────────────┬────────────────────────┘
                                      ▼
                      Task Store (SQLite): prioridad, deps, estado
                                      ▼
                     Scheduler (máx. N corridas en paralelo)
                                      ▼
            AgentRuntime ── runtime-claude-code ── `claude -p` (headless)
                 │  settings generados: deny rules + hook guard + MCP del core
                 ▼
            MCP del core: create_task · propose_action · request_decision ·
                          handoff · record_entity · query_entities · remember · recall
                 ▼
     Policy Engine ── A0..A4 por clase de acción ──► Applier (corrida con 1 sola tool)
                 ▼
            Ledger (corridas, tokens, costo estimado) · Event Bus (SSE) ──► Presentation
```

### 3.1 Ejecución de un agente

1. El scheduler toma la tarea de mayor prioridad cuyas dependencias estén resueltas.
2. Compila el `AgentSpec` a: `--agents` (subagente de Claude Code), `--mcp-config` (MCP del core + conectores permitidos), `--settings` (deny rules + hook `PreToolUse` de `packages/guard`), `--model`, `--max-turns`, `--allowedTools`.
3. Lanza `claude -p --output-format stream-json` con `CLAUDE_CONFIG_DIR` del workspace y **sin** `ANTHROPIC_API_KEY` en el entorno.
4. Registra en el ledger: duración, turnos, tokens, costo estimado, denegaciones de permisos, resultado.

### 3.2 Por qué los agentes no escriben afuera

Los agentes no reciben herramientas de escritura sobre sistemas externos (Linear, GitHub, Figma…). Llaman a `propose_action { tool, args, rationale }`. El Policy Engine decide:

| Nivel | Comportamiento |
|---|---|
| A0 observe | Solo lectura |
| A1 internal | Escribe en el workspace (borradores, entidades, memoria) |
| A2 propose | Crea una decisión en la bandeja con la acción lista para aplicar |
| A3 auto-notify | Aplica, registra y avisa (con información para deshacer) |
| A4 never | Nunca automático (merge, producción, decisiones estratégicas) |

El **Applier** ejecuta la acción aprobada en una corrida aparte con `--allowedTools` limitado a esa única herramienta y los argumentos aprobados. Si un workspace acumula N aprobaciones sin edición para una clase de acción, el core **sugiere** promoverla a A3; nunca lo hace solo.

### 3.3 Disparadores que cuidan la cuota

| Tipo | Costo | Uso |
|---|---|---|
| `cron` | 0 hasta disparar | Resúmenes, revisiones periódicas |
| `sensor` determinista | 0 tokens | APIs de solo lectura, `git ls-remote`, carpetas |
| `sensor` LLM | Haiku, salida estructurada mínima | Fuentes accesibles solo vía MCP/conectores |
| `event` | 0 | Un agente emite un evento que otro consume |
| `decision` | 0 | Una decisión resuelta reactiva una tarea |

Los sensores guardan un snapshot y solo emiten eventos con el **diff**. Sin diff, no hay corrida.

### 3.4 Prevención de bucles y duplicados

- `dedupeKey = source + entity + intent` único entre tareas abiertas.
- Profundidad máxima de delegación (default 2), máximo de tareas creadas por corrida, `maxTurns` por agente.
- Presupuesto diario de corridas por agente y global; cooldown exponencial ante errores repetidos.
- Kill switch: si existe `data/STOP`, el scheduler no lanza corridas y el guard deniega toda tool.

## 4. Presentación

La UI se suscribe a `GET /events` (SSE) y lee `presentation.yaml` del workspace. Cada agente expone uno de 8 estados estándar (`idle · working · thinking · collaborating · waiting · needs_approval · completed · error`); el pack de personajes mapea estados a animaciones. La personalidad de un personaje afecta **solo** los textos de la UI, nunca las instrucciones del agente.

## 5. Distribución y versionado

- `@agent-core/contracts`, `@agent-core/core`, `@agent-core/cli`… publicados desde este repo con tags git (sin registro público).
- Cada workspace declara `engine: "^0.x"` y `apiVersion: agentcore/v1`. El core soporta la versión actual y la anterior, emite avisos de deprecación y provee `acore migrate`.
- Los cambios incompatibles en contratos requieren nueva `apiVersion` y entrada en `CHANGELOG.md`.

## 6. Referencia: qué se tomó de Herdr

Herdr (Apache-2.0) se usó como referencia, **sin dependencia**:

- Separación motor headless / app de interfaz.
- API publicada como esquema (como `hc schema`) → aquí JSON Schema en `packages/contracts`.
- Estado estándar por agente reportado al UI.
- Delegación padre/hijo con espera de resultados (`handoff` + dependencias).
- Skill autogenerada que explica la API del core a los agentes.

No se adoptó: mods JS sin sandbox, telemetría por defecto, gestión de terminales (no la necesitamos para corridas headless).
