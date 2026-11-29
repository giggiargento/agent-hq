# Crear un workspace para un equipo de Whalemate

Guía para que una persona o área de Whalemate configure su propio equipo de agentes sobre agent-core, sin modificar el motor ni acceder a otros workspaces.

## Reglas de aislamiento

1. El workspace **no copia** código del motor: lo consume como dependencia versionada.
2. Cada workspace tiene su propio `id` → `~/.agentcore/<id>/` con login de Claude, datos, memoria y logs propios.
3. Cada workspace declara explícitamente qué rutas puede leer, qué conectores usa y qué acciones puede proponer.
4. Ningún workspace lee datos, memoria ni conocimiento de otro.

## Pasos

1. **Crear la carpeta del workspace** (repo propio del equipo) y copiar [`templates/workspace`](../templates/workspace).
2. **Editar los manifiestos**: `workspace.yaml` (id, objetivos, rutas, skills, conectores, sensores, presupuestos, modelos), `policy.yaml` (autonomía y guardia), `agents/*.yaml` (un archivo por agente) y opcionalmente `entities.yaml` y `presentation.yaml`. Contratos en [CONTRACTS.md](CONTRACTS.md).
3. **Iniciar sesión en Claude para el workspace** (cuenta Whalemate):

   ```powershell
   $env:CLAUDE_CONFIG_DIR = "$HOME\.agentcore\<id>\claude"
   & <ruta-a-claude.exe> auth login
   ```

4. **Validar el entorno**: `node scripts/phase0-smoke.mjs --workspace <ruta>`.
5. **Operar**: `node packages/cli/src/acore.mjs --workspace <ruta> serve` (dashboard en `http://127.0.0.1:<puerto>`).

## Checklist para un área nueva

- [ ] Objetivos del equipo y qué trabajo puede avanzar sin intervención humana.
- [ ] Skills existentes a referenciar (no copiar).
- [ ] Conectores necesarios y verificación con `probeTool`.
- [ ] Clases de acción y su nivel (A0–A4); qué nunca se automatiza.
- [ ] Presupuestos diarios y modelos por agente.
- [ ] Avatares en `presentation.yaml`.
