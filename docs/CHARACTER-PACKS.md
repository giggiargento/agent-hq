# Character packs

Un *character pack* es una carpeta autocontenida con sprites y animaciones que cualquier UI puede cargar. No depende de ningún agente ni rol.

```
<pack-id>/
  pack.json
  sprites/…png
```

## `pack.json`

```json
{
  "apiVersion": "agentcore/v1",
  "id": "ghost-basic",
  "name": "Ghost (básico)",
  "license": "Uso personal",
  "frameSize": { "w": 128, "h": 128 },
  "animations": {
    "idle":          { "frames": ["sprites/idle1.png", "sprites/idle2.png"], "fps": 4, "loop": true },
    "working":       { "frames": ["sprites/work1.png", "sprites/work2.png"], "fps": 8, "loop": true },
    "blocked":       { "frames": ["sprites/blocked.png"], "fps": 1, "loop": true },
    "waiting_human": { "frames": ["sprites/wave1.png", "sprites/wave2.png"], "fps": 3, "loop": true },
    "done":          { "frames": ["sprites/happy1.png"], "fps": 6, "loop": false, "then": "idle" },
    "error":         { "frames": ["sprites/sad.png"], "fps": 1, "loop": true }
  },
  "fallback": "idle"
}
```

Las claves de `animations` son los estados estándar de agente. Un pack puede definir animaciones extra (`dance`, `sleep`), que la UI usa libremente.

## Asignación en el workspace (`presentation.yaml`)

```yaml
apiVersion: agentcore/v1
packs:
  - id: ghost-basic
    path: ./presentation/packs/ghost-basic
agents:
  orchestrator:
    pack: ghost-basic
    displayName: "Orquestador"
    personality:
      tone: "breve y cálido"
      emoji: false
```

`personality` solo afecta los textos que la UI muestra; nunca se agrega a las instrucciones del agente.

## Licencias

Los sprites de personajes de terceros (por ejemplo, personajes con derechos de autor) son aptos solo para uso personal. No se publican en repos públicos ni se distribuyen con el motor.
