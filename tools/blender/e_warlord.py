# e_warlord.py — Воевода: великан в красном плаще с мехом, рогатый шлем, у бедра рог в половину его роста, в правой руке секира. Правила — в sprites.py.
# Замах: рог идёт к губам (кадр 2), голова запрокинута (3–5), труба гремит в кадре 6, опускает в 7.
def cape(p, S, cols, hem='gold', inner='crimsonDark', arc=112, n=9):
    """Плащ полукругом сзади: сечения снизу вверх (y, полуширина, глубина, складка, dx, dz); cols — тона складок."""
    a = [(180 + lerp(-arc, arc, i / (n - 1))) * D2R for i in range(n)]; R = []
    for y, w, d, k, dx, dz in S:
        o = [(dx + math.sin(t) * w * (1 - k * (i % 2)), y, dz + math.cos(t) * d * (1 - k * (i % 2))) for i, t in enumerate(a)]
        i = [(dx + math.sin(t) * (w * (1 - k * (j % 2)) - .06), y, dz + math.cos(t) * (d * (1 - k * (j % 2)) - .06)) for j, t in enumerate(a)]
        R.append(o + i[::-1])
    M = [(hem if j == 0 else cols[c % len(cols)]) if c < n - 1 else inner for j in range(len(R) - 1) for c in range(2 * n)] + [inner] * 2
    p.loft(M, R)

def war_horn(p):
    """Рог: губы в начале координат, уходит вперёд (+Z) и загибается раструбом вверх."""
    P = spline([(0, 0, 0), (0, -.07, .2), (0, -.05, .42), (0, .1, .62), (0, .33, .72)], 3)
    p.tube('bone', P, [.045, .075, .105, .145, .2], 8)
    for i, r in ((3, .1), (7, .135)): u = unit(P[i + 1] - P[i]); p.rod('gold', P[i] - u * .035, P[i] + u * .035, r, r + .012, seg=8, bev=.004)
    u = unit(P[-1] - P[-2]); E = P[-1]
    p.rod('gold', E - u * .05, E + u * .04, .215, .25, seg=8, bev=.004); p.rod('soot', E + u * .03, E + u * .055, .19, seg=8, bev=.004)

@enemy('warlord', 'bosses')
def warlord(p, anim, t):
    p.crease = .11; p.tall = 2.0
    with p.at(k=.92): warlord_body(p, anim, t)

def warlord_body(p, anim, t):
    walk = anim == 'walk'; f = t if anim == 'die' else 0; g = pose(f, {0: 0, .3: .06, 1: 1})  # g — падение на спину
    kneel = pose(f, {0: 0, .3: 1, 1: .2}); w = 2 * PI * t if walk else 0
    hop = .05 * abs(math.cos(w)) if walk else 0; sway = math.sin(w) if walk else 0
    lean, twist, axe, hx, hy, hz, dz = pose(t, {0: (0, 0, 0, -.66, .84, .28, 0), .25: (-12, 24, -100, -.44, 1.6, -.04, -.04), .375: (18, -16, 48, -.34, 1.02, .38, -.06), .5: (21, -20, 60, -.3, .92, .36, -.04),
        .75: (14, -12, 36, -.46, .84, .36, -.03), 1: (0, 0, 0, -.66, .84, .28, 0)}) if anim == 'hit' else (4 * walk, 0, 0, -.66, .84, .28 + .08 * sway, 0)
    call, back = pose(t, {0: (0, 0), .28: (1, 0), .57: (1, 18), .72: (1, 21), .86: (1.0, 30), 1: (.8, 12)}) if anim == 'cast' else (0, 0)
    with p.at(0, .52 * g - .28 * kneel, .86 * g + dz, rx=-86 * g):
        for q in (-1, 1):  # ноги: широкие штаны, сапоги с железным носком
            z, y = gait(t + (0 if q > 0 else .5), .34, .16) if walk else (q * (.06 + .16 * (anim == 'hit') * (twist != 0)), 0)
            y += .3 * kneel; z += kneel * (.24 if q > 0 else -.1)
            top, foot = np.array((q * .2, .66 + hop, 0)), np.array((q * .25, .16 + y, z - .02)); knee = (top + foot) / 2 + (q * .04, .02, .1 + .16 * kneel)
            limb(p, 'hideDark', top, knee, .18, .15); limb(p, 'plateDark', knee, foot, .14, .12); p.ball('steelDark', .11, *(knee + (0, 0, .07)), seg=6, n=4)
            p.box('plateDark', .25, .15, .38, q * .25, y, z + .05, r=0); p.box('steel', .2, .1, .1, q * .25, y, z + .25, r=0)
        with p.at(0, hop, 0, rx=lean - back * .5, ry=twist, rz=2.5 * sway):
            # туша: брюхо, грудь в латах, пояс с пряжкой
            p.hull('plateDark', [(.56, 0, 0, .72, .56), (.78, 0, .03, .84, .68), (1.05, 0, .01, .9, .64), (1.34, 0, -.02, .8, .5), (1.48, 0, -.02, .42, .34)], axis='y', n=8)
            for q in (-1, 1):
                p.prism('plate', [(q * .04, 1.4), (q * .32, 1.36), (q * .36, 1.08), (q * .22, .94), (q * .04, 1.0)], .1, z=.31, axis='z', b=0)
                p.prism('steel', [(q * .04, 1.0), (q * .22, .94), (q * .36, 1.08), (q * .36, 1.01), (q * .22, .87), (q * .04, .93)], .11, z=.32, axis='z', b=0)
            p.hull('hide', [(.66, 0, .02, .86, .7), (.78, 0, .03, .9, .74)], axis='y', n=8); p.cyl('gold', .13, .07, 0, .72, .36, r2=.09, seg=8, axis='z', b=0)
            p.prism('crimson', [(-.17, .7), (.17, .7), (.2, .26), (.08, .32), (0, .2), (-.08, .32), (-.2, .26)], .06, z=.34 + .05 * abs(sway), axis='z', b=0)
            # плащ и меховой ворот
            s = .05 * math.sin(w * 2 - 1) - .06 * walk; b = .1 * sway
            e = 1 - .62 * g  # у лежащего плащ расстелен под ним
            cape(p, [(y, a, b * e, *q) for y, a, b, *q in ((.07, .68, .62, .2, b, s), (.16, .66, .6, .2, b, s), (.7, .56, .52, .14, b * .4, s * .3), (1.2, .54, .4, .1, 0, 0), (1.46, .36, .26, 0, 0, 0))], ('crimson', 'crimson', 'crimsonDark'))
            n = 14; a = -np.arange(n) * 2 * PI / n
            p.loft([('furLight', 'fur')[i % 2] for _ in range(2) for i in range(n)] + ['fur'] * 2,
                [[(q * math.cos(b), y - .1 * (i % 2) * z, q * .66 * math.sin(b)) for i, b in enumerate(a)] for q, y, z in ((.6, 1.27, 1), (.55, 1.42, 0), (.2, 1.58, 0))])
            p.cyl('gold', .085, .07, 0, 1.3, .36, seg=6, axis='z', b=0)
            with p.at(0, 1.56, .08, rx=-lean * .6 - back * .9 + 10 * kneel):  # голова
                p.ball('skin', .24, 0, .12, .04, sy=1.05, seg=8, n=6); p.box('skin', .3, .16, .16, 0, -.1, .15, r=.03); p.box('skinDark', .1, .1, .1, 0, .07, .28, r=0)
                p.prism('furDark', [(-.2, .02), (.2, .02), (.13, -.2), (0, -.3), (-.13, -.2)], .12, z=.2, axis='z', b=0)  # борода
                for q in (-1, 1): p.box('eye', .09, .07, .05, q * .11, .12, .25, r=0); limb(p, 'bone', (q * .1, -.05, .26), (q * .13, .09, .31), .038, .01)
                p.cyl('iron', .285, .1, 0, .18, .03, seg=10, b=0); p.ball('plate', .27, 0, .25, .03, sy=.95, seg=8, n=5, a0=0); p.cyl('gold', .295, .06, 0, .2, .03, seg=10, b=0)
                p.box('gold', .07, .2, .06, 0, .1, .31, r=0); p.prism('gold', [(.3, .26), (.26, .42), (0, .56), (-.24, .42), (-.27, .26), (0, .46)], .07, axis='x', b=0)
                for q in (-1, 1):  # рога шлема — вширь и вверх
                    H = spline([(q * .24, .28, .02), (q * .48, .28, .02), (q * .64, .46, .02), (q * .62, .72, .06)], 3); p.tube('bone', H, [.105, .1, .075, .015], 6)
                    p.rod('gold', (q * .26, .28, .02), (q * .34, .28, .02), .125, seg=6, bev=.004); p.rod('hide', H[5], H[6], .094, .088, seg=6, bev=.003)
            for q in (-1, 1):  # наплечники
                with p.at(q * .56, 1.36, 0, rz=-q * 24):
                    p.cyl('steelDark', .27, .08, 0, -.07, 0, seg=8, b=0); p.ball('plate', .25, 0, .0, 0, sy=.85, seg=8, n=4, a0=0)
                    p.cyl('bone', .07, .22, 0, .16, 0, r2=.008, seg=5, b=0)
            # левая рука держит рог: у бедра или у губ
            k = min(1, call); m = lambda a, b: tuple(lerp(a, b, k))
            with p.at(*m(np.array((.5, .82, .34)), np.array((0, 1.56 + .003 * back, .43 - .008 * back))), rx=lerp(8, 10 - back * .8, k), ry=lerp(134 + 30 * g, 30, k), k=lerp(1.0, .98, k)):
                war_horn(p); grip = p.stack[-1] @ Vector((0, -.05, .3))
            inv = p.stack[-1].inverted(); G = np.array(inv @ grip); A = np.array((.56, 1.26, .02)); H = lerp(np.array((.7, .84, .26)), G, k); E = (A + H) / 2 + (.16, -.12, -.02)
            limb(p, 'skin', A, E, .14, .115); limb(p, 'skin', E, H, .115, .095); u = unit(H - E); p.rod('hide', H - u * .24, H - u * .06, .13, .12, seg=6, bev=.004); p.ball('skinDark', .115, *H, seg=6, n=4)
            if k < 1: limb(p, 'hideDark', (.34, .76, .22), (.5, .82, .34), .04)
            # правая рука и секира
            A, H = np.array((-.56, 1.26, .02)), np.array((hx, hy, hz)); E = (A + H) / 2 + (-.14, -.06, -.08)
            limb(p, 'skin', A, E, .14, .115); limb(p, 'skin', E, H, .115, .095); u = unit(H - E); p.rod('hide', H - u * .24, H - u * .06, .13, .12, seg=6, bev=.004); p.ball('skinDark', .115, *H, seg=6, n=4)
            with p.at(*H, rx=axe + 24, rz=6):  # +Y — вдоль древка к лезвию, лезвие вперёд
                limb(p, 'wood', (0, -.42, 0), (0, .62, 0), .05); p.cyl('gold', .07, .07, 0, -.45, 0, seg=6, b=0); p.cyl('steelDark', .085, .26, 0, .38, 0, seg=6, b=0)
                p.prism('steelDark', [(.06, .6), (.24, .72), (.3, .5), (.24, .28), (.06, .42)], .09, axis='x', b=0); p.prism('steel', [(.22, .76), (.36, .66), (.4, .5), (.36, .34), (.22, .24), (.29, .5)], .07, axis='x', b=0)
                p.prism('steel', [(-.06, .56), (-.26, .52), (-.06, .44)], .07, axis='x', b=0)
