# Avatares y character packs

La apariencia de un agente es **independiente de su rol**: se define en la capa de presentación (`presentation.yaml` del workspace) y nunca en el AgentSpec. Cambiar un avatar no altera el comportamiento del agente.

## Ballenitas personalizables (oficina submarina)

Un avatar se compone de capas sobre una base común:

```yaml
# presentation.yaml
apiVersion: agentcore/v1
packs:
  - id: whale-base
    path: ./presentation/packs/whale-base
agents:
  orchestrator:
    displayName: Orquestador
    avatar:
      pack: whale-base
      body: blue          # variante de color del cuerpo
      accessories: [goggles, headset]
      hat: none
      desk: ops-center    # escritorio asignado en la escena
    personality:          # solo textos de la UI, nunca instrucciones del agente
      tone: breve y cálido
```

## `pack.json`

```json
{
  "apiVersion": "agentcore/v1",
  "id": "whale-base",
  "name": "Ballenita base",
  "license": "Propiedad de Whalemate",
  "projection": "isometric-2:1",
  "frameSize": { "w": 32, "h": 32 },
  "scale": [2, 3],
  "variants": { "body": ["blue", "teal", "lilac", "navy"] },
  "layers": ["body", "accessories", "hat"],
  "accessories": {
    "goggles": { "sheet": "sprites/acc-goggles.png" },
    "headset": { "sheet": "sprites/acc-headset.png" },
    "glasses": { "sheet": "sprites/acc-glasses.png" },
    "cap": { "sheet": "sprites/acc-cap.png" }
  },
  "animations": {
    "idle":           { "row": 0, "frames": 4, "fps": 4, "loop": true },
    "working":        { "row": 1, "frames": 6, "fps": 8, "loop": true },
    "thinking":       { "row": 2, "frames": 4, "fps": 4, "loop": true },
    "collaborating":  { "row": 3, "frames": 6, "fps": 6, "loop": true },
    "waiting":        { "row": 4, "frames": 2, "fps": 2, "loop": true },
    "needs_approval": { "row": 5, "frames": 4, "fps": 4, "loop": true },
    "completed":      { "row": 6, "frames": 6, "fps": 8, "loop": false, "then": "idle" },
    "error":          { "row": 7, "frames": 2, "fps": 2, "loop": true },
    "walk":           { "row": 8, "frames": 6, "fps": 8, "loop": true, "directions": ["ne", "nw", "se", "sw"] }
  },
  "fallback": "idle"
}
```

Las claves de `animations` incluyen los 8 estados estándar del motor; un pack puede sumar animaciones extra (`walk`, `coffee`, `read`) que la escena usa libremente.

## Reglas
- Todos los packs siguen el Pixel Art Design System ([PRESENTATION.md](PRESENTATION.md)): misma perspectiva, escala y paleta.
- Los packs son assets de Whalemate; no se usan personajes de terceros con derechos de autor.
