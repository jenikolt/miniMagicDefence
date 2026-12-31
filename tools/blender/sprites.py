# sprites.py — съёмка врагов: 8 направлений × 33 кадра каждого вида → атлас assets/sprites/enemies.png и enemies.json.
# Вожаки — второй набор: клетка 80, 41 кадр (ещё замах cast), bosses.png и bosses.json.
#   sh tools/blender/run.sh sprites                          записать атлас врагов
#   sh tools/blender/run.sh sprites --set=bosses             записать атлас вожаков
#   sh tools/blender/run.sh sprites --only=pack --zoom=4     лист qa/tmp/model/sprite-pack.png для осмотра (атлас не пишется)
#   sh tools/blender/run.sh sprites --only=brood --fit       за пару секунд: помещается ли каждая поза в кадр
# Вид врага — функция в e_*.py: @enemy('pack') def pack(p, anim, t), у вожака — @enemy('brood', 'bosses'). p — Part из common.py, лицом к +Z, ступни на y=0, единица — клетка.
# anim: 'walk' (t — фаза шага 0..1, по кругу), 'hit' (0..1: замах, удар на .5, возврат), 'die' (0..1: падение; в последнем кадре лежит),
#   у вожаков ещё 'cast' (0..1: замах кадры 0–5, приём в кадре 6, отпускает в 7).
# Два дополнения: p.tall — рост для игры, если верх фигуры не голова (крылья, плечо катапульты);
#   p.bill = (материал, середина) — эти грани всегда лицом к зрителю: кольцо посоха видно кругом с любой стороны; материал '*' — все имена со звёздочкой на конце.
#   p.crease — с какого перепада глубины (клеток) проводить тёмную черту внутри фигуры; обычно .16, для лат и складок меньше.
# Рисуем сами по треугольникам: тот же угол камеры, что в игре (наклон 30°), свет слева-сверху, четыре ступени тона, жёсткие края, тёмный контур.
import os, re, time, zlib, hashlib
PPU, SS = 40 / math.sqrt(2), 4                   # игровых пикселей на клетку (src/core/layout.ts), запас чёткости
# набор: кадр, точка ступней в нём (слева, снизу), кадры по порядку: направление — строка атласа
STEPS = [('walk', 16), ('hit', 9), ('die', 8)]
SETS = dict(enemies=(64, (32, 14), STEPS), bosses=(80, (40, 16), STEPS + [('cast', 8)]))
SIZE, FOOT, ANIMS = SETS['enemies']
ENEMY, ENEMY_FILE, ENEMY_SET = {}, {}, {}
C30, S30 = math.cos(math.pi / 6), .5
LIGHT = unit(np.array([-.55, .75, .45]))         # в осях экрана: слева, сверху, к зрителю
TONES = [(.42, .40, .62), (.70, .68, .82), (1.0, 1.0, .98), (1.2, 1.16, 1.02)]  # тень холодная, свет тёплый
HEX = {k: np.array([int(v[i:i + 2], 16) for i in (1, 3, 5)], float) for k, v in json.load(open(ROOT + '/src/art/palette.json', encoding='utf-8')).items()}
GLOW = ('eye', 'mana', 'window', 'flame', 'spark', 'frost', 'ward')

def enemy(name, group='enemies'):
    def deco(f): ENEMY[name] = f; ENEMY_FILE[name] = f"{HERE}/{f.__code__.co_filename}"; ENEMY_SET[name] = group; return f
    return deco
def use_set(group):
    global SIZE, FOOT, ANIMS
    SIZE, FOOT, ANIMS = SETS[group]

def pose(t, keys):
    """Поза между ключами {фаза: число или вложенные наборы}: плавный переход от одного к другому."""
    ks = sorted(keys); b = next((k for k in ks if k >= t), ks[-1]); a = max((k for k in ks if k <= t), default=ks[0])
    q = 0 if a == b else (t - a) / (b - a); q = q * q * (3 - 2 * q)
    mix = lambda x, y: tuple(mix(i, j) for i, j in zip(x, y)) if isinstance(x, tuple) else x + (y - x) * q
    return mix(keys[a], keys[b])
def limb(p, mat, a, b, r, r2=None): p.rod(mat, a, b, r, r2, seg=6)
def gait(ph, step, lift):
    """Шаг одной ноги: половину круга стопа стоит и уезжает назад, половину летит вперёд. → (z, высота)."""
    ph %= 1
    if ph < .5: return step * (1 - 4 * ph), 0
    q = ph * 2 - 1; return step * (2 * q - 1), lift * math.sin(PI * q)

def shoot(tris, d, bill=None, crease=.16):
    """Кадр SIZE×SIZE RGBA: tris — (P, N, M) всей фигуры, d — направление 0..7 (0 — лицом к зрителю, дальше вправо)."""
    P, N, M = tris
    a = d * math.pi / 4; c, s = math.cos(a), math.sin(a)
    turn = lambda V: np.stack([V[:, 0] * c + V[:, 2] * s, V[:, 1], -V[:, 0] * s + V[:, 2] * c], 1)
    P, N = turn(P), turn(N)
    if bill:  # вернуть отмеченные грани лицом к зрителю вокруг их середины
        w = np.repeat([m.endswith(bill[0]) for m in M], 3); o = turn(np.array([bill[1]], float)); P[w] = tris[0][w] - np.array(bill[1]) + o; N[w] = tris[1][w]
    X = (P[:, 0] * PPU + FOOT[0]) * SS
    Y = (SIZE - FOOT[1] - (P[:, 1] * C30 - P[:, 2] * S30) * PPU) * SS
    Z = P[:, 1] * S30 + P[:, 2] * C30
    n = SIZE * SS
    zb = np.full((n, n), -1e9); ib = np.full((n, n), -1, int)
    # грани спиной к зрителю не рисуем; дальше только лёгкая работа по прямоугольнику треугольника
    T = np.stack([X, Y, Z], 1).reshape(-1, 3, 3)
    D2 = (T[:, 1, 0] - T[:, 0, 0]) * (T[:, 2, 1] - T[:, 0, 1]) - (T[:, 2, 0] - T[:, 0, 0]) * (T[:, 1, 1] - T[:, 0, 1])
    for k in np.flatnonzero(D2 < -1e-6).tolist():
        i = k * 3
        x, y, z = X[i:i + 3], Y[i:i + 3], Z[i:i + 3]
        x0, x1 = max(0, int(x.min())), min(n - 1, int(x.max()) + 1)
        y0, y1 = max(0, int(y.min())), min(n - 1, int(y.max()) + 1)
        D = (x[1] - x[0]) * (y[2] - y[0]) - (x[2] - x[0]) * (y[1] - y[0])
        if x1 < x0 or y1 < y0 or abs(D) < 1e-9: continue
        gx, gy = np.meshgrid(np.arange(x0, x1 + 1) + .5, np.arange(y0, y1 + 1) + .5)
        b = ((gx - x[0]) * (y[2] - y[0]) - (x[2] - x[0]) * (gy - y[0])) / D
        g = ((x[1] - x[0]) * (gy - y[0]) - (gx - x[0]) * (y[1] - y[0])) / D
        q = z[0] + b * (z[1] - z[0]) + g * (z[2] - z[0])
        w = (b >= -1e-6) & (g >= -1e-6) & (b + g <= 1 + 1e-6)
        zz = zb[y0:y1 + 1, x0:x1 + 1]; ii = ib[y0:y1 + 1, x0:x1 + 1]
        w &= q > zz
        zz[w] = q[w]; ii[w] = i // 3
    # цвет грани: материал × ступень тона; в пикселе побеждает самый частый
    fn = unit(N.reshape(-1, 3, 3).mean(1)); lum = fn @ LIGHT * .62 + .38 + fn[:, 1] * .12
    tone = np.clip(np.digitize(lum, [.12, .42, .84]), 0, 3)
    names = list(dict.fromkeys(M)); mi = np.array([names.index(m) for m in M])
    code = np.where(ib >= 0, mi[ib] * 4 + tone[ib], -1)
    cell = code.reshape(SIZE, SS, SIZE, SS).transpose(0, 2, 1, 3).reshape(SIZE, SIZE, -1)
    zc = zb.reshape(SIZE, SS, SIZE, SS).transpose(0, 2, 1, 3).reshape(SIZE, SIZE, -1).max(2)
    out = np.zeros((SIZE, SIZE, 4), np.uint8); full = (cell >= 0).sum(2)
    for y, x in zip(*np.nonzero(full >= SS * SS * .4)):
        k = cell[y, x]; v, m = np.unique(k[k >= 0], return_counts=True); k = v[m.argmax()]
        name = names[k // 4].rstrip('*'); t = (1.25,) * 3 if name in GLOW else TONES[k % 4]
        out[y, x] = (*np.clip(HEX[name] * t, 0, 255), 255)
    # контур: снаружи силуэта и на больших перепадах глубины
    A = out[..., 3] > 0; edge = np.zeros_like(A)
    for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)): edge |= np.roll(A, (dy, dx), (0, 1))
    A[[0, -1], :] = A[:, [0, -1]] = edge[[0, -1], :] = edge[:, [0, -1]] = False  # поля кадра пустые: контур не переносится через край
    out[~A] = 0; out[edge & ~A] = (22, 18, 30, 255)
    for dy, dx in ((0, 1), (0, -1), (1, 0)):
        q = A & np.roll(A, (dy, dx), (0, 1)) & (np.roll(zc, (dy, dx), (0, 1)) - zc > crease)
        out[q, :3] = out[q, :3] * .55
    return out

def png(path, img):
    h, w = img.shape[:2]; raw = np.concatenate([np.zeros((h, 1), np.uint8), img.reshape(h, -1)], 1).tobytes()
    ch = lambda t, d: struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d))
    open(path, 'wb').write(b'\x89PNG\r\n\x1a\n' + ch(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 6, 0, 0, 0)) + ch(b'IDAT', zlib.compress(raw, 9)) + ch(b'IEND', b''))

def frames(name):
    use_set(ENEMY_SET[name])
    # готовый вид берём из кэша, пока не изменились его файл, палитра и эта съёмка
    src = ''.join(open(f, encoding='utf-8').read() for f in [ENEMY_FILE[name], HERE + '/sprites.py', HERE + '/common.py'])
    src += str([(k, HEX[k].tolist()) for k in sorted(HEX) if re.search(rf"'{k}\*?'", src)])  # только свои цвета: чужая правка палитры не переснимает всех
    key = f"{ROOT}/qa/tmp/sprites/{name}-{hashlib.sha1(src.encode()).hexdigest()[:10]}.npz"
    if os.path.exists(key):
        z = np.load(key); print(name, 'из кэша', os.path.basename(key)); return z['img'], float(z['h'])
    t0 = time.time(); img, h = render(name); print(f'  снято за {time.time() - t0:.1f} с')
    print('  кэш', os.path.basename(key)); os.makedirs(os.path.dirname(key), exist_ok=True); np.savez_compressed(key, img=img, h=h)
    return img, h

def fit(name):
    """Мерка без съёмки: на сколько пикселей поза вылезает за поля кадра (слева, справа, сверху, снизу), худшие кадры каждого действия."""
    use_set(ENEMY_SET[name]); print(name)
    for anim, n in ANIMS:
        worst = {}
        for i in range(n):
            p = Part(name); ENEMY[name](p, anim, i / n if anim == 'walk' else i / (n - 1)); bake_part(p); P = p.tri[0]
            for d in range(8):
                a = d * math.pi / 4; c, s = math.cos(a), math.sin(a)
                x = (P[:, 0] * c + P[:, 2] * s) * PPU + FOOT[0]; y = (P[:, 1] * C30 - (P[:, 2] * c - P[:, 0] * s) * S30) * PPU + FOOT[1]
                for side, v in zip(('слева', 'справа', 'сверху', 'снизу'), (3 - x.min(), x.max() - SIZE + 3, y.max() - SIZE + 3, 3 - y.min())): worst[side] = max(worst.get(side, (-99,)), (round(float(v), 1), d, i))
        print(f'  {anim}:', ', '.join(f'{k} {v[0]:+} (направление {v[1]}, кадр {v[2]})' for k, v in worst.items() if v[0] > -4) or 'запас есть')

def render(name):
    out = []
    for anim, n in ANIMS:
        for i in range(n):
            p = Part(name); ENEMY[name](p, anim, i / n if anim == 'walk' else i / (n - 1)); bake_part(p)
            out.append(((p.tri[0], p.tri[1], p.tri[3]), getattr(p, 'bill', None), getattr(p, 'tall', None), getattr(p, 'crease', .16)))
    P = out[0][0]; h = float(out[0][2] or P[0][:, 1].max()); print(f'{name}: {len(P[2])} тр, высота {h:.2f}')
    img = np.array([[shoot(f, d, b, c) for f, b, _, c in out] for d in range(8)])
    A = img[..., 3] > 0; cut = A[:, :, [0, 1, -2, -1]].any((2, 3)) | A[:, :, :, [0, 1, -2, -1]].any((2, 3))
    if cut.any(): print('  УПЁРЛОСЬ В КРАЙ КАДРА (направление, кадр):', [tuple(map(int, q)) for q in np.argwhere(cut)])
    return img, h

def make_sprites(opt):
    group = opt.get('set', 'enemies'); names = opt['only'].split(',') if 'only' in opt else [n for n in ENEMY if ENEMY_SET[n] == group]
    if 'fit' in opt: return [fit(n) for n in names]
    if 'only' in opt:
        for n in names:
            F, _ = frames(n); z = int(opt.get('zoom', 3))
            img = np.concatenate([np.concatenate(r, 1) for r in F], 0); a = img[..., 3:] / 255
            img = np.concatenate([(img[..., :3] * a + np.array(HEX['grass']) * (1 - a)).astype(np.uint8), np.full_like(img[..., 3:], 255)], 2)
            os.makedirs(ROOT + '/qa/tmp/model', exist_ok=True)
            png(f'{ROOT}/qa/tmp/model/sprite-{n}.png', img.repeat(z, 0).repeat(z, 1)); print('лист', f'qa/tmp/model/sprite-{n}.png: строки — направления, столбцы —', ', '.join(f'{a} {n}' for a, n in ANIMS), '')
        return
    # атлас: строка — одно направление, вид занимает 8 строк
    use_set(group); PER = sum(n for _, n in ANIMS)
    atlas = np.zeros((8 * len(names) * SIZE, PER * SIZE, 4), np.uint8); J = dict(size=SIZE, foot=FOOT, cols=PER, **dict(ANIMS), kinds={})
    for k, n in enumerate(names):
        F, h = frames(n); J['kinds'][n] = dict(base=k * 8 * PER, h=round(h, 2))
        for d in range(8):
            for f in range(PER):
                y, x = (k * 8 + d) * SIZE, f * SIZE; atlas[y:y + SIZE, x:x + SIZE] = F[d][f]
    os.makedirs(ROOT + '/assets/sprites', exist_ok=True)
    out = f'{ROOT}/assets/sprites/{group}'; png(out + '.png', atlas); json.dump(J, open(out + '.json', 'w'))
    print('атлас', atlas.shape, os.path.getsize(out + '.png') // 1024, 'КБ')
