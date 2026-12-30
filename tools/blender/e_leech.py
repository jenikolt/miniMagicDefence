# e_leech.py — пожиратель маны: брюхо на коротких лапах, хобот-воронка, на спине пузырь с выпитой маной. Правила — в sprites.py.
@enemy('leech')
def leech(p, anim, t):
    walk = anim == 'walk'; f = t if anim == 'die' else 0; g = min(1, f * 1.2); g = g * (2 - g)
    w = 2 * PI * t if walk else 0; hop = .05 * abs(math.cos(w)) if walk else 0
    # хобот: насколько поднят; брюхо: насколько раздулось
    up, fat = pose(t, {0: (0, 0), .25: (.55, -.06), .375: (1, .05), .5: (1, .12), .625: (1, .06), .75: (.95, .12), 1: (0, 0)}) if anim == 'hit' else (.05 * math.sin(w), 0)
    for q in (-1, 1):
        z, y = gait(t + (0 if q > 0 else .5), .25, .12) if walk else (.02, 0)
        limb(p, 'grubDark', (q * (.2 + .06 * g), .28 - .18 * g, 0), (q * (.24 + .1 * g), .08 + y, z), .11, .08); p.box('grubDark', .2, .08, .28, q * (.25 + .1 * g), y, z + .05, r=0)
    s = 1 + fat; flat = 1 - .72 * g
    with p.at(0, hop, 0, rx=3 * walk, rz=5 * math.sin(w)):
        p.ball('grub', .38 * s, 0, .46 * flat, 0, sx=1.02 + .25 * g, sy=.94 * flat, sz=1.02 + .2 * g, seg=10, n=7)
        p.ball('bone', .3 * s, 0, .38 * flat, .11, sy=.9 * flat, seg=8, n=5)
        for z, r in ((-.2, .345), (.02, .4)): p.tube('grubDark', [(r * s * 1.02 * (1 + .25 * g) * math.cos(a), (.46 + r * s * math.sin(a)) * flat, z * s) for a in np.linspace(-.3, PI + .3, 11)], .03, 5)
        # пузырь: снизу мана, сверху пустое стекло с бликом; пьёт — наполняется, гибнет — почти сдувается
        r = .28 * (1 + fat * 1.3) * (1 - .4 * g); y = .84 * flat + fat * .3 + .06 * g; a = 24 + 330 * max(0, fat)
        with p.at(0, y, -.17, rx=-8):
            p.ball('mana', r, 0, 0, 0, seg=10, n=6, a1=min(a, 88)); p.ball('ice', r, 0, 0, 0, seg=10, n=4, a0=min(a, 80)); p.box('bone', .1, .08, .1, -r * .42, r * .5, r * .5, r=0)
            p.cyl('grubDark', r * .92, .1, 0, -r * .78, 0, r2=r * .98, seg=10, b=0)
        for q in (-1, 1): p.box('eye', .1, .08, .07, q * .18, .6 * flat, .3 + .04 * g, r=0, rz=q * 20)
        a = np.array([(0, .5, .3), (0, .52, .48), (0, .38, .57), (0, .27, .59)]); b = np.array([(0, .6, .3), (0, .84, .46), (0, 1.12, .5), (0, 1.34, .44)])
        P = a + (b - a) * up; P[:, 0] += [0, .03 * math.sin(w), .08 * math.sin(w), .1 * math.sin(w)]
        P[:, 1] = P[:, 1] * (1 - .75 * g) + .06 * g; P[:, 2] -= .12 * g
        p.tube('grub', P, [.13, .1, .085, .08], 7)
        u = unit(P[3] - P[2]); p.rod('grubDark', P[3] - u * .03, P[3] + u * .17, .08, .22, seg=8)
