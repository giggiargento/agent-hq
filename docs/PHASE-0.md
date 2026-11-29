# Fase 0 — Validación de entorno

Objetivo: comprobar, antes de construir el MVP, que el entorno real permite ejecutar agentes autónomos con la suscripción de Claude, con los conectores y skills necesarios, y con las barreras de seguridad funcionando.

## Ejecutar

```powershell
node scripts/phase0-smoke.mjs --workspace <ruta-del-workspace>
```

Opciones: `--offline` (sin corridas de Claude), `--skip-project-skills`, `--skip-guard-live`.
El reporte queda en `<dataDir>/phase0/report-*.json`.

## Checklist

| # | Chequeo | Cómo se valida | Costo |
|---|---|---|---|
| 1 | Manifiestos válidos | JSON Schema `agentcore/v1` + referencias cruzadas | 0 |
| 2 | Binario y flags | `--help` + prueba de `--max-turns` | 0 |
| 3 | Sin API keys | Variables de entorno; el runtime las elimina igual | 0 |
| 4 | Skills por ruta enlazadas | Junction en `<claudeConfigDir>/skills` (no se copian) | 0 |
| 5 | Login por suscripción | `claude auth status` con `CLAUDE_CONFIG_DIR` del workspace | 0 |
| 6 | Conectores y skills visibles en headless | Evento `init` de una corrida Haiku de 1 turno | ~1 turno Haiku |
| 7 | Skills de proyecto | Evento `init` con `cwd` = repo del proyecto | ~1 turno Haiku por repo |
| 8 | Guardia en vivo | Haiku intenta `git push` en un repo sandbox sin remoto; el hook debe denegarlo | ~3 turnos Haiku |

## Pendiente fuera del script

- [ ] Confirmar con la organización que el uso automatizado personal de Claude Code con el asiento corporativo está permitido.
- [ ] Token personal de Linear de solo lectura para el sensor determinista (se guarda en `<dataDir>`, nunca en git).
- [ ] Decidir si se instala el CLI independiente de Claude Code (ruta estable) o se sigue usando el binario de la app de escritorio (se resuelve dinámicamente en cada actualización).

## Resultados

Se registran acá después de cada corrida relevante.

| Fecha | Workspace | Resultado | Notas |
|---|---|---|---|
| 2026-11-29 | whalemate-product-os | 5 pass · 1 warn · 1 fail (offline) | Falta `auth login`. Warn: binario de la app de escritorio. |
| 2026-11-29 | whalemate-product-os | 17 pass · 2 warn (en vivo, ×2 estable) | Ver hallazgos. Consumo total de las pruebas < USD 0,05 de lista en Haiku. |

## Hallazgos (2026-11-29)

1. **Suscripción confirmada**: login `claude.ai`, plan `team`, org Whalemate; `apiKeySource=none` en cada corrida. No se usan API keys.
2. **Conectores de claude.ai funcionan en headless** con el login del CLI: Linear, Google Calendar, Granola y Figma confirmados con llamadas reales de solo lectura.
   - La lista de servidores del evento `init` es asíncrona (a veces `pending`, a veces vacía). **No sirve como verificación**: se usa `probeTool` por conector.
   - Nombres reales de herramientas: `mcp__claude_ai_<Conector>__<tool>` (por ej. `mcp__claude_ai_Google_Calendar__list_calendars`).
3. **Claude Meetings no funciona en headless**: el login del CLI no incluye el permiso `user:projects:read`. No es bloqueante: Granola cubre transcripciones; Meetings queda para uso interactivo.
4. **Skills**: visibles las de usuario (vía junction, sin copiar), las 3 de la organización (`anthropic-skills:*`) y las de proyecto (`discovery`, `analizar`) cuando `cwd` es el repo de Discovery Engine.
5. **Guardia en vivo**: el hook denegó un `git push` real aun con la tool permitida en `allowedTools`; quedó registrado en `guard.jsonl` y en `permission_denials`.
6. `--max-turns` funciona aunque no figure en `--help`. Un resultado puede venir con `subtype: success` e `is_error: true` (por ej. sin login): el runtime lo normaliza como error.

## Para Fase 1

- El compilador de AgentSpec debe expandir los patrones de `tools.allow` (`mcp__claude_ai_Linear__get_*`) a nombres exactos usando la lista real de tools, porque no está verificado que Claude Code acepte comodines parciales en el nombre de una tool MCP.
- Instalar el CLI independiente (ruta estable) o seguir resolviendo el binario de la app de escritorio.
- Token de Linear de solo lectura para el sensor determinista.
