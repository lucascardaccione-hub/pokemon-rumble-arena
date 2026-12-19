# Poke-BattleArena

Juego de combate Pokémon 2.5D en tiempo real para **PC (Teclado / Joystick)** y **Celular (Controles Táctiles)**, con:
- **16 líneas evolutivas (44 formas GBA)**: comienzas con un Pokémon inicial aleatorio en Fase Básica y evolucionas jugando.
- **Tolerancia de 3 golpes (Poise)** para cargar ataques (`X` / `Z`), **Agarre y Revoleo direccional (`V`)** con liberación `← → ← →`.
- **Pasivas a 50% HP** con aura elemental luminosa y música de combate dinámica en 3 fases.
- **Micro-cinemáticas de Ultimate**: despertar elemental al llegar a 1/4 HP y animación en primer plano al embocar la Ultimate (rango de golpe normal de cerca o disparo de poder de lejos).
- **6 Estadios Pokémon por Tipo** con cancha oficial, pantalla holográfica, peligros elementales y desmoronamiento a los 15s.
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
