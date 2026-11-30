# Whalemate Agent HQ: instalación

## Requisitos
- **Node.js 24 o superior** (https://nodejs.org; en Mac también `brew install node`).
- **Claude Code** instalado (app Claude de escritorio o CLI) e iniciado con la cuenta **Claude Team** de Whalemate. No se usan API keys.

## Windows
1. Descomprimí el zip.
2. Doble clic en `Instalar.cmd`.
3. Se crean los accesos "Agent HQ" y "Cerrar Agent HQ" en el escritorio y en el menú Inicio.

## Mac
1. Descomprimí el zip.
2. Abrí Terminal y ejecutá: `bash install-mac.command` (o doble clic, con clic derecho > Abrir la primera vez).
3. Se crean `~/Applications/Whalemate Agent HQ.app` y `~/Applications/Cerrar Agent HQ.app`.
4. Gatekeeper: si macOS bloquea el instalador o las apps, clic derecho > **Abrir**, o ejecutá `xattr -dr com.apple.quarantine <carpeta descomprimida>` y `xattr -dr com.apple.quarantine ~/Applications/Whalemate*.app ~/Applications/Cerrar*.app`.

## Primer inicio: login de Claude
El instalador detecta si falta el login y abre una consola con `claude auth login` (con `CLAUDE_CONFIG_DIR=~/.agentcore/whalemate-product-os/claude`). Iniciá sesión con la cuenta Team en el navegador. Es una sola vez por máquina. Si cerraste la ventana, ejecutá ese comando a mano o volvé a correr el instalador.

## Dónde quedan las cosas
- App: Windows `%LOCALAPPDATA%\WhalemateAgentHQ\app`; Mac `~/Library/Application Support/WhalemateAgentHQ/app`.
- Workspace (configuración de agentes, editable): `~/WhalemateAgentHQ/workspace/.agentcore`.
- Datos y login: `~/.agentcore/whalemate-product-os/{data,claude}`.
- Logs: Mac `~/Library/Logs/WhalemateAgentHQ.log`; Windows `~/.agentcore/whalemate-product-os/data/logs`.
- `workspace.yaml` puede tener rutas absolutas `E:\...` de repos locales usadas por sensores. Esos sensores están deshabilitados; ignoralas o editalas.

## Actualizar
Descargá el zip nuevo y volvé a ejecutar el instalador. Reemplaza la app y **conserva** el workspace y los datos.

## Limitaciones conocidas
- Cada máquina tiene sus propios datos: los tickets de Linear vienen de Linear en cada máquina; decisiones e inbox son por máquina.
- No hay actualización automática.
- La versión Mac no fue probada por nosotros.
- No incluye la carpeta `knowledge/` (conocimiento de los agentes): hay que agregarla en cada máquina si hace falta.
