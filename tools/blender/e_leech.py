# e_leech.py — пожиратель маны: членистое брюхо, лапы коленями врозь, хобот с зубастой присоской, на спине двудольный кровяной мешок и хребет с шипами. Правила — в sprites.py.
# Мешок багровый: бирюза — цвет маны игрока, она — только искрами на мешке и каплей в пасти в кадрах питья (hit 2–6): тело всегда то же.
@enemy('leech')
def leech(p, anim, t):
    p.crease = .1; p.tall = 1.18
    walk = anim == 'walk'; f = t if anim == 'die' else 0; g = min(1, f * 1.2); g = g * (2 - g)
    w = 2 * PI * t if walk else 0; hop = .05 * abs(math.cos(w)) if walk else 0
    # хобот: насколько поднят; брюхо: насколько раздулось
    up, fat = pose(t, {0: (0, 0), .25: (.55, -.06), .375: (1, .05), .5: (1, .12), .625: (1, .06), .75: (.95, .12), 1: (0, 0)}) if anim == 'hit' else (.05 * math.sin(w), 0)
    for q in (-1, 1):
        z, y = gait(t + (0 if q > 0 else .5), .25, .12) if walk else (.02, 0)
        hip, knee, foot = (q * .22, .42 - .28 * g, 0), (q * (.44 + .06 * g), .46 - .3 * g + y * .7, z * .5 - .04), (q * (.33 + .14 * g), .08 + y, z)  # колено торчит в сторону: плечи видны и сзади
        limb(p, 'grubDark', hip, knee, .1, .095); limb(p, 'grubDark', knee, foot, .09, .065); p.ball('grub', .105, *knee, seg=6, n=4); p.box('grubDark', .18, .08, .2, foot[0], y, z + .02, r=0)
        limb(p, 'bone', (knee[0], knee[1] + .04, knee[2]), (knee[0] + q * .09, knee[1] + .19 * (1 - .5 * g), knee[2] - .05), .05, .01)
        for e in (-1, 1): limb(p, 'bone', (foot[0] + e * .06, foot[1] - .03, foot[2] + .1), (foot[0] + e * .08, foot[1] - .07, foot[2] + .22), .045, .01)
    s = 1 + fat; flat = 1 - .72 * g; wide = 1 + .22 * g
    with p.at(0, hop, 0, rx=3 * walk, rz=5 * math.sin(w)):
        # брюхо: три кольца, между ними тёмные перетяжки; снизу светлые щитки
        p.ball('grubDark', .345 * s, 0, .45 * flat, 0, sx=wide, sy=flat, sz=wide * 1.06, seg=10, n=6)
        for z, r, m in ((-.25, .31, 'grub'), (.0, .395, 'grub'), (.25, .32, 'grub')):
            p.ball(m, r * s, 0, .46 * flat, z * s * wide, sx=wide, sy=.96 * flat, sz=.4, seg=10, n=6)
            p.ball('grubLight', r * s * .9, 0, .41 * flat, z * s * wide + .035, sx=wide * .8, sy=flat, sz=.4, seg=8, n=5, a1=12)
        limb(p, 'grubDark', (0, .4 * flat, -.3 * s * wide), (.05 * math.sin(w), (.3 + .1 * up) * flat, -.52 * wide), .1, .015)  # хвостик
        # мешок из двух долей в жилах, между ними хребет с шипами; пьёт — в долях загораются редкие бирюзовые искры, гибнет — почти сдувается
        r = .29 * (1 + fat * 1.3) * (1 - .42 * g); y = .82 * flat + fat * .3 + .06 * g; full = max(0, min(1, (up - .5) * 2)) if anim == 'hit' and .2 < t < .8 else 0; v = 1 - .25 * g
        with p.at(0, y, -.17, rx=-8):
            for q in (-1, 1):
                C = np.array((q * r * .46, 0, 0)); R = r * .74; on = lambda a, b, k=1.0: tuple(C + (q * k * R * math.cos(b) * math.cos(a), k * R * math.sin(b) * v, -k * R * math.cos(b) * math.sin(a) * 1.25))
                p.ball('sac', R, *C, sy=v, sz=1.25, seg=9, n=6)
                for a0, da, b0, b1 in ((-50, 30, -.3, .9), (15, -28, -.3, 1.1), (75, 24, -.3, .85)):
                    p.tube('sacDark', [on((a0 + da * math.sin(u * 4)) * D2R, lerp(b0, b1, u), 1.02) for u in np.linspace(0, 1, 6)], [.036, .034, .02], 4)
                if full:
                    for a, b, k in ((-20, .5, 1), (48, .25, .8), (95, .75, .9), (-70, .1, .75)): p.ball('mana', .062 * k * full, *on(a * D2R, b), seg=6, n=4)
            for z, h, k in ((.24, .2, .06), (.06, .27, .07), (-.13, .26, .07), (-.3, .18, .06)):  # хребет: ломает круглый верх мешка
                c = r * .62 * v; e = z * r / .29; x = .065 if z in (.24, -.13) else -.065; limb(p, 'grubDark', (0, c * .5, e), (x * .6, c * 1.05, e - .02), k + .035, k); limb(p, 'bone', (x * .6, c, e - .02), (x * 2.2, c + h * (1 - .35 * g), e - .1), k, .01)
            p.cyl('grubDark', r * 1.0, .1, 0, -r * .86, 0, r2=r * 1.08, seg=10, b=0)
        for q in (-1, 1): p.box('eye', .1, .08, .07, q * .19, .6 * flat, .34 + .04 * g, r=0, rz=q * 20); p.box('grubDark', .15, .05, .09, q * .19, .69 * flat, .33 + .04 * g, r=0, rz=q * 20)
        a = np.array([(0, .5, .3), (0, .52, .48), (0, .38, .57), (0, .27, .59)]); b = np.array([(0, .6, .3), (0, .84, .46), (0, 1.12, .5), (0, 1.34, .44)])
        P = a + (b - a) * up; P[:, 0] += [0, .03 * math.sin(w), .08 * math.sin(w), .1 * math.sin(w)]
        P[:, 1] = P[:, 1] * (1 - .75 * g) + .06 * g; P[:, 2] -= .12 * g
        p.tube('grub', P, [.13, .1, .085, .08], 7)
        S = spline(P, 4); L = len(S)
        for i in (3, 6, 9):  # кольца хобота
            u = unit(S[min(L - 1, i + 1)] - S[i - 1]); p.rod('grubDark', S[i] - u * .025, S[i] + u * .025, .125 - .01 * i / 3, seg=7, bev=.004)
        # раструб — зубастая присоска с тёмным нутром, а не труба с кольцом; пьёт — внутри бирюзовая капля
        u = unit(P[3] - P[2]); n1 = unit(np.cross(u, (1, 0, 0))); n2 = np.cross(u, n1)
        p.rod('grub', P[3] - u * .04, P[3] + u * .08, .085, .165, seg=8); p.rod('grubDark', P[3] + u * .075, P[3] + u * .13, .175, .15, seg=8, bev=.004); p.rod('soot', P[3] + u * .12, P[3] + u * .14, .115, seg=8, bev=.004)
        for i in range(6): o = n1 * math.cos(i * PI / 3) + n2 * math.sin(i * PI / 3); limb(p, 'bone', P[3] + u * .1 + o * .14, P[3] + u * .2 + o * .1, .045, .012)
        if full: p.ball('mana', .065, *(P[3] + u * .14), seg=6, n=4)
