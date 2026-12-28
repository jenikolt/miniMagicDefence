# e_armor.py — панцирник: ходячая коробка лат, башенный щит, молот. Внутри никого: гибнет — рассыпается грудой железа. Правила — в sprites.py.
@enemy('armor')
def armor(p, anim, t):
    walk = anim == 'walk'; f = t if anim == 'die' else 0; g = f * f
    sway = math.sin(t * 2 * PI) if walk else 0; hop = .04 * abs(math.cos(t * 2 * PI)) if walk else 0
    # молот: рука, набалдашник, наклон корпуса
    hand, head, lean = pose(t, {0: ((-.5, .82, .3), (-.52, 1.3, -.2), 0), .25: ((-.42, 1.2, .14), (-.36, 1.42, -.12), -6), .5: ((-.4, .66, .56), (-.28, .2, .76), 18),
        .75: ((-.42, .74, .54), (-.3, .28, .76), 13), 1: ((-.48, .8, .42), (-.52, 1.22, .3), 3)}) if anim == 'hit' else ((-.5, .82, .3), (-.52, 1.3, -.2), 3 * walk)
    for q in (-1, 1):  # ноги-тумбы
        z, y = gait(t + (0 if q > 0 else .5), .2, .12) if walk else (q * .06 + (.1 if q > 0 else -.12) * (pose(t, {0: 0, .25: 1, .8: 1, 1: 0}) if anim == 'hit' else 0) - .2 * g, .22 * g)
        with p.at(q * .21 * (1 + f), y, z, rx=70 * g, ry=q * 40 * g):
            p.box('steelDark', .26, .42 * (1 - .3 * g), .28, 0, .08, 0, r=0, top=(.85, .85)); p.box('steel', .3, .13, .4, 0, 0, .05, r=0)
    with p.at(0, hop - .46 * g, 0, rx=lean - 10 * g, rz=sway * 4 + 7 * g):
        p.box('steelDark', .62, .18, .46, 0, .46, 0, r=0)
        p.box('steelDark', .72, .56, .48, 0, .6, 0, r=0, top=(1.14, 1.04))
        for q in (-1, 1): p.box('steel', .74, .27, .11, 0, .84, q * .22, r=.03, top=(1.1, 1)); p.box('steel', .58, .12, .11, 0, .71, q * .2, r=0)
        p.box('gold', .7, .09, .53, 0, .62, 0, r=0)
        for q in (-1, 1):  # наплечники
            p.ball('steel', .26, q * (.47 + .1 * g), 1.02 - .1 * g, 0, sy=.85, seg=8, n=4, a0=-20, rz=-q * 18); p.cyl('steelDark', .1, .2, q * .52, .86, 0, seg=6)
    with p.at(-.8 * g, hop + .06 * g + .2 * math.sin(f * PI), lean * .012 + .3 * g, rx=lean * .5, rz=-80 * g):  # шлем-ведро
        p.cyl('steelDark', .21, .3, 0, 1.14, .04, r2=.18, seg=8, b=0); p.cyl('steel', .19, .08, 0, 1.44, .04, r2=.08, seg=8, b=0)
        if f < .6: p.box('eye', .24, .06, .06, 0, 1.27, .22, r=0)
        p.box('crimson', .07, .14, .4, 0, 1.42, -.02, r=0)
    if anim == 'die': hand, head = (lerp(-.5, -.42, g), lerp(.82, .1, g), lerp(.3, .25, g)), (lerp(-.52, -.45, g), lerp(1.3, .16, g), lerp(-.2, -.35, g))
    h, k = np.array(hand) + (0, hop, 0), np.array(head) + (0, hop, 0); u = unit(k - h); side = unit(np.cross(u, (1, 0, 0)))
    if f < .3: limb(p, 'steelDark', (-.5, 1.0 + hop, lean * .01), h, .1, .08)
    limb(p, 'woodDark', h - u * .2, k, .045)
    p.rod('steelDark', k - side * .2, k + side * .2, .17, seg=4, bev=.02)
    # башенный щит закрывает левую половину
    s = pose(t, {0: 0, .25: .06, .5: -.12, .75: -.1, 1: 0}) if anim == 'hit' else 0
    with p.at(.36 + s * -.6, .16 + hop * .5 - .02 * g, .42 + s - .1 * g, rx=-4 - 30 * g, ry=14 + s * 60):
        P = [(-.27, 0), (.27, 0), (.27, .88), (0, 1.0), (-.27, .88)]
        p.prism('steel', P, .07, axis='z', b=0)
        p.prism('crimson', [(-.19, .08), (.19, .08), (.19, .83), (0, .91), (-.19, .83)], .05, z=.035, axis='z', b=0)
        p.cyl('gold', .13, .07, 0, .5, .05, r2=.07, seg=8, axis='z', b=0); p.box('steel', .4, .07, .06, 0, .2, .045, r=0)
