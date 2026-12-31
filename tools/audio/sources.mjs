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
  swish: [395019, 'dev', 'deleted_user_6479820', 'Long, Medium Swish.mp3'],
  multi: [394103, 'dev', 'deleted_user_6479820', 'Multi- Swish'],
  whistle: [400992, 'dev', 'UrsaDaBear', 'Winter Winds'],
  glove1: [330965, 'dev', 'Adam_N', 'Bird Flap B 02.wav'],
  glove2: [330966, 'dev', 'Adam_N', 'Bird Flap B 01.wav'],
  glove3: [330964, 'dev', 'Adam_N', 'Bird Flap B 03.wav'],
  towel: [330967, 'dev', 'Adam_N', 'Bird Flap B 05.wav'],
  ground: [389665, 'dev', 'TylerAM', 'Thump; close.wav'],
  mattress: [400997, 'dev', 'eardeer', 'Deep Thumps.wav'],
  scuff: [432686, 'dev', 'Vortichez', 'Boots gravel wind'],
  gravel: [398778, 'dev', 'Anthousai', 'footsteps - gravel 01.wav'],
  dirtrun: [319224, 'dev', 'worthahep88', 'Running in place Dirt Tennis Shoes.wav'],
  furnace: [387924, 'dev', 'Aegersum', 'Fire -massive no cracking.wav'],
  bang: [415333, 'dev', 'harleto', 'bang.wav'],
  impact: [430977, 'dev', 'AudioPapkin', 'Big impact.wav'],
  sea: [425073, 'dev', 'hmilleo', 'sea 02.wav'],
  bucket: [417752, 'dev', 'wormer2', 'Water splash, emptying a bucket 6'],
  bowl1: [421829, 'dev', 'dersinnsspace', 'Tibetan bowl_center hit.wav'],
  bowl2: [417117, 'dev', 'dersinnsspace', 'Tibetan bowl_left hit.wav'],
  gulps: [418853, 'dev', 'Wizage', 'clean wet gulps.wav'],
  slurp: [167454, 'dev', 'Kneedless', 'gurgle then slurp.wav'],
  burp1: [399765, 'dev', 'tehteho', 'Burp 7'],
  burp2: [399766, 'dev', 'tehteho', 'Burp 4'],
  bubbling: [423959, 'dev', 'Infernus2', 'Bubbling'],
  baste: [209576, 'dev', 'Zott820', 'Baste Gurgle'],
  cork: [434143, 'dev', 'mfearnley', 'Cork pop.wav'],
  icebreak: [406071, 'dev', 'Anthousai', 'water - ice - cooler - dropping a chunk of ice into cooler 03.wav'],
  fence: [400653, 'dev', 'LampEight', 'Wood panel small snap crack prise'],
  gasflow: [386384, 'dev', 'ldezem', 'Torch - Gas flow'],
  wolf: [398430, 'dev', 'NaturesTemper', 'Wolf howl'],
  whines: [208031, 'dev', 'Mewsel', 'Chihuahua Whines'],
  crying: [127111, 'dev', 'Grigore', 'Dog Crying for a Hug.wav'],
  mastiff: [341178, 'dev', 'pnthr', 'Growling Beast'],
  snarl: [369590, 'dev', 'taure', 'Snar_Sniffl.wav'],
  inhale: [394732, 'dev', 'inseedee', 'inhale'],
  gasp: [65620, 'dev', 'otherthings', 'Inhale_10115a.wav'],
  hiss: [343928, 'dev', 'Reitanna', 'hiss3.wav'],
  dragon: [320345, 'dev', 'syrvive', 'Dino Hiss Dragon Roar'],
  giant: [410343, 'dev', 'waxsocks', 'Roar.wav'],
  bough: [354097, 'dev', 'Bini_trns', 'rip of a rotten bough, close up, H6.wav'],
  snap: [183453, 'dev', 'corkscr3w', 'Wood Crack 1'],
  branch: [109359, 'dev', 'SoundCollectah', 'wood breaking.aiff'],
  icecrack: [177214, 'dev', 'ecfike', 'Ice Crack 8.wav'],
  icesheet: [263905, 'dev', 'JarredGibb', 'Ice 1'],
};
/** Наборы Versilian Studios: [репозиторий, путь]. */
const IDIO = 'Idiophones/Struck Idiophones',
  VS = {
    rubbedD: ['VCSL', 'Idiophones/Friction Idiophones/Wine Glasses/Sustains/Fast/glass4_D5_Fast_1_Main.wav'],
    chime: ['VCSL', `${IDIO}/Hand Chimes/sus_A4_r01_main.wav`],
    mark: ['VCSL', `${IDIO}/Mark Trees/Legacy/windchimes_asc1.wav`],
    drum1: ['VCSL', 'Membranophones/Struck Membranophones/Bass Drum 1/BDrumNew_hit_v7_rr1_Sum.wav'],
    drum2: ['VCSL', 'Membranophones/Struck Membranophones/Bass Drum 1/BDrumNew_hit_v7_rr2_Sum.wav'],
    psaltery: ['VCSL', 'Chordophones/Zithers/Psaltery, Bowed and Plucked/LongBow/BowedPsaltery_D4_Main_LongBow_rr1.wav'],
    psalteryHigh: ['VCSL', 'Chordophones/Zithers/Psaltery, Bowed and Plucked/LongBow/BowedPsaltery_D5_Main_LongBow_rr2.wav'],
    pluck: ['VCSL', 'Chordophones/Zithers/Psaltery, Bowed and Plucked/Pluck/BowedPsaltery_D5_Main_Pluck_rr1.wav'],
    ocarina: ['VCSL', 'Aerophones/Edge-blown Aerophones/Ocarina, Small/Staccato/ocarina_D5_staccato0.wav'],
    bark: ['VCSL', 'Aerophones/Lip Aerophones/Didgeridoo/Didgeridoo1_Bark1_Main_rr3.wav'],
    drone: ['VCSL', 'Aerophones/Lip Aerophones/Didgeridoo/Didgeridoo1_Sus8_Main.wav'],
    ratchet: ['VCSL', `${IDIO}/Ratchet/Ratchet1_Crank_rr1_Mid.wav`],
    vibraslap: ['VCSL', `${IDIO}/Vibraslap/Legacy/vibraslap_rr1.wav`],
    frame1: ['VCSL', 'Membranophones/Struck Membranophones/Frame Drum/HDrumL_HitMuted_v3_rr1_Sum.wav'],
    frame2: ['VCSL', 'Membranophones/Struck Membranophones/Frame Drum/HDrumL_HitMuted_v3_rr2_Sum.wav'],
    logdrum: ['VCSL', `${IDIO}/Slit Drum/LogDrumLo_MedM_v3_rr1_Sum.wav`],
    timpani: ['VCSL', 'Membranophones/Struck Membranophones/Timpani 1/Hit/Timpani1_Hit_v4_rr1_Sum.wav'],
    hornD: ['VSCO-2-CE', 'Brass/F Horn/sus/MOHorn_sus_D2_v4_1.wav'],
    hornA: ['VSCO-2-CE', 'Brass/F Horn/sus/MOHorn_sus_A2_v3_1.wav'],
    hornSoft: ['VSCO-2-CE', 'Brass/F Horn/sus/MOHorn_sus_D2_v2_1.wav'],
    trombone: ['VSCO-2-CE', 'Brass/Tenor Trombone/sus/tenortbn_sus_D2_v3_1.wav'],
    warD: ['VSCO-2-CE', 'Brass/OldTrombone/Sustain/Trombone_Sustain_D3_v5_1.wav'],
    warA: ['VSCO-2-CE', 'Brass/OldTrombone/Sustain/Trombone_Sustain_A2_v5_1.wav'],
    warLow: ['VSCO-2-CE', 'Brass/OldTrombone/Sustain/Trombone_Sustain_D2_v5_1.wav'],
    warFall: ['VSCO-2-CE', 'Brass/OldTrombone/Fall/Trombone_Fall_D2_3.wav'],
    warDrop: ['VSCO-2-CE', 'Brass/OldTrombone/Fall/Trombone_Fall_A2_1.wav'],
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
