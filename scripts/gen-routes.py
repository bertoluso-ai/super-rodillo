"""Genera los recorridos propios (GPX sinteticos): 4 mundos x 4 distancias (20/30/40/50 km).
El desnivel acumulado de cada uno se ajusta al objetivo midiendolo como lo hace el juego (altitud suavizada 100 m).
Uso: python scripts/gen-routes.py"""
import math, json, os, random

STEP = 20.0
# desnivel objetivo (m) por distancia (km)
GAIN = {
    1: {20: 150, 30: 200, 40: 300, 50: 400},   # Pradera: casi llano con cotillas
    2: {20: 250, 30: 380, 40: 500, 50: 640},   # Otoño: media montaña (cotas)
    3: {20: 300, 30: 450, 40: 600, 50: 750},   # Sol: rompepiernas costero con alguna subida larga
    4: {20: 400, 30: 600, 40: 800, 50: 1000},  # Alpes: puertos
}
WORLD = {1: ('Pradera', 'flanders', 50.78, 3.60, 20), 2: ('Otoño', 'autumn', 50.55, 5.60, 150), 3: ('Sol', 'mediterranean', 38.35, -0.45, 15), 4: ('Alpes', 'alpine', 40.80, -3.80, 1050)}

# Alpes: puertos a medida (inicio km, subida km, peso del desnivel de puertos, bajada km o None = termina en la cima)
ALPES = {
    20: [(13.5, 6.5, 1.0, None)],
    30: [(7.0, 5.5, 0.42, 5.0), (23.0, 7.0, 0.58, None)],
    40: [(6.0, 6.5, 0.38, 6.0), (30.0, 10.0, 0.62, None)],
    50: [(9.0, 7.5, 0.45, 7.0), (39.0, 11.0, 0.55, None)],
}
# Reparto del desnivel: parte en las subidas "con nombre" (tag main) y el resto repartido en tramos suaves (tag fill)
MAIN_SHARE = {1: 0.40, 2: 0.58, 3: 0.54, 4: 0.85}
# Tipos de tramo por mundo: (peso, largo km min, max, pendiente % min, max, tag). rise/desc se alternan para no derivar
TYPES = {
    1: [(0.40, 2, 5, -0.5, 0.8, 'fill'), (0.22, 1.5, 3, 1.0, 2.5, 'fill'), (0.22, 1.5, 3, -2.5, -1.0, 'fill'), (0.16, 0.5, 1.0, 4.0, 6.0, 'main')],
    2: [(0.32, 2, 4, -0.5, 0.8, 'fill'), (0.17, 1, 2.5, 1.5, 3.5, 'fill'), (0.21, 1, 2.5, -4.5, -2.0, 'fill'), (0.30, 1, 2.5, 4.0, 6.5, 'main')],
    3: [(0.32, 2.5, 5, -0.8, 0.8, 'fill'), (0.21, 2, 4, 1.2, 3.0, 'fill'), (0.24, 2, 4, -3.0, -1.2, 'fill'), (0.23, 3, 5, 3.5, 5.2, 'main')],
    4: [(0.30, 2, 4, -0.8, 1.0, 'fill'), (0.35, 2, 4, 1.5, 3.0, 'fill'), (0.35, 2, 4, -3.0, -1.5, 'fill')],
}

def segments(world, km, rnd):
    """Lista de (largo_m, pendiente_%, tag) que cubre toda la distancia."""
    total = km * 1000; segs = []; pos = 0.0; net = 0.0
    fixed = []  # Alpes: puertos fijos
    if world == 4:
        for s, c, w, b in ALPES[km]:
            fixed.append((s * 1000, 'up', c * 1000, w)); 
            if b: fixed.append((s * 1000 + c * 1000, 'down', b * 1000, w))
        fixed.sort()
    fi = 0
    while pos < total - 1:
        if fi < len(fixed) and pos >= fixed[fi][0] - 1:
            _, kind, L, w = fixed[fi]; fi += 1; L = min(L, total - pos)
            if kind == 'up': g = 6.0; segs.append((L, g, 'main', w)); net += L * g / 100
            else:
                g = -(net_up(segs) / L * 100); segs.append((L, max(g, -7.5), 'main', w)); net += L * g / 100
            pos += L; continue
        limit = fixed[fi][0] - pos if fi < len(fixed) else total - pos
        opts = TYPES[world]
        t = rnd.choices(opts, [o[0] for o in opts])[0]
        L = min(rnd.uniform(t[1], t[2]) * 1000, limit if limit > 300 else total - pos); g = rnd.uniform(t[3], t[4])
        if (g > 1 and net > 60) or (g < -1 and net < -60): g = -g * rnd.uniform(0.7, 1.0)   # evita derivas: sube y baja
        if world != 4 and t[5] == 'main': # tras una cota, una bajada corta
            segs.append((L, g, 'main', 1.0)); pos += L; net += L * g / 100
            L2 = min(L * rnd.uniform(0.8, 1.3), total - pos)
            if L2 > 150: segs.append((L2, -g * 0.8, 'main', 1.0)); pos += L2; net -= L2 * g * 0.8 / 100
            continue
        segs.append((L, g, t[5], 1.0)); pos += L; net += L * g / 100
    return segs
def net_up(segs): return sum(L * g / 100 for L, g, t, w in segs if g > 0 and t == 'main') - sum(-L * g / 100 for L, g, t, w in segs if g < 0 and t == 'main')

def smooth(a, w):
    n = len(a); out = []
    for i in range(n):
        lo, hi = max(0, i - w), min(n, i + w + 1); out.append(sum(a[lo:hi]) / (hi - lo))
    return out

CAP_M = {1: 7.0, 2: 8.5, 3: 7.5, 4: 8.5}; CAP_F = {1: 3.4, 2: 3.8, 3: 3.8, 4: 3.5}
MIN_MAIN = {1: 10, 2: 7, 3: 14, 4: 1}   # una subida con nombre cada X km como minimo
def pick_segments(world, km, seed):
    for a in range(200):
        segs = segments(world, km, random.Random(seed * 1000 + a))
        mains = sum(1 for L, g, t, w in segs if t == 'main' and g > 0 and L > 300)
        small = any(L < 250 for L, g, t, w in segs[:-1])
        if mains >= max(1, km // MIN_MAIN[world]) and not small: return segs
    return segs

def profile(world, km, seed, k):
    rnd = random.Random(seed); segs = pick_segments(world, km, seed)
    ph = [rnd.uniform(0, 6.28) for _ in range(3)]
    # escala por tag para repartir el desnivel: main = subidas con nombre, fill = tramos suaves
    pos_main = sum(L * max(g, 0) / 100 * w for L, g, t, w in segs if t == 'main') or 1
    pos_fill = sum(L * max(g, 0) / 100 for L, g, t, w in segs if t == 'fill') or 1
    gmax_m = max(abs(g) for L, g, t, w in segs if t == 'main'); gmax_f = max([abs(g) for L, g, t, w in segs if t == 'fill'] or [1])  # en valor absoluto: tambien las bajadas
    G = k; km_ = min(MAIN_SHARE[world] * G / pos_main, CAP_M[world] / gmax_m)
    kf = min((G - km_ * pos_main) / pos_fill, CAP_F[world] / gmax_f)
    grades = []
    for L, g, t, w in segs:
        f = km_ if t == 'main' else kf
        grades += [g * f] * max(1, round(L / STEP))
    grades = smooth(grades, 8)          # transiciones suaves (+-160 m)
    # rampas cortas (muros): una por cada ~20 km, 250-400 m con +4..5,5 puntos de pendiente encima de la base (picos de 8-10 %)
    rr = random.Random(seed + 7); ng = len(grades)
    for _ in range(max(1, round(km / 20))):
        L = int(rr.uniform(250, 400) / STEP); amp = rr.uniform(4.5, 6.0)
        cand = [rr.randint(int(ng * 0.10), max(int(ng * 0.10) + 1, int(ng * 0.88) - L)) for _ in range(14)]
        s = max(cand, key=lambda c: sum(grades[c:c + L]) / max(1, len(grades[c:c + L])))   # sobre un tramo que ya sube o es llano, no en una bajada
        for i in range(L):
            if s + i >= ng: break
            x = min(i, L - 1 - i) / 6.0; grades[s + i] += amp * (3 * min(1, x) ** 2 - 2 * min(1, x) ** 3)   # bordes suaves de ~120 m
    es = [0.0]
    for i, g in enumerate(grades):
        d = i * STEP; g += 0.25 * math.sin(d / 230 + ph[0]) + 0.2 * math.sin(d / 90 + ph[1])
        es.append(es[-1] + STEP * g / 100)
    n = int(km * 1000 / STEP)
    return es[:n + 1]

def gain_of(es):
    sm = [sum(es[max(0, i - 2):i + 3]) / len(es[max(0, i - 2):i + 3]) for i in range(len(es))]   # media ~100 m
    return sum(max(0, b - a) for a, b in zip(sm, sm[1:]))

def fit(world, km, seed):
    target = GAIN[world][km]; k = target
    for _ in range(12):
        g = gain_of(profile(world, km, seed, k)); k *= target / g if g else 1
        if abs(g - target) < 2: break
    return profile(world, km, seed, k), k

def track(world, km, seed, n):
    rnd = random.Random(seed + 99); ph = [rnd.uniform(0, 6.28) for _ in range(5)]
    _, _, lat, lon, _ = WORLD[world]; mount = world == 4
    out = []; d = 0.0
    # curvas marcadas (en los Alpes, herraduras): giros de 0,8-1,3 rad en 100-180 m, alternando sentido para no derivar
    bends = []; pos = rnd.uniform(500, 1200); acc = 0.0
    while pos < n * STEP:
        amp = rnd.uniform(1.0, 1.7) if mount else rnd.uniform(0.7, 1.2); sg = (-1 if acc > 0 else 1) if abs(acc) > 0.9 else rnd.choice((-1, 1))
        bends.append((pos, sg * amp, rnd.uniform(100, 180))); acc += sg * amp; pos += rnd.uniform(600, 1500) if mount else rnd.uniform(1200, 2800)
    def bend(d):
        t = 0.0
        for p, a, L in bends:
            x = min(1.0, max(0.0, (d - p) / L)); t += a * x * x * (3 - 2 * x)
        return t
    for _ in range(n + 1):
        th = bend(d) + 0.7 * math.sin(d / 900 + ph[2]) + (0.6 if mount else 0.2) * math.sin(d / (260 if mount else 340) + ph[3]) + 0.3 * math.sin(d / 2300 + ph[4])
        out.append((lat, lon)); lat += STEP * math.cos(th) / 111320; lon += STEP * math.sin(th) / (111320 * math.cos(math.radians(lat))); d += STEP
    return out

os.makedirs('public/routes', exist_ok=True)
new = []
for world in (1, 2, 3, 4):
    wname, theme, _, _, base = WORLD[world]
    for km in (20, 30, 40, 50):
        seed0 = world * 100 + km
        for attempt in range(60):   # variantes del trazado hasta cumplir el desnivel objetivo (+-2 %)
            seed = seed0 + attempt * 7919; es, k = fit(world, km, seed)
            if abs(gain_of(es) - GAIN[world][km]) <= GAIN[world][km] * 0.02: break
        tr = track(world, km, seed, len(es) - 1)
        fn = f'gen-{wname.lower().replace("ñ", "n")}-{km}.gpx'
        with open(f'public/routes/{fn}', 'w', encoding='utf-8') as f:
            f.write('<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="rodillo-gen" xmlns="http://www.topografix.com/GPX/1/1"><trk><name>%s %d km</name><trkseg>\n' % (wname, km))
            for (la, lo), e in zip(tr, es): f.write(f'<trkpt lat="{la:.6f}" lon="{lo:.6f}"><ele>{base + e:.1f}</ele></trkpt>\n')
            f.write('</trkseg></trk></gpx>\n')
        g = gain_of(es); grades = [(b - a) / STEP * 100 for a, b in zip(es, es[1:])]
        sm = [sum(grades[max(0, i - 5):i + 6]) / len(grades[max(0, i - 5):i + 6]) for i in range(len(grades))]
        print(f'{fn:22s} {len(es) * STEP / 1000 - 0.02:5.1f} km  +{g:4.0f} m  pend.max {max(sm):4.1f}%  min {min(sm):5.1f}%')
        new.append(dict(name=f'{wname} · {km} km · +{round(g, -1):.0f} m', file=fn, theme=theme, short=f'{km} KM +{round(g, -1):.0f}M', world=world))
# Laboratorio del rodillo: recorrido corto de pruebas con llano, subidas, bajadas y un muro seguidos (no sale en los menus de mundos)
LAB = [(400, 0), (1000, 5), (500, 0), (1000, -6), (400, 0), (400, 10), (500, 0), (900, 3), (900, -3), (600, 0)]   # (metros, pendiente %)
es, d, e = [0.0], 0.0, 0.0
for L, g in LAB:
    for _ in range(int(L / STEP)): e += STEP * g / 100; es.append(e)
lat, lon, pts = 40.80, -3.80, []
for i, e in enumerate(es):
    th = 0.5 * math.sin(i * STEP / 700); pts.append((lat, lon, e)); lat += STEP * math.cos(th) / 111320; lon += STEP * math.sin(th) / (111320 * math.cos(math.radians(lat)))
with open('public/routes/lab.gpx', 'w', encoding='utf-8') as f:
    f.write('<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="rodillo-gen" xmlns="http://www.topografix.com/GPX/1/1"><trk><name>Laboratorio del rodillo</name><trkseg>\n')
    for la, lo, e in pts: f.write(f'<trkpt lat="{la:.6f}" lon="{lo:.6f}"><ele>{100 + e:.1f}</ele></trkpt>\n')
    f.write('</trkseg></trk></gpx>\n')
new.append(dict(name='Laboratorio del rodillo', file='lab.gpx', theme='flanders', short='LAB', world=9))
idx = new
json.dump(idx, open('public/routes/index.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=2)
