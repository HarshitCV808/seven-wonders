# Seven Wonders

**Play it:** https://seven-wonders-mocha.vercel.app

Walk around the New Seven Wonders of the World in your browser. Each site hides three relics; follow the clues, pick them up, turn them in your hands, and collect a passport stamp when you have all three.

![The Taj Mahal reflected in its pool at early morning](docs/taj.jpg)

| Petra | Machu Picchu |
|---|---|
| ![The Treasury at Petra seen from the plaza](docs/petra.jpg) | ![Machu Picchu seen from the terraces](docs/machu.jpg) |

## Play

Needs a computer with a keyboard and mouse, and a browser with WebGL 2.

| Key | Action |
|---|---|
| `W` `A` `S` `D` or arrows | Walk |
| Mouse | Look around |
| `Shift` | Run |
| `Space` | Jump |
| `E` | Pick up a relic, close its card |
| Arrows or drag, on a relic's card | Turn the relic |
| `M` | Sound on or off |
| `Esc` | Pause, and switch between High and Low graphics |

Progress is saved in your browser.

## Run it

```bash
npm install
npm run dev
```

`npm test` checks the relics, then builds every site without a GPU and walks and jumps all over it. It fails if a relic can't be reached on foot, or if the player's chest or eyes ever pass through something drawn. It takes about a minute. `npm run build` writes the site to `dist/`.

While the dev server runs, `/relics.html` shows all 21 relics side by side (`?site=petra` shows one site's three, large).

## How it works

Built with [Three.js](https://threejs.org) and [Vite](https://vite.dev), in plain JavaScript modules.

| File | What it does |
|---|---|
| `src/sites/*.js` | One file per wonder: terrain, buildings, relic positions, clues and facts |
| `src/world.js` | Building blocks, plants, sculpting, collision and movement |
| `src/shading.js` | Generated stone, wood and metal patterns, sky, haze, water, and the frame pipeline (occlusion, bloom, sharpening) |
| `src/relics.js` | The 21 relics, modelled in code, with baked crevice shading and edge wear |
| `src/stage.js` | Draws relics for the fact card and passport icons using the game's own renderer |
| `src/main.js` | Map, passport, travel, controls and the game loop |

![All 21 relics](docs/relics.jpg)

The monuments, relics, surface patterns and sounds are generated in code. Only one site is in memory at a time. If the frame rate drops, the game lowers its resolution, and puts it back if that didn't help.

## Credits

- Rocks, shrubs, ferns and street lamps: simplified from [Poly Haven](https://polyhaven.com/models) models (CC0).
- Map outline: [Natural Earth](https://www.naturalearthdata.com) (public domain).
- Made with AI: the code was written with Claude Code (Claude Opus 5.6), directed and play-tested by [HarshitCV808](https://github.com/HarshitCV808).
