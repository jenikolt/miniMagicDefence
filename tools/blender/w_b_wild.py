# w_b_wild.py — набор land, вторая итерация: камни утёса, камыш, кочки, камни брода, сухая трава. Владелец — архитектор.
def flint(p, x, z, r, h, lx=0, lz=0, seg=5, seed=1, y0=-.12):
    """Острый каменный клык: гранёный столб со скошенным остриём, наклон (lx, lz) — сдвиг вершины. Своя нормаль у каждой грани."""
    R = random.Random(seed); a0 = R.uniform(0, 6); A = [a0 - i * 2 * PI / seg for i in range(seg)]; K = [R.uniform(.8, 1.15) for _ in A]
    ring = lambda k, t, tilt=0: [np.array((x + lx * t + r * k * q * math.cos(a), y0 + (h - y0) * t + tilt * math.cos(a - a0 - 1), z + lz * t + r * k * q * math.sin(a))) for a, q in zip(A, K)]
    V, N, F = [], [], []
    def face(*q):
        n = np.cross(q[1] - q[0], q[2] - q[0]); F.append([len(V) + i for i in range(len(q))]); V.extend(q); N.extend([unit(n)] * len(q))
    B, M = ring(1, 0), ring(.74, .5, h * .12); top = np.array((x + lx + r * .15 * math.cos(a0), h, z + lz + r * .15 * math.sin(a0)))
    for i in range(seg):
        j = (i + 1) % seg; face(B[i], B[j], M[j], M[i]); face(M[i], M[j], top)
    return p.add(V, F, 'rock', N=N)

@model('land')
def crag_a(p):  # край вершины утёса: высокий клык, верх 1.1 — ровно CRAG_TOP над высотой 2.8
    flint(p, -.04, -.04, .42, 1.1, .16, -.04, 5, 3); flint(p, .3, .22, .22, .5, .1, .06, 4, 8); flint(p, -.32, .26, .18, .34, -.05, .08, 4, 5)
@model('land')
def crag_b(p):  # два клыка вразвал
    flint(p, -.18, .02, .34, .85, -.2, .04, 5, 12); flint(p, .24, -.06, .27, .5, .16, -.05, 4, 15)
@model('land')
def crag_c(p):  # широкая глыба со сколотым верхом
    flint(p, 0, 0, .52, .5, .2, -.08, 6, 21); flint(p, -.3, .24, .2, .26, -.06, .05, 4, 23)
@model('land')
def crag_d(p):  # плита, прислонённая к стене утёса: ставится на уступ, ломает лесенку ступеней
    flint(p, 0, 0, .45, 1.15, -.16, -.16, 5, 41); flint(p, .26, .1, .26, .62, -.08, -.1, 4, 44)
@model('land')
def crag_low(p):  # осыпь на уступах
    flint(p, -.12, -.04, .28, .38, .05, .03, 5, 31); flint(p, .24, .14, .18, .24, .04, 0, 4, 33); flint(p, .02, .32, .13, .15, 0, 0, 4, 35)
@model('land')
def reed(p):  # камыш: пучок стеблей с тёмными початками
    R = random.Random(9)
    for i in range(7):
        a = i * 2.4; r = .05 + .035 * i; x, z = math.cos(a) * r, math.sin(a) * r; h = R.uniform(.42, .68); lx, lz = R.uniform(-.08, .08), R.uniform(-.08, .08); c, s = .055 * math.sqrt(.5), -.055 * math.sqrt(.5)
        p.add([(x - c, 0, z - s), (x + c, 0, z + s), (x + lx, h, z + lz)], [[0, 1, 2]], 'leaf', N=[(.4, .8, .4)] * 3)
        if i % 2 == 0: p.rod('bark', (x + lx * .8, h * .8, z + lz * .8), (x + lx, h + .12, z + lz), .036, .028, seg=4)
@model('land')
def low_mound(p):  # кочка болота
    p.rock('leaf', .5, .17, .42, seed=6, sub=1, rough=.25, sink=.02); p.rock('leaf', .24, .11, .24, .28, 0, .2, seed=2, sub=1, rough=.25, sink=.02)
@model('land')
def ford(p):  # плоские камни брода: по ним идут, поэтому не выше 0.06
    for x, z, w, d, a in ((-.24, -.2, .36, .28, 20), (.2, -.1, .3, .34, -15), (-.08, .26, .34, .26, 40), (.33, .32, .2, .2, 10)): p.box('rock', w, .1, d, x, -.05, z, ry=a, r=0)
@model('land')
def low_hay(p):  # сухая трава при засухе
    for i in range(6):
        a = i * 1.1; c, s = math.cos(a), math.sin(a); h = .16 + .04 * (i % 3); x, z = c * .11, s * .11
        p.add([(x - s * .04, 0, z + c * .04), (x + s * .04, 0, z - c * .04), (x + c * .1, h, z + s * .1)], [[0, 1, 2], [2, 1, 0]], 'wood')
