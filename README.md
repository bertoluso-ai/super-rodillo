# Simulador de rodillo

Simulador de ciclismo en el navegador (TypeScript + Vite + Three.js).

- `npm run dev` → http://localhost:5173
- Sin rodillo: ↑/↓ potencia (±10 W), ←/→ cadencia.
- Con rodillo inteligente: botón «Conectar rodillo Bluetooth» (FTMS, Chrome/Edge; requiere https o localhost). Lee potencia y cadencia y le envía la pendiente del recorrido.

## Estructura
- `src/physics.ts` potencia → velocidad (gravedad, rodadura, aire)
- `src/course.ts` perfil de altitud y curvas del recorrido
- `src/trainer.ts` rodillo simulado y Bluetooth FTMS
- `src/world.ts` escena 3D, ciclista, carretera, árboles
- `src/main.ts` bucle principal y panel de datos

## Estética y flujo (estilo 16 bits)
- Pantalla interna 320×240 (4:3) escalada con píxeles nítidos; `1 rem = 8 px internos`.
- Título (conexiones) → selección (corredor, mundo, rutina) → ruta.
- Sprites de corredores generados por código (`src/sprites.ts`, `src/riders.ts`); colores de equipo aproximados, sin logos.
- Fuente «Press Start 2P» (© The Press Start 2P Project Authors, SIL Open Font License 1.1) en `public/fonts/`.
