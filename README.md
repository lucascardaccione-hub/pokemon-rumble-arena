# Poke-BattleArena

Juego de combate Pokémon 2.5D en tiempo real para **PC (Teclado / Joystick)** y **Celular (Controles Táctiles)**, con:
- **Los 1025 Pokémon** en 590 líneas: comienzas con un inicial al azar, los comunes aparecen jugando y el resto sale del gacha o se compra con monedas del juego.
- **Tolerancia de 3 golpes (Poise)** para cargar ataques (`X` / `Z`), **Agarre y Revoleo direccional (`V`)** con liberación `← → ← →`.
- **Pasivas a 50% HP** con aura elemental luminosa y música de combate dinámica en 3 fases.
- **Micro-cinemáticas de Ultimate**: despertar elemental al llegar a 1/4 HP y animación en primer plano al embocar la Ultimate (rango de golpe normal de cerca o disparo de poder de lejos).
- **6 Estadios Pokémon por Tipo** con cancha oficial, pantalla holográfica, peligros elementales y desmoronamiento a los 15s.
- **Salas Online en tiempo real** (`1v1`, `2v2`, `3v3`) con código e invitación por link (`?room=CODIGO`).

## Créditos de los recursos

- Sprites animados: [PMD SpriteCollab](https://sprites.pmdcollab.org), licencia CC BY-NC 4.0. Los autores de cada hoja figuran en ese sitio.
- Personajes secretos: Iron Man, hoja de *Marvel Super Heroes: War of the Gems* extraída por Bonzai (http://sdb.neuropod.net); Doctor Doom, hoja de *Spider-Man: The Video Game* extraída por Apocalypse. Marvel y sus personajes son de Marvel.
- Datos, ilustraciones y gritos: [PokeAPI](https://pokeapi.co).
- Proyecto de fans sin fines de lucro. Pokémon es marca de Nintendo, Game Freak y Creatures.

Las fichas (`src/data/species.js`) y las hojas (`assets/pmd`, `assets/pixel`) se regeneran con `scripts/build-species.mjs` y `scripts/build-atlases.mjs`.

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
