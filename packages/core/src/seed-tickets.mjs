// Tickets ficticios [PRUEBA] repartidos en ciclo anterior, actual, próximo y backlog.
const P = '[PRUEBA]';
const DAY = 86400000;
const iso = (offsetDays) => new Date(Date.now() + offsetDays * DAY).toISOString();
const cyc = (n, from, to) => ({ number: n, name: `Ciclo ${n}`, startsAt: iso(from), endsAt: iso(to) });
const PREV = () => cyc(41, -21, -8), CUR = () => cyc(42, -7, 6), NEXT = () => cyc(43, 7, 20);

export function SEED_TICKETS(pick) {
  const mk = (n, title, state, agent, priority, cycle, initiative) => ({
    agent: pick('product-ops'),
    data: { key: `DEMO-${n}`, title: `${P} ${title}`, state, assignee: agent, priority, ...(cycle ? { cycleNumber: cycle.number, cycleName: cycle.name, cycleStartsAt: cycle.startsAt, cycleEndsAt: cycle.endsAt } : {}), url: `https://linear.app/demo/issue/DEMO-${n}`, team: 'Demo', ...(initiative ? { initiative } : {}) },
  });
  const ini = { a: 'ini-prueba-simplificar-la-exportacion-de-reportes', b: 'ini-prueba-filtros-por-area-en-reportes', c: 'ini-prueba-revision-de-contraste-del-panel' };
  return [
    mk(95, 'Migrar tabla de reportes', 'Done', pick('product-ops'), 3, PREV()),
    mk(96, 'Ajustar espaciados del listado', 'Done', pick('ds-audit'), 4, PREV()),
    mk(99, 'Definir métricas de exportación', 'Done', pick('ux-research'), 2, PREV(), ini.a),
    mk(101, 'Exportar reporte a CSV', 'In Progress', pick('product-ops'), 1, CUR(), ini.a),
    mk(102, 'Selector de columnas en exportación', 'In Review', pick('ux-research'), 2, CUR(), ini.a),
    mk(104, 'Revisar contraste de botones secundarios', 'In Progress', pick('ds-audit'), 2, CUR(), ini.c),
    mk(105, 'Estados vacíos del panel', 'Todo', pick('orchestrator'), 3, CUR()),
    mk(103, 'Filtro por área en reportes', 'Todo', pick('product-ops'), 2, NEXT(), ini.b),
    mk(106, 'Entrevistas de seguimiento (Cliente Demo)', 'Todo', pick('ux-research'), 3, NEXT()),
    mk(107, 'Auditar tokens de color', 'Todo', pick('ds-audit'), 3, NEXT()),
    mk(110, 'Atajos de teclado en el panel', 'Backlog', null, 4),
    mk(111, 'Modo oscuro de reportes', 'Backlog', null, 4),
  ];
}
