# agent-core

Motor multiagente genérico y reutilizable. Ejecuta agentes de **Claude Code en modo headless** (`claude -p`) usando la suscripción de Claude de cada workspace, sin API keys.

El motor **no conoce ningún dominio**: no hay roles, skills ni flujos de Product Design (ni de ningún otro dominio) en este repo. Todo eso lo define cada *workspace* en su propio repositorio.

```
Agent Core (este repo)  ──►  Workspaces (.agentcore/ en cada proyecto)  ──►  Presentation (UI + personajes)
```

| Documento | Para qué |
|---|---|
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Capas, componentes, flujo de una tarea, decisiones técnicas |
| [docs/CONTRACTS.md](docs/CONTRACTS.md) | Contratos versionados: manifiestos, tareas, decisiones, eventos, herramientas MCP del core |
| [docs/INTEGRATION.md](docs/INTEGRATION.md) | Cómo un proyecto nuevo adopta el motor desde su propio environment |
| [docs/CHARACTER-PACKS.md](docs/CHARACTER-PACKS.md) | Formato de packs de personajes para la capa de presentación |
| [docs/PHASE-0.md](docs/PHASE-0.md) | Checklist de validación de entorno (auth, conectores, skills, guardas) |

## Estado

**Fase 0 — validación de entorno.** Incluye:

- `packages/contracts` — JSON Schemas de los contratos `agentcore/v1`.
- `packages/runtime-claude-code` — localiza el binario de Claude Code y ejecuta corridas headless aisladas por workspace.
- `packages/guard` — hook `PreToolUse` genérico que aplica la política del workspace (deny rules, kill switch, registro de auditoría).
- `scripts/phase0-smoke.mjs` — prueba de humo contra un workspace real.

```powershell
node scripts/phase0-smoke.mjs --workspace E:\ruta\al\workspace
```

## Principios

1. **Aislamiento por instancia**: un proceso del core por workspace, con su propio `CLAUDE_CONFIG_DIR` (credenciales, conectores), carpeta de datos, memoria y política.
2. **Los agentes no escriben en sistemas externos**: proponen acciones (`propose_action`); el core las aplica según la política de autonomía.
3. **Disparadores por cambios reales**: sensores con snapshot/diff; un agente solo se despierta si hay algo nuevo.
4. **Contratos versionados** (`apiVersion: agentcore/v1`), semver, soporte N y N-1.
