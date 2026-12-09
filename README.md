# Air Jumper

A cheerful, Flappy Bird-inspired browser game built with TypeScript, HTML Canvas, and Vite. All gameplay art is drawn at runtime; sound effects and a soft looping melody are synthesized with the Web Audio API, so no external audio assets are needed.

## Run locally

```bash
npm install
npm run dev
```

Build a production bundle with `npm run build`, then preview it with `npm run preview`.

## Play

Click **Let’s fly**, then press **Space**, **↑**, click, or tap to flap. Pass through the gaps, avoid the pipes and the ground, and beat your best score. Use **Sound on** to enable the original synthesized sound effects and background melody.

## Notes

- Canvas rendering is scaled for high-DPI screens (up to 2×) and resized with the game stage.
- The animation loop uses `requestAnimationFrame` with a capped simulation timestep.
- Best score is saved locally in the browser. Audio starts only after the player enables it, in keeping with browser autoplay restrictions.
