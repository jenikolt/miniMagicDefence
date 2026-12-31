// Вожаки: выход, замах, приём, срыв, гибель. Замах — самое важное после удара по замку: пока он звучит, остальное отходит назад.
import { isBoss } from '../sim/bosses';
import type { BossKind, Enemy, SimEvent, State } from '../sim/schema';
import type { Engine } from './engine';
import type { RecordName } from './records';
import type { Voice } from './sky';
/** Уступка боя: на сколько секунд и насколько глубоко. */
const YIELD = { lord: [0.8, 0.7], omen: [0.4, 0.55], trick: [0.3, 0.65], die: [0.45, 0.65] } as const;
/** Замах узнают за это время: столько начало остаётся в полной силе, а новое важное помельче звучит вполголоса. */
const FRESH = 0.7;
/** Меньше остатка замаха предупреждать поздно. */
const LATE = 0.25;
/** Двое вожаков выходят порознь на слух, с. */
const APART = 1.9;
/** Замахи: им уступают все, кроме удара по замку. */
export const OMENS = new Set<string>(['omen_warlord', 'omen_brood', 'omen_wyrm', 'omen_mole']);
/** Кто отходит назад под замахом. Удара по замку и набата здесь нет. */
const UNDER = new Set<string>(
  ['cast_meteor', 'impact', 'cast_quake', 'cast_dome', 'cast_tide', 'dome_hit', 'broken', 'relay_down', 'cut', 'rise', 'surface', 'boulder', 'wave', 'source', 'crystal', 'lock', 'hungry'].concat(
    ['built', 'built_ray', 'built_gale', 'built_depth', 'upgraded', 'upgraded_way', 'relay_up', 'crest', 'repaired'],
    ['warlord', 'brood', 'wyrm', 'mole'].flatMap(k => [`lord_${k}`, `trick_${k}`, `die_${k}`]),
  ),
);
export class Lords {
  /** Есть ли живой вожак: музыка тревожнее. */
  alive = false;
  /** Чей замах звучит: номер врага → запись. */
  private omens = new Map<number, RecordName>();
  /** Ещё не представленные: выйти могли двое сразу. */
  private guests: { kind: BossKind; x: number; z: number }[] = [];
  private clock = 0;
  private met = -9;
  private said = -9;
  constructor(
    private e: Engine,
    private v: Voice,
  ) {}
  level() {
    // замах из продолженной партии прозвучит снова: его найдёт update
    this.omens.clear();
    this.guests.length = 0;
    this.met = this.said = -9;
    this.alive = false;
  }
  /** Во сколько раз тише начать звук n: под свежим замахом важное помельче отходит. */
  under(n: string) {
    return this.clock - this.said < FRESH && UNDER.has(n) ? 0.75 : 1;
  }
  /** true — событие озвучено здесь целиком. */
  hear(e: SimEvent, s: State): boolean {
    if (e.e === 'spawn') {
      const q = s.enemies.find(x => x.id === e.enemy);
      if (q && isBoss(q.kind)) {
        this.guests.push({ kind: q.kind, x: q.x, z: q.z });
        this.greet();
      }
      return true;
    }
    if (e.e === 'death') {
      if (!isBoss(e.kind)) return false;
      this.drop(e.enemy);
      this.guests = this.guests.filter(g => g.kind !== e.kind);
      this.say(`die_${e.kind}`, YIELD.die, e.x, e.z);
      return true;
    }
    // башню сломали посреди замаха: он уже узнан и на миг расступается
    if (e.e === 'gone' && e.why === 'broken' && this.omens.size) this.e.bow(OMENS, 0.45, 0.4);
    if (e.e !== 'trick') return false;
    const q = s.enemies.find(x => x.id === e.enemy);
    if (e.stage === 'omen') {
      if (q) this.warn(q);
      return true;
    }
    this.drop(e.enemy);
    // рог и вой слышны от вожака, удар Змея и Крота — у башни
    if (e.stage === 'strike') this.say(`trick_${e.kind}`, YIELD.trick, e.at.x, e.at.z);
    else this.v.play(`balk_${e.kind}`, 'main', 1, 1, this.clear(q?.x ?? e.at.x, q?.z ?? e.at.z));
    return true;
  }
  update(dt: number, s: State, run: boolean) {
    this.clock += dt;
    this.alive = false;
    if (!run) {
      // на паузе замах молчит, а после неё предупредит заново
      for (const id of this.omens.keys()) this.drop(id);
      return;
    }
    for (const id of this.omens.keys()) {
      const q = s.enemies.find(x => x.id === id);
      if (!q || q.omen <= 0) this.drop(id);
    }
    for (const q of s.enemies)
      if (isBoss(q.kind) && q.hp > 0) {
        this.alive = true;
        // не нашлось голоса или партия продолжена посреди замаха
        if (q.omen > LATE && !this.omens.has(q.id)) this.warn(q);
      }
    if (this.guests.length) this.greet();
  }
  private greet() {
    if (this.clock - this.met < APART) return;
    const g = this.guests[0];
    if (!this.say(`lord_${g.kind}`, YIELD.lord, g.x, g.z)) return;
    this.guests.shift();
    this.met = this.clock;
  }
  private warn(q: Enemy) {
    const n = `omen_${q.kind as BossKind}` as const,
      // второй замах поверх первого: тот уже узнан
      twin = this.clock - this.said < FRESH;
    if (!this.v.play(n, 'main', twin ? 0.85 : 1, 1, this.clear(q.x, q.z))) return;
    this.omens.set(q.id, n);
    this.said = this.clock;
    this.v.urgent();
    this.e.duck(...YIELD.omen);
    this.e.bow(UNDER, FRESH, 0.45);
  }
  /** Замах кончился: приём, срыв, купол или смерть. */
  private drop(id: number) {
    const n = this.omens.get(id);
    if (!n) return;
    this.omens.delete(id);
    this.e.stop(n, 0.03);
  }
  private say(n: RecordName, [sec, deep]: readonly [number, number], x: number, z: number) {
    if (!this.v.play(n, 'main', 1, 1, this.clear(x, z))) return false;
    this.e.yield(sec, deep);
    return true;
  }
  /** Вожак за краем кадра и в тумане слышен ясно, со своей стороны. */
  private clear(x: number, z: number) {
    const at = this.v.at(x, z, 1, 0.9);
    at.lp = 20000;
    return at;
  }
}
