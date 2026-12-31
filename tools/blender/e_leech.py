# e_leech.py — пожиратель маны: членистое брюхо на коротких лапах, хобот-воронка, на спине кровяной мешок в жилах. Правила — в sprites.py.
# Мешок багровый: бирюза — цвет маны игрока, она видна внутри только в кадрах питья (hit 2–6).
@enemy('leech')
def leech(p, anim, t):
    p.crease = .11; p.tall = 1.18
    walk = anim == 'walk'; f = t if anim == 'die' else 0; g = min(1, f * 1.2); g = g * (2 - g)
    w = 2 * PI * t if walk else 0; hop = .05 * abs(math.cos(w)) if walk else 0
    # хобот: насколько поднят; брюхо: насколько раздулось
    up, fat = pose(t, {0: (0, 0), .25: (.55, -.06), .375: (1, .05), .5: (1, .12), .625: (1, .06), .75: (.95, .12), 1: (0, 0)}) if anim == 'hit' else (.05 * math.sin(w), 0)
    for q in (-1, 1):
        z, y = gait(t + (0 if q > 0 else .5), .25, .12) if walk else (.02, 0)
        hip, foot = (q * (.24 + .06 * g), .3 - .18 * g, 0), (q * (.27 + .1 * g), .08 + y, z)
        limb(p, 'grubDark', hip, foot, .115, .08); p.box('grubDark', .2, .08, .22, q * (.27 + .1 * g), y, z + .02, r=0)
        for e in (-1, 1): limb(p, 'bone', (foot[0] + e * .06, foot[1] - .03, foot[2] + .1), (foot[0] + e * .08, foot[1] - .07, foot[2] + .22), .045, .01)
    s = 1 + fat; flat = 1 - .72 * g; wide = 1 + .22 * g
    with p.at(0, hop, 0, rx=3 * walk, rz=5 * math.sin(w)):
        # брюхо: три кольца, между ними тёмные перетяжки; снизу светлые щитки
        p.ball('grubDark', .345 * s, 0, .45 * flat, 0, sx=wide, sy=flat, sz=wide * 1.06, seg=10, n=6)
        for z, r, m in ((-.25, .31, 'grub'), (.0, .395, 'grub'), (.25, .32, 'grub')):
            p.ball(m, r * s, 0, .46 * flat, z * s * wide, sx=wide, sy=.96 * flat, sz=.4, seg=10, n=6)
            p.ball('grubLight', r * s * .9, 0, .41 * flat, z * s * wide + .035, sx=wide * .8, sy=flat, sz=.4, seg=8, n=5, a1=12)
        limb(p, 'grubDark', (0, .4 * flat, -.3 * s * wide), (.05 * math.sin(w), (.3 + .1 * up) * flat, -.52 * wide), .1, .015)  # хвостик
        # мешок: багровый пузырь в жилах; пьёт — между жилами проступает бирюза, гибнет — почти сдувается
        r = .29 * (1 + fat * 1.3) * (1 - .42 * g); y = .85 * flat + fat * .3 + .06 * g; full = max(0, min(1, (up - .5) * 2)) if anim == 'hit' and .2 < t < .8 else 0
        with p.at(0, y, -.17, rx=-8, rz=0):
            if full: p.ball('mana', r, seg=10, n=6, a1=min(88, -40 + 100 * full * (1 + 3 * max(0, fat)))); p.ball('sac', r * .985, seg=10, n=6)
            else: p.ball('sac', r, sy=1 - .25 * g, seg=10, n=6)
            if not full: p.ball('sac', r * .62, -r * .3, -r * .1, -r * .62, seg=8, n=5); p.ball('sac', r * .5, r * .5, r * .12, -r * .42, seg=8, n=5)  # дряблые доли
            for a0, da, b0, b1 in ((40, 26, -.3, 1.25), (118, -34, -.3, 1.0), (165, 20, -.3, 1.15), (230, -24, -.3, 1.2), (300, 30, -.3, .95), (352, -22, -.3, 1.1)):  # жилы вьются вверх и не сходятся
                k = r * 1.02; p.tube('sacDark', [(k * math.cos(b) * math.cos(a), k * math.sin(b) * (1 - .25 * g), k * math.cos(b) * math.sin(a)) for b, a in ((lerp(b0, b1, u), (a0 + da * math.sin(u * 4)) * D2R) for u in np.linspace(0, 1, 7))], [.036, .034, .02], 4)
            p.cyl('grubDark', r * 1.0, .1, 0, -r * .86, 0, r2=r * 1.08, seg=10, b=0)
            for i in range(5):  # зубчатый воротник держит мешок
                a = (i * 72 + 18) * D2R; limb(p, 'grubDark', (r * math.cos(a), -r * .6, r * math.sin(a)), (r * 1.12 * math.cos(a), -r * .02, r * 1.12 * math.sin(a)), .07, .015)
        for q in (-1, 1): p.box('eye', .1, .08, .07, q * .19, .6 * flat, .34 + .04 * g, r=0, rz=q * 20); p.box('grubDark', .15, .05, .09, q * .19, .69 * flat, .33 + .04 * g, r=0, rz=q * 20)
        a = np.array([(0, .5, .3), (0, .52, .48), (0, .38, .57), (0, .27, .59)]); b = np.array([(0, .6, .3), (0, .84, .46), (0, 1.12, .5), (0, 1.34, .44)])
        P = a + (b - a) * up; P[:, 0] += [0, .03 * math.sin(w), .08 * math.sin(w), .1 * math.sin(w)]
        P[:, 1] = P[:, 1] * (1 - .75 * g) + .06 * g; P[:, 2] -= .12 * g
        p.tube('grub', P, [.13, .1, .085, .08], 7)
        S = spline(P, 4); L = len(S)
        for i in (3, 6, 9):  # кольца хобота
            u = unit(S[min(L - 1, i + 1)] - S[i - 1]); p.rod('grubDark', S[i] - u * .025, S[i] + u * .025, .125 - .01 * i / 3, seg=7, bev=.004)
        u = unit(P[3] - P[2]); p.rod('grubDark', P[3] - u * .03, P[3] + u * .15, .08, .2, seg=8); p.rod('grub', P[3] + u * .13, P[3] + u * .175, .215, .225, seg=8, bev=.004); p.rod('soot', P[3] + u * .17, P[3] + u * .182, .16, seg=8, bev=.004)
