# Super Rodillo

Simulador de ciclismo indoor en el navegador, con estética de 16 bits. Conecta tu rodillo inteligente por Bluetooth y pedalea rutas, carreras, copas y entrenos estructurados.

**Jugar:** https://super-rodillo.bertoluso.workers.dev/

![Carrera](public/og.png)

## Qué necesitas
- **Navegador:** Chrome o Edge en ordenador (o Android). Firefox y Safari no tienen Web Bluetooth; en iPhone no funciona.
- **Rodillo:** cualquiera con Bluetooth estándar FTMS (probado con Wahoo KICKR Core). Cierra Zwift y otras apps que lo usen: solo admite una conexión.
- **Opcional:** pulsómetro Bluetooth y mando Zwift Click (marchas virtuales).

## Qué hace
- **Modos:** rodada libre, entrenos por zonas (Z2–Z5, series de 3 a 12 min, descansos configurables), carreras contra 5 rivales y copas de 4 etapas con puntos que se guardan entre sesiones.
- **Carrera:** rivales con personalidad (ataques, sprints, puertos), rebufo, viento, lluvia, sorteo de objetos cada 2 km (jeringa, cafeína, chincheta, pájara), turbo y sombra de tu mejor marca por ruta. El nivel de los rivales va de 70 % a 130 % de tu FTP.
- **Mi zona:** historial de rodadas, medallas (oro, plata, bronce), arcoíris por copa ganada y 12 logros.
- **Rutas:** 16 recorridos propios (4 mundos × 20/30/40/50 km) generados con `scripts/gen-routes.py`. También se puede cargar un GPX.
- **Marchas virtuales:** velocidad = cadencia × desarrollo; el rodillo ofrece la potencia que exige el terreno.
- **Exportar:** al terminar, FIT (Strava lo reconoce como ciclismo virtual) o TCX, con mapa y perfil.
- **Privacidad:** no hay servidor ni cuentas. Peso, FTP, copas y récords se guardan solo en tu navegador (`localStorage`).

## Desarrollo
```
npm install
npm run dev      # http://localhost:5173
npm run build    # genera dist/
```
Para desarrollar sin rodillo, abre `http://localhost:5173/#teclado` (↑/↓ potencia, ←/→ cadencia). La versión publicada exige un rodillo Bluetooth.
Cada push a `main`/`master` se publica en GitHub Pages con `.github/workflows/pages.yml`.

Estructura: `src/physics.ts` (potencia → velocidad), `src/trainer.ts` (teclado y FTMS), `src/world.ts` (escena 3D), `src/bots.ts` y `src/race.ts` (rivales y copas), `src/workouts.ts` (entrenos), `src/menu.ts` y `src/hud.ts` (interfaz), `src/fit.ts` y `src/recorder.ts` (exportación).

## Créditos y avisos
- Proyecto personal, sin ánimo de lucro y **sin relación con** Zwift, Wahoo, Strava, Nintendo ni con ningún ciclista, equipo u organización real. Las marcas pertenecen a sus dueños.
- Los corredores y equipos son parodias con nombres inventados (Pollaca, Bunen, Vinagres, Valpiti…), con dibujos genéricos y colores aproximados, sin logos. Si eres titular de derechos y quieres que se retire algo, abre una incidencia.
- La publicidad de los carteles (tabaco, cerveza, ron…) es una **broma**: marcas inventadas, sin relación con ninguna empresa real.
- Sprites, música y rutas son originales.
- [three.js](https://threejs.org/) (MIT). Fuente «Press Start 2P» © The Press Start 2P Project Authors (SIL Open Font License 1.1).
- Código bajo licencia MIT (ver `LICENSE`).

Es una beta: si algo falla con tu rodillo, cuéntalo en las incidencias del repositorio indicando modelo, navegador y sistema.
