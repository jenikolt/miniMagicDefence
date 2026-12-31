// Повадки фигур: полёт, падение, выход из-под земли, замах к мигу удара, глоток, взмах посохом. Только числа — рисует foes.ts.
// Всё выводится из State и игрового времени: на паузе стоит, после загрузки посреди волны продолжается с того же места.
import meta from '../../assets/sprites/enemies.json';
import { FLY_Y } from '../core/layout';
import { clamp, damp, ease } from '../core/anim';
import { RAGE, TRICK } from '../sim/numbers';
import type { BossKind, Enemy, EnemyKind } from '../sim/schema';
import type { Roofs } from './roofs';
const { walk: WALK, hit: HIT, die: DIE } = meta;
/** Доля удара до касания: кадр 3 из 9. */
export const TOUCH = 3 / HIT + 1e-3;
interface Habit {
  /** Клеток за полный круг шага: столько проходит стоящая ступня, иначе ноги скользят. Летун машет по часам. */
  stride: number;
  /** Секунд замаха до касания и возврата после. Нет — удар начинается с касанием (первые трое, как было). */
  cue?: { wind: number; back: number };
  /** Тень относительно пехотинца. */
  shade: number;
  /** Кадр гибели, на котором лежит оглушённый. */
  lies: number;
  /** 0..1 — как высоко подбрасывает дрожь земли. */
  hop: number;
  /** Живёт в воздухе: насколько выше летуна держится и взмахов в секунду. */
  air?: { up: number; flaps: number };
}
export const HABIT: Record<EnemyKind, Habit> = {
  infantry: { stride: 1.16, shade: 1, lies: DIE - 1, hop: 0.8 },
  pack: { stride: 1.05, shade: 1, lies: DIE - 1, hop: 1 },
  armor: { stride: 0.8, shade: 1, lies: 5, hop: 0.4 },
  flyer: { stride: 1, cue: { wind: 0.3, back: 0.45 }, shade: 1.15, lies: DIE - 1, hop: 0, air: { up: 0, flaps: 1.7 } },
  digger: { stride: 0.8, cue: { wind: 0.22, back: 0.4 }, shade: 1.05, lies: DIE - 1, hop: 0.7 },
  siege: { stride: 0.9, cue: { wind: 0.7, back: 1.3 }, shade: 1.5, lies: 2, hop: 0.3 },
  leech: { stride: 1, cue: { wind: 0.2, back: 0.4 }, shade: 1.1, lies: DIE - 1, hop: 0.7 },
  shaman: { stride: 1.1, cue: { wind: 0.25, back: 0.5 }, shade: 1, lies: DIE - 1, hop: 0.7 },
  warlord: { stride: 1.25, cue: { wind: 0.5, back: 0.8 }, shade: 2, lies: 5, hop: 0.25 },
  brood: { stride: 1.04, cue: { wind: 0.3, back: 0.5 }, shade: 2.2, lies: 4, hop: 0.3 },
  wyrm: { stride: 1.4, cue: { wind: 0.4, back: 0.6 }, shade: 2.2, lies: DIE - 1, hop: 0, air: { up: 0.45, flaps: 0.65 } },
  mole: { stride: 0.88, cue: { wind: 0.4, back: 0.6 }, shade: 2.2, lies: 5, hop: 0.2 },
};
const GRAVITY = 9,
  /** Насколько пикирует, клеток вниз и вперёд. */
  DIVE = 0.75,
  LUNGE = 0.35,
  /** Взмах посоха шамана: подъём, держит, опускает — секунды конца каждой части. */
  CALL = [0.1, 0.65, 1],
  /** Замах вожака: кадры до приёма, потом кадр приёма и возврат; секунд на приём и на возврат. */
  WIND = 6,
  HOLD = [3, 4, 5, 4],
  BLOW = 0.28,
  EASE = 0.22;
/** Движение одной фигуры сверх правил. */
export class Moves {
  y = 0;
  /** Земля под фигурой: здесь тень. */
  ground = 0;
  shx = 0;
  shz = 0;
  /** Падает или подброшен: высоту ведёт тяжесть. */
  loose = false;
  vy = 0;
  /** 0 — на поверхности, 1 — целиком под землёй. */
  sink = 0;
  /** 0 — стоит, 1 — лежит. */
  lie = 0;
  down = 0;
  /** 0..1 по ходу удара; −1 — не бьёт. */
  hit = -1;
  drink = 0;
  drinks = false;
  /** Секунд с начала взмаха посохом; −1 — нет. */
  call = -1;
  fed = 0;
  /** Сдвиг вдоль взгляда: выпад, отдача. */
  push = 0;
  /** Накал магии на спрайте. */
  glow = 0;
  /** 0..1 — замах приёма, дальше секунды после приёма; −1 — нет. */
  cast = -1;
  /** Приём ещё впереди. */
  private wound = false;
  readonly air: boolean;
  private clock: number;
  constructor(
    private kind: EnemyKind,
    private id: number,
    public layer: Enemy['layer'],
    private roofs: Roofs,
    /** Кадров замаха в листе; 0 — нет, замах показан ударом. */
    private casts = 0,
  ) {
    this.air = !!HABIT[kind].air;
    this.clock = (id * 0.618) % 1;
  }
  /** Сразу на место: новая фигура или загруженная партия. */
  settle(e: Enemy) {
    this.shx = e.x;
    this.shz = e.z;
    this.ground = this.floor(e.x, e.z);
    this.sink = e.layer === 'under' ? 1 : 0;
    this.lie = e.down > 0 ? 1 : 0;
    this.drink = e.prey === 'beam' ? 1 : 0;
    this.down = e.down;
    this.y = e.layer === 'air' ? this.height(e.x, e.z, 0, 0) : this.ground;
    this.take(e);
  }
  private floor(x: number, z: number) {
    return this.air ? this.roofs.floor(x, z) : this.roofs.ground(x, z);
  }
  /** Высота полёта: смотрит вперёд, чтобы подняться до холма, а не сквозь него. */
  private height(x: number, z: number, ax: number, az: number) {
    const r = this.roofs,
      up = HABIT[this.kind].air?.up ?? 0,
      own = up ? 0 : (((this.id * 0.618) % 1) - 0.5) * 0.4,
      fly = FLY_Y + up;
    return own + Math.max(r.sky(x, z, fly), r.sky(x + ax * 0.9, z + az * 0.9, fly), r.sky(x + ax * 1.7, z + az * 1.7, fly));
  }
  private toss(v: number) {
    this.vy = v;
    this.loose = true;
  }
  /** Шаг правил прошёл. */
  take(e: Enemy) {
    const was = this.layer,
      h = HABIT[this.kind];
    if (was !== e.layer) {
      this.layer = e.layer;
      // сбит — падает с той высоты, где был; выброшен дрожью — вылетает дугой
      if (was === 'air') this.toss(0);
      if (was === 'under' && e.down > 0) this.toss(3.4);
      if (e.layer !== 'ground') this.hit = -1;
    } else if (e.down > 0 && this.down <= 0 && !this.loose && e.layer === 'ground') this.toss(1.9 * h.hop);
    this.down = e.down;
    this.drinks = e.prey === 'beam';
    this.fed = e.fed;
    this.wind(e);
    if (!h.cue) return;
    if (e.act !== 'hit' || this.drinks || e.down > 0) {
      if (this.hit < TOUCH) this.hit = -1;
      return;
    }
    // замах отсчитан от перезарядки, поэтому касание приходится точно на strike и lob
    const k = 1 - e.reload / (e.chill > 0 ? 0.6 : e.rage > 0 ? RAGE.hit : 1) / h.cue.wind;
    if (k > 0) this.hit < TOUCH && (this.hit = k * TOUCH * 0.99);
    else if (this.hit >= 0 && this.hit < TOUCH) this.hit = TOUCH;
  }
  /** Замах идёт по omen из State; идущий Крот не останавливается, поэтому вскидывается в последний миг. */
  private wind(e: Enemy) {
    if (e.omen > 0) {
      const all = TRICK[this.kind as BossKind].omen,
        run = e.act === 'walk' ? Math.min(0.5, all) : all;
      this.wound = e.layer !== 'under';
      this.cast = this.wound && e.omen <= run ? 1 - e.omen / run : -1;
    } else if (this.wound) {
      // приём сработал или сорван: сорванный падает прямо из позы замаха
      this.wound = false;
      this.cast = e.down > 0 || e.layer === 'under' ? this.cast : 1;
    }
  }
  strike() {
    if (!HABIT[this.kind].cue) this.hit = 0;
  }
  shield() {
    this.call = 0;
  }
  die() {
    // убитого под землёй выбрасывает наверх
    if (this.layer === 'under') this.toss(3);
    else if (this.layer === 'air') this.toss(0.6);
  }
  update(game: number, x: number, z: number, dir: number, walks: boolean, dead: boolean) {
    const h = HABIT[this.kind],
      fly = this.layer === 'air' && !dead,
      far = this.air;
    this.clock += game;
    this.shx = far ? damp(this.shx, x, 7, game) : x;
    this.shz = far ? damp(this.shz, z, 7, game) : z;
    this.ground = this.floor(this.shx, this.shz);
    // удар
    if (this.hit >= 0 && (!h.cue || this.hit >= TOUCH) && (this.hit += h.cue ? (game * (1 - TOUCH)) / h.cue.back : game * 1.9) >= 1) this.hit = -1;
    const swing = this.hit < 0 ? 0 : this.hit < TOUCH ? ease.in(this.hit / TOUCH) : 1 - ease.io((this.hit - TOUCH) / (1 - TOUCH));
    this.push = far && fly ? swing * LUNGE : this.kind === 'siege' && this.hit >= TOUCH ? -0.16 * swing : this.kind === 'digger' ? swing * 0.12 : 0;
    if (this.cast >= 1 && (this.cast += game) > 1 + BLOW + EASE) this.cast = -1;
    else if (this.cast >= 0 && !this.wound && this.cast < 1 && this.lie > 0.9) this.cast = -1;
    // высота
    if (fly) {
      const s = walks ? Math.sin(dir) : 0,
        c = walks ? Math.cos(dir) : 0,
        to = this.height(x, z, s, c);
      this.y = damp(this.y, to, to > this.y ? 4 : 2.4, this.lie > 0.4 ? 0 : game);
    } else if (this.loose) {
      const g = this.floor(x, z);
      this.vy -= GRAVITY * game;
      this.y += this.vy * game;
      if (this.y <= g) {
        this.y = g;
        if (this.vy < -3) this.vy *= -0.24;
        else {
          this.vy = 0;
          this.loose = false;
        }
      }
    } else this.y = damp(this.y, this.floor(x, z), 14, game);
    // выход и уход под землю
    const deep = this.layer === 'under' && !dead;
    this.sink = clamp(this.sink + (deep ? game / 0.4 : -game / (dead || this.down > 0 ? 0.12 : 0.45)), 0, 1);
    // лежит, пока оглушён; встаёт за треть секунды до конца
    this.lie = clamp(this.lie + (this.down > 0.3 || (dead && this.lie > 0) ? game / 0.22 : -game / 0.3), 0, 1);
    this.drink = clamp(this.drink + (this.drinks && !dead ? game / 0.3 : -game / 0.35), 0, 1);
    if (this.call >= 0 && (this.call += game) > CALL[2]) this.call = -1;
    const raised = this.call < 0 ? 0 : this.call < CALL[1] ? 1 : 1 - (this.call - CALL[1]) / (CALL[2] - CALL[1]);
    // кольца на горле Змея и так цвета маны: разожжённые, они сливались в белую полосу
    this.glow = dead ? 0 : this.casts && this.cast >= 0 ? (this.kind === 'wyrm' ? 0.3 : 1) * (this.cast < 1 ? this.cast * 0.3 : 0.6 * (1 - (this.cast - 1) / (BLOW + EASE))) : this.kind === 'leech' ? Math.min(1, this.fed / 28) * 0.12 + this.drink * (0.2 + 0.12 * Math.sin(this.clock * 11)) : raised * 1.2;
  }
  /** Добавка к высоте картинки: покачивание в такт крыльям и пике. */
  bob(flap: number) {
    if (this.layer !== 'air') return 0;
    const dive = this.hit < 0 ? 0 : this.hit < TOUCH ? ease.in(this.hit / TOUCH) : 1 - ease.io((this.hit - TOUCH) / (1 - TOUCH));
    return -Math.cos(flap * Math.PI * 2) * 0.07 + Math.sin(this.clock * 1.7 + this.id) * 0.08 - dive * DIVE;
  }
  /** Взмахов в секунду: взлетая и поднимаясь, машет чаще. */
  flaps() {
    const f = HABIT[this.kind].air?.flaps ?? 0;
    return this.layer !== 'air' ? 0 : this.lie > 0 ? f * 1.8 : f;
  }
  /** Кадр замаха: вскидывается быстро, держит до самого приёма. */
  private swing() {
    const c = this.cast,
      k = c < 1 ? Math.min(WIND - 1, Math.floor(ease.out(c) * WIND)) : 0;
    if (!this.casts) return WALK + (c < 1 ? Math.min(2, k >> 1) : 4);
    if (c >= 1) return WALK + HIT + DIE + (c < 1 + BLOW ? WIND : WIND + 1);
    // вошёл в позу за кадры 0–2, дальше держит: 3–4–5–4 по кругу
    return WALK + HIT + DIE + (k < HOLD[0] || !this.wound ? k : HOLD[Math.floor(this.clock * 7) & 3]);
  }
  /** Кадр в строке направления. */
  pose(walk: number, dead: number) {
    const h = HABIT[this.kind],
      // летун падает, сложив крылья, и раскидывает их уже на земле
      falls = this.air && this.loose && this.y > this.ground + 0.12 ? 3 : DIE - 1,
      laid = Math.min(falls, Math.round(this.lie * h.lies));
    if (dead >= 0) return WALK + HIT + Math.max(laid, Math.min(falls, Math.floor(dead * (this.casts ? 9 : 18))));
    if (laid > 0) return WALK + HIT + laid;
    if (this.sink > 0) return WALK + (this.layer === 'under' ? Math.floor(this.sink * 2 * HIT) % HIT : 2 + Math.floor((1 - this.sink) * 1.99));
    if (this.cast >= 0) return this.swing();
    if (this.call >= 0) return WALK + (this.call < CALL[0] ? 1 + Math.floor((this.call / CALL[0]) * 2) : this.call < CALL[1] ? 3 + (Math.floor(this.call * 9) & 1) : Math.min(HIT - 1, 5 + Math.floor(((this.call - CALL[1]) / (CALL[2] - CALL[1])) * 4)));
    if (this.drink > 0) return WALK + (this.drink < 1 ? (this.drinks ? Math.floor(this.drink * 3) : HIT - 1 - Math.floor(this.drink * 3)) : 3 + Math.floor(((this.clock * 1.6) % 1) * 3));
    if (this.hit >= 0) return WALK + Math.min(HIT - 1, Math.floor(this.hit * HIT));
    return Math.floor(walk * WALK) % WALK;
  }
}
