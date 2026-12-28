# k_b_towers.py — башни трёх магий, по docs/sketch-towers.webp. Различаются силуэтом и светлотой: Искра — тёмная игла с когтями,
# Пламя — приземистая кирпичная печь с чашей, Стужа — светлый шестигранник с короной льда.
# Вызовы отрисовки: тело — два материала, gem — один, каждая добавка — один. lv2 — магия проступает в кладке (светится), lv3 — меняется силуэт.
def polar(n, a0=0): return [((a0 + 360 * i / n) * D2R) for i in range(n)]
def facets(p, mat, prof, seg=6, turn=.5, x=0, z=0, cap=True):
    """Гранёный столб: профиль [(r, y)] снизу вверх, у каждой грани своя нормаль."""
    V, N, F = [], [], []
    P = [[np.array((x + r * math.cos(a), y, z + r * math.sin(a))) for a in polar(seg, turn * 360 / seg)] for r, y in prof]
    def face(*q):
        n = np.cross(q[2] - q[0], q[-1] - q[1]) if len(q) == 4 else np.cross(q[1] - q[0], q[2] - q[0]); F.append([len(V) + i for i in range(len(q))]); V.extend(q); N.extend([unit(n)] * len(q))
    for a, b in zip(P, P[1:]):
        for i in range(seg): j = (i + 1) % seg; face(a[i], b[i], b[j], a[j])
    if cap and prof[-1][0] > .01: face(*P[-1][::-1])
    return p.add(V, F, mat, N=N)

def slits(p, mat, n, prof, ys, w=.1, h=.24, turn=0):
    """Светящиеся щели на гранях столба: ys — высоты низа, r грани берём по профилю."""
    k = math.cos(PI / n); lean = math.atan2(prof[0][0] - prof[-1][0], prof[-1][1] - prof[0][1]) / D2R * k
    for a in range(n):
        for y in ys:
            r = np.interp(y + h / 2, [q[1] for q in prof], [q[0] for q in prof]) * k
            with p.at(ry=a * 360 / n + turn): p.box(mat, w, h, .08, 0, y, r, r=0, rx=-lean)

@model('keep', .95, 2.08, .95)
def tower_spark(p):
    B = [(.29, .2), (.15, 1.3)]
    facets(p, 'stoneDark', [(.44, 0), (.44, .1), (.36, .1), (.34, .22), (.29, .22), (.15, 1.3)])
    facets(p, 'gold', [(.15, 1.27), (.19, 1.3), (.19, 1.37), (.1, 1.4)])
    for a in (-45 * D2R, 135 * D2R, 225 * D2R):  # когти держат кристалл: два по краям силуэта, третий сзади
        c, s = math.cos(a), math.sin(a)
        p.tube('gold', [(c * .08, 1.34, s * .08), (c * .3, 1.46, s * .3), (c * .39, 1.7, s * .39), (c * .29, 2.02, s * .29)], [.055, .055, .05, .012], 4)
    g = p.node('gem', 0, 1.76, 0); shard(g, 'spark', (0, 1.46, 0), (0, 2.08, 0), .17, .5, 6)
    q = p.node('lv2'); slits(q, 'spark', 6, B, (.3, .8), .11, .27, 30)
    q = p.node('lv3')  # витки катушки и громоотводы
    for y, r in ((.6, .33), (1.1, .27)): facets(q, 'gold', [(r - .1, y), (r, y + .02), (r, y + .09), (r - .13, y + .12)])
    for a in polar(3, 75):
        c, s = math.cos(a) * .41, math.sin(a) * .41
        q.rod('gold', (c, .05, s), (c, 1.0, s), .045, .035, 5); shard(q, 'gold', (c, .95, s), (c, 1.38, s), .09, .35, 4)

@model('keep', .98, 1.95, .98)
def tower_flame(p):
    facets(p, 'brick', [(.47, 0), (.47, .12), (.43, .14), (.36, .5), (.36, .53), (.27, .98)], 8)
    facets(p, 'iron', [(.36, .47), (.42, .5), (.42, .58), (.34, .62)], 8)
    facets(p, 'iron', [(.26, .92), (.3, .96), (.46, 1.28), (.46, 1.34), (.4, 1.34), (.32, 1.2)], 8)
    g = p.node('gem', 0, 1.2, 0)
    facets(g, 'flame', [(.36, 1.19), (.33, 1.36), (.2, 1.58), (.0, 1.95)], 6)
    for a, h, k in zip(polar(3, 40), (.52, .4, .46), (.25, .27, .24)): shard(g, 'flame', (math.cos(a) * k * .8, 1.16, math.sin(a) * k * .8), (math.cos(a + .3) * k * 1.15, 1.24 + h, math.sin(a + .3) * k * 1.15), .12, .35, 4)
    q = p.node('lv2')  # зев печи и трещины
    for a in range(4):
        with q.at(ry=a * 90): q.prism('flame', arch(.24, .3, 4), .1, 0, .13, .355, axis='z', b=0)
        with q.at(ry=a * 90 + 45): q.prism('flame', [(-.02, .62), (.06, .62), (.03, .72), (.09, .74), (.0, .92), (.0, .78), (-.06, .76)], .1, 0, 0, .27, axis='z', b=0)
    q = p.node('lv3')  # железные опоры и рога вокруг чаши
    for a in polar(4, 45):
        c, s = math.cos(a), math.sin(a)
        q.tube('iron', [(c * .37, .62, s * .37), (c * .45, .5, s * .45), (c * .49, 0, s * .49)], [.05, .075, .09], 4)
        q.tube('iron', [(c * .4, 1.14, s * .4), (c * .56, 1.32, s * .56), (c * .59, 1.6, s * .59), (c * .48, 1.86, s * .48)], [.08, .08, .06, .015], 4)

@model('keep', .98, 2.0, .98)
def tower_frost(p):
    B = [(.36, .2), (.31, 1.0)]
    facets(p, 'stoneDark', [(.47, 0), (.47, .1), (.41, .1), (.41, .2)])
    facets(p, 'stoneLight', [(.36, .19), (.31, .98), (.45, 1.1), (.45, 1.21)])
    g = p.node('gem', 0, 1.2, 0)  # корона льда
    shard(g, 'frost', (0, 1.12, 0), (0, 2.0, 0), .19, .48, 6)
    for i, a in enumerate(polar(5, 20)):
        c, s, h, k = math.cos(a), math.sin(a), (.5, .34, .44, .3, .4)[i], .34; shard(g, 'frost', (c * .2, 1.14, s * .2), (c * k, 1.2 + h, s * k), .1, .4, 4)
    q = p.node('lv2'); slits(q, 'frost', 6, B, (.42,), .12, .36, 30)
    for i, a in enumerate(polar(6, 30)):  # сосульки с карниза
        c, s = math.cos(a) * .43, math.sin(a) * .43; shard(q, 'frost', (c, 1.16, s), (c * .98, (.72, .86)[i % 2], s * .98), .065, .2, 4)
    q = p.node('lv3')  # лёд вырастает из-под подножия
    for i, a in enumerate(polar(6, 0)):
        c, s = math.cos(a), math.sin(a); shard(q, 'frost', (c * .32, -.05, s * .32), (c * .52, (.72, .5)[i % 2], s * .52), .14, .4, 4)
