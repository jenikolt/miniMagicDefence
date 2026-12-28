# w_a_land.py — набор land: деревья, камни, руины, ворота врагов, кольцо площадки. Владелец — архитектор.
# Деталь мельче 0.07 клетки в игре не видна. Модели с приставкой low_ ставятся на клетки, где можно строить: не выше 0.25.
def tier(p, mat, r, y0, y1, n, seed, r2=.03, x=0, z=0):
    """Ярус ели: конус с зубчатым краем, зубья чуть свисают."""
    R = random.Random(seed); a0 = R.uniform(0, 1); rim, V = [], []
    for i in range(n * 2):
        a = -(i + a0) * PI / n; k = (1 if i % 2 else .62) * R.uniform(.9, 1.1)
        V.append((x + math.cos(a) * r * k, y0 - (.05 if i % 2 else -.04), z + math.sin(a) * r * k))
    V += [(x, y1, z)]; m = n * 2  # изнанки нет: камера всегда сверху
    F = [[(i + 1) % m, i, m][::-1] for i in range(m)]
    return p.add(V, F, mat)

def pine(p, h, r, k, seed, lean=.012):
    p.rod('bark', (0, 0, 0), (0, h * .3, 0), .08, .06, seg=4)
    R = random.Random(seed)
    for i in range(k):
        t = i / k; y = h * (.16 + .8 * t); q = r * (1 - t) ** .85 + .05
        tier(p, 'leafDark', q, y, min(h, y + h * .84 / k * 1.75), 6 if i < 2 else 5, seed * 10 + i, x=lean * i * R.uniform(-1, 1), z=lean * i * R.uniform(-1, 1))
@model('land')
def pine_a(p): pine(p, 1.75, .5, 4, 3)
@model('land')
def pine_b(p): pine(p, 1.3, .42, 3, 8)
@model('land')
def pine_c(p): pine(p, 2.1, .46, 4, 5, .01)
@model('land')
def oak(p):
    p.rod('bark', (0, 0, 0), (.05, .55, 0), .1, .07, seg=5); p.rod('bark', (.04, .4, 0), (-.22, .75, .1), .05, .03, seg=4)
    for i, (x, y, z, w, h) in enumerate(((.1, .5, 0, .85, .62), (-.24, .62, .12, .55, .42), (.02, .86, -.08, .55, .4))):
        p.rock('leaf', w, h, w, x, y, z, seed=i + 4, sub=1, rough=.3, sink=0)
@model('land')
def snag(p):  # мёртвое дерево
    P = (((0, 0, 0), (.04, .55, 0), .1, .065), ((.04, .55, 0), (-.08, 1.15, .03), .065, .03), ((.04, .5, 0), (.34, .85, -.1), .05, .025),
         ((.34, .85, -.1), (.36, 1.1, -.12), .035, .02), ((0, .8, 0), (-.3, .98, .14), .04, .02), ((-.08, 1.15, .03), (.05, 1.38, 0), .035, .015))
    for a, b, r, q in P: p.rod('bark', a, b, r, q, seg=4)
@model('land')
def boulder_a(p):
    p.rock('rock', .85, .62, .75, seed=2, sub=1, rough=.3, facet=.8); p.rock('rock', .34, .22, .32, .42, 0, .3, seed=7, sub=1, rough=.2, facet=.8)
@model('land')
def boulder_b(p):
    p.rock('rock', .6, .85, .5, -.08, 0, 0, seed=5, sub=1, rough=.28, facet=.8); p.rock('rock', .42, .34, .4, .3, 0, .16, seed=9, sub=1, rough=.2, facet=.8)
@model('land')
def bush(p):
    for x, z, r, s in ((0, 0, .52, 1), (.28, .14, .36, 2), (-.22, .2, .34, 3)): p.rock('leaf', r, r * .85, r, x, 0, z, seed=s, sub=1, rough=.3, sink=.05)
@model('land')
def low_bush(p):
    p.rock('leaf', .42, .24, .38, seed=3, sub=1, rough=.3); p.rock('leaf', .26, .16, .26, .24, 0, .14, seed=5, sub=1, rough=.3)
@model('land')
def low_stones(p):
    for x, z, w, h, s in ((0, 0, .34, .2, 1), (.26, .12, .2, .12, 2), (-.18, .22, .16, .1, 3)): p.rock('rock', w, h, w * .85, x, 0, z, seed=s, sub=1, rough=.2, facet=.8)
@model('land')
def low_stump(p):
    p.cyl('bark', .16, .2, seg=6, b=0, r2=.13)
    p.rod('bark', (.2, .06, .34), (-.3, .06, .3), .055, .05, seg=4, bev=.01)
@model('land')
def low_tuft(p):
    for i in range(5):
        a = i * 1.3; c, s = math.cos(a), math.sin(a); h = .13 + .035 * (i % 3); x, z = c * .1, s * .1
        p.add([(x - s * .045, 0, z + c * .045), (x + s * .045, 0, z - c * .045), (x + c * .07, h, z + s * .07)], [[0, 1, 2], [2, 1, 0]], 'leaf')
def broken(p, mat, w, H, d, z=0):
    """Стена с рваным верхом: столбцы блоков разной высоты."""
    n = len(H)
    for i, h in enumerate(H): p.box(mat, w / n - .012, h, d * (1 if i % 2 else .92), (i + .5) * w / n - w / 2, 0, z, r=0)
@model('land')
def ruin_a(p):  # угол дома
    broken(p, 'stoneLight', .95, (1.05, .8, .84, .45, .2), .17, -.38)
    with p.at(-.39, 0, .06, ry=90): broken(p, 'stoneLight', .7, (.16, .5, .66), .17)
    p.box('stoneLight', .22, .13, .17, .2, 0, .12, ry=25, r=0); p.box('stoneLight', .17, .12, .2, -.08, 0, .32, ry=-20, r=0)
@model('land')
def ruin_b(p):  # обломанная колонна и барабан рядом
    p.box('stoneLight', .5, .13, .5, -.12, 0, -.1, r=.02); p.cyl('stoneLight', .17, .8, -.12, .13, -.1, seg=8, r2=.15); p.cyl('stoneLight', .16, .12, -.09, .92, -.12, seg=5, r2=.05, b=0)
    p.cyl('stoneLight', .16, .34, .12, .16, .3, seg=8, axis='x')
@model('land')
def low_ruin(p):
    broken(p, 'stoneLight', .6, (.24, .15, .2), .16, -.12); p.box('stoneLight', .2, .11, .16, .22, 0, .2, ry=30, r=0); p.box('stoneLight', .15, .08, .15, -.2, 0, .22, ry=-15, r=0)
@model('land')
def pad(p):  # кромка площадки для башни: углы клетки, середина свободна под основание башни
    R = random.Random(4)
    for q in range(4):
        with p.at(ry=q * 90):
            p.box('stoneLight', .18, .17, .18, .39, 0, .39, ry=R.uniform(-8, 8), r=0); p.box('stoneLight', .17, .08, .11, .2, 0, .435, ry=R.uniform(-6, 6), r=0)
            p.box('stoneLight', .17, .08, .11, -.02, 0, .435, ry=R.uniform(-6, 6), r=0); p.box('stoneLight', .15, .08, .11, -.22, 0, .435, ry=R.uniform(-6, 6), r=0)
@model('land')
def horn(p):  # ворота врагов: каменный коготь, гнётся к +X, над дорогой висит жаровня
    p.rock('rock', .95, .5, .9, seed=3, sub=1, rough=.25, facet=.8)
    P = spline([(-.05, .1, 0), (-.18, .75, 0), (-.12, 1.35, 0), (.18, 1.85, 0), (.62, 2.1, 0)], 2)
    p.tube('stoneDark', P, [.27, .24, .19, .12, .02], 6)
    for i, (x, y, a) in enumerate(((-.36, .75, 120), (-.33, 1.2, 100), (-.1, 1.65, 70))):  # шипы наружу
        c, s = math.cos(a * D2R), math.sin(a * D2R); p.rod('stoneDark', (x + .16, y, 0), (x + .16 + c * .36, y + s * .3, 0), .08, .012, seg=4)
@model('land')
def brazier(p):  # чаша огня на камне
    p.rock('rock', .5, .34, .5, seed=6, sub=1, rough=.2, facet=.8); p.cyl('stoneDark', .13, .26, 0, .22, 0, r2=.25, seg=7, b=0)
    p.cyl('flame', .17, .2, 0, .46, 0, r2=.13, seg=5, b=0); p.cyl('flame', .13, .26, .01, .65, 0, r2=.01, seg=5, b=0)
