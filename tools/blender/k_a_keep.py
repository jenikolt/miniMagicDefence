# k_a_keep.py — замок, кристалл и башни. Черновик пробы — владелец модельер.
def crenel(p, mat, w, d, y, n, x=0, z=0):
    for i in range(n):
        t = (i + .5) / n - .5
        for q in (-1, 1):
            p.box(mat, w / n * .55, .16, .14, x + t * w, y, z + q * (d / 2 - .07), r=0)
            p.box(mat, .14, .16, d / n * .55, x + q * (w / 2 - .07), y, z + t * d, r=0)

@model('keep')
def castle(p):
    p.box('stoneDark', 5, .25, 5, r=.05)
    p.box('stone', 4.2, 1.5, 4.2, y=.25, r=.03); crenel(p, 'stoneLight', 4.2, 4.2, 1.75, 9)
    for x in (-1, 1):
        for z in (-1, 1):
            p.cyl('stone', .62, 2.2, x * 1.95, .2, z * 1.95, r2=.55, seg=10); p.cyl('stoneLight', .68, .18, x * 1.95, 2.4, z * 1.95, seg=10)
            p.cyl('roof', .74, 1.1, x * 1.95, 2.58, z * 1.95, r2=.02, seg=10)
    p.box('stoneLight', 1.9, 2.9, 1.9, y=.3, r=.04); crenel(p, 'stoneLight', 1.9, 1.9, 3.2, 5)
    for a in range(4):
        with p.at(ry=a * 90):
            p.box('window', .2, .42, .05, 0, 2.2, .95, r=0); p.box('woodDark', .7, .95, .08, 0, .25, 2.11, r=.02)
    s = p.node('source', 0, 3.3, 0); s.cyl('mana', .34, .55, 0, 3.35, 0, r2=.42, seg=6, b=0); s.cyl('mana', .42, .75, 0, 3.9, 0, r2=.01, seg=6, b=0)

@model('keep')
def crystal(p):
    p.cyl('gold', .16, .1, seg=6); g = p.node('gem', 0, .12, 0); g.cyl('mana', .05, .18, 0, .14, 0, r2=.17, seg=6, b=0); g.cyl('mana', .17, .38, 0, .32, 0, r2=.01, seg=6, b=0)

def base(p, h, r=.4):
    p.cyl('stoneDark', r + .06, .14, seg=8); p.cyl('stone', r, h, 0, .14, 0, r2=r * .78, seg=8); p.cyl('stoneLight', r * .95, .12, 0, h + .14, 0, seg=8)
@model('keep')
def tower_spark(p):
    base(p, 1.1); [p.rod('gold', (math.cos(a) * .3, 1.36, math.sin(a) * .3), (math.cos(a) * .2, 1.85, math.sin(a) * .2), .035, .015) for a in (0, 1.57, 3.14, 4.71)]
    p.node('gem', 0, 1.8, 0).ball('spark', .2, 0, 1.8, 0, seg=8, n=6)
@model('keep')
def tower_flame(p):
    base(p, .95, .43); p.cyl('iron', .2, .28, 0, 1.2, 0, r2=.42, seg=8); g = p.node('gem', 0, 1.45, 0); g.cyl('flame', .3, .55, 0, 1.42, 0, r2=.02, seg=6, b=0)
@model('keep')
def tower_frost(p):
    base(p, 1.05, .38); g = p.node('gem', 0, 1.3, 0)
    for a, h, k in ((0, .7, 0), (1, .45, .18), (3, .5, .18), (5, .4, .18)): g.cyl('frost', .13, h, math.cos(a) * k, 1.28, math.sin(a) * k, r2=.01, seg=5, b=0)
