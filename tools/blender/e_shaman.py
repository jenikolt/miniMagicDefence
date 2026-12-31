# e_shaman.py — шаман: плащ складками до земли, меховая накидка, рогатая костяная маска, посох с кольцом. Внутри никого: гибнет — плащ оседает под маской. Правила — в sprites.py.
def robe(p, S, n, mats, trim=None):
    """Плащ складками: сечения (y, полуширина, полуглубина, глубина складки, dx, dz); грани по кругу красятся mats, нижний ряд — trim."""
    R = []
    for y, a, b, k, dx, dz in S:
        R.append([(dx + a * (1 - k * (i % 2)) * math.cos(-t), y, dz + b * (1 - k * (i % 2)) * math.sin(-t)) for i, t in enumerate(np.arange(n) * 2 * PI / n)])
    M = [trim if trim and j == 0 else mats[i % len(mats)] for j in range(len(R) - 1) for i in range(n)] + [mats[-1]] * 2
    return p.loft(M, R)

@enemy('shaman')
def shaman(p, anim, t):
    p.tall = 1.45; p.crease = .1
    with p.at(k=.96): shaman_body(p, anim, t)

def shaman_body(p, anim, t):
    walk = anim == 'walk'; f = t if anim == 'die' else 0; g = min(1, f * 1.15); g = g * g * (3 - 2 * g)
    w = 2 * PI * t if walk else 0; hop = .035 * math.cos(2 * w) if walk else 0
    lift, out, lean, big = pose(t, {0: (0, 0, 0, 1), .25: (-.14, -.02, 14, .85), .375: (.22, .06, -10, 1.15), .5: (.23, .08, -12, 1.18), .75: (.12, .05, -4, 1.1), 1: (0, 0, 0, 1)}) if anim == 'hit' else (0, 0, 5 * walk, 1)
    h = 1 - .84 * g; e = 1 + .7 * g
    with p.at(0, 0, 0, rx=lean * .4):
        # плащ: подол метёт, складки к плечам сходят на нет
        def sec(y, a, b, k): low = y < .3; return (y * h + (hop if y else 0), a, b, k, .03 * math.sin(w) * low, -.05 * low * walk + .02 * math.cos(w) * low)
        robe(p, [sec(*q) for q in ((0, .34 * e, .33, .24), (.09, .32 * e, .31, .24), (.5, .225, .215, .2), (.8, .2, .17, .08), (1.0, .08, .08, 0))], 16, ('robe', 'robeDark'), 'gold')
        if g < .55:
            p.cyl('hideDark', .235, .08, 0, .46 * h, 0, r2=.225, seg=8, b=0)
            p.prism('gold', [(-.07, .52 * h), (.07, .52 * h), (.07, .3 * h), (0, .2 * h), (-.07, .3 * h)], .05, z=.25, axis='z', b=0)
            for q in (-1, 1): p.prism('bone', [(q * .11 - .035, .47 * h), (q * .11 + .035, .47 * h), (q * .11, .3 * h)], .05, z=.235, axis='z', b=0)
        # накидка: мех зубцами, спереди ниже
        n = 12; a = -np.arange(n) * 2 * PI / n; y0 = hop + .98 * h + .02
        R = [[(q * (1 + .25 * g) * math.cos(b), y0 - d * h - .13 * (i % 2) * z * h, q * .86 * math.sin(b)) for i, b in enumerate(a)] for q, d, z in ((.33, .34, 1), (.31, .2, 0), (.12, .0, 0))]
        p.loft([('furDark', 'fur')[(i // 2) % 2] for _ in range(2) for i in range(n)] + ['furDark'] * 2, R)
        if g < .5: p.prism('hide', [(-.09, .8), (.09, .8), (.06, .6), (0, .52), (-.06, .6)], .06, z=-.27, y=hop, axis='z', b=0)
        with p.at(0, hop + .95 * h + .02, .1 + .12 * g, rx=lean * .6 - 50 * g, rz=14 * g):
            p.ball('robeDark', .2, 0, .08, -.08, sy=1.1, seg=8, n=5); p.prism('robe', [(-.14, .2), (.08, .33), (.12, .22), (-.02, -.02), (-.26, .1)], .1, axis='x', b=0)  # капюшон с гребнем
            p.prism('bone', [(-.18, .24), (.18, .24), (.2, .08), (.07, -.2), (-.07, -.2), (-.2, .08)], .1, 0, .04, .12, axis='z', b=0)
            p.prism('crimson', [(-.035, .25), (.035, .25), (.035, .1), (0, .02), (-.035, .1)], .04, 0, .04, .18, axis='z', b=0)
            for q in (-1, 1):
                p.box('soot', .12, .11, .04, q * .1, .05, .165, r=0)
                if g <= .6: p.box('eye', .08, .07, .05, q * .1, .07, .18, r=0)
                p.box('soot', .04, .1, .04, q * .035, -.15, .17, r=0)
                p.tube('bone', [(q * .14, .24, .06), (q * .32, .3, .02), (q * .4, .44, 0), (q * .34, .6, 0)], [.07, .065, .045, .012], 5); p.rod('gold', (q * .24, .275, .04), (q * .3, .295, .025), .08, seg=6, bev=.004)
    # посох: стоит в правой руке, при ударе взлетает; гибнет — падает набок
    swing = 5 * math.sin(w)
    with p.at(-.42 + max(0, lift) * .5 + pose(f, {0: 0, .4: .65, .6: 1.0, 1: 1.17}), lift + .16 * g, .08 + .06 * g, rx=swing * (1 - g), rz=84 * g + 4):
        limb(p, 'wood', (0, 0, 0), (0, 1.04, 0), .05); T = p.stack[-1] @ Vector((0, 1.27, 0))
        for y in (.3, .86): p.cyl('gold', .07, .05, 0, y, 0, seg=6, b=0)
        p.prism('crimson', [(0, .84), (-.02, .56), (.07, .5), (.13, .58), (.06, .84)], .04, 0, 0, -.05, axis='z', b=0)
        p.cyl('bone', .05, .09, 0, .98, 0, r2=.1, seg=6, b=0)
    # кольцо: тёмный литой обруч, по нему светящийся жёлоб, четыре костяных захвата, внутри камень
    p.bill = ('*', tuple(T)); a = np.arange(14) * 2 * PI / 14; r = .195 * big; C = lambda r, z: np.stack([r * np.cos(a), r * np.sin(a), 0 * a + z], 1)
    with p.at(*T, rx=-30):
        p.tube('wardDark*', C(r, 0), .07, 6, wrap=True); p.tube('ward*', C(r - .012, .05), .036, 4, wrap=True)
        for i in range(4):
            b = (45 + 90 * i) * D2R; c, s = math.cos(b), math.sin(b); p.rod('bone*', (c * (r - .05), s * (r - .05), .06), (c * (r + .105), s * (r + .105), .04), .055, .025, seg=4)
        p.ball('ward*', .07, seg=6, n=4)
    if g < .7:
        limb(p, 'robeDark', (-.18, .84 * h + hop, .02), (-.38 + max(0, lift) * .5, .8 * h + lift, .2), .09, .07); p.ball('skinDark', .075, -.4 + max(0, lift) * .5, .8 * h + lift, .2, seg=6, n=4)
        A, B = np.array((.18, .84 * h + hop, .02)), np.array((.3 + out * 2, .66 * h + lift * 2.4, .16))
        limb(p, 'robeDark', A, B, .09, .08); u = unit(B - A); p.rod('gold', B - u * .04, B + u * .02, .09, seg=6, bev=.004); p.ball('skinDark', .07, .32 + out * 2, .66 * h + lift * 2.4, .18, seg=6, n=4)
