# Super Rodillo — cómo funciona todo (documento para revisión técnica)

Este documento describe, con las fórmulas y constantes reales del código, cómo funciona el juego. Está pensado para que otra persona o IA lo revise y señale errores de física, de control del rodillo o de diseño. Las rutas de archivo son relativas a la raíz del repositorio. Al final hay una lista de **puntos que no están verificados** y de **dudas concretas**.

## 0. Qué es

Simulador de ciclismo indoor en el navegador, con estética de 16 bits. Se pedalea en un rodillo inteligente por Bluetooth (FTMS) y el juego mueve a un corredor por una ruta 3D (Three.js). Hay rodada libre, entrenos por zonas, carreras contra 5 rivales simulados, copas de 4 etapas y carreras online en vivo entre personas. Se exporta la actividad a FIT/TCX para Strava.

- Cliente: Vite + TypeScript + Three.js, sin framework. Resolución interna fija 320×240, escalada por CSS.
- Servidor: Cloudflare Worker con assets estáticos, D1 (SQLite) para clasificaciones y un Durable Object por sala para las carreras en vivo.
- Despliegue: cada `git push` a `master` se despliega solo. URL: https://super-rodillo.bertoluso.workers.dev
- Usuario de referencia: un ciclista con Wahoo KICKR Core, peso del ciclista 67 kg, FTP 255 W.

## 1. Mapa de archivos

| Archivo | Papel |
|---|---|
| `src/main.ts` | Bucle principal (`tick`), sesión, carrera, resumen, exportación, enlace con el menú |
| `src/physics.ts` | Modelo físico potencia ↔ velocidad, masa de bici, factor de rebufo |
| `src/gears.ts` | Marchas virtuales (transmisión 2×12) |
| `src/trainer.ts` | Rodillo: versión teclado y versión Bluetooth FTMS (potencia objetivo / pendiente) |
| `src/response.ts` | Modos de respuesta (AUTO/SUAVE/DIRECTO): filtro de cadencia, intervalo y banda muerta de envío |
| `src/course.ts`, `src/gpx.ts`, `src/routes.ts` | Rutas: altitud, lateral, pendiente, carga y procesado de GPX |
| `scripts/gen-routes.py` | Generador de las 16 rutas propias (GPX sintéticos) |
| `src/bots.ts` | Rivales simulados (potencia, carácter, humor, ataques, reserva) |
| `src/race.ts` | Metas volantes, premio de montaña, viento con semilla, fantasma, copas |
| `src/items.ts` | Objetos tipo Mario Kart (jeringa, cafeína, chincheta, pájara) |
| `src/powerup.ts` | Turbo |
| `src/workouts.ts`, `src/zones.ts` | Entrenos estructurados por zonas |
| `src/world.ts`, `src/scenery.ts`, `src/themes.ts`, `src/sprites.ts` | Render 3D y decorado |
| `src/hud.ts`, `src/menu.ts`, `src/style.css`, `index.html` | Interfaz |
| `src/recorder.ts`, `src/fit.ts` | Grabación 1 Hz y exportación FIT/TCX |
| `src/zone.ts`, `src/online.ts`, `src/multi.ts` | «Mi zona» (logros), identidad y clasificaciones, cliente de salas |
| `worker/index.ts`, `worker/rules.ts`, `worker/room.ts`, `worker/roomcore.ts` | API, validación, Durable Object y lógica de sala |
| `src/zwiftclick.ts`, `src/hrm.ts` | Mando Zwift Click (cambio de marchas) y pulsómetro Bluetooth |

## 2. Bucle principal y flujo de velocidad

`tick(now)` se ejecuta en cada `requestAnimationFrame`. `dt = min(0.1, tiempo desde el frame anterior)` en segundos.

Fases (`phase`): `ready` (esperando que pedalees) → `countdown` (semáforo 3-2-1, solo carreras) → `running` → `done`. Hay también pausa en modos no online.

- `ready` pasa a `running` en cuanto `power > 3` o `cadence > 3`.
- En `ready` y `countdown` se envía al rodillo una potencia objetivo de **20 W** para que ya esté en modo ERG y no haya un cambio de modo (que tardaba 1–2 s) al arrancar.
- Cuando `phase` no es `running/ready/countdown` (por ejemplo `done` o pausa) el objetivo es `null` y se vuelve al modo pendiente (`setGrade(smoothGrade)`).

### 2.1 Pendiente

- `gradeAt(d) = (elevation(d+5) − elevation(d−5)) / 10` (diferencia central a 10 m; es una fracción, 0,05 = 5 %).
- `smoothGrade += (gradeAt(distance) − smoothGrade) · min(1, dt·2)`: paso bajo con constante de tiempo ≈ 0,5 s. Esa es la pendiente usada por la física y por la petición al rodillo.

### 2.2 Cadena de velocidad (muy importante para revisar)

Hay **dos modos de obtener la velocidad física** (`speed`, m/s):

1. **Modo potencia** (rodillo sin control, teclado, o entrenos con ERG): `speed = stepSpeed(speed, power, smoothGrade, cfg, dt, wind)`. La potencia es la que mide el rodillo y la velocidad sale de integrar la física.
2. **Modo marchas virtuales** (rodillo con control FTMS y sin entreno activo): la velocidad la fijan la cadencia y la marcha; el juego pide después al rodillo la potencia que correspondería. Ver §4.

Después de obtener `speed`, se aplican **dos multiplicadores solo sobre la distancia recorrida y la velocidad mostrada**, no sobre la física:

```
vItem    = itemSpeed(speed, mulObjeto, grade, cfg, wind)   si hay objeto activo; si no, speed
effSpeed = vItem · boost                                    boost = turbo (1,15) o 1
distance += effSpeed · dt ;  elapsed += dt
```

`speed` (estado físico) no cambia por el turbo ni por los objetos. Eso significa que al terminar el turbo la velocidad física vuelve sin transitorio.

La energía (`energyJ += power·dt`) usa la potencia medida.

## 3. Física

Archivo `src/physics.ts`. Constantes: `G = 9,81`, `RHO = 1,225 kg/m³`.

Parámetros del corredor (`profile.ts`, por defecto): masa 80 kg, `CdA = 0,32 m²`, `Crr = 0,004`, FTP 200 W. En juego, «PESO» es el peso **del ciclista**; a la física se le suma `BIKE_KG = 8` kg de bici y equipo (`cfg.massKg = massKg + 8`). W/kg, ranking y logros usan solo el peso del ciclista.

Ecuaciones (θ = atan(pendiente)):

```
F_grav = m g sinθ
F_roll = Crr m g cosθ
F_aero = ½ ρ CdA · (v + w)·|v + w|      w = viento de cara (+) / de cola (−), m/s
a      = (P / max(v,1) − F_grav − F_roll − F_aero) / m
v'     = max(0, v + a·dt)
```

- Se usa `max(v, 1)` en `P/v` para evitar dividir por cero al arrancar (da un tirón inicial de fuerza P/1).
- No hay inercia rotacional de ruedas ni pérdidas de transmisión (η = 1).
- `powerRequired(v, grade, cfg, wind) = max(0, (F_grav + F_roll + F_aero)·v)`: potencia para **mantener** v (aceleración 0). Nunca es negativa, así que en bajadas fuertes vale 0.

Modificadores en carrera (`main.ts` y `bots.ts`):

- **Lluvia:** `Crr × 1,25` (30 % de las carreras con la opción activa; en online la decide una semilla compartida, §10).
- **Rebufo:** `CdA × (1 − 0,38 · drafting · draftFactor(grade))`.
  - `drafting` ∈ [0,1]: se busca el rival más cercano **por delante** a entre 1,5 y 14 m; `drafting = 1 − (gap − 1,5)/12,5` (1 pegado a la rueda, 0 a 14 m).
  - `draftFactor(grade) = 1` si pendiente ≤ 0; si no `max(0,15, 1 − grade/0,08)` (0,75 al 2 %, 0,5 al 4 %, 0,25 al 6 %, 0,15 desde 7 %). Razón: subiendo, la velocidad es baja y la resistencia del aire pesa poco, así que el rebufo ayuda menos.
  - El mismo cálculo se aplica a los rivales con su propia distancia a quien tienen delante (incluido el jugador).
- **Viento:** `windFn(distance)`, ver §8.

## 4. Marchas virtuales y control de la resistencia (la parte delicada)

### 4.1 Transmisión (`src/gears.ts`)

- Platos 36 y 52; cassette `[34,30,27,24,21,19,17,15,14,13,12,11]`. Se combinan los 24 desarrollos, se ordenan por relación y se eliminan los casi repetidos (relación a menos de un 3 % de la anterior: se conserva el que menos cruza la cadena). Resultan **18 marchas** (`h-gear` muestra `n/18`).
- Circunferencia de rueda `2,1 m`. Velocidad por cadencia: `v = (rpm/60) · (plato/piñón) · 2,1`.
- Marcha inicial: `min(18, 6)`. El cambio se hace con el mando Zwift Click o el teclado.

### 4.2 Velocidad en modo marchas (`main.ts`, dentro de `tick`)

```
smoothCad += (cadence − smoothCad) · min(1, dt / cadenceTc(modo, |cadence − smoothCad|))
vk    = drive.speedAt(smoothCad)                   // velocidad que "pide" la cadencia en esta marcha
coast = stepSpeed(speed, 0, smoothGrade, cfg, dt, wind)   // velocidad si no pedaleas (rueda libre con inercia y gravedad)
speed = max(vk, coast)
```

- Si pedaleas más rápido de lo que ya va la bici (`vk ≥ coast`), manda la cadencia.
- Si pedaleas más despacio (`vk < coast`), la bici sigue por inercia/gravedad (rueda libre) y manda `coast`.
- `cadenceTc`: DIRECTO 0,15 s; SUAVE 1,0 s; AUTO 0,8 s (diferencia < 8 rpm), 0,35 s (8–20 rpm) y 0,15 s (≥ 20 rpm). Así AUTO responde rápido en arranques y sprints y suave rodando.

### 4.3 Qué potencia se pide al rodillo (modo ERG)

```
eng        = 1                    si vk ≥ coast  o  coast < 0,5
           = max(0, (vk/coast − 0,88) / 0,12)   si no          // rampa de "enganche": 0 con vk ≤ 0,88·coast, 1 con vk = coast
gearTarget = powerRequired(vk, smoothGrade, cfg, wind) · eng
```

Idea: la potencia que debe aportar el corredor para mantener la velocidad que marca la cadencia en esa pendiente y viento. Si cadencia y marcha dan una velocidad alta, la resistencia es grande (crece con v³ por el aire); si aflojas, baja.

Cambio reciente (versión `ce6d069`): antes `gearTarget` valía `powerRequired(vk)` o **0** de golpe según `vk ≥ coast`. Eso producía un salto 0 ↔ carga al estar cadencia y rueda parejas («se queda sin resistencia de golpe» / «se atranca»). Ahora hay una rampa entre el 88 % y el 100 %. **Esta mejora no está verificada con rodillo real.**

### 4.4 Envío por Bluetooth (`src/trainer.ts`, clase `FtmsTrainer`)

Servicio FTMS `0x1826`; datos `Indoor Bike Data` `0x2AD2`; control `0x2AD9`.

- Conexión: `requestDevice({filters:[{services:[0x1826]}]})`, hasta 4 intentos con pausas crecientes (800·n ms). Se pide control (`0x00`) y se arranca (`0x07`).
- Lectura (`parse`): `flags` de 16 bits. Se salta velocidad instantánea (si bit 0 = 0), velocidad media (bit 1), lee **cadencia** si bit 2 (`valor/2` rpm), salta cadencia media (bit 3), distancia (bit 4, 3 B), resistencia (bit 5, 2 B) y lee **potencia instantánea** si bit 6 (`int16`, W). Potencia negativa se recorta a 0.
- Potencia objetivo: opcode `0x05` + `int16` W. Se redondea; no se reenvía si es igual al último. No se envía si el cambio es menor que la banda muerta o si no ha pasado el intervalo mínimo desde el último envío (el intento se descarta y se vuelve a intentar en el siguiente frame).
- Modo pendiente: opcode `0x11` (simulación) con viento 0, pendiente en unidades de 0,01 %, `Crr` 40 (= 0,004) y `Cw` 51 (= 0,51 kg/m). Solo se envía si `lastTarget === null` y la pendiente cambió ≥ 0,002.
- Todas las escrituras van en cola serializada con `writeValueWithResponse`.

### 4.5 Modos de respuesta (`src/response.ts`)

| Modo | Intervalo mín. entre envíos | Banda muerta | Rampa (slew) | Filtro de cadencia |
|---|---|---|---|---|
| AUTO | 150 ms | 2 W | no | adaptativo (0,15–0,8 s) |
| SUAVE | 400 ms | 4 W | sube 150 W/s; baja 750 W/s (5×) | 1,0 s |
| DIRECTO | 100 ms | 1 W | no | 0,15 s |

La rampa solo se aplica en modo marchas (no en entrenos ERG). En SUAVE la carga **sube** con rampa y se **quita** 5 veces más rápido (cambio reciente).

### 4.6 Entrenos estructurados (ERG puro)

Cuando hay un entreno, `erg = step.pct · FTP` (el porcentaje se interpola linealmente dentro de cada paso). El juego manda esa potencia al rodillo y la velocidad se calcula con la física a partir de la potencia **medida** (modo potencia, §2.2). No se usan marchas.

## 5. Rutas, altitud y curvas

### 5.1 Rutas propias (16)

Mundos: Pradera, Otoño, Sol y Alpes, en 20/30/40/50 km. Se generan con `scripts/gen-routes.py` a GPX (`public/routes/gen-<mundo>-<km>.gpx`), con paso de 20 m.

- Perfil por **tramos** (largo, pendiente, etiqueta `main`/`fill`) elegidos por mundo; las subidas «con nombre» (`main`) se escalan con un factor tope por mundo para no superar `CAP_M` (7,0 / 8,5 / 7,5 / 8,5 %) y el relleno `CAP_F` (3,4–3,8 %). Las pendientes se suavizan (±160 m) y se les suma un ruido pequeño `0,25·sin(d/230) + 0,2·sin(d/90)`.
- El desnivel objetivo por mundo y distancia es: Pradera 150/200/300/400 m; Otoño 250/380/500/640; Sol 300/450/600/750; Alpes 400/600/800/1000. El generador ajusta la escala hasta cumplir ±2 %, midiendo con una media móvil de 5 muestras (≈ 100 m), igual que el juego.
- Resultado: pendientes máximas suavizadas del 4–6,7 %. **Son rutas suaves.** Los Alpes tienen «puertos» fijos de 6–11 km al ~6 % de pendiente base escalada.
- Trazado en planta (`track()`): rumbo `θ(d)` = suma de senos lentos + **curvas marcadas** (giros de 0,7–1,2 rad en 100–180 m en llano; 1,0–1,7 rad en los Alpes, alternando el signo para no derivar). Los perfiles de altura no cambian al modificar las curvas.

### 5.2 Procesado de un GPX (`src/gpx.ts`)

1. Remuestreo a **10 m** por distancia acumulada (haversine), descartando puntos a < 0,5 m.
2. Altitud: media móvil con ventana `round(100/10/2) = 5` muestras a cada lado, 2 pasadas.
3. Pendiente por tramo; se **limita a 12 %** repartiendo los picos entre vecinos (`capGrades`, hasta 600 pasadas con ventana creciente) conservando el desnivel.
4. El desnivel acumulado y la pendiente máxima se recalculan sobre la altitud ya procesada.
5. **Lateral** (para que se vean las curvas sin girar el mundo): desvío del trazado respecto a su tendencia suave (paso bajo de 300 m), componente perpendicular al rumbo, recortado a ±60 m y suavizado.
6. `Course` expone `elevation(d)`, `lateral(d)` (interpolación lineal sobre las muestras), `length`, `track`, `geo` (lat/lon cada 10 m) y `baseElevation`.

### 5.3 Exageración visual (solo gráficos)

`src/scenery.ts`: `VEX = 1,7` (altura) y `LEX = 2,0` (lateral). Todo lo que dibuja `world.ts` usa `vy(d) = elevation·1,7` y `vx(d) = lateral·2,0`. **La física y el rodillo usan los valores reales.** Es solo para que a 320×240 se noten cuestas y curvas.

## 6. Rivales (`src/bots.ts`)

Cada rival tiene: FTP propio, estilo (`cl` en subida, `fl` en llano, `sp` punta final, `aggr` ganas de atacar), humor, reserva y estado de ataque. Simulan la misma física que el jugador con su propia masa.

Creación (`makeBots`):
- `ftpBot = ftpRival · (1 + nivel[i] + forma)`, con `ftpRival = FTP_jugador · pct/100` (`pct` = «Rivales» en opciones; por defecto 100 %; el usuario usó 80 %), `nivel` ∈ {−6, −3, 0, +3, +5,5 %} repartido al azar y `forma` ∈ ±2 %.
- Masa = (peso del jugador + 8 kg) × `[1,06; 0,97; 1,0; 0,94; 1,03]`; mismo `CdA` y `Crr` que el jugador.

Potencia en cada paso (`stepBot`):

```
terrain = (g > 0,015) ? style.cl : style.fl
pw = ftpBot · PACE · effort · terrain · (1 + k·climb) · MOOD · surge · start
     climb = clamp(g/0,06, −1, 1); k = 0,16 si climb>0, 0,45 si climb<0 (en bajada baja la potencia)
     PACE = 0,93      // ajuste: los multiplicadores suman ~+7 % de media y así la media real se acerca al % elegido (estimación analítica, no medida)
     MOOD ∈ {steady 1,02, easy 0,93, sit 0,95, push 1,14}
     surge = 1 + 0,04·sin(t/19 + fase);  start = 1,35 durante los primeros 8 s
si sit y a rueda (draft>0,3): ×0,95
si ataca: ×1,22 durante 8–13 s, luego ×0,93 durante 14 s (cansado)
si está en meta volante/premio ("hot"): pw = max(pw, ftpBot·(0,95+0,25·sp·(sp−0,9))·sp)
últimos 450 m: pw = max(pw, ftpBot·1,1·sp)
reserva (wbal): ratio = pw/(ftpBot/0,88); si ratio>1 gasta (ratio−1)·dt/12; si <1 recupera (1−ratio)·dt/70; <0,12 → "spent"; >0,45 → recupera forma
spent: pw ≤ 0,95·ftpBot salvo en los últimos 450 m
objeto activo: potencia física × fxMul (no cambia la reserva)
v' = stepSpeed(v, pw, g, {cda·(1 − 0,38·draft·draftFactor(g)), crr·crrMul}, dt, viento)
```

El humor (`chooseMood`) se elige cada 15–75 s con pesos que dependen del terreno, el carácter, la reserva y la distancia al jugador (si les llevas > 250 m aprietan, si les llevas ventaja de sobra aflojan: «goma» ligera para que la carrera no se decida demasiado pronto).

## 7. Objetos (Mario Kart) — `src/items.ts`

- Un punto de sorteo cada **2 km** (`d = 2000, 4000… ≤ longitud − 1000`); hay una caja visible en la carretera.
- Objetos y pesos: jeringa ×1,4 (20), cafeína ×1,2 (30), chincheta ×0,8 (30), pájara ×0,6 (20). Duran **60 s**.
- Sorteo: se elige objeto y ganador al azar entre los que siguen en carrera. Si el objeto es malo, **no** lo recibe el ganador sino el rival situado inmediatamente por delante de él (si va primero, el segundo).
- Efecto en el jugador: `itemSpeed(v, k, grade, cfg, wind)` busca por bisección la velocidad `v'` tal que `powerRequired(v') = k · powerRequired(v)` (22 iteraciones, rango 0…max(2,2·v, 3)). Si `powerRequired(v) < 5 W` (bajada o rodando solo) el efecto es suave: `v·(1 + 0,25(k−1))`.
- Efecto en un rival simulado: multiplica su **potencia física** por `fxMul` durante 60 s.
- Ruleta en pantalla: 2,4 s girando + 3,8 s mostrando el resultado.

## 8. Viento, lluvia, metas volantes y turbo

- **Viento** (`race.ts: makeWind(rnd)`): `w(d) = 0,7 · clamp(2,6·sin(d/2300 + a) + 1,6·sin(d/760 + b), −4, 4)`, con `a, b` ∈ [0, 2π). Máximo ≈ 2,8 m/s. Positivo = de cara. En online `a, b` salen de la semilla compartida; en offline son aleatorios.
- **Lluvia:** `Crr × 1,25`, cielo gris y menos luz. Probabilidad 30 % (35 % en online con semilla).
- **Metas volantes y premio de montaña** (`buildCheckpoints`, solo carreras de ≥ 12 km): una o dos metas volantes en el punto más llano cerca del 33/70 % (o del 50 % en rutas < 35 km) y un premio de montaña en el máximo local más alto entre el 15 y el 90 %. Los tres primeros en cruzar ganan **bonificación en metros** (40/25/12 m) que se **suman directamente a su distancia** (salto instantáneo).
- **Turbo** (`powerup.ts`): sostener `potencia ≥ 95 % del FTP` durante 20 s carga la barra; si aflojas, descarga a razón de 1/40 por segundo. Al llenarse da `×1,15` de velocidad (`effSpeed`) durante 8 s y abre el campo de visión. No existe en entrenos ni en online.

## 9. Decorado (`src/scenery.ts`, `src/world.ts`)

Todo con bloques de colores instanciados y reciclados:
- Árboles, rocas, montañas y nubes por tema/bioma (`themes.ts`), con altitud absoluta que decide línea de árboles, roca y nieve.
- **Público** (hasta 140 figuras): celdas de 24 m; el nivel de afluencia sube con pendiente > 5 %, con pueblos y cerca de metas (volantes y meta final).
- **Caravana**: coches y furgonetas con objetos gigantes encima (botella, paquete, lata), 3 por tramo de 280 m, con probabilidad.
- **Pueblos**: bloques de 2,2 km con un tramo de 300–550 m de casas y farolas (80 % de los bloques); los árboles y rocas se ocultan en esos tramos.
- **Carteles publicitarios** de broma (marcas inventadas de tabaco y bebidas alcohólicas) cada 450 m, y pancartas sobre la carretera en metas volantes y meta.
- **Señales de cuesta** (al empezar una subida ≥ 4 % o bajada ≤ −4,5 %) y **chevrones** de curva (curvatura visual ≥ 0,9).

## 10. Online (carreras en vivo)

- Identidad anónima: alias + secreto aleatorio en `localStorage` (`rodillo.id.v1`); el servidor guarda `sha256(secreto)` en D1 (`players`). Sin cuentas ni correo.
- Clasificación global: `POST /api/score` (tabla `scores`: mejor tiempo y mejor W/kg por ruta), `GET /api/top`. Validación en `worker/rules.ts`: ruta con formato `gen-(pradera|otono|sol|alpes)-(20|30|40|50).gpx`, velocidad media entre 1,5 y 22 m/s, W/kg ≤ 7,5. **El cliente puede mentir en el peso o en los vatios; solo hay límites de sensatez.**
- Salas (Durable Object `Room`, una por código de 4 letras, `worker/roomcore.ts`): hasta 8 jugadores. Mensajes JSON por WebSocket:
  - cliente → servidor: `join{secret,rider}`, `ping`, `start`, `pos{d,v}`, `fin{secs}`
  - servidor → cliente: `you`, `room` (snapshot), `go{in:5000, seed}`, `pos{p:[…]}` cada 200 ms, `draw{gate,item,winner,target}`, `results`, `pong`, `error`
- **Cada navegador simula su propia física**; el servidor solo reenvía posiciones. Los rivales humanos son `Bot` con `remote` y su posición se extrapola (`d + v·min(1, Δt)`) y se suaviza. La latencia unidireccional (RTT/2) se resta al `go` para sincronizar la salida.
- Anticheat mínimo: `pos` se limita a `km·1000 + 50`, `v ≤ 30`; `fin` se ignora si `km·1000/secs > 22` o `secs > tiempo transcurrido + 30`. La carrera termina 180 s después del primer finalista.
- **Online reglas:** misma semilla de viento y lluvia para todos (`seed` del `go`); objetos sorteados por el servidor (cuando el primero pasa por cada punto de 2 km) con `draw`; rebufo activo; turbo y pausa desactivados.

## 11. Grabación y exportación

- `Recorder.tick` guarda **1 muestra por segundo** (`t, potencia, cadencia, velocidad, distancia, pulso`).
- **FIT** (`src/fit.ts`, escrito a mano): mensajes `file_id` (tipo 4 actividad, fabricante 255), eventos de inicio/parada de temporizador, `record` por muestra (lat/lon en semicírculos, altitud, pulso, cadencia, distancia, velocidad, potencia), `lap`, `session` (deporte 2 = ciclismo, **subdeporte 58 = virtual**, potencia media/máxima, desnivel, nombre en el campo 110 `sport_profile_name`) y `activity`. Strava lo clasifica como «Virtual Ride». Se incluyen coordenadas de la ruta si existen.
- **TCX** alternativo.
- Título de la actividad: `«<nombre de la ruta> - <rutina>»` (p. ej. `Pradera 30 km - Carrera`). Se usa en el nombre del archivo y en el campo 110 del FIT; Strava puede ignorarlo.
- Al llegar a la mitad y a la meta se guardan **fotos** de la escena (PNG con barra inferior de datos) que se descargan con el botón FOTOS para subirlas a mano a Strava (el FIT no admite imágenes).

## 12. Interfaz y datos que se muestran

HUD izquierdo: potencia (grande) y media, zonas, cadencia/cadencia media, pulso/medio, W/kg y W/kg medio, kJ, kcal. HUD superior: km/h, km, desnivel acumulado, tiempo. Derecha: minimapa y perfil, marcha (`n/18` y plato×piñón), turbo. Clasificación en carrera con diferencia en segundos: `(d_rival − d_jugador)/max(v,4)`.

## 13. Persistencia (localStorage)

`rodillo.app.v3` (ajustes), `rodillo.profile.v1` (peso, FTP, corredor), `rodillo.zone.v1` (historial, logros, medallas), `rodillo.cups.v1`, `rodillo.id.v1` (alias+secreto), `rodillo.ghost.<ruta>` (mejor marca de la ruta para la sombra), `rodillo.song`, `rodillo.mute`.

## 14. Puntos NO verificados y dudas para el revisor

1. **Respuesta real del rodillo (Wahoo KICKR Core):** nada de §4 está calibrado con mediciones. No se sabe cómo reacciona el KICKR a objetivos de potencia que cambian cada 100–400 ms ni qué resistencia da con objetivo 0 W. El usuario ha descrito dos síntomas: en bajada con la marcha más corta «se atranca el pedaleo», y con la marcha más larga «se queda sin resistencia de golpe». La rampa de enganche (§4.3) es una hipótesis.
2. **¿Es correcto el modelo de «potencia de ERG = potencia necesaria para mantener la velocidad de la marcha»?** En ERG el torque resistente ∝ P/ω, es decir, a baja cadencia la resistencia es enorme (se «atranca») y a alta cadencia es ligera. Un modelo de marchas que fijara el **torque** (o la fuerza en la rueda) en lugar de la potencia podría sentirse más natural. ¿Es preferible mandar al rodillo pendiente efectiva en modo SIM, o resistencia?
3. **Rueda libre:** `speed = max(vk, coast)` hace que, con cadencia baja respecto a la rueda, la bici siga a su inercia y el rodillo no cargue. En bajadas con marcha corta, el rodillo queda en objetivo ≈ 0 W; un rodillo real no baja a 0 de resistencia.
4. **Rebufo:** la reducción máxima del 38 % de `CdA` y la curva de `draftFactor` son elecciones a ojo. Los rivales simulados la usan también.
5. **Rivales:** `PACE = 0,93` se calculó de forma analítica, sin simulación de media real de una carrera completa. Las «bonificaciones» de metas volantes son saltos de distancia, no de tiempo.
6. **Física:** sin inercia rotacional, sin eficiencia de transmisión, sin variación de densidad del aire por altitud (a 1.050 m en Alpes `RHO` real ≈ 1,1), `CdA` fijo aunque el usuario cambie de posición (descanso, sprint).
7. **Pendientes de las rutas** (4–7 % máx. suavizado): las cuestas son poco exigentes. El mundo visual las exagera ×1,7, lo que puede confundir con la sensación real del rodillo.
8. **Cálculo de velocidad con objetos y turbo:** se aplica a `effSpeed` y no a `speed`; la física no «ve» el efecto, solo la distancia. Para rivales sí se aplica a la potencia.
9. **Online sin autoridad:** cada cliente manda su posición. Solo hay límites de velocidad y de tiempo; un cliente modificado podría hacer trampas.
10. **Strava:** no se ha comprobado que el campo 110 del FIT sirva de título ni que `subdeporte 58` quede como «Virtual Ride» en todas las cuentas.
11. **Fotos:** las capturas no incluyen los paneles del HUD (solo la escena 3D y una barra).
12. **Pruebas:** no hay tests automáticos. La lógica de sala (`roomcore.ts`) se probó con un script de Node y con dos clientes WebSocket contra `wrangler dev`. El resto se ha comprobado con capturas de Chrome sin cabeza y con compilación TypeScript (`tsc --noEmit`).

### Sugerencias de revisión que serían útiles
- Revisar §3 y §4 con ecuaciones: ¿hay errores de signo, unidades o estabilidad (por ejemplo `P/max(v,1)` al arrancar)?
- Proponer un controlador de resistencia más estable para marchas virtuales con FTMS (objetivo de potencia vs. simulación vs. nivel de resistencia), con histéresis y límites de variación.
- Revisar `powerRequired(vk)` en bajadas (siempre ≥ 0) y el efecto de `coast` en transiciones subida→bajada.
- Revisar el equilibrio de los rivales (§6) y de los objetos (§7).

## 15. Cambios tras una primera revisión externa

- **Cw del modo pendiente (§4.4):** corregido de 51 (0,51 kg/m, CdA ≈ 0,83) a 20 (0,20 kg/m = ½·1,225·0,32). Solo afecta cuando se usa el modo simulación (pausa/final).
- **Telemetría:** tecla **L** descarga `telemetria-*.csv` a 4 Hz con cadencia, cadencia filtrada, potencia medida, marcha, pendiente, `vk`, `coast`, velocidades, objetivo calculado, **objetivo enviado de verdad al rodillo**, viento y rebufo. Sirve para medir el desfase real y reproducirlo.
- **Bluetooth:** se lee el rango de potencia (0x2AD8) y se recorta el objetivo a él; las escrituras de potencia objetivo conservan solo el último valor pendiente (no se acumula cola).
- **Pantalla encendida** durante la rodada (Wake Lock).
- **Rebufo:** nueva curva por distancia (`draftAt`): máximo hasta 2 m, cae con exponente 1,5 y se anula a 10 m; no cuenta por debajo de 0,3 m (misma posición).
- **Densidad del aire** según la altitud absoluta (`airDensity = 1,225·e^(−alt/8400)`) para jugador y rivales.
- **Tests:** `npm test` (vitest) cubre convergencia de `stepSpeed`, `powerRequired`, `itemSpeed`, rebufo y la lógica de sala.

Pendiente a propósito (no se puede validar sin el rodillo o requiere decisión de diseño): usar el modo simulación (0x11) con la marcha convertida en pendiente efectiva; bonificaciones de meta volante como tiempo en lugar de metros; validación de W/kg en servidor con la misma física; autoguardado de la grabación (IndexedDB); calibrar `PACE` simulando cada ruta; añadir rampas cortas del 8–10 % a las rutas.

## 16. Segunda tanda de cambios

- **Bonificaciones en tiempo (antes en metros):** metas volantes y premio de montaña dan `BONUS_S = [8, 5, 3]` s a los tres primeros. La **distancia física no cambia**; se descuenta del tiempo final (`t = tiempo − bonificación`) y la clasificación en directo ordena por `d + bonus·v`. El FIT y la velocidad media quedan coherentes; el resumen muestra la bonificación.
- **Validación en servidor** (`worker/rules.ts`, `minPowerW`): con la misma física pero el caso más favorable (CdA 0,18, viento de cola 2,8 m/s, sin pedalear en bajadas: el balance de energía deja solo rodadura y aire) se calcula la potencia mínima para ese tiempo y peso. Se rechaza el tiempo si exigiría > 7,5 W/kg o si la potencia declarada es < 65 % de esa mínima. **Sigue sin poder detectar que alguien mienta en el peso y los vatios a la vez.**
- **Autoguardado:** cada 20 s se guarda la grabación en `localStorage` (`rodillo.autosave.v1`); si se recarga la página a mitad de rodada, aparece un aviso y la tecla **R** en el menú descarga su FIT (sin mapa). Se borra al terminar la rodada.
- **Calibración de rivales:** `tests/pace.test.ts` simula 6 carreras por ruta sin jugador ni viento y mide la potencia media real. Con `PACE = 0,95` sale 0,985–1,007 del ritmo elegido (con 0,93 salía 0,967–0,994).
- **Rutas con rampas cortas:** el generador añade una rampa de 250–400 m (+4,5–6 puntos de pendiente) por cada ~20 km, sobre tramos que ya suben o son llanos; los picos suavizados llegan al 7–10 % en casi todas las rutas (Pradera 20/30/40 se quedan en 5–7 %). El desnivel total de cada ruta no cambia. **Los récords de «sombra» guardados antes de esta versión no son comparables.**

## 17. Control SIM de marchas (experimental) y laboratorio

Dos formas de controlar el rodillo en rodada libre y carrera (los entrenos siguen siendo ERG puro: potencia fija por intervalo, sin tocar):

- **ERG** (por defecto, §4): el juego calcula la potencia que corresponde a la velocidad de la marcha y la pide.
- **SIM** (menú «CONTROL», o tecla **C** en la rodada): el juego manda al rodillo una **pendiente efectiva** (opcode `0x11`) y el rodillo calcula su resistencia con su propio volante. La velocidad del juego sale entonces de la **potencia medida** (`stepSpeed`), no de cadencia × marcha, y desaparece el `coast`.

Pendiente efectiva (`main.ts`): `F_rueda = m g sinθ + Crr m g cosθ + ½ρ CdA (v+w)|v+w|` (con la pendiente real, el rebufo y la densidad del aire); la fuerza que debe notarse en el pedal es `F_rodillo = F_rueda · (relación_marcha / 2,6) · escala`. El rodillo simulará `F = Crr_t m g + 0,20 · v_t² + m g sinθ_ef`, con `v_t = rpm/60 · 2,6 · 2,1`; se despeja `sinθ_ef = (F_rodillo − Crr_t m g − 0,20 v_t²)/(m g)` y se limita a [−12 %, 25 %] (el rodillo no puede dar fuerza negativa: en bajadas se queda en resistencia mínima, como una rueda libre). `m` = peso + 8 kg; no se conoce la masa que el KICKR asume en simulación, por eso existe la `escala` (teclas `[` y `]`, guardada en `rodillo.simscale`) para calibrarla. Con SIM el rodillo ya está en modo simulación en `ready/countdown` (pendiente 0), sin cambio de modo al arrancar.

**Laboratorio** (menú «LAB RODILLO»): `public/routes/lab.gpx`, 7 km con llano, subida 5 %, bajada −6 %, muro 10 %, subida/bajada 3 %. No puntúa ni sale en los mundos. Muestra el control activo, la escala y la potencia del pedal frente a la teórica; la telemetría (tecla L) incluye `control`, `pend_efectiva_pct` y `escala_sim`.

## 18. Avisos de metas volantes y premio de montaña

Avisos escalonados a 1,5 km, 800 m, 400 m y 150 m (aviso emergente + sonido), una barra bajo el panel superior con la distancia a la siguiente meta (parpadea a menos de 250 m) y un aviso al empezar con los kilómetros de cada una. Todos indican la bonificación (8/5/3 s).

## 19. Estado actual del control (sustituye a §4.2–4.3 y §17 en lo que se contradiga)

Se **eliminó** el modo «POTENCIA» (marchas virtuales con objetivo de potencia calculado). Ahora, en rodada libre y carrera con rodillo FTMS controlable, el control es siempre **SIMULACION** (§17): el juego manda una pendiente efectiva y la velocidad sale de la potencia medida. Ya no existen `vk`, `coast`, la rampa de enganche ni la rampa (`slew`) de potencia. Los **entrenos** siguen siendo ERG puro (potencia fija por intervalo). Sin control FTMS (teclado u otro) la velocidad también sale de la potencia medida.

«Respuesta» (AUTO/SUAVE/DIRECTO) ahora fija la constante de tiempo con que se suaviza la pendiente efectiva (0,25 / 0,8 / 0,05 s) y, en los entrenos ERG, el intervalo y la banda muerta del envío de potencia. Teclas: `[` `]` ajustan la escala de la simulación; `L` descarga la telemetría.

### 19.1 Marchas virtuales o fisicas (ambas valen)
- Con Zwift Click conectado (o tras cambiar de marcha con teclado) las marchas son virtuales: la pendiente efectiva escala con `drive.ratio / rPhys`, y la marcha fisica del rodillo se compensa (rPhys = velocidad del rodillo / vueltas de pedal, medida por FTMS).
- Sin Click ni cambios virtuales, mandan las marchas fisicas del rodillo: se envia la pendiente efectiva sin escalar (terreno, viento, rebufo) y el rodillo aplica su propia relacion fisica; el termino aerodinamico/rodadura propio del rodillo se descuenta con su velocidad real medida.

### 19.2 Simulacion simplificada (sin resistencia propia del rodillo)
Se manda al rodillo Crr = 0 y Cw = 0: el aplica solo m·g·pendiente. El juego calcula toda la fuerza (rodadura, aire, viento, rebufo, pendiente) a la velocidad que fijan cadencia y marcha (vk), la escala por `relacion/rPhys` y la convierte en pendiente: `x = F_rueda(vk)·(relacion/rPhys)·escala/(m·g) + ajuste`. El ajuste lento (±5 %, ~5 s) iguala la potencia medida a P* = F_rueda(vk)·vk·escala. Ya no hay resta del termino aerodinamico del rodillo.

### 19.3 Entrenos propios desde fichero
En ENTRENO, fila ORIGEN: ZONAS (generado) o FICHERO (cargar con CARGAR…). Formatos: Zwift `.zwo` (Warmup, Cooldown, Ramp, SteadyState, IntervalsT, FreeRide, MaxEffort), `.mrc` (% del FTP) y `.erg` (vatios, se convierten con el FTP del perfil al cargar). Se guarda en localStorage (`rodillo.wofile`). Se ejecuta como cualquier entreno: ERG puro por pasos. Limites: 600 pasos, 8 h.
