# e_digger.py — землекоп: слепой крот-шахтёр, приземистый, две лапы-кирки больше него самого, каска с огоньком. Правила — в sprites.py.
@enemy('digger')
def digger(p, anim, t):
    walk = anim == 'walk'; f = t if anim == 'die' else 0; g = min(1, f * 1.2); g = g * g * (3 - 2 * g)
    w = 2 * PI * t if walk else 0; hop = .04 * abs(math.cos(w)) if walk else 0
    # кисть (в сторону, вверх, вперёд), наклон когтей (90 — вниз, 0 — вперёд, -90 — вверх), наклон корпуса
    X, Y, Z, tip, lean = pose(t, {0: (.46, .38, .14, 66, 0), .25: (.44, 1.08, -.06, -80, -16), .375: (.25, .4, .28, 62, 20), .5: (.25, .36, .28, 70, 22), .75: (.36, .38, .22, 66, 10), 1: (.46, .38, .14, 66, 0)}) if anim == 'hit' else (.46, .38, .08, 68, 4 * walk)
    for q in (-1, 1):
        z, y = gait(t + (0 if q > 0 else .5), .2, .1) if walk else (0, 0)
        limb(p, 'furDark', (q * .2, .3 - .15 * g, -.06), (q * .22, .1 + y, z - .04), .12, .1); p.box('grub', .2, .09, .3, q * .23, y, z + .03, r=0)
    with p.at(0, hop - .22 * g, -.14, rx=lean, rz=3 * math.sin(w)):
        p.hull('fur', [(.14, 0, -.04, .5, .44), (.3, 0, -.04, .74, .62), (.52, 0, 0, .78, .62), (.74, 0, .06, .6, .5), (.84, 0, .08, .4, .36)], axis='y', n=8)
        p.ball('hide', .27, 0, .42, .13, sy=1.1, seg=8, n=5)
        with p.at(0, .76, .2, rx=20 * g - lean * .5):
            p.ball('fur', .22, 0, 0, 0, seg=8, n=5)
            p.cyl('grub', .13, .24, 0, -.05, .12, r2=.06, seg=6, axis='z', b=0); p.ball('crimson', .07, 0, -.04, .37, seg=6, n=4)
            with p.at(.3 * g, .02 - .3 * g, .25 * g, rz=-50 * g):
                p.cyl('gold', .29, .06, 0, .06, 0, seg=10, b=0); p.ball('gold', .23, 0, .1, 0, sy=.9, seg=8, n=5, a0=0)
                p.cyl('steelDark', .1, .07, 0, .2, .17, seg=6, axis='z', b=0); p.cyl('window', .085, .05, 0, .2, .23, seg=6, axis='z', b=0)
    for q in (-1, 1):
        dz, dy = gait(t + (.5 if q > 0 else 0), .2, .16) if walk else (0, 0)
        x, y, z, a = q * (X + .05 * g), Y + dy + hop - .19 * g, Z + dz - .16 * g, tip - 60 * g - dy * 90
        limb(p, 'fur', (q * .3, .68 + hop - .3 * g, -.08), (x, y, z), .14, .12)
        with p.at(x, y, z, rx=a, ry=q * (8 + 8 * g)):  # +Z — вдоль когтей
            p.ball('grub', .19, 0, 0, .04, sy=.75, seg=8, n=4)
            for e in (-1, 0, 1): limb(p, 'steel', (e * .12, 0, .08), (e * .19, -.03, .44 + .05 * (e == 0)), .08, .014)
