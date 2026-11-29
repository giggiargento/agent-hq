# Integrar agent-core en un proyecto nuevo

Guía para adoptar el motor **desde el environment del propio proyecto** (por ejemplo, Snoopy Study Buddy), sin acceso cruzado a otros workspaces.

## Reglas de aislamiento

1. El proyecto **no copia** código del motor: lo consume como dependencia versionada.
2. El proyecto tiene su propio `id` de workspace → su propio `~/.agentcore/<id>/` con credenciales, datos y memoria.
3. Usa **su propia cuenta de Claude** (`CLAUDE_CONFIG_DIR` propio). Un proyecto personal no debe iniciar sesión con una cuenta corporativa ni viceversa.
4. No referencia rutas, skills ni conectores de otros workspaces.

## Pasos

1. **Instalar el motor** (desde el tag publicado):

   ```powershell
   npm install --save-dev "git+file:///C:/Users/<usuario>/Documents/agent-core#v0.1.0"
   ```

   (o el remoto privado de git, cuando exista).

2. **Crear el workspace** en la raíz del proyecto:

   ```
   .agentcore/
     workspace.yaml
     policy.yaml
     agents/
     entities.yaml        (opcional)
     presentation.yaml    (opcional)
   ```

   Partí de [`templates/workspace`](../templates/workspace) y cambiá `id`, `goals`, `paths`, `connectors` y `agents`.

3. **Iniciar sesión en Claude para este workspace**:

   ```powershell
   $env:CLAUDE_CONFIG_DIR = "$HOME\.agentcore\<id>\claude"
   & <ruta-a-claude.exe> auth login
   ```

4. **Validar el entorno** con la prueba de humo:

   ```powershell
   node node_modules/agent-core/scripts/phase0-smoke.mjs --workspace .
   ```

5. **Definir agentes**: un archivo por agente en `.agentcore/agents/`, siguiendo [CONTRACTS.md](CONTRACTS.md).

6. **Presentación (opcional)**: asignar personajes en `presentation.yaml` usando packs con el formato de [CHARACTER-PACKS.md](CHARACTER-PACKS.md). Los sprites del propio proyecto se exportan como pack desde su repo; el motor no los modifica.

## Checklist para Snoopy Study Buddy (futuro)

- [ ] Decidir `id` (por ej. `snoopy-study-buddy`) y cuenta de Claude personal.
- [ ] Inventariar skills, MCP y datos propios del proyecto (desde su environment).
- [ ] Definir agentes del dominio (estudio, planificación, etc.) en su `.agentcore/agents/`.
- [ ] Exportar sus personajes como character pack (`snoopy-pack/`) dentro de su propio repo.
- [ ] Correr la prueba de humo de Fase 0 en ese environment.
