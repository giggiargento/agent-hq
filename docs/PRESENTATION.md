# Presentación: oficina submarina isométrica + dashboard

La presentación es un **cliente** del motor: consume la API HTTP y el stream de eventos (SSE) y nunca ejecuta lógica de agentes. Puede reemplazarse, tematizarse o correr en paralelo con otras UIs.

## 1. Oficina submarina (Fase 3)

### Escena
Construida de forma modular (no una imagen estática):

| Capa | Contenido |
|---|---|
| Fondo | Océano a través de ventanales, parallax lento, peces y ballenas a lo lejos |
| Suelo | Tilemap isométrico (rombos 2:1) |
| Estructura | Paredes, ventanales, columnas, barandas |
| Mobiliario | Escritorios con computadoras, sillas, bibliotecas, sillones, máquina de café |
| Ambiente animado | Corales, algas, burbujas, luces colgantes, peces en peceras |
| Personajes | Ballenitas (sprites con animaciones por estado) |
| UI in-world | Globos de diálogo con íconos, pantallas "Agent Pod" y "Mission Log" con datos reales |

Zonas: escritorios individuales, sala de reuniones/colaboración, biblioteca de conocimiento, zona de descanso, centro de operaciones del Orchestrator, áreas de expansión para nuevos agentes.

### Mapeo de estados reales → comportamiento

| Estado del motor | Ballenita |
|---|---|
| `idle` | En la zona de descanso o en su escritorio, animación tranquila |
| `working` | En su escritorio tecleando; globo con ícono de la tool en uso |
| `thinking` | En su escritorio, burbujas/ícono de idea |
| `collaborating` | Camina a la sala de reuniones con el agente con quien colabora |
| `waiting` | Espera en su escritorio (dependencia pendiente), reloj |
| `needs_approval` | Levanta la aleta / cartel; destaca en el Mission Log |
| `completed` | Celebración breve, luego `idle` |
| `error` | Ícono de alerta; animación triste |

### Interacción
Click en una ballenita abre un panel con: actividad reciente, tareas (en curso, en cola, completadas), resultados, modelo, herramientas, skills, permisos (niveles A0–A4), consumo del día y **chat directo** (crea una tarea `user_message` para ese agente).

### Avatar independiente del rol
La apariencia se define en `presentation.yaml` del workspace, nunca en el AgentSpec. Ver [CHARACTER-PACKS.md](CHARACTER-PACKS.md).

### Pixel Art Design System (requisitos)
- **Perspectiva**: isométrica 2:1 (tile base 64×32 px), luz desde arriba-izquierda.
- **Escala**: ballenita 32×32 px base (render ×2/×3 entero, sin suavizado).
- **Paleta**: limitada y documentada (azules oceánicos, acentos coral/violeta, primario Whalemate `#002DF0` reservado para UI interactiva).
- **Animación**: 4–8 fps para personajes, ciclos de 2–6 frames, ambiente desfasado para no sincronizar.
- **Recursos**: tilesets, spritesheets con atlas JSON, objetos con punto de anclaje y huella (footprint) en tiles para el ordenamiento por profundidad.
- **Accesibilidad**: toda información de estado también disponible como texto (panel y dashboard); opción de reducir movimiento.

### Motor de escena: evaluación preliminar

| Criterio | Phaser 3/4 | PixiJS 8 |
|---|---|---|
| Tilemaps isométricos | Soporte nativo de mapas de Tiled (incluye isométricos) | Requiere librería o implementación propia |
| Escena/cámara/input | Incluidos (game framework completo) | Solo renderer; input y escenas a mano |
| Peso | Mayor | Menor |
| Integración con React/UI | Canvas separado + overlay | Integra bien (`@pixi/react`) |
| Recomendación | **Preferido** para la oficina: tilemaps de Tiled, profundidad, cámara y animaciones resueltas | Alternativa si se prioriza integrar la escena dentro del dashboard React |

Decisión final en Fase 3, tras un prototipo de 1 sala con 3 ballenitas conectadas al SSE real.

## 2. Dashboard operativo

- Basado en el Design System de Whalemate: Minimals, Solar Icons (Bold Duotone/Outline), tokens `--wm-*`, primario `#002DF0`, español neutro de tú.
- Fase 1 entrega una versión **provisional sin dependencias** servida por el core (`/`), con las vistas: agentes, bandeja de decisiones, tareas, consumo, actividad, configuración de modelos y presupuestos. En Fase 3 se reconstruye con componentes de whalemate-ui.

## 3. Contrato de integración

- `GET /api/state` → snapshot: workspace, agentes (con estado, modelo, presupuesto), tareas abiertas, decisiones abiertas, consumo del día.
- `GET /api/events` (SSE) → eventos `agentcore/v1` (ver [CONTRACTS.md](CONTRACTS.md)). La UI deriva animaciones solo de `agent.state`.
- `GET /api/presentation` → `presentation.yaml` resuelto (avatares, nombres, colores).
- `POST /api/agents/:id/message` → chat directo (crea tarea).
- `POST /api/decisions/:id/resolve` → aprobar / rechazar / editar.
