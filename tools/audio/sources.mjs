// Откуда взяты записи. Все — CC0 1.0; лицензия проверена в файле набора или в сведениях о клипе (см. assets/audio/SOURCES.md).
// Исходники лежат в qa/tmp/audio-src и в репозиторий не входят; node tools/audio.mjs --fetch скачает всё, кроме архивов Kenney.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { ROOT } from '../bundle.mjs';
import { decode } from './dsp.mjs';
const DIR = path.join(ROOT, 'qa/tmp/audio-src');
/** Freesound, клипы датасета FSD50K: [номер, часть датасета, автор, название]. */
const FS = {
  cup1: [339645, 'dev', 'prodepha', 'Glas H1.wav'],
  cup2: [339649, 'dev', 'prodepha', 'Glas H2.wav'],
  cup3: [339647, 'dev', 'prodepha', 'Glas H3.wav'],
  cup4: [339651, 'dev', 'prodepha', 'Glas H4.wav'],
  glassD6: [255648, 'dev', 'spectral9', 'Wine Glass Hit D6'],
  rubbed: [256222, 'dev', 'spectral9', 'Wine Glass Sustained Note Bb3'],
  arc: [396240, 'dev', 'weaveofkev', 'Welding_Electric Sparks.wav'],
  igniter: [234882, 'dev', 'leosalom', 'Stove electric ignition'],
  combust: [412558, 'eval', 'GrimGrum', 'Combust.wav'],
  firepass: [124372, 'dev', 'lollosound', '23 FIACCOLA PASS.aiff'],
  fireball: [267887, 'eval', 'wjl', 'Short-Fireball-Woosh.flac'],
  gaslit: [181577, 'dev', 'kingsrow', 'Whoosh.wav'],
  hearth: [394754, 'dev', 'jovanovich', 'Fireplace.wav'],
  embers: [400409, 'dev', 'speedyrce', 'oheň_v_lese_v_noci-flame_in_night_in_woods2.wav'],
  bbq: [410404, 'dev', 'AlexanderChe', 'Fire.000924_0418.wav'],
  icecup: [380273, 'dev', 'Glitchedtones', 'Ice Cubes Drop Glass 04.wav'],
  rocks: [204110, 'dev', 'Hortilux', 'Rocks in a bucket.wav'],
  tile: [147867, 'dev', 'letssfx', 'shatter.wav'],
  chisel: [389692, 'dev', 'meggiepie', 'Tiny Hammer on Stone.wav'],
  slam: [369075, 'dev', 'newagesoup', 'VSH-02-fist-slam-concrete wall-long.wav'],
  blast: [401609, 'dev', '1histori', 'Air Explosion.wav'],
  thunder: [414064, 'dev', 'dr19', 'Distant Thunder isolated.wav'],
  forge: [386113, 'dev', 'ldezem', 'Anvil - Lokomo 125 kg - Hammer on 3mm steel 1 time short'],
  church: [394657, 'dev', 'AGC66', 'mourezebellsHPF1.wav'],
  howl: [113173, 'eval', 'Fasolt', 'wind_howling_01.wav'],
  leaves: [405140, 'dev', 'Mjeno', 'Autumn leaves falling on forest floor, moderate wind (loopable)'],
  lone: [134772, 'dev', 'kvgarlic', 'CricketFallEveningNov2011.wav'],
  chirp1: [164482, 'dev', 'Adam_N', 'Cricket 1.wav'],
  chirp2: [164485, 'dev', 'Adam_N', 'Cricket 2.wav'],
  field: [220281, 'dev', 'michaeljblake', 'Crickets.wav'],
  owl: [398734, 'dev', 'Anthousai', 'owl.wav'],
  blackbird1: [189536, 'dev', 'tinga', 'Turdus_merula_21.wav'],
  blackbird2: [189540, 'dev', 'tinga', 'Turdus_merula_25.wav'],
  blackbird3: [189551, 'dev', 'tinga', 'Turdus_merula_31.wav'],
  gallop: [175356, 'dev', 'Max_Headroom', 'Horse Galloping.wav'],
  grassrain: [398739, 'dev', 'Anthousai', 'rain - garage - back door.wav'],
  windowrain: [398741, 'dev', 'Anthousai', 'rain - outside window.wav'],
  clap: [434352, 'dev', 'mattoad', '2 distant thunder claps.wav'],
  distance: [360297, 'dev', 'ivolipa', 'Thunder_in_the_distance.wav'],
  roll: [399326, 'dev', 'Anthousai', 'thunder - thunder roll 02.wav'],
  floor11: [427551, 'dev', 'crazyadamos', 'Thunder.  Medium thunder recorded from the 11th floor-.wav'],
  river: [411843, 'dev', 'SamuelGremaud', 'RIVER (ENGLAND)'],
  creek: [412748, 'dev', 'imagiatv', 'creek.MP3'],
  reeds: [411846, 'dev', 'SamuelGremaud', 'WIND CROSSING REEDS - 2'],
  gurgle: [411761, 'dev', 'Jamsponge', 'Water Bubbles and Gurgles'],
  toad: [354132, 'dev', 'betterchinese', 'Frog croaking sound effect'],
  pond: [251938, 'dev', 'BinaryMonkFlint', 'frog.mp3'],
  yunnan: [149092, 'dev', 'lepolainyann', 'Frogs'],
};
/** Наборы Versilian Studios: [репозиторий, путь]. */
const IDIO = 'Idiophones/Struck Idiophones',
  VS = {
    rubbedD: ['VCSL', 'Idiophones/Friction Idiophones/Wine Glasses/Sustains/Fast/glass4_D5_Fast_1_Main.wav'],
    chime: ['VCSL', `${IDIO}/Hand Chimes/sus_A4_r01_main.wav`],
    mark: ['VCSL', `${IDIO}/Mark Trees/Legacy/windchimes_asc1.wav`],
    drum1: ['VCSL', 'Membranophones/Struck Membranophones/Bass Drum 1/BDrumNew_hit_v7_rr1_Sum.wav'],
    drum2: ['VCSL', 'Membranophones/Struck Membranophones/Bass Drum 1/BDrumNew_hit_v7_rr2_Sum.wav'],
    hornD: ['VSCO-2-CE', 'Brass/F Horn/sus/MOHorn_sus_D2_v4_1.wav'],
    hornA: ['VSCO-2-CE', 'Brass/F Horn/sus/MOHorn_sus_A2_v3_1.wav'],
    hornSoft: ['VSCO-2-CE', 'Brass/F Horn/sus/MOHorn_sus_D2_v2_1.wav'],
    trombone: ['VSCO-2-CE', 'Brass/Tenor Trombone/sus/tenortbn_sus_D2_v3_1.wav'],
  };
const KENNEY = { impact: ['impact-sounds', 'Impact Sounds'], rpg: ['rpg-audio', 'RPG Audio'] },
  esc = p => p.split('/').map(encodeURIComponent).join('/');
/** Всё о записи: файл, адрес, подпись. */
export function about(name) {
  if (FS[name]) {
    const [id, part, author, title] = FS[name];
    return {
      file: `clips/${id}.wav`,
      get: `https://huggingface.co/datasets/Fhrozen/FSD50k/resolve/main/clips/${part}/${id}.wav`,
      title,
      author,
      page: `https://freesound.org/people/${author}/sounds/${id}/`,
    };
  }
  if (VS[name]) {
    const [repo, p] = VS[name],
      f = path.posix.basename(p);
    return {
      file: `${repo === 'VCSL' ? 'vcsl' : 'vsco'}/${f}`,
      get: `https://raw.githubusercontent.com/sgossner/${repo}/master/${esc(p)}`,
      title: f.replace('.wav', ''),
      author: `Versilian Studios, ${repo}`,
      page: `https://github.com/sgossner/${repo}/blob/master/${esc(p)}`,
    };
  }
  const [set, f] = name.split('/'),
    [dir, title] = KENNEY[set] ?? [];
  if (!dir) throw new Error(`нет такой записи: ${name}`);
  return { file: `kenney-${dir}/Audio/${f}.ogg`, title: f, author: `Kenney, ${title}`, page: `https://kenney.nl/assets/${dir}` };
}
const cache = new Map();
/** Кто брал записи: собирает список источников каждого звука. */
export const used = new Set();
export function read(name) {
  used.add(name);
  if (!cache.has(name)) cache.set(name, decode(path.join(DIR, about(name).file)));
  return cache.get(name);
}
export async function fetchAll() {
  for (const n of [...Object.keys(FS), ...Object.keys(VS)]) {
    const { file, get } = about(n),
      to = path.join(DIR, file);
    if (existsSync(to)) continue;
    const res = await fetch(get);
    if (!res.ok) throw new Error(`${res.status} ${get}`);
    mkdirSync(path.dirname(to), { recursive: true });
    writeFileSync(to, Buffer.from(await res.arrayBuffer()));
    console.log('скачано', file);
  }
  for (const [dir] of Object.values(KENNEY))
    if (!existsSync(path.join(DIR, `kenney-${dir}/Audio`)))
      console.log(`вручную: https://kenney.nl/assets/${dir} → Download, распаковать в ${DIR}/kenney-${dir}`);
}
