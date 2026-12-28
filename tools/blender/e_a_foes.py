# e_a_foes.py — враги для съёмки в спрайты. Правила — в sprites.py.
def limb(p, mat, a, b, r, r2=None): p.rod(mat, a, b, r, r2, seg=6)

@enemy('infantry')
def infantry(p, anim, t):
    """Гоблин-пехотинец: круглый щит, копьё, большие уши."""
    s = math.sin(t * 2 * PI) if anim == 'walk' else 0
    hop = abs(s) * .05
    jab = {0: 0, .25: -.16, .5: .38, .75: .2, 1: 0}[t] if anim == 'hit' else 0
    fall = t if anim == 'die' else 0
    with p.at(0, .05 * fall, -.3 * fall, rx=-88 * min(1, fall * 1.15)):
        for q in (-1, 1):
            limb(p, 'hideDark', (q * .13, .42, 0), (q * .14, .05, q * s * .24), .085, .06)
            p.box('hideDark', .13, .09, .22, q * .14, 0, q * s * .24 + .04)
        with p.at(0, hop, jab * .3, rx=8 + jab * 20):
            p.ball('hide', .24, 0, .62, 0, sy=1.15, sz=.85, seg=8, n=5)
            p.box('rust', .42, .1, .36, 0, .4, 0)
            p.ball('skin', .23, 0, 1.03, .05, sx=1.05, seg=8, n=6)
            p.cyl('steelDark', .24, .13, 0, 1.12, .03, r2=.1, seg=8)
            for q in (-1, 1):
                p.prism('skinDark', [(0, 0), (.3, .12), (.04, .14)] if q > 0 else [(0, 0), (-.3, .12), (-.04, .14)], .04, q * .2, 1.0, .02, axis='z', b=0)
                p.box('eye', .06, .05, .04, q * .09, 1.03, .25, r=0)
            limb(p, 'skin', (.24, .76, 0), (.32, .55, .2 + jab), .06)
            limb(p, 'woodDark', (.33, .5, -.35 + jab), (.33, .62, .7 + jab), .028)
            p.cyl('steel', .06, .2, .33, .62, .7 + jab, r2=.005, seg=4, axis='z')
            limb(p, 'skin', (-.24, .76, 0), (-.3, .6, .2), .06)
            p.cyl('crimson', .25, .05, -.28, .6, .24, seg=10, axis='z'); p.ball('bone', .08, -.28, .6, .29, seg=6, n=4)
