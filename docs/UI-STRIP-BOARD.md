# UI "oficina + tablero" (strip + board)

Pantalla de inicio por defecto de Agent HQ. La oficina isométrica (Phaser) sigue disponible con `?office=station` (o `?office=legacy`) y desde el menú **Más → Oficina isométrica**.

## Layout
- **Arriba, la oficina (strip)**: 160–420 px (arrastrar el borde inferior), se oculta con el botón o la tecla `i`. DOM/CSS, sin Phaser. Pared con ventanas al mar, pizarra (Trabajando / Esperando aprobación / Libres / Durmiendo), un escritorio por agente, café y sillón.
- **Ballenas** (generador de la mascota, mismo pixel que el mobiliario), derivadas solo del snapshot del motor: trabajando → tipeando en su escritorio; libre → café; inactividad larga (>5 min, medida en el cliente), agente deshabilitado o modo Rest → sillón con "zZz"; esperando aprobación / bloqueado / error → de pie saludando con "!"; terminada → festejo corto. Caminan entre lugares con transición CSS de `left`. Clic en una ballena filtra el tablero por ese agente; otro clic lo quita.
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
Muebles y decoración en `apps/hq/public/office-strip/` provienen de [herdr-office](https://github.com/DustyPolk/herdr-office) (MIT, ver `LICENSE-herdr-office.txt`). Las ballenas son propias.
