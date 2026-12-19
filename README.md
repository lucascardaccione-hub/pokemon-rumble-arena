# Pokémon Rumble Arena 2.5D

Juego de combate Pokémon 2.5D en tiempo real para **PC (Teclado / Joystick)** y **Celular (Controles Táctiles)**, con:
- **16 líneas evolutivas (44 formas GBA)**: empiezas en Fase Básica y evolucionas jugando.
- **6 Estadios Pokémon por Tipo** con peligros elementales e inmunidad para el tipo correspondiente.
- **Desmoronamiento del suelo a los 15 segundos** restantes de ronda.
- **Salas Online en tiempo real** (`1v1`, `2v2`, `3v3`) con código e invitación por link (`?room=CODIGO`).

## Autodeploy en Render (igual que tus otros proyectos)

1. Crea un repositorio en GitHub (ej: `pokemon-rumble-arena`) y sube esta carpeta:
   ```bash
   git remote add origin https://github.com/lucascardaccione-hub/pokemon-rumble-arena.git
   git push -u origin main
   ```
2. En **Render**, selecciona **New → Blueprint** (o **Web Service**) y conecta el repositorio.
   - Lee `render.yaml` automáticamente (`npm install`, `npm start`, `healthCheckPath: /api/health`, `autoDeploy: true`).
   - WebSockets (`ws`) y HTTP corren en el mismo puerto `PORT` que asigna Render automáticamente.
3. Cada `git push` desplegará automáticamente la nueva versión en producción.
