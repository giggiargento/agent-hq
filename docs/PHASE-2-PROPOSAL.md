# Fase 2 — Product Experience & Underwater Virtual Office (propuesta)

> Estado: **aprobada (2026-11-29) con correcciones** — en implementación.
>
> **Correcciones aprobadas** (prevalecen sobre el resto del documento):
> 1. **Toda la app es pixel art**: Pixel UI Kit propio ([PIXEL-UI-KIT.md](PIXEL-UI-KIT.md)). Se descarta el uso del Design System de Whalemate, MUI y whalemate-ui. Única dirección artística: la ilustración de referencia de la oficina.
> 2. **La oficina es la pantalla principal**; las secciones son ventanas de un HUD de juego sobre la oficina (no un dashboard con una escena embebida).
> 3. **Sandbox usa Replay por defecto** (sin tokens). Las corridas reales de prueba son manuales y con presupuesto propio (10/día).
> 4. **Resolución**: tile 64×32 y personaje 64×64 (validación con el Sprite Lab antes de producir el set completo).
> 5. **Inicio y cierre** con accesos directos de Windows ("Agent HQ" / "Cerrar Agent HQ").
> Alcance: experiencia de usuario, identidad visual y modos de funcionamiento. Sin nuevas integraciones, sin escrituras externas, sin operación continua.

## 1. Principios de experiencia

1. **Todo lo que se ve es real.** Cada estado, animación o globo de una ballenita sale de un evento del motor. Lo único decorativo es el ambiente: peces, algas, luces y el deambular en Idle. Sandbox y Replay se rotulan siempre como tales.
2. **Dos caras, un mismo sistema.** La Oficina es para *sentir y supervisar*; el Dashboard es para *operar en detalle*. Comparten la misma API, el mismo panel de agente y la misma bandeja.
3. **El modo siempre visible.** En cualquier pantalla se ve si el equipo trabaja, está en pruebas o descansa, y cuánto consumió hoy.
4. **Nada se pierde al cambiar de modo.** Las tareas en curso terminan o se re-encolan; nunca se cortan sin registro.

## 2. Estructura de navegación

```
┌──────────────────────────────────────────────────────────────────────────────┐
│ ◐ Agent HQ   [ Working 🔒 | Sandbox ● | Rest ]   Hoy 3/40 · USD 0,4   🔔 7  ⏻ │  ← barra global (siempre visible)
├────────────┬─────────────────────────────────────────────────────────────────┤
│ Oficina    │                                                                 │
│ Bandeja  7 │                      contenido de la sección                    │
│ Agentes    │                                                                 │
│ Tareas     │                                         ┌──────────────────────┐│
│ Iniciativas│                                         │ Panel de agente      ││ ← drawer compartido
│ Conocimiento                                         │ (desde Oficina o     ││   (Oficina y Dashboard)
│ Consumo    │                                         │  desde Agentes)      ││
│ Actividad  │                                         └──────────────────────┘│
│ Configuración                                                                │
└────────────┴─────────────────────────────────────────────────────────────────┘
```

| Sección | Contenido | Acciones |
|---|---|---|
| **Oficina** (inicio) | Escena isométrica en pantalla completa; mini-HUD con la bandeja y la actividad | Seleccionar ballenita → panel de agente; click en objetos interactivos (pantallas, biblioteca, buzón de aprobaciones) |
| **Bandeja** | Decisiones abiertas y resueltas; filtros por agente, nivel y clase; detalle con la acción propuesta | Aprobar, rechazar, elegir opción, nota; copiar la acción para aplicarla manualmente |
| **Agentes** | Tabla/grilla de agentes: estado, modelo, consumo, presupuesto, habilitado | Abrir el panel de agente; habilitar o deshabilitar |
| **Tareas** | Cola, en curso, completadas; árbol de delegación (padre → hijas); origen (sensor, evento, chat, manual) | Detalle, cancelar las encoladas, encolar manualmente (según el modo) |
| **Iniciativas** | Entidades del workspace: objetivos → iniciativas → hipótesis → evidencia → soluciones → métricas, con trazabilidad | Navegar relaciones; ver qué agente y qué tarea creó cada cosa |
| **Conocimiento** | Resúmenes, guiones, auditorías (documentos) | Leer; filtrar por carpeta, agente y fecha |
| **Consumo** | KPIs del día, histórico, por agente y por modelo; presupuestos y pausas | Ajustar presupuestos (enlace a Configuración) |
| **Actividad** | Feed de eventos en vivo, filtrable | — |
| **Configuración** | Modos y horarios · Modelos (por agente y por tarea) · Presupuestos · Sensores · Permisos (niveles por clase de acción) · Apariencia de la oficina | Editar overrides (sin tocar YAML) |

### Panel de agente (compartido)

Se abre al hacer click en una ballenita o en una fila de Agentes. Pestañas:

1. **Ahora**: estado en vivo, herramienta en uso, tarea actual, última actividad.
2. **Tareas**: pendientes, en curso y completadas, con su origen.
3. **Resultados**: resúmenes, documentos y entidades que produjo, con enlace a cada uno.
4. **Chat**: hilo de mensajes. Cada mensaje es una tarea `user_message` y la respuesta es su resumen. Muestra "en cola", "pensando" y "respondió", y respeta el modo: en Rest no se envía.
5. **Aprobaciones**: sus decisiones abiertas, resolubles ahí mismo.
6. **Configuración**: modelo (por agente y por tarea), skills (activar o desactivar las declaradas), permisos (nivel por clase de acción, con las A4 bloqueadas), presupuesto diario y apariencia (avatar).

## 3. Modos de funcionamiento

Selector global de tres modos en la barra superior:

| | **Working** | **Sandbox** | **Rest** |
|---|---|---|---|
| Sensores y detección de cambios | ✅ según horario | ❌ (solo sensores de prueba) | ❌ |
| Planificación y ejecución autónoma | ✅ (automática o bajo demanda, según horario) | Solo manual | ❌ |
| Datos | Reales | **Aislados**: base, conocimiento y memoria propios, rotulados `PRUEBA` | Reales, solo lectura |
| Conectores corporativos (Linear, Calendar, Granola, Figma) y repos | Solo lectura + propuestas | **Bloqueados** por la guardia | — |
| Consumo de Claude | Presupuesto de trabajo | Presupuesto de pruebas separado (por defecto 10 corridas/día) | 0 |
| Bandeja | Real | De prueba | Real (se puede resolver: no inicia ejecuciones) |
| Disponibilidad | **Bloqueado** hasta `authorization.working: true` | Por defecto durante la Fase 2 | Siempre |

### Horarios
Configurables desde la app (zona horaria, por día de la semana):

```yaml
schedule:
  timezone: America/Argentina/Buenos_Aires
  days:
    mon-fri: { mode: working, from: "09:00", to: "18:30", autonomy: auto }   # auto | on_demand
    sat-sun: { mode: rest }
  outsideHours: rest
  manualOverride: until_next_change    # until_next_change | until_time | indefinite
```

- **Ejecución bajo demanda**: dentro de Working, sin sensores ni ejecución automática; solo corre lo que se pide desde la app (encolar, chat, "Ejecutar ciclo").
- **Transición automática a Rest** fuera de horario.
- **Cambio manual** con duración: "hasta el próximo cambio de horario" (por defecto), "hasta las HH:MM" o "indefinido". La barra muestra el modo efectivo, su origen ("por horario" o "manual hasta 18:30") y el próximo cambio.

### Transiciones seguras
- **Hacia Rest**: *drenado*. No se inician corridas nuevas; las que están en curso terminan normalmente (estado visible "terminando"). Las encoladas se conservan.
- **Detener ya** (kill switch): las corridas en curso se interrumpen; sus tareas quedan `interrupted` con el registro de lo hecho y se re-encolan al reanudar. Las decisiones creadas se conservan.
- **Working ⇄ Sandbox**: son instancias separadas. Cambiar no mueve datos entre ellas; las corridas del modo anterior terminan en su propia instancia.
- Cada cambio de modo queda registrado (`system.mode_changed`: quién, cuándo, por qué).

### Sandbox: aislamiento
- Instancia del core con `dataDir/sandbox/`: base de datos, memoria, conocimiento (`knowledge-sandbox/`) y registros propios.
- La guardia en modo sandbox niega todas las tools `mcp__claude_ai_*`, Bash y lecturas de repos corporativos. Los agentes reciben en el prompt "SANDBOX: datos de prueba".
- **Datos de prueba**: un *seed* rotulado `[PRUEBA]` (tareas, decisiones, entidades y documentos ficticios), más una **copia anonimizada** opcional de los resultados de la Fase 1 para probar la UI con contenido realista.
- **Replay** (sin tokens): reproduce una secuencia de eventos grabada (por ejemplo, la demo de la Fase 1) para probar animaciones. Se muestra con un banner "Reproducción — no es actividad real".

### Representación en la oficina
| Modo | Escena |
|---|---|
| Working | Luz cálida de día; ballenitas en sus escritorios según su estado; pantallas encendidas |
| Working · bajo demanda | Igual, pero las ballenitas en Idle esperan en la zona de café ("disponibles") |
| Sandbox | Tinte turquesa y cartel "SANDBOX"; las ballenitas usan visor de prueba (accesorio); los objetos de prueba llevan un sticker `PRUEBA` |
| Rest | Iluminación nocturna, lámparas tenues, peces bioluminiscentes; ballenitas durmiendo en pufs o paseando lento; pantallas apagadas |
| Detenido | Luces de emergencia suaves; todas quietas con un ícono de pausa |

## 4. Underwater Office

### Mapeo estado → comportamiento (solo eventos reales)

| Estado del motor | Destino | Animación | Globo |
|---|---|---|---|
| idle | Zona libre (pasea, café, biblioteca) o su escritorio | `idle`, `walk` | — |
| thinking | Su escritorio | `think` | 💭 |
| working | Su escritorio | `type` | ícono de la tool (Linear, Calendar, Figma, docs, búsqueda…) |
| collaborating | Sala de reuniones, con el agente destino | `talk` | 🤝 + nombre del otro agente |
| waiting | Su escritorio | `wait` | ⏳ |
| needs_approval | Junto al buzón de aprobaciones | `raise_fin` | ❗ con contador |
| completed | Su escritorio | `celebrate` (una vez) | ✓ |
| error | Su escritorio | `sad` | ⚠ |
| (modo Rest) | Pufs / zona de descanso | `sleep` / `walk` lento | 💤 |

**Colaboración real**: se representa solo cuando ocurre un `create_task` hacia otro agente, o cuando corre una tarea delegada cuyo origen es otro agente. Ambas ballenitas van a la sala de reuniones durante el evento y vuelven a su escritorio.

### Arquitectura de la escena

- **Phaser** (recomendación vigente): soporta mapas de Tiled isométricos, cámara, input, tweens y animaciones de atlas.
- **Mapa** hecho en **Tiled** (orientación isométrica), con capas definidas en [PIXEL-ART-SPEC.md](PIXEL-ART-SPEC.md) y una capa de objetos con **puntos de interacción**: `desk_slot`, `seat`, `meeting_seat`, `rest_spot`, `coffee_spot`, `approval_box`, `door`, `expansion_zone`.
- **Modularidad**: la oficina es un conjunto de *salas* (prefabs de Tiled) unidas en una grilla. Agregar un agente asigna el próximo `desk_slot` libre; si no hay, se habilita una `expansion_zone` (sala de escritorios adicional). La asignación se guarda en `presentation.yaml`.
- **Movimiento**: pathfinding A* sobre la grilla isométrica (celdas caminables derivadas de la capa de colisión). Profundidad por coordenada y del pie (y-sort).
- **Capa de datos**: un `OfficeStore` traduce eventos SSE del motor a intenciones de escena (`goTo`, `play`, `bubble`). La escena no conoce la lógica de agentes: solo intenciones visuales.
- **Accesibilidad**: todo lo que comunica la escena también está en texto (panel, Dashboard). Opción "reducir movimiento" (sin paseos ni parallax) y navegación por teclado entre ballenitas.

## 5. Arquitectura técnica

```
agent-core/
  apps/hq/                    ← nueva app (Vite + React + TypeScript)
    src/app/                  shell, barra global, navegación, rutas
    src/features/             inbox, agents, tasks, initiatives, knowledge, usage, activity, settings
    src/features/agent-panel/ panel compartido
    src/office/               Phaser: scenes, systems (pathfinding, depth, behaviors), OfficeStore
    src/api/                  cliente REST + SSE tipado (contratos agentcore/v1)
    public/assets/            assets exportados (provisionales → definitivos, mismos nombres)
  art/                        fuentes (.aseprite, .tmx de Tiled) y paleta
```

- **UI**: React + Pixel UI Kit propio (CSS + componentes en `src/ui`). Sin MUI ni whalemate-ui.
- **Servido por el core**: el build estático de `apps/hq` reemplaza al dashboard provisional en `http://127.0.0.1:4317`. El dashboard actual se conserva en `/legacy` hasta validar la nueva app.
- **Motor**: sin duplicar lógica. Se agregan modos y horarios, instancia sandbox, estado `interrupted`, endpoints de chat, entidades y configuración de agente (skills y niveles), y eventos `system.mode_changed`.

### Dependencias (aprobadas)
`react`, `react-dom`, `phaser`, `vite`, `typescript`, `@vitejs/plugin-react`, `@fontsource/pixelify-sans`, `@fontsource/silkscreen`. Todas de npm público; ninguna corre como extensión ni accede a datos.

## 6. Plan de implementación (tras aprobación)

| Paso | Entregable | Usa tokens |
|---|---|---|
| 1 | Motor: modos, horarios, transiciones seguras, instancia sandbox + seed `[PRUEBA]` + replay | No |
| 2 | App shell: barra global con selector de modo, navegación, tema Whalemate | No |
| 3 | Bandeja, Agentes, panel de agente (con chat), Tareas, Consumo, Configuración | No |
| 4 | Iniciativas, Conocimiento, Actividad | No |
| 5 | Oficina: mapa provisional, ballenitas provisionales, estados, movimiento, modos, colaboración | No |
| 6 | Prueba de punta a punta en Sandbox (1–3 corridas Haiku de prueba, opcional) | Mínimo |

**Objetivo para mañana**: pasos 1–5 con assets provisionales, la app en Sandbox por defecto y Working bloqueado.
