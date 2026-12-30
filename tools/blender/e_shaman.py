# e_shaman.py — шаман: узкий плащ до земли, рогатая костяная маска, посох с кольцом. Внутри никого: гибнет — плащ оседает под маской. Правила — в sprites.py.
@enemy('shaman')
def shaman(p, anim, t):
    p.tall = 1.45
    with p.at(k=.96): shaman_body(p, anim, t)

def shaman_body(p, anim, t):
    walk = anim == 'walk'; f = t if anim == 'die' else 0; g = min(1, f * 1.15); g = g * g * (3 - 2 * g)
    w = 2 * PI * t if walk else 0; hop = .035 * math.cos(2 * w) if walk else 0
    lift, out, lean, big = pose(t, {0: (0, 0, 0, 1), .25: (-.14, -.02, 14, .85), .375: (.24, .06, -10, 1.2), .5: (.25, .08, -12, 1.25), .75: (.12, .05, -4, 1.1), 1: (0, 0, 0, 1)}) if anim == 'hit' else (0, 0, 5 * walk, 1)
    h = 1 - .84 * g; e = 1 + .7 * g
    with p.at(0, 0, 0, rx=lean * .4):
        # плащ: подол метёт
        S = [(0, .31 * e, .3), (.12, .27 * e, .27), (.5, .2, .2), (.78, .22, .18), (.95, .16, .14), (1.02, .06, .06)]
        p.hull('robe', [(y * h + (hop if y else 0), .03 * math.sin(w) * (y < .3), -.05 * (y < .3) * walk + .02 * math.cos(w) * (y < .3), a * 2, b * 2) for y, a, b in S], axis='y', n=9)
        if g < .5: p.box('gold', .1, .5 * h, .05, 0, .2, .235, r=0, top=(1, 1, -.05))
        with p.at(0, hop + .95 * h + .02, .1 + .12 * g, rx=lean * .6 - 50 * g, rz=14 * g):
            p.ball('robe', .2, 0, .08, -.08, sy=1.1, seg=8, n=5)
            p.prism('bone', [(-.18, .24), (.18, .24), (.2, .08), (.07, -.2), (-.07, -.2), (-.2, .08)], .1, 0, .04, .12, axis='z', b=0)
            for q in (-1, 1):
                p.box('soot' if g > .6 else 'eye', .09, .07, .05, q * .09, .08, .18, r=0)
                p.tube('bone', [(q * .14, .24, .06), (q * .32, .3, .02), (q * .4, .44, 0), (q * .34, .6, 0)], [.065, .06, .045, .012], 5)
    # посох: стоит в правой руке, при ударе взлетает; гибнет — падает набок
    swing = 5 * math.sin(w)
    with p.at(-.42 + max(0, lift) * .5 + pose(f, {0: 0, .4: .65, .6: 1.0, 1: 1.17}), lift + .16 * g, .08 + .06 * g, rx=swing * (1 - g), rz=84 * g + 4):
        limb(p, 'wood', (0, 0, 0), (0, 1.04, 0), .05); T = p.stack[-1] @ Vector((0, 1.27, 0))
        p.cyl('bone', .05, .08, 0, .99, 0, r2=.09, seg=6, b=0)
    p.bill = ('ward', tuple(T)); a = np.arange(12) * 2 * PI / 12; r = .19 * big
    with p.at(*T, rx=-30): p.tube('ward', np.stack([r * np.cos(a), r * np.sin(a), 0 * a], 1), .055, 5, wrap=True); p.ball('ward', .06, seg=6, n=4)
    if g < .7:
        limb(p, 'robe', (-.18, .86 * h + hop, .02), (-.38 + max(0, lift) * .5, .8 * h + lift, .2), .09, .07); p.ball('skinDark', .075, -.4 + max(0, lift) * .5, .8 * h + lift, .2, seg=6, n=4)
        limb(p, 'robe', (.18, .86 * h + hop, .02), (.3 + out * 2, .66 * h + lift * 2.4, .16), .09, .075); p.ball('skinDark', .07, .32 + out * 2, .66 * h + lift * 2.4, .18, seg=6, n=4)
