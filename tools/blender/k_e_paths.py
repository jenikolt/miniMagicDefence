# k_e_paths.py — два верха третьего уровня: lv3a и lv3b в каждой башне. Игра показывает lv2 и один из lv3, lv3a, lv3b.
# Общий язык силуэта: путь a — вширь, путь b — вверх или в толщину. Стороны экрана: LEFT и RIGHT — края силуэта, FRONT — к зрителю, REAR — за магией.
# По диагонали экрана (LEFT, RIGHT) от оси можно до 0.95: габарит в плане остаётся 1.35. Перед точкой магии (TOWER_TOP) ничего не ставить.
# Осмотр: sh tools/blender/run.sh keep --only=view_spark_0,view_spark_3,view_spark_a,view_spark_b --sheet=k5 --yaw=45,225 --pitch=30 — все в одном масштабе.
import sys as _sys
LEFT, RIGHT, FRONT, REAR = 135, -45, 45, 225
def on(a, r, y): return (math.cos(a * D2R) * r, y, math.sin(a * D2R) * r)
def arc(q, mat, a, pts, r, seg=4): return q.tube(mat, [on(a, *p) for p in pts], r, seg)
def spin(q, mat, prof, seg, inside=False, only=None, cap=False):
    """Гранёная оболочка с закруткой: профиль [(r, y, поворот)] снизу вверх; inside — лицом внутрь, only — через одну грань."""
    P = [[np.array(on(t + 360 * i / seg, r, y)) for i in range(seg)] for r, y, t in prof]
    for a, b in zip(P, P[1:]):
        for i in range(seg):
            if only is not None and i % 2 != only: continue
            j = (i + 1) % seg; f = [a[i], b[i], b[j], a[j]]; q.add(f[::-1] if inside else f, [(0, 1, 2, 3)], mat)

def spark_a(q):
    """Гроза: ветвистая корона разрядников."""
    for a in (LEFT, RIGHT):
        arc(q, 'gold', a, [(.14, 1.05), (.48, 1.18), (.72, 1.55), (.76, 2.1)], [.1, .1, .08, .05])
        arc(q, 'gold', a, [(.48, 1.18), (.8, 1.28)], [.08, .05]); arc(q, 'gold', a, [(.68, 1.48), (.52, 1.9), (.5, 2.3)], [.07, .06, .04])
        for r, y, h in ((.76, 2.05, .42), (.81, 1.23, .36), (.5, 2.25, .38)): shard(q, 'spark', on(a, r, y), on(a, r + .02, y + h), .1, .4, 4)
    for a in (180, 270):
        arc(q, 'gold', a, [(.14, 1.1), (.44, 1.4), (.5, 2.2)], [.09, .08, .05]); shard(q, 'spark', on(a, .5, 2.15), on(a, .52, 2.6), .1, .4, 4)

def spark_b(q):
    """Разряд: один тяжёлый шип, наконечник копья за кристаллом."""
    x, _, z = on(REAR, .44, 0)
    facets(q, 'gold', [(.16, .9), (.25, 1.12), (.25, 1.5), (.2, 1.56), (.2, 1.72), (.25, 1.76), (.25, 1.88), (.17, 1.94), (.15, 2.34)], 4, .5, x, z)
    facets(q, 'gold', [(.15, 2.26), (.29, 2.34), (.29, 2.42), (.15, 2.46)], 4, .5, x, z)
    shard(q, 'spark', (x, 2.29, z), (x, 3.2, z), .25, .24, 4)

def flame_a(q):
    """Огненная река: жёлоб вбок, с него льётся огонь."""
    with q.at(ry=-45):
        q.box('iron', .36, .08, .48, 0, 1.12, .61, r=0, rx=6)
        for s in (-1, 1): q.box('iron', .08, .24, .46, s * .17, 1.14, .63, r=0, rx=6)
        q.box('flame', .27, .12, .44, 0, 1.23, .64, r=0, rx=6)
        q.tube('flame', [(0, 1.26, .76), (0, 1.17, .87), (0, .8, .9), (0, .1, .86)], [.14, .16, .13, .05], 4)
        q.rod('iron', (0, .56, .36), (0, 1.14, .68), .09, .07, 4)

def flame_b(q):
    """Жерло: толстое жерло мортиры."""
    facets(q, 'iron', [(.36, .74), (.56, .88), (.6, .9), (.6, 1.02), (.54, 1.06), (.54, 1.42), (.68, 1.52), (.68, 1.68), (.52, 1.68), (.445, 1.35)], 8, cap=False)
    facets(q, 'flame', [(.555, 1.2), (.575, 1.25), (.555, 1.3)], 8, cap=False)

def frost_a(q):
    """Вьюга: широкий венец льдин."""
    for a, r, y, w in ((LEFT, .92, 1.72, .16), (RIGHT, .92, 1.72, .16), (90, .64, 1.42, .12), (0, .64, 1.42, .12), (180, .66, 2.0, .14), (270, .66, 2.0, .14), (REAR, .7, 2.35, .15)):
        shard(q, 'frost', on(a, .42, 1.02), on(a, r, y), w, .45, 4)

def frost_b(q):
    """Оковы: клыки сомкнуты над кристаллом."""
    for a in (LEFT, RIGHT, REAR): arc(q, 'frost', a, [(.36, .95), (.62, 1.2), (.68, 1.65), (.45, 2.2), (.05, 2.6)], [.1, .14, .13, .1, .01])
    arc(q, 'frost', FRONT, [(.36, .95), (.6, 1.1), (.62, 1.35), (.5, 1.5)], [.1, .13, .09, .01])

def ray_a(q):
    """Веер: три линзы, боковые раскрыты веером."""
    for a, ry in ((LEFT, 10), (RIGHT, 80)):
        arc(q, 'gold', a, [(.1, 1.1), (.46, 1.18), (.67, 1.6)], [.085, .085, .07])
        with q.at(*on(a, .67, 1.8), ry=ry):
            with q.at(rx=90):
                facets(q, 'gold', [(.1, -.22), (.15, -.15), (.14, 0), (.205, .05), (.205, .13), (.18, .13)], 8); facets(q, 'ray', [(.185, .12), (.12, .19), (.0, .22)], 8)

def ray_b(q):
    """Игла: длинный тонкий шпиль за линзой."""
    x, _, z = on(REAR, .6, 0); facets(q, 'gold', [(.05, .95), (.15, 1.15), (.15, 1.3), (.11, 1.36)], 4, .5, x, z)
    arc(q, 'gold', REAR, [(.1, 1.2), (.56, 1.24)], [.09, .09])
    facets(q, 'stoneLight', [(.11, 1.34), (.105, 1.95)], 4, .5, x, z); facets(q, 'gold', [(.1, 1.93), (.16, 1.97), (.16, 2.05), (.1, 2.09)], 4, .5, x, z)
    facets(q, 'ray', [(.105, 2.07), (.085, 2.85), (.0, 3.35)], 4, .5, x, z)

def gale_a(q):
    """Смерч: закрученная воронка, край её спиралью уходит вверх за парусами."""
    S = [(.42, 1.06, 0), (.57, 1.3, 16), (.67, 1.6, 34)]
    t = q.node('turn')  # чаша вращается вокруг оси башни, край-спираль стоит: спереди он низкий
    for i, m in enumerate(('cloth', 'gale')): spin(t, m, S, 8, only=i)
    spin(t, 'cloth', [(r - .03, y, a) for r, y, a in S], 8, True)
    gust(q, 'gale', [(.64, 1.42), (.64, 1.75), (.635, 2.1), (.635, 2.5)], .85, -70, .085, 14)

def gale_b(q):
    """Шквал: два больших паруса охватывают вертушку сзади."""
    for e, a0 in ((1, LEFT), (-1, RIGHT)):
        C = [(0, .87, .95, 2.05), (35, .65, .85, 2.45), (72, .6, 1.1, 2.7)]; P = [[on(a0 + e * d, r + b, lerp(lo, hi, k)) for k, b in ((0, 0), (.62, .02), (.8, .02), (1, -.02))] for d, r, lo, hi in C]
        for a, b in zip(P, P[1:]):
            for i, m in enumerate(('cloth', 'gale', 'cloth')):
                f = np.array([a[i], b[i], b[i + 1], a[i + 1]]); g = f[::-1] * (.97, 1, .97); f, g = (f, g) if e > 0 else (f[::-1], g[::-1]); q.add(f, [(0, 1, 2, 3)], m); q.add(g, [(0, 1, 2, 3)], 'cloth')
            q.rod('wood', a[3], b[3], .045, seg=4)
        q.tube('wood', [on(a0 + e * 72, .36, 1.09), on(a0 + e * 72, .63, 1.14), P[2][3] * np.array((1.05, 1, 1.05))], [.05, .055, .04], 4); q.rod('wood', on(a0, .4, 1.05), P[0][0], .05, seg=4)

def depth_a(q):
    """Разлом: раскрытая каменная пасть с раскалёнными зубами."""
    for a0 in (LEFT, RIGHT):
        W = ((-32, .54, .62, 1.0), (0, .66, .87, 1.2), (32, .54, .62, 1.0))
        q.loft('stone', [[on(a0 + d, .46, .1), on(a0 + d, r, .1), on(a0 + d, t, y), on(a0 + d, t - .14, y + .04)] for d, r, t, y in W])
        for d, r, h in ((-24, .57, 1.55), (0, .8, 1.85), (24, .57, 1.55)): shard(q, 'depth', on(a0 + d, r - .02, .85), on(a0 + d, r - .04, h), .13, .35, 4)

def depth_b(q):
    """Гул: колокол над землёй."""
    q.box('stone', .2, 1.1, .2, -.37, 1.75, -.37, r=0)
    q.tube('iron', [(-.37, 2.7, -.37), (-.3, 2.98, -.3), (0, 3.0, 0)], [.1, .09, .07], 4)
    facets(q, 'iron', [(.5, 2.16), (.47, 2.27), (.32, 2.45), (.28, 2.74), (.1, 2.88), (.04, 2.98)], 8)
    facets(q, 'depth', [(.34, 2.45), (.36, 2.5), (.31, 2.6)], 8, cap=False)

PATHS = dict(spark=(spark_a, spark_b), flame=(flame_a, flame_b), frost=(frost_a, frost_b), ray=(ray_a, ray_b), gale=(gale_a, gale_b), depth=(depth_a, depth_b))
def _join(kind, base):
    def f(p):
        base(p)
        for s, fn in zip('ab', PATHS[kind]):
            q = p.node('lv3' + s); fn(q); bare(q)
    return f
def _view(full, kind, up):
    def f(p):
        full(p); p.kids = [k for k in p.kids if not k.name.startswith('lv3') or k.name == 'lv3' + up]
        n = sum(len(tessellate(np.vstack(q.v)[g])) for q in walk(p) for g in q.f)
        A = np.vstack([v for k in p.kids if k.name.startswith('lv3') for q in walk(k) for v in q.v] or [np.zeros((1, 3))]); lo, hi = A.min(0), A.max(0)
        print(f'  {kind} {up or "обычная"}: {n} тр' + ('  БОЛЬШЕ 1000' if n > 1000 else '') + f'  верх {hi[0]-lo[0]:.2f}×{hi[1]:.2f}×{hi[2]-lo[2]:.2f} x[{lo[0]:.2f} {hi[0]:.2f}] z[{lo[2]:.2f} {hi[2]:.2f}]')
        for y in (-.35, 3.05): p.add([(0, y, 0), (.002, y, 0), (0, y, .002)], [(0, 1, 2)], 'iron')  # метки высоты: один масштаб на листе
    return f
for _k in PATHS:
    _n = 'tower_' + _k; _b, _s = REG[_n]; REG[_n] = (_join(_k, _b), (None, None, None))
    if any(a.startswith('--only') for a in _sys.argv):  # виды для осмотра в GLB не попадают
        for _u, _v in (('0', '_'), ('3', ''), ('a', 'a'), ('b', 'b')):
            _m = _view(REG[_n][0], _k, _v); _m.__name__ = f'view_{_k}_{_u}'; model('keep')(_m)
