# e_infantry.py — гоблин-пехотинец: круглый щит, копьё, большие уши. Правила — в sprites.py.
@enemy('infantry')
def infantry(p, anim, t):
    walk = anim == 'walk'
    hop = .05 * abs(math.cos(t * 2 * PI)) if walk else 0
    jab = pose(t, {0: 0, .25: -.22, .5: .17, .75: .16, 1: 0}) if anim == 'hit' else 0
    f = t if anim == 'die' else 0
    # падает на спину и съезжает вперёд, чтобы лежать серединой в кадре
    with p.at(0, .07 * f + .3 * math.sin(f * PI), .48 * f, rx=-86 * min(1, f * 1.2)):
        for q in (-1, 1):
            z, y = gait(t + (0 if q > 0 else .5), .29, .15) if walk else ((q * .1 + max(jab, 0) * q * .5), .22 * f * (q > 0))
            limb(p, 'hideDark', (q * .13, .44, 0), (q * .14, .24 + y * .6, z * .5 + .06), .09, .075)
            limb(p, 'hideDark', (q * .14, .24 + y * .6, z * .5 + .06), (q * .14, .06 + y, z), .075, .06)
            p.box('hideDark', .14, .09, .23, q * .14, y, z + .05, r=0)
        with p.at(0, hop, jab * .3, rx=(6 if walk else 0) + jab * 28, ry=-jab * 30):
            p.ball('hide', .24, 0, .62, 0, sy=1.15, sz=.85, seg=8, n=5)
            p.box('rust', .42, .1, .36, 0, .4, 0)
            p.ball('skin', .23, 0, 1.03, .05, sx=1.05, seg=8, n=6)
            p.cyl('steelDark', .24, .13, 0, 1.12, .03, r2=.1, seg=8)
            for q in (-1, 1):
                p.prism('skinDark', [(0, 0), (q * .3, .12), (q * .04, .14)], .04, q * .2, 1.0, .02, axis='z', b=0)
                p.box('eye', .07, .06, .04, q * .09, 1.02, .25, r=0)
            limb(p, 'skin', (.24, .76, 0), (.32, .56, .16 + jab), .065)
            with p.at(.33 + .12 * f, .58 - .1 * f, .04 + jab - .1 * f, rx=-6 + 88 * f, rz=-25 * f):  # копьё; у лежащего — вдоль тела
                limb(p, 'woodDark', (0, 0, -.46), (0, 0, .46), .032); p.cyl('steel', .075, .24, 0, 0, .44, r2=.005, seg=4, axis='z')
            limb(p, 'skin', (-.24, .76, 0), (-.3 - .2 * f, .6, .2), .06)
            with p.at(-.28 - .22 * f, .6, .25 * (1 - f) + .02, ry=-20 + 10 * jab):
                p.cyl('crimson', .26, .05, seg=10, axis='z'); p.cyl('bone', .09, .06, 0, 0, .04, r2=.05, seg=6, axis='z', b=0)
