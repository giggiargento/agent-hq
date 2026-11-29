# Roadmap

| Fase | Estado | Alcance |
|---|---|---|
| **0 — Validación de entorno** | ✅ 2026-11-29 | Contratos `agentcore/v1`, runtime Claude Code headless con suscripción, guardia, prueba de humo. Ver [PHASE-0.md](PHASE-0.md) |
| **1 — Motor funcional + MVP Product Design** | 🚧 | Store SQLite, cola de tareas con dependencias/prioridad/dedupe, sensores y disparadores, ejecutor, MCP del core, bandeja de decisiones, memoria y trazabilidad, control de consumo, router de modelos, API + dashboard operativo provisional, CLI. Agentes: Orchestrator, Product Ops, UX Research, DS Audit. **Modo controlado**: solo corridas manuales y acciones de solo lectura hasta autorización corporativa |
| **2 — Operación continua** | ⏳ autorización | Daemon con arranque automático, token de Linear para sensor determinista, Applier habilitado para clases A2 aprobadas, graduación a A3, agente Product Strategy |
| **3 — Oficina isométrica** | ⏳ | Pixel Art Design System, motor de escena (Phaser o PixiJS), ballenitas personalizables con estados reales, interacción y chat con agentes. Dashboard con componentes de whalemate-ui |
| **4 — Delivery** | ⏳ | Agentes Frontend y QA con worktrees aislados, PRs en borrador, QA visual y de accesibilidad |
| **5 — Multi-equipo** | ⏳ | Plantillas de workspace por área de Whalemate, gestión de varios workspaces desde la misma UI, distribución versionada del motor en la organización |

## Decisiones vigentes

- Motor sobre Claude Code headless (`claude -p`) con la suscripción Team; sin Agent SDK ni API keys.
- Una instancia del core por workspace, con su propio `CLAUDE_CONFIG_DIR` y `dataDir`.
- Modelos iniciales (editables por agente y por tipo de tarea): Orchestrator Sonnet · Product Ops Haiku · UX Research Sonnet · Strategy Sonnet · Design System Sonnet · Frontend Sonnet · QA rutinario Haiku. Escalado a Opus solo con presupuesto disponible. Fable bloqueado (puede consumir créditos de uso).
- Claude Meetings no disponible en headless (permiso `user:projects:read`); transcripciones vía Granola.
