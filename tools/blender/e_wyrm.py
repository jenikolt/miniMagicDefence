# e_wyrm.py — Змей: длинное чешуйчатое тело волной, две пары янтарных крыльев, рогатая голова, светлое горло. Правила — в sprites.py.
# Начало координат — под брюхом; высоту, пике и тень даёт игра. Круг шага — один взмах и одна волна по телу.
# Замах: голова уходит назад и вверх (0–4), горло пухнет и разгорается (3–6), в кадре 6 пасть настежь — глоток.
def snake(p, P, r, seg=8, bands=('scale', 'scaleDark'), belly='throat', glow=None, neck=99):
    """Тело по точкам: спина в две полосы, брюхо светлое (нижняя треть); glow — (с какого кольца, цвет) для горла."""
    P = np.asarray(P, float); T = unit(np.gradient(P, axis=0)); R = np.interp(np.linspace(0, 1, len(P)), np.linspace(0, 1, len(r)), r) if len(r) != len(P) else np.asarray(r); rings = []
    a = np.arange(seg) * 2 * PI / seg + PI / seg
    for q, t, k in zip(P, T, R):
        x = np.array((-1., 0, 0)); n = unit(x - t * (x @ t)); b = np.cross(t, n); rings.append(q + k * (np.cos(a)[:, None] * n + np.sin(a)[:, None] * b * 1.1))
    low = [math.sin(a[i]) + math.sin(a[(i + 1) % seg]) for i in range(seg)]  # 1.4 — низ, 0 — бок, минус — спина
    M = [(glow[1] if glow and glow[0] <= j < glow[2] and (j - glow[0]) % 2 == 0 else belly) if low[i] > (-.1 if j >= neck else .9) else bands[(j // 2) % 2] for j in range(len(P) - 1) for i in range(seg)]
    p.loft(M + [bands[0]] * 2, rings); return T

def sail(p, root, q, size, lift, bend, sweep, fold=1):
    """Крыло-парус: плечо, кисть и четыре пальца; lift — взмах плеча, bend — кисти, fold — раскрытие 1..0."""
    k = size
    with p.at(*root, rz=q * lift, ry=q * sweep):
        W = (q * .42 * k, .1 * k)
        web(p, (0, .06), [(W[0], W[1]), (q * .42 * k, -.5 * k * fold), (q * .08, -.3 * k)], .03, .16, ('sail', 'sailDark'))
        limb(p, 'scaleDark', (0, 0, .05), (W[0], .01, W[1]), .05, .042)
        with p.at(W[0], 0, 0, rz=q * bend, ry=q * lerp(70, 0, fold)):
            T = [(q * .64 * k, .0), (q * .42 * k, -.42 * k), (0, -.5 * k)] if k > .8 else [(q * .62 * k, -.05), (0, -.5 * k)]
            web(p, (0, W[1]), T, .05, .16, ('sail', 'sailDark'))
            for (x, z), r in zip(T, (.042, .03, .03)): limb(p, 'scaleDark', (0, .01, W[1]), (x, .01, z), r, .018)
            p.cyl('bone', .045, .16, 0, 0, W[1], r2=.005, seg=4, axis='z', b=0)

@enemy('wyrm', 'bosses')
def wyrm(p, anim, t):
    p.crease = .11; p.tall = 1.5
    f = t if anim == 'die' else 0; g = min(1, f * 1.15); g = g * g * (3 - 2 * g); w = 2 * PI * t if anim == 'walk' else 0
    # голова: вперёд, вверх, наклон (− — задрана), пасть; горло; взмах плеча и кисти
    hz, hy, nod, jaw, puff, a1, a2, sw = .94, 1.14 + .03 * math.sin(w), 6, 8, 1, 16 + 30 * math.cos(w), 2 + 26 * math.cos(w - 1.1), 0
    if anim == 'hit': hz, hy, nod, jaw, a1, a2, sw = pose(t, {0: (.96, 1.14, 6, 8, 40, 20, 0), .25: (.66, 1.42, -14, 30, 54, 26, 10), .375: (1.0, .7, 34, 46, 10, -10, 30), .5: (.98, .6, 38, 4, -6, -20, 24), .75: (.98, .92, 18, 6, 10, -10, 8), 1: (.94, 1.14, 6, 8, 40, 20, 0)})
    if anim == 'cast': hz, hy, nod, jaw, puff, a1, a2, sw = pose(t, {0: (.94, 1.18, 4, 8, 1, 40, 20, 0), .28: (.72, 1.4, -10, 22, 1.15, 46, 24, 8), .57: (.56, 1.5, -20, 38, 1.4, 52, 18, 16), .72: (.52, 1.52, -22, 42, 1.55, 52, 18, 18), .86: (.98, 1.26, 4, 56, 1.75, 20, 0, 0), 1: (.98, 1.16, 8, 4, 1.3, 20, 0, 0)})
    if anim == 'die': hz, hy, nod, jaw, a1, a2, sw = pose(min(1, f * 1.1), {0: (.98, 1.14, 0, 20, 50, 30, 0), .4: (.8, 1.0, -30, 40, 64, 40, 30), 1: (.6, .26, 6, 16, -4, 2, 14)})
    n0 = 13; lit = (n0 - 2, 'mana', n0 - 2 + round(lerp(6, 18, min(1, (t - .4) / .3)))) if anim == 'cast' and .4 < t < .95 else None
    # хребет: хвост вьётся вбок и вверх-вниз, к груди волна стихает, дальше шея дугой к голове
    y0 = lerp(.72, .33, g); P = []
    for s in np.linspace(0, 1, 13):
        z = lerp(-1.12, .34, s); e = 1 - .75 * s; ph = 2 * PI * s * 1.25
        P.append((.32 * e * math.sin(ph + w) * (1 + .5 * g), y0 + .15 * e * math.cos(ph + w + .6) * (1 - g) + .1 * (1 - s) * (1 - g), z))
    c = np.array(P[-1]); h = np.array((.12 * g, hy, hz - .1)); m1, m2 = c + (0, .1 * (1 - g) + .02, .24), h + (0, -.18 * (1 - g), -.12 + .1 * (hz < .8))
    N = spline([P[-1], m1, (m1 + m2) / 2 + (0, 0, .07 * puff * (1 - g)), m2, h], 4)[1:]; A = np.array(P + [tuple(q) for q in N]); n = len(P)
    v = np.linspace(0, 1, len(N)); neck = .2 * np.interp(v, [0, .5, 1], [1.05, .95, .74]) * (1 + (.18 + .5 * (puff - 1)) * np.sin(PI * np.clip(v * 1.25, 0, 1)))
    r = np.concatenate([np.interp(np.linspace(0, 1, n), [0, .25, .6, .85, 1], [.03, .12, .19, .235, .23]), neck])
    snake(p, A, r, glow=lit, neck=n - 2)
    for i in (*range(3, n, 3), *range(n + 3, len(A) - 4, 5)):  # гребень
        d = unit(A[i + 1] - A[i]); v = (0, 1, 0) if i < n else (0, .6, -1); u = unit(np.cross(d, np.cross(v, d))); q = A[i] + u * r[i] * .9; k = r[i] / .17; s = np.array((.036, 0, 0)); B, F, T = q - d * .02, q + d * .13, q + u * (.07 + .13 * k) - d * .09
        p.add([B - s, F - s, T, B + s, F + s], [(0, 1, 2), (3, 2, 4), (1, 4, 2), (0, 2, 3)], 'scaleLight' if i < n else 'bone')
    # хвостовой плавник ромбом
    d = A[0] - A[2]; d = unit(d); q = np.array((d[2], 0, -d[0])); T = A[0]
    for v, mat in ((1, 'sail'), (-1, 'sailDark')):
        for e in (.02, -.02): V = [T - d * .08 + (0, e, 0), T + q * v * .17 + d * .02 + (0, e, 0), T + d * .2 + (0, e, 0)]; p.add(V if (v > 0) == (e > 0) else V[::-1], [(0, 1, 2)], mat)
    # крылья: большая пара у груди, малая за ней
    b1, b2 = A[n - 2], A[n - 7]
    for q in (-1, 1):
        sail(p, b1 + (q * .1, .12, 0), q, 1.06, a1, a2, sw, 1 - .1 * g); sail(p, b2 + (q * .08, .08, 0), q, .62, a1 * .8 - 8, a2, sw + 14, 1)
    with p.at(*h, rx=nod, rz=30 * g):  # голова
        p.hull('scale', [(-.14, 0, .0, .24, .24), (.02, 0, .03, .36, .3), (.14, 0, .02, .3, .24), (.32, 0, -.01, .2, .15), (.42, 0, -.01, .14, .1)], n=8); p.hull('scaleLight', [(.1, 0, .12, .16, .1), (.4, 0, .05, .1, .06)], n=6)
        with p.at(0, -.06, .04, rx=jaw): p.hull('throat', [(-.06, 0, -.03, .22, .12), (.12, 0, -.03, .2, .1), (.34, 0, -.02, .12, .07)], n=6)
        if jaw > 24: p.box('mana' if lit else 'sacDark', .15, .06, .22, 0, -.1, .14, r=0)
        for q in (-1, 1):
            p.box('eye', .07, .07, .1, q * .145, .08, .14, r=0); p.tube('bone', [(q * .1, .12, .0), (q * .2, .24, -.16), (q * .22, .28, -.38)], [.06, .05, .008], 5)
            p.prism('sail', [(0, .03), (-.22, .1), (-.16, -.02), (-.2, -.12), (0, -.09)], .04, q * .17, 0, 0, axis='x', b=0, M=rot(ry=-q * 28))
            p.cyl('bone', .03, -.08, q * .06, -.05, .37, r2=.004, seg=4, b=0)
