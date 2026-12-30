# e_siege.py — осадный: катапульта на двух колёсах, сзади её толкает гоблин. Правила — в sprites.py.
# Пять спиц и радиус .358: за круг шага (0.9 клетки) колесо проходит ровно две спицы — катится без рывка.
def cart_wheel(p, a, M):
    with p.at(*M[:3], rx=M[3], rz=M[4]):
        with p.at(rx=a):
            p.lathe('wood', [(.26, -.06), (.358, -.06), (.358, .06), (.26, .06), (.26, -.06)], seg=15, axis='x', cap=False)
            for i in range(5):
                c, s = math.cos(i * 2 * PI / 5), math.sin(i * 2 * PI / 5); limb(p, 'bone', (0, 0, 0), (0, .29 * c, .29 * s), .03)
            p.cyl('iron', .06, .18, -.09, 0, 0, seg=6, axis='x', b=0)

@enemy('siege')
def siege(p, anim, t):
    p.tall = 1.3
    with p.at(0, 0, .12): siege_body(p, anim, t)

def siege_body(p, anim, t):
    walk = anim == 'walk'; f = t if anim == 'die' else 0; g = min(1, f * 1.15); g = g * g
    w = 2 * PI * t if walk else 0
    # плечо: 0 — торчком, минус — ложкой назад; отдача телеги; гоблин: наклон и руки
    arm, kick, push = pose(t, {0: (-42, 0, 0), .25: (-84, -.03, -.05), .375: (20, .04, .05), .5: (32, .04, .08), .625: (6, 0, .05), .875: (-42, 0, 0), 1: (-42, 0, 0)}) if anim == 'hit' else (-42 + 2 * math.sin(2 * w), 0, 0)
    arm = lerp(arm, -88, g)
    for q in (-1, 1):  # колёса; гибнет — отваливаются и ложатся
        cart_wheel(p, 144 * t if walk else -kick * 160, (q * (.46 - .02 * g), .358 - .28 * g, .1 + kick, 0, -q * 84 * g))
    with p.at(0, .2 * math.sin(f * PI) * .3 - .3 * g, kick, rx=-5 * math.sin(f * PI), rz=5 * g):
        limb(p, 'woodDark', (-.48, .36, .1), (.48, .36, .1), .05)
        for q in (-1, 1):
            p.box('wood', .12, .13, 1.02, q * .24, .36, .06, r=0)
            limb(p, 'wood', (q * .24, .42, .38), (q * .22, .9, .1), .06); limb(p, 'wood', (q * .24, .42, -.16), (q * .22, .9, .1), .06)
        p.box('woodDark', .5, .1, .12, 0, .38, .5, r=0); p.box('woodDark', .5, .1, .12, 0, .38, -.34, r=0)
        limb(p, 'iron', (-.3, .87, .1), (.3, .87, .1), .07)
        with p.at(0, .84, .1, rx=arm):  # +Y — вдоль плеча к ложке
            limb(p, 'wood', (0, -.26, 0), (0, .6, 0), .08, .06); p.box('iron', .26, .2, .24, 0, -.4, 0, r=0)
            p.cyl('iron', .1, .1, 0, .62, -.04, r2=.2, seg=8, axis='z', b=0)
            if anim == 'walk' or anim == 'hit' and (t < .3 or t > .8) or anim == 'die' and f < .3: p.ball('stoneLight', .2, 0, .62, .14, seg=6, n=4)
    if f >= .3: p.ball('stoneLight', .18, .1, .16, -.5 - .1 * g, seg=6, n=4)
    with p.at(0, 0, -.6, k=.74):  # гоблин
        for q in (-1, 1):
            z, y = gait(t + (0 if q > 0 else .5), .27, .13) if walk else (q * .1, 0)
            limb(p, 'hideDark', (q * .12, .4 - .2 * g, .02), (q * .13, .07 + y, z), .09, .065); p.box('hideDark', .14, .09, .22, q * .13, y, z + .04, r=0)
        with p.at(0, -.26 * g, push, rx=30 + push * 60 + 16 * g):
            p.ball('rust', .23, 0, .58, 0, sy=1.2, sz=.85, seg=8, n=5); p.ball('skin', .22, 0, .98, .05, seg=8, n=6); p.box('crimson', .4, .08, .4, 0, 1.08, .03, r=0)
            for q in (-1, 1):
                p.prism('skinDark', [(0, 0), (q * .3, .12), (q * .04, .14)], .04, q * .19, .95, .02, axis='z', b=0); p.box('eye', .07, .06, .04, q * .09, .98, .25, r=0)
                limb(p, 'skin', (q * .22, .72, .02), (q * .26, .52, .34), .06)
