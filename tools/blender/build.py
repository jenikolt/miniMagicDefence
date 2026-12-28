# build.py — сборка наборов моделей. Фоновый запуск через run.sh:
#   sh tools/blender/run.sh keep                                     записать assets/models/keep.glb
#   sh tools/blender/run.sh keep --only=castle --sheet=c --yaw=45    собрать и снять лист qa/tmp/model/c.png (GLB не пишется)
#   sh tools/blender/run.sh sprites                                  снять врагов в атлас (sprites.py)
# Модели набора — в файлах со своей приставкой: k_*.py — keep (замок и башни), w_*.py — land (деревья, камни), e_*.py — враги.
#   --cols=3 --px=420 --pitch=30 --per=12 — вид листа; --yaw=0,120,240 — несколько листов; --stat — расход вершин
# skip.json — модели, которых игра не использует: в GLB не пишутся, но через --only собираются и снимаются
import glob
import json
import os
import sys
import time

HERE = globals().get('HERE') or os.path.dirname(os.path.abspath(__file__)).replace('\\', '/')
ROOT = os.path.dirname(os.path.dirname(HERE)).replace('\\', '/')
FILES = dict(keep='k', land='w')  # набор → приставка файлов


def main(argv):
    if hasattr(sys.stdout, 'reconfigure'):
        sys.stdout.reconfigure(encoding='utf-8')
    opt = dict(a[2:].split('=', 1) if '=' in a else (a[2:], '1') for a in argv if a.startswith('--'))
    packs = [a for a in argv if not a.startswith('--')] or ['all']
    packs = [*FILES, 'sprites'] if 'all' in packs else packs
    g = {'__name__': 'hnb', 'HERE': HERE, 'ROOT': ROOT}

    def run(f):
        exec(compile(open(f, encoding='utf-8').read(), os.path.basename(f), 'exec'), g)

    run(HERE + '/common.py')
    t = time.time()
    if 'sprites' in packs:
        packs.remove('sprites')
        run(HERE + '/sprites.py')
        for f in sorted(glob.glob(HERE + '/e_*.py')):
            run(f)
        g['make_sprites'](opt)
    for who in sorted({FILES[p] for p in packs}):
        for f in sorted(glob.glob(f'{HERE}/{who}_*.py')):
            run(f)
    skip = json.load(open(HERE + '/skip.json', encoding='utf-8'))
    for pack in packs:
        only = opt['only'].split(',') if 'only' in opt else None
        names = [n for n in g['PACK'].get(pack, []) if (n in only if only else n not in skip.get(pack, []))]
        for n in names:
            g['build'](n)
        if 'sheet' in opt and names:
            out = f"{ROOT}/qa/tmp/{opt.get('dir', 'model')}"
            os.makedirs(out, exist_ok=True)
            per = int(opt.get('per', 99))
            yaws = opt.get('yaw', '32').split(',')
            for y in yaws:
                for i in range(0, len(names), per):
                    tail = (f'-{i // per + 1}' if len(names) > per else '') + (f'-y{y}' if len(yaws) > 1 else '')
                    size = int(opt.get('cols', 4)), int(opt.get('px', 420)), float(y), float(opt.get('pitch', 20))
                    g['sheet'](f"{out}/{opt['sheet']}{tail}.png", names[i : i + per], *size)
        if 'stat' in opt:
            g['stat'](names)
        if not only and names:
            os.makedirs(f'{ROOT}/assets/models', exist_ok=True)
            g['write_glb'](f'{ROOT}/assets/models/{pack}.glb', names)
    if g['FLIPS']:
        print('вывернутые тела исправлены:', sorted(set(g['FLIPS'])))
    print(f'готово за {time.time() - t:.1f} с')


if __name__ == '__main__':
    main(sys.argv[sys.argv.index('--') + 1 :] if '--' in sys.argv else [])
