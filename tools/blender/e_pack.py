# e_pack.py — зверь из стаи: низкий, вытянутый, холка горбом, уши и хвост назад. Серая шкура, красная попона. Правила — в sprites.py.
@enemy('pack')
def pack(p, anim, t):
    p.crease = .12; p.tall = .79
    walk = anim == 'walk'; f = t if anim == 'die' else 0
    # галоп: тело качается, лапы собираются под брюхом и вытягиваются
    w = 2 * PI * t if walk else 0
    pitch = 9 * math.sin(w) if walk else 0; hop = .06 * (1 + math.cos(w * 1)) if walk else 0
    dz, dy, lean, jaw = pose(t, {0: (0, 0, 0, 4), .25: (-.2, -.1, -6, 14), .5: (.27, .12, -12, 38), .75: (.2, 0, 10, 0), 1: (0, 0, 0, 4)}) if anim == 'hit' else (0, 0, 0, 10)
    roll = min(1, f * 1.3) * 86
    with p.at(-.3 * f, .1 * f + .22 * math.sin(f * PI), 0, rz=-roll, ry=25 * f, k=.93):
        with p.at(0, hop + dy, dz, rx=pitch + lean):
            B = [(-.42, 0, .4, .12, .16), (-.3, 0, .41, .29, .27), (-.08, 0, .42, .28, .26), (.16, 0, .47, .4, .37), (.33, 0, .5, .24, .28), (.42, 0, .5, .14, .18)]
            p.hull('pelt', B, n=8)
            # красная боевая попона через холку: пятно видно с любой стороны и в толпе; по краям тёмная тесьма
            W = lambda z, k=1.0: (z, 0, lerp(.435, .49, (z + .04) / .32), k * (np.interp(z, [q[0] for q in B], [q[3] for q in B]) + .06), k * (np.interp(z, [q[0] for q in B], [q[4] for q in B]) + .06))
            p.hull('crimson', [W(-.02), W(.08), W(.16), W(.24)], n=8); p.hull('crimsonDark', [W(-.055), W(-.02, 1.02)], n=8); p.hull('crimsonDark', [W(.24, 1.02), W(.275)], n=8)
            # светлая кромка по хребту, на загривке костяная грива
            p.tube('peltLight', [(0, .5, -.42), (0, .57, -.3), (0, .575, -.08)], [.04, .062, .05], 5)
            for z, y, h in ((-.2, .57, .08), (.12, .67, .07), (.32, .63, .13)): p.prism('bone' if z > 0 else 'peltLight', [(z + .1, y - .04), (z - .1, y - .04), (z - .15, y + h)], .1, axis='x', b=0)
            p.tube('peltDark', [(0, .43, -.38), (0, .5, -.55), (0, .56 + .05 * math.sin(w), -.72)], [.06, .075, .03], 5); p.ball('peltLight', .06, 0, .57 + .05 * math.sin(w), -.73, seg=6, n=4)
            with p.at(0, .5, .42, rx=-pitch * .7 - lean * .4):
                p.hull('pelt', [(-.08, 0, .02, .26, .22), (.08, 0, .02, .28, .22), (.13, 0, .0, .22, .18)], n=8); p.hull('peltLight', [(.12, 0, .0, .2, .16), (.2, 0, -.02, .15, .13), (.33, 0, -.03, .1, .08)], n=8); p.box('soot', .07, .06, .05, 0, -.03, .33, r=0)
                with p.at(0, -.06, .1, rx=jaw): p.box('bone', .12, .045, .24, 0, -.04, .1, r=0)
                for q in (-1, 1):
                    p.box('eye', .06, .055, .07, q * .09, .05, .14, r=0)
                    p.prism('peltDark', [(.02, .08), (-.08, .06), (-.24, .2)], .05, q * .09, 0, 0, axis='x', b=0, M=rot(ry=-q * 14))
        for q in (-1, 1):
            for z0, ph, y0 in ((.22, .5, .4), (-.32, 0, .4)):
                if walk:
                    z, y = gait(t + ph + q * .07, .27, .15); y += hop * .6
                elif anim == 'hit': z, y = pose(t, {0: (0, 0), .25: (.12, 0), .5: (.26, .24) if z0 > 0 else (-.26, 0), .75: (.12, .02), 1: (0, 0)}); z -= dz * (z0 < 0) * .5
                else: z, y = f * (.12 if z0 > 0 else -.12), 0
                top = (q * .13, y0 + hop + dy, z0 + dz); foot = (q * .16, .05 + y, z0 + dz + z)
                knee = (q * .17, (top[1] + foot[1]) / 2 + .02, (top[2] + foot[2]) / 2 + (.07 if z0 > 0 else -.1))
                limb(p, 'peltDark', top, knee, .085, .055); limb(p, 'peltDark', knee, foot, .055, .04)
                p.box('peltDark', .1, .07, .15, foot[0], foot[1] - .05, foot[2] + .03, r=0)
