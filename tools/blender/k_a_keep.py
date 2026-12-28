# k_a_keep.py — замок и кристалл. Камера игры смотрит только из угла +X+Z: подробности — на этих двух сторонах, тыл простой.
# 1 игровой пиксель = 0.035: детали мельче 0.07 не делаем.
def shard(p, mat, a, b, r, k=.3, seg=5, turn=0):
    """Гранёный кристалл от a к b, самое широкое место на доле k. У каждой грани своя нормаль: рёбра острые."""
    a, b = Vector(a), Vector(b)
    q = Vector((0, 1, 0)).rotation_difference((b - a).normalized()); c = a.lerp(b, k)
    R = [c + q @ Vector((r * math.cos(t), 0, r * math.sin(t))) for t in [(i + turn) * 2 * PI / seg for i in range(seg)]]
    V, N, F = [], [], []
    for i in range(seg):
        u, v = R[i], R[(i + 1) % seg]
        for tri in ((u, b, v), (v, a, u)):
            n = (tri[1] - tri[0]).cross(tri[2] - tri[0]).normalized()
            F.append([len(V), len(V) + 1, len(V) + 2]); V += [t[:] for t in tri]; N += [n[:]] * 3
    return p.add(V, F, mat, N=N)

def merlons(p, mat, a, b, y, n, w=.25, d=.15, h=.17):
    """Зубцы вдоль отрезка a—b (x, z)."""
    a, b = np.array(a, float), np.array(b, float); ry = math.atan2(-(b - a)[1], (b - a)[0]) / D2R
    for i in range(n):
        x, z = a + (b - a) * ((i + .5) / n); p.box(mat, w, h, d, x, y, z, r=0, ry=ry)

def crown(p, mat, r, y, n, w=.24, d=.14, h=.18, a0=0, x=0, z=0):
    """Зубцы по кругу."""
    for i in range(n):
        a = a0 + 360 * i / n; p.box(mat, w, h, d, x + math.sin(a * D2R) * r, y, z + math.cos(a * D2R) * r, r=0, ry=a)

def quoins(p, mat, x, z, y0, y1, n, a=.3, b=.17):
    """Угловые камни вперевязку: через один длинные то по X, то по Z."""
    h = (y1 - y0) / n; sx, sz = math.copysign(1, x), math.copysign(1, z)
    for i in range(n):
        w, d = (a, b) if i % 2 else (b, a)
        p.box(mat, w, h * .8, d, x + sx * (.03 - w / 2), y0 + h * i, z + sz * (.03 - d / 2), r=0)

def arch(w, h, n=6):
    """Контур проёма с полукруглым верхом, низ на y=0."""
    r = w / 2; return [(-r, 0), (r, 0)] + [(r * math.cos(t), h - r + r * math.sin(t)) for t in np.linspace(0, PI, n + 1)]

def spire(p, r, y, h, x, z, seg=10):
    """Черепичный шатёр с отогнутым краем."""
    p.lathe('roof', [(r - .1, -.03), (r, 0), (r * .66, h * .3), (r * .3, h * .67), (.03, h)], x, y, z, seg)

@model('keep', 5, 4.7, 5)
def castle(p):
    # подножие в две ступени и стена
    p.box('stoneDark', 5, .14, 5, r=.04); p.box('stone', 4.62, .16, 4.62, y=.12, r=.04)
    W, T = 2.1, 1.75
    p.box('stone', 4.36, .5, 4.36, y=.26, r=0, top=(.965, .965))
    p.box('stone', 4.2, T - .3, 4.2, y=.3, r=0); p.box('stoneLight', 4.32, .1, 4.32, y=T - .16, r=0)
    for q in (W - .06, -W + .06):
        merlons(p, 'stoneLight', (-1.4, q), (1.4, q), T - .06, 6); merlons(p, 'stoneLight', (q, 1.3), (q, -1.4), T - .06, 6)
    # донжон: книзу шире, пояс, угловые камни, вокруг источника четыре клыка
    p.box('stone', 1.94, 1.6, 1.94, y=1.6, r=0, top=(.94, .94)); D = .92
    p.box('stoneLight', 1.98, .12, 1.98, y=3.02, r=0); p.box('stoneDark', 1.7, .03, 1.7, y=3.13, r=0)
    for x in (-1, 1):
        for z in (-1, 1):
            if x + z > -2: quoins(p, 'stoneLight', x * D, z * D, 1.78, 3.0, 6, .3, .16)
            p.box('stoneLight', .32, .5, .32, x * .83, 3.1, z * .83, r=0, top=(.45, .45))
    for q in (-.9, .9): merlons(p, 'stoneLight', (-.62, q), (.62, q), 3.13, 3, .22, .14, .16); merlons(p, 'stoneLight', (q, .62), (q, -.62), 3.13, 3, .22, .14, .16)
    # тумбы кристаллов: столбы на стене, подпёртые к донжону перемычками
    for i in range(8):
        a = (i + .5) * 45 * D2R; x, z = math.sin(a) * 1.75, math.cos(a) * 1.75
        p.box('stoneDark', .42, .12, .42, x, T - .06, z, r=0)
        p.box('stone', .28, .8, .28, x, T, z, r=0)
        p.box('stoneLight', .44, .14, .44, x, 2.555, z, r=.03, top=(.86, .86))
        if abs(x) > abs(z): p.box('stone', .7, .16, .2, math.copysign(1.27, x), 2.3, z, r=0)
        else: p.box('stone', .2, .16, .7, x, 2.3, math.copysign(1.27, z), r=0)
    # левая башня — высокая, над ней алое знамя: полотнище развёрнуто к зрителю
    X, Z = -1.82, 1.82
    p.cyl('stone', .6, 2.4, X, .2, Z, r2=.5, seg=12, b=0); p.cyl('stoneLight', .56, .12, X, 1.72, Z, seg=12, b=0)
    p.lathe('stoneLight', [(.5, 2.42), (.6, 2.6), (.6, 2.75)], X, 0, Z, 12); spire(p, .67, 2.75, 1.15, X, Z)
    p.cyl('woodDark', .04, .95, X, 3.75, Z, seg=4, b=0)
    with p.at(X, 0, Z, ry=40): p.prism('cloth', [(.03, 4.66), (.35, 4.56), (.66, 4.62), (.98, 4.48), (.8, 4.34), (.94, 4.12), (.6, 4.2), (.3, 4.1), (.03, 4.18)], .05, axis='z', b=0)
    # правая — разрушена и подлатана лесами
    X, Z = 1.82, -1.82
    p.cyl('stone', .62, 1.95, X, .2, Z, r2=.54, seg=12, b=0); p.cyl('stoneDark', .42, .03, X, 2.14, Z, seg=12, b=0)
    for i, h in enumerate((.2, .12, .34, .5, .78, .92, .7, .44, .16, .1)):  # обломанный край: сзади выше
        a = 225 + 180 + 36 * i + 18; p.box('stone', .34, h, .15, X + math.sin(a * D2R) * .46, 2.1, Z + math.cos(a * D2R) * .46, r=0, ry=a)
    for x, z in ((.62, .5), (.62, -.45), (.05, .66)): p.box('wood', .09, 2.65 if x > .3 else 2.35, .09, X + x, .2, Z + z, r=0)
    p.box('wood', .34, .07, 1.2, X + .5, 1.15, Z + .02, r=0); p.box('wood', .42, .07, 1.25, X + .46, 1.95, Z + .02, r=0)
    p.box('wood', .85, .07, .3, X + .22, 1.95, Z + .55, r=0); p.rod('wood', (X + .64, .4, Z + .45), (X + .64, 1.9, Z - .4), .04, seg=4)
    p.box('woodDark', .08, .08, 1.25, X + .62, 2.62, Z + .02, r=0); p.rod('woodDark', (X + .62, 2.86, Z - .3), (X - .35, 3.05, Z + .1), .045, seg=4)
    # тыльная — обломанная, видна только макушкой
    p.cyl('stone', .6, 2.1, -1.85, .2, -1.85, r2=.55, seg=8, b=0); crown(p, 'stoneLight', .47, 2.3, 5, x=-1.85, z=-1.85)
    # передняя — низкая: её шатёр не доходит до кристаллов
    X = Z = 1.74
    p.cyl('stone', .76, 1.35, X, .1, Z, r2=.6, seg=14, b=0); p.cyl('stoneDark', .8, .1, X - .04, .13, Z - .04, seg=14, b=0); p.lathe('stoneLight', [(.6, 1.5), (.7, 1.62), (.7, 1.74)], X, 0, Z, 14)
    spire(p, .77, 1.74, 1.05, X, Z, 12)
    # ворота на левой стороне: выступ, арка, решётка, ступени, полотнища
    p.box('stone', 1.24, 1.85, .3, -.12, .2, 2.2, r=0); p.box('stoneLight', 1.36, .12, .42, -.12, 1.98, 2.18, r=0)
    merlons(p, 'stoneLight', (-.8, 2.3), (.56, 2.3), 2.1, 3, .26, .14, .18)
    p.prism('stoneLight', arch(.94, 1.32), .08, -.12, .28, 2.36, axis='z', b=0); p.prism('woodDark', arch(.68, 1.17), .1, -.12, .28, 2.375, axis='z', b=0)
    for x in (-.17, 0, .17): p.box('wood', .07, .98 if x else 1.1, .06, x - .12, .28, 2.42, r=0)
    for y in (.5, .84): p.box('wood', .64, .07, .06, -.12, y, 2.43, r=0)
    p.box('stoneLight', 1.1, .1, .22, -.12, .13, 2.39, r=0)
    for x in (-1.12, .92):
        p.box('woodDark', .4, .07, .1, x, 1.5, 2.17, r=0)
        p.prism('cloth', [(-.16, 1.5), (.16, 1.5), (.16, .72), (0, .58), (-.16, .72)], .05, x, 0, 2.17, axis='z', b=0)
    # лесенка на стену с правой стороны
    n = 9
    for i in range(n):
        h = (T - .32) * (i + 1) / n; z = 1.0 - i * .235
        p.box('stone', .36, h, .24, 2.27, .27, z, r=0); p.box('stoneLight', .4, .2, .25, 2.28, .27 + h - .16, z, r=0)
    # тёплые окна
    for x, y, z, ry, h in ((-.3, 2.1, .955, 0, .4), (.3, 2.45, .95, 0, .3), (.955, 2.2, -.05, 90, .42), (-1.82, 1.98, 2.33, 0, .34), (-1.42, 1.0, 2.22, 45, .3),
            (2.22, .95, 2.22, 45, .36)):
        p.box('window', .17, h, .08, x, y, z, r=0, ry=ry)
        s, c = math.sin(ry * D2R), math.cos(ry * D2R); p.box('stoneDark', .27, .07, .14, x + s * .02, y - .07, z + c * .02, r=0, ry=ry)
    # источник: большой кристалл и четыре осколка вокруг
    s = p.node('source', 0, 3.3, 0); shard(s, 'mana', (0, 3.34, 0), (0, 4.65, 0), .5, .4, 6)
    for i in range(4):
        a = i * PI / 2 + .4; x, z = math.cos(a) * .62, math.sin(a) * .62; shard(s, 'mana', (x, 3.42 + i % 2 * .12, z), (x * .96, 3.86 + i % 2 * .18, z * .96), .12, .4, 4)

@model('keep', .36, .75, .31)
def crystal(p):
    # подставка — тумба замка; здесь только сам кристалл, один вызов отрисовки
    g = p.node('gem', 0, .02, 0); shard(g, 'mana', (0, .03, 0), (0, .75, 0), .18, .36, 6)
