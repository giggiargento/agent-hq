# agent-core

Motor multiagente genérico de **Whalemate Agent HQ**. Ejecuta equipos de agentes de **Claude Code en modo headless** (`claude -p`) con la suscripción Team de Whalemate, sin API keys. Cada persona o área de Whalemate configura su propio equipo como un *workspace*; el motor no conoce ningún dominio.

```
Agent Core (este repo)  ──►  Workspaces (.agentcore/ en el repo de cada equipo)  ──►  Presentation (dashboard, oficina isométrica)
```

## Uso

```powershell
node packages/cli/src/acore.mjs --workspace <ruta> status
node packages/cli/src/acore.mjs --workspace <ruta> serve          # dashboard en http://127.0.0.1:4317
node packages/cli/src/acore.mjs --workspace <ruta> tick           # un ciclo manual: sensores → disparadores → cola
node packages/cli/src/acore.mjs --workspace <ruta> task <agente> <intent> --run
node packages/cli/src/acore.mjs --workspace <ruta> decisions
node packages/cli/src/acore.mjs --workspace <ruta> stop           # kill switch
```

Pruebas sin consumo de tokens: `npm test`. Validación de entorno: `npm run phase0 -- --workspace <ruta>`.

## Paquetes

| Paquete | Rol |
|---|---|
| `contracts` | JSON Schemas `agentcore/v1` (workspace, agente, política, entidades, objetos de ejecución, presentación) |
| `core` | Store SQLite, disparadores, sensores, planificador, ejecutor, políticas A0–A4, presupuestos, router de modelos, conocimiento con trazabilidad, API HTTP + SSE |
| `mcp` | Servidor MCP `agentcore` (stdio): única vía de escritura, delegación, propuestas y decisiones para los agentes |
| `runtime-claude-code` | Adaptador de Claude Code headless (suscripción, `CLAUDE_CONFIG_DIR` por workspace) |
| `guard` | Hook `PreToolUse` fail-closed: reglas de la política, kill switch, auditoría |
| `cli` | `acore` |
| `dashboard` | Dashboard operativo provisional (sin dependencias) |

## Documentación

| Documento | Contenido |
|---|---|
| [VISION.md](docs/VISION.md) | Identidad, alcance y principios de Agent HQ |
| [ROADMAP.md](docs/ROADMAP.md) | Fases y decisiones vigentes |
| [ARCHITECTURE.md](docs/ARCHITECTURE.md) | Capas, componentes, flujo de una tarea |
| [CONTRACTS.md](docs/CONTRACTS.md) | Contratos versionados y herramientas MCP del core |
| [COSTS.md](docs/COSTS.md) | Control de consumo y costos |
| [PRESENTATION.md](docs/PRESENTATION.md) | Oficina submarina isométrica, Pixel Art DS, dashboard y contrato de integración |
| [CHARACTER-PACKS.md](docs/CHARACTER-PACKS.md) | Avatares (ballenitas) independientes del rol |
| [INTEGRATION.md](docs/INTEGRATION.md) | Cómo un equipo de Whalemate crea su workspace |
| [PHASE-0.md](docs/PHASE-0.md) · [PHASE-1.md](docs/PHASE-1.md) · [PHASE-2-PROPOSAL.md](docs/PHASE-2-PROPOSAL.md) | Validación, resultados y propuestas por fase |
| [PIXEL-ART-SPEC.md](docs/PIXEL-ART-SPEC.md) · [PIXEL-UI-KIT.md](docs/PIXEL-UI-KIT.md) | Pixel Art Design System (escena y UI) e inventario de assets |

## Principios

1. **Aislamiento por instancia**: un core por workspace, con su propio login de Claude, datos, memoria y política.
2. **Los agentes no escriben en sistemas externos**: proponen acciones; el core decide según la autonomía (A0–A4).
3. **Idle sin tokens**: sin cambios reales no se lanza ningún proceso de Claude.
4. **Contratos versionados** (`agentcore/v1`), semver.
