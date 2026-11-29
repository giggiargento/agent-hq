# Visión: Whalemate Agent HQ

## Identidad y alcance

- **Producto corporativo de Whalemate.** No integra proyectos personales.
- **Motor genérico (agent-core)**: cualquier persona o área de Whalemate puede configurar su propio equipo de agentes (roles, skills, herramientas, workflows, permisos) como un *workspace*, sin tocar el motor.
- **Primer workspace**: *Whalemate Product OS* (Product Design). Los siguientes pueden ser de otras áreas (por ej. Customer Success, Contenidos, Ingeniería).
- **Uso de la suscripción Team existente**: ningún costo adicional (API keys pagas, créditos extra, servicios pagos) sin autorización explícita.

## Experiencia

Dos superficies, ambas clientes de la misma API del motor y completamente desacopladas de él:

1. **Oficina submarina isométrica (pixel art)**: ballenitas que representan a los agentes y reaccionan a su estado real. Se siente como un juego de simulación y gestión, pero cada animación responde a trabajo real. Requisitos en [PRESENTATION.md](PRESENTATION.md).
2. **Dashboard operativo**: basado en el Design System de Whalemate (Minimals, Solar Icons, tokens `--wm-*`). Tareas, bandeja de decisiones, consumo, configuración de modelos y presupuestos.

## Principios

| Principio | Implicancia |
|---|---|
| Trabajo real, no simulado | Toda animación o estado proviene de eventos del motor |
| Autonomía dentro de permisos | Los agentes avanzan solos en A0–A1; lo externo pasa por la bandeja (A2) hasta que se gradúe |
| Costo controlado | Disparadores por cambios reales, presupuestos, modelos livianos por defecto, Idle sin tokens |
| Seguridad por construcción | Agentes sin herramientas de escritura externa; guardia fail-closed; kill switch |
| Desacople | Motor ↔ workspaces ↔ presentación conectados solo por contratos versionados |
| Trazabilidad | Cada entidad, decisión y acción registra qué agente, tarea y corrida la produjo |
