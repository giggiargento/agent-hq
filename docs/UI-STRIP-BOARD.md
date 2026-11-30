# UI "oficina + tablero" (strip + board)

Pantalla de inicio por defecto de Agent HQ. La oficina isométrica (Phaser) sigue disponible con `?office=station` (o `?office=legacy`) y desde el menú **Más → Oficina isométrica**.

## Layout
- **Arriba, la oficina (strip)**: port fiel de [herdr-office](https://github.com/DustyPolk/herdr-office) (MIT) con su arte y comportamiento tal cual, incluidos sus compañeros chibi (el cambio a ballenas viene después). 160–420 px (arrastrar el borde inferior), se oculta con el botón o la tecla `i`. Código en `apps/hq/src/strip/herdr/` (`main.ts`, `art.ts`, `decor.ts`, `sprites.ts` portados casi sin cambios; `kit.tsx` reemplaza gpui-kit con React/DOM, CSS keyframes y transiciones; `herdrApi.ts` reemplaza `agents()/terminals()/spaces()/panes()` con el snapshot del motor). Estados: working/thinking/collaborating → working; waiting/needs_approval/error → blocked; completed → done; idle → idle (Rest o agente deshabilitado → siesta en el sillón). Placa = "agente · tarea actual"; nota adhesiva = clave de ticket de la tarea, si hay; taza Claude para todos; interns = subtareas creadas por otro agente; hover = nube con la tarea; clic filtra el tablero. Clima desactivado; agentes remotos omitidos. La oficina de ballenas anterior (`strip/OfficeStrip.tsx`) queda sin usar, para reutilizarla al cambiar los personajes.
- **Izquierda**: filtros Ciclo (Actual / Próximo / Backlog / Todos) y Agente.
- **Centro, tablero** con 3 pestañas: **Tickets** (trabajo real de Linear, agrupado por ciclo, con enlace a linear.app), **Iniciativas** (propuestas de agentes por etapa, con tickets vinculados; separado de los tickets) y **Bandeja** (decisiones pendientes, reutiliza `InboxWindow`). "Actividad" y el resto (Equipo, Consumo, Conocimiento, Ajustes) están en **Más**.
- **Abajo**: selector de modo, consumo, Detener/Reanudar, cerrar.

## Datos
- Entidad `ticket` en `entities.yaml` del workspace (`product-os/.agentcore`): `key`, `title`, `state`, `assignee`, `priority`, `cycleNumber/cycleName/cycleStartsAt/cycleEndsAt` (sin ciclo = backlog), `url`, `team`, `initiative` (ref). El esquema de entidades no admite objetos, por eso el ciclo va plano; la API lo devuelve como `cycle: { number, name, startsAt, endsAt }`.
- `GET /api/tickets?instance=…&cycle=current|next|previous|backlog|all&assignee=…` (solo lectura) → `{ items, groups, available }`; cada item trae `bucket`, calculado por fechas del ciclo (`packages/core/src/tickets.mjs`). Las iniciativas siguen en `/api/entities?type=initiative`.
- El sandbox se siembra con tickets `[PRUEBA]` (`DEMO-nnn`) en ciclo anterior, actual, próximo y backlog, vinculados a iniciativas `[PRUEBA]` (`seed-tickets.mjs`; el top-up es idempotente y también corre en sandboxes ya sembrados).
- Test: `packages/core/test/tickets.test.mjs`.

## Cómo se conectará Linear real
`tickets.mjs` define la interfaz `TicketSource { name, sync(knowledge) }`. La sincronización de **solo lectura** con un token propio de Linear (aún no implementada) hará upsert de entidades `ticket` con `Knowledge.record` (id `tk-<key>`); la API y la UI no cambian. Las mutaciones siguen requiriendo el token local como hasta ahora. Pendiente: mapear usuarios de Linear a ids de agentes (`assignee`).

## Créditos de arte
Arte, código del mod y personajes en `apps/hq/public/office-strip/` provienen de [herdr-office](https://github.com/DustyPolk/herdr-office) (MIT, ver `LICENSE-herdr-office.txt`). Se copiaron los assets ya construidos (incluidos los WebP animados) sin ejecutar sus scripts.
