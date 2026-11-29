# Roadmap

| Fase | Estado | Alcance |
|---|---|---|
| **0 — Validación de entorno** | ✅ 2026-11-29 | Contratos `agentcore/v1`, runtime Claude Code headless con suscripción, guardia, prueba de humo. Ver [PHASE-0.md](PHASE-0.md) |
| **1 — Motor funcional + MVP Product Design** | ✅ 2026-11-29 | Store, tareas, sensores, disparadores, ejecutor, MCP del core, bandeja, memoria y trazabilidad, consumo, modelos, API y dashboard provisional. Ver [PHASE-1.md](PHASE-1.md) |
| **2 — Product Experience & Underwater Virtual Office** | 🚧 en curso | Modos Working / Sandbox (Replay) / Rest con horarios; app `apps/hq` 100 % pixel art: oficina isométrica en Phaser como pantalla principal + HUD de gestión con Pixel UI Kit propio; assets provisionales; accesos directos de Windows. **Sin nuevas integraciones ni escrituras externas.** Ver [PHASE-2.md](PHASE-2.md), [PHASE-2-PROPOSAL.md](PHASE-2-PROPOSAL.md), [PIXEL-ART-SPEC.md](PIXEL-ART-SPEC.md) y [PIXEL-UI-KIT.md](PIXEL-UI-KIT.md) |
| **3 — Autonomía e integraciones** | ⏳ autorización corporativa | Working Mode habilitado, token de Linear de solo lectura (sensor determinista), Applier para clases A2 aprobadas, graduación a A3, agente Product Strategy, acceso de lectura a whalemate-ui |
| **4 — Delivery** | ⏳ | Agentes Frontend y QA con worktrees aislados, PRs en borrador, QA visual y de accesibilidad |
| **5 — Multi-equipo** | ⏳ | Plantillas por área de Whalemate, varios workspaces en la misma UI, distribución versionada del motor |

## Decisiones vigentes

- Motor sobre Claude Code headless (`claude -p`) con la suscripción Team; sin Agent SDK ni API keys.
- Una instancia del core por workspace, con su propio `CLAUDE_CONFIG_DIR` y `dataDir`.
- Modelos: Orchestrator, UX Research, Strategy, Design System y Frontend en Sonnet; Product Ops y QA rutinario en Haiku. Escalado solo a Opus (máx. 2/día). Fable bloqueado.
- Claude Meetings no disponible en headless (permiso `user:projects:read`); transcripciones vía Granola.
- **Desde el 2026-11-29**: sensores pausados. La app arranca en **Sandbox** (Replay sin tokens); Working queda bloqueado hasta la autorización corporativa (`authorization.working`).
- El conocimiento generado por agentes no se versiona en git (puede contener datos de clientes).
