// Рука игрока: выбор башни и клетки, лучи, команды. Интерфейс читает поля и зовёт методы, правила — ctx.sim.
import { rally } from '../sim/rally';
import { STEP } from '../sim/schema';
import * as THREE from 'three';
import type { Ctx } from '../core/types';
import type { Cell, Command, Crystal, Path, Relay, Result, SpellKind, State, Tower, TowerKind } from '../sim/schema';
import type { Hands } from '../core/input';
import { RELAY_TOP, TOWER_TOP, groundY } from '../core/layout';
import { bestKind, bestSlot, hint } from '../sim/hint';
import { Overlay } from './overlay';
export type Tool = TowerKind | 'relay';
/** tower — и башня, и ретранслятор: номера общие. */
export type Sel = { tower: number } | { crystal: number } | 'castle' | null;
/** Радиус подбора башни или кристалла под пальцем, CSS-пиксели. */
const REACH = 30;
/** Башня на развилке: выросла до третьего уровня или пришла из старой партии без пути. */
export const forks = (t: Tower) => t.level === 2 || (t.level > 2 && !t.path);
export class Play implements Hands {
  /** Что строим; cell — куда примерились. */
  tool: Tool | null = null;
  cell: Cell | null = null;
  sel: Sel = null;
  /** Заклинание в руке; spot — куда примерились мышью; book — открыта полка заклинаний. */
  spell: SpellKind | null = null;
  spot: { x: number; z: number } | null = null;
  book = false;
  /** Что сейчас советует подсказка: полка покажет эту карточку, даже если её ещё не открывали. */
  advised: TowerKind | 'spell' | null = null;
  /** Тянем луч этого кристалла. */
  pulling: number | null = null;
  /** Башня под протянутым лучом. */
  over: number | null = null;
  say: (text: string, bad?: boolean) => void = () => {};
  log: (kind: string, ...data: unknown[]) => void = () => {};
  /** Selects the castle and brings the camera to it; the HUD sets it. */
  lead: () => void = () => {};
  /** Что-то сделано: гасим отложенную подсказку. */
  acted = 0;
  /** Что сейчас советует подсказка: под её меткой выбираем именно это. */
  wish: { sel: Sel; x: number; y: number; z: number } | null = null;
  /** Где нарисована метка этой цели: у края экрана она прижата и стоит не там, где башня. */
  wishAt: { x: number; y: number } | null = null;
  /** Сколько раз уже сказано, что новой башне не хватило луча. */
  private told = 0;
  enabled = false;
  private overlay: Overlay;
  private v = new THREE.Vector3();
  constructor(private ctx: Ctx) {
    this.overlay = new Overlay(ctx);
  }
  get s(): State {
    return this.ctx.sim.state;
  }
  tower(id: number | null) {
    return id === null ? null : (this.s.towers.find(t => t.id === id) ?? null);
  }
  relay(id: number | null): Relay | null {
    return id === null ? null : (this.s.relays.find(t => t.id === id) ?? null);
  }
  /** Выбран летящий замок: следующее касание карты скажет, куда лететь. */
  get helm() {
    return this.sel === 'castle' && this.s.roam?.since != null && this.s.roam.lift >= 1;
  }
  get picked(): Tower | null {
    const s = this.sel;
    return s && s !== 'castle' && 'tower' in s ? this.tower(s.tower) : null;
  }
  get mast(): Relay | null {
    const s = this.sel;
    return s && s !== 'castle' && 'tower' in s ? this.relay(s.tower) : null;
  }
  get gem(): Crystal | null {
    const s = this.sel;
    return s && s !== 'castle' && 'crystal' in s ? (this.s.crystals.find(c => c.id === s.crystal) ?? null) : null;
  }
  reset() {
    this.tool = this.cell = this.sel = this.pulling = this.over = this.spell = this.spot = this.advised = null;
    this.book = false;
    this.rallied = -1e9;
  }
  /** Улучшить. На развилке без пути правила откажут словами: выбор за игроком. */
  upgrade(id: number, path?: Path) {
    return this.do({ do: 'upgrade', tower: id, ...(path ? { path } : {}) });
  }
  do(c: Command): Result {
    const r = this.ctx.sim.act(c);
    if (!r.ok) {
      this.refuse(c, r.why);
    } else {
      this.log('do', c);
      this.acted++;
    }
    if (this.ctx.run.paused) this.ctx.flush();
    return r;
  }
  /** Отказ: слова и звук; у закрытого луча звук свой. */
  private refuse(c: Command, why: string) {
    const to = c.do === 'relay' ? c.cell : c.do === 'aim' && c.tower !== null ? (this.tower(c.tower) ?? this.relay(c.tower))?.cell : null;
    this.log('no', c, why);
    this.say(why, true);
    this.ctx.events.emit('ui', to && !this.taken(to) === (c.do === 'relay') && !this.ctx.sim.route(to) ? 'blocked' : 'deny');
  }
  plan(kind: Tool, cell: Cell): Command {
    return kind === 'relay' ? { do: 'relay', cell } : { do: 'build', kind, cell };
  }
  pickTool(k: Tool | null) {
    this.tool = this.tool === k ? null : k;
    this.cell = null;
    this.sel = this.spell = null;
    this.book = false;
    this.log('tool', this.tool);
    this.ctx.events.emit('ui', this.tool ? 'pick' : 'close');
  }
  openBook(on = !this.book) {
    this.tool = this.cell = this.sel = this.spell = null;
    this.book = on;
    this.log('book', on);
    this.ctx.events.emit('ui', on ? 'open' : 'close');
  }
  pickSpell(k: SpellKind | null) {
    if (k && k !== this.spell) {
      const m = this.ctx.sim.level.castle,
        r = this.ctx.sim.can({ do: 'cast', spell: k, at: { x: m.x + 0.5, z: m.z + 0.5 } });
      if (!r.ok) {
        this.log('no', { do: 'cast', spell: k }, r.why);
        this.say(r.why, true);
        this.ctx.events.emit('ui', 'deny');
        return;
      }
    }
    this.spell = this.spell === k ? null : k;
    this.tool = this.cell = this.sel = this.spot = null;
    this.book = false;
    this.log('spell', this.spell);
    this.ctx.events.emit('ui', this.spell ? 'pick' : 'close');
  }
  /** Приливу место не нужно. */
  cast(at: { x: number; z: number } | null) {
    if (!this.spell || (!at && this.spell !== 'tide')) return;
    if (this.do({ do: 'cast', spell: this.spell, at: at ?? undefined }).ok) this.spell = this.spot = null;
  }
  select(s: Sel) {
    if (JSON.stringify(s) === JSON.stringify(this.sel)) s = null;
    if (s || this.sel) this.ctx.events.emit('ui', s ? 'open' : 'close');
    if (s || this.sel) this.log('sel', s);
    this.sel = s;
    this.spot = null;
    if (s) {
      this.tool = this.cell = this.spell = null;
      this.book = false;
    }
  }
  cancel() {
    if (this.pulling !== null) this.drop(0, 0, true);
    else if (this.spell) this.pickSpell(null);
    else if (this.book) this.openBook(false);
    else if (this.cell && this.tool) this.cell = null;
    else if (this.tool) this.pickTool(null);
    else this.select(null);
  }
  confirm() {
    if (!this.tool || !this.cell) return;
    const r = this.do(this.plan(this.tool, this.cell));
    if (r.ok) {
      const t = this.tool === 'relay' ? null : this.s.towers.at(-1);
      if (t && this.told < 3 && this.ctx.sim.route(t.cell) && !this.beams(t.id).length && !this.s.relays.some(m => m.feeds.some(f => f.tower === t.id))) {
        this.told++;
        this.say('Все лучи заняты: башня постреляет и погаснет. В бою дайте ей луч или купите кристалл');
      }
      this.cell = null;
      this.tool = null;
    }
  }
  /** Свободное место на холме, которое сейчас нужнее всего. */
  freeSlot(): Cell | null {
    return bestSlot(this.ctx.sim, this.tool && this.tool !== 'relay' ? this.tool : bestKind(this.ctx.sim));
  }
  beams(tower: number) {
    return this.s.crystals.filter(c => c.tower === tower);
  }
  need(t: Tower) {
    return (t.hungry ? 2 : 0) + (this.close(t) ? 1.5 : 0) + 1 - t.mana / t.maxMana;
  }
  private close(t: Tower) {
    const r = this.ctx.sim.info(t.kind, t.level, this.height(t.cell), t.path).range;
    return this.s.enemies.some(e => Math.hypot(e.x - t.cell.x - 0.5, e.z - t.cell.z - 0.5) < r + 1.5);
  }
  /** Чей луч отдать: свободный, иначе у самой спокойной башни. */
  spare(tower: number): Crystal | null {
    // если этой башне советуют луч, берём именно его
    const h = hint(this.ctx.sim)?.command;
    if (h?.do === 'aim' && h.tower === tower) return this.s.crystals.find(c => c.id === h.crystal) ?? null;
    let best: Crystal | null = null,
      n0 = 1e9;
    for (const c of this.s.crystals) {
      if (c.tower === tower) continue;
      const t = this.tower(c.tower),
        n = t ? this.need(t) + (this.beams(t.id).length > 1 ? -1 : 0) : -9;
      if (n < n0) {
        n0 = n;
        best = c;
      }
    }
    return best;
  }
  /** Одно касание во время боя: дать башне ещё луч. */
  give(tower: number) {
    const c = this.spare(tower);
    // дело сделано — карточки башен снова на виду
    if (c && this.aim(c.id, tower).ok) this.sel = null;
  }
  private rallied = -1e9;
  /** Seconds of battle until the button works again; calm is free, a press that turns nothing costs nothing. */
  rallyLeft() {
    return this.s.phase === 'wave' ? Math.max(0, this.ctx.settings.rally - (this.s.tick - this.rallied) * STEP) : 0;
  }
  /** Every beam to the towers that fight now; before a wave, to those on its way. */
  rally() {
    if (this.s.phase === 'over') return;
    const near = this.s.phase === 'wave',
      left = Math.ceil(this.rallyLeft());
    this.log('rally', left);
    if (left > 0) {
      this.say(`Лучи к врагам: снова через ${left} с`, true);
      this.ctx.events.emit('ui', 'deny');
      return;
    }
    let n = 0;
    for (const q of rally(this.ctx.sim)) n += +this.aim(q.crystal, q.tower).ok;
    if (n && near) this.rallied = this.s.tick;
    if (n) this.say(`${near ? 'Лучи к врагам' : 'Лучи к следующей волне'}: повёрнуто ${n}`);
    else this.say(near && !this.s.towers.some(t => this.close(t)) ? 'Рядом с башнями врагов пока нет' : 'Лучи уже там, где нужны');
  }
  aim(crystal: number, tower: number | null) {
    return this.do({ do: 'aim', crystal, tower });
  }
  height(c: Cell) {
    const l = this.ctx.sim.level;
    return l.layers.height[c.z * l.size + c.x];
  }
  private near(x: number, y: number): Sel {
    const { stage, entities, sim } = this.ctx;
    let best: Sel = null,
      d0 = REACH;
    const look = (s: Sel, p: THREE.Vector3 | null, dy: number, k = 1) => {
      if (!p) return;
      const q = stage.project(p.x, p.y + dy, p.z),
        d = Math.hypot(q.x - x, q.y - y) * k;
      if (d < d0) {
        d0 = d;
        best = s;
      }
    };
    for (const t of sim.state.towers) {
      const p = entities.muzzle(t.id);
      look({ tower: t.id }, p, 0);
      look({ tower: t.id }, p, -0.9);
      look({ tower: t.id }, p, -1.7);
    }
    for (const r of sim.state.relays) {
      const p = entities.muzzle(r.id);
      look({ tower: r.id }, p, 0);
      look({ tower: r.id }, p, -0.9);
    }
    for (const c of sim.state.crystals) look({ crystal: c.id }, entities.crystal(c.id), 0, 1.15);
    return best;
  }
  private onCastle(x: number, y: number) {
    const { stage, entities } = this.ctx,
      m = entities.castle(),
      a = stage.project(m.x, m.y + 0.4, m.z),
      b = stage.project(m.x, m.y + 4.2, m.z),
      w = stage.project(m.x + 2.5, m.y, m.z - 2.5).x - a.x;
    return Math.abs(x - a.x) < w * 0.85 && y < a.y + w * 0.35 && y > b.y;
  }
  taken(c: Cell) {
    return this.s.towers.some(t => t.cell.x === c.x && t.cell.z === c.z) || this.s.relays.some(t => t.cell.x === c.x && t.cell.z === c.z);
  }
  /** Призрак луча кристалла к клетке: через ретрансляторы, а если дороги нет — прямо в утёс. */
  private trace(crystal: number, cell: Cell, end: THREE.Vector3) {
    const from = this.ctx.entities.crystal(crystal);
    if (!from) return this.ctx.fx.ghostBeam(null);
    const way = this.ctx.sim.route(cell),
      mid = (way ?? []).map(id => this.ctx.entities.muzzle(id)).filter((p): p is THREE.Vector3 => !!p);
    this.ctx.fx.ghostBeam([from, ...mid, end], !!way);
  }
  /** Клетка под пальцем с запасом: если она занята или негодна, берём ближайшую годную рядом. */
  private aimCell(x: number, y: number, slack: number): Cell | null {
    const hit = this.ctx.stage.pick(x, y);
    if (!hit) return null;
    const l = this.ctx.sim.level,
      ok = (c: Cell) => (l.layers.build[c.z * l.size + c.x] > 0 || (this.tool === 'relay' && this.crest(c))) && !this.taken(c);
    if (ok(hit.cell)) return hit.cell;
    let best: Cell | null = null,
      d0 = slack;
    for (let dz = -2; dz <= 2; dz++)
      for (let dx = -2; dx <= 2; dx++) {
        const c = { x: hit.cell.x + dx, z: hit.cell.z + dz };
        if (c.x < 0 || c.z < 0 || c.x >= this.ctx.sim.level.size || c.z >= this.ctx.sim.level.size) continue;
        const p = this.ctx.stage.project(c.x + 0.5, groundY(this.ctx.sim.level, c.x + 0.5, c.z + 0.5), c.z + 0.5),
          d = Math.hypot(p.x - x, p.y - y);
        if (d < d0 && ok(c)) {
          d0 = d;
          best = c;
        }
      }
    return best ?? hit.cell;
  }
  /** Куда целит палец: в башню или врага, если попал по их картинке, иначе в землю под ним. */
  private aimSpell(x: number, y: number): { x: number; z: number } | null {
    const { stage, entities, sim } = this.ctx;
    if (this.spell === 'dome') {
      const s = this.near(x, y),
        t = s && s !== 'castle' && 'tower' in s ? (this.tower(s.tower) ?? this.relay(s.tower)) : null;
      if (t) return { x: t.cell.x + 0.5, z: t.cell.z + 0.5 };
      if (this.onCastle(x, y)) {
        // по замку: к той стене, которую сейчас бьют ближе к пальцу
        let best: { x: number; z: number } | null = null,
          low = 1e9;
        for (const e of sim.state.enemies) {
          if (e.prey !== 'castle' || e.act !== 'hit') continue;
          const p = stage.project(e.x, 0.5, e.z),
            d = Math.hypot(p.x - x, p.y - y);
          if (d < low) {
            low = d;
            best = { x: e.x, z: e.z };
          }
        }
        if (best) return best;
      }
    } else {
      let best: { x: number; z: number } | null = null,
        low = 20;
      for (const e of sim.state.enemies) {
        const f = e.layer === 'under' ? null : entities.enemy(e.id);
        if (!f) continue;
        const p = stage.project(f.x, f.y + f.h / 2, f.z),
          d = Math.hypot(p.x - x, p.y - y);
        if (d < low) {
          low = d;
          best = { x: e.x, z: e.z };
        }
      }
      if (best) return best;
    }
    const at = stage.pick(x, y);
    return at && { x: at.x, z: at.z };
  }
  /** Темя утёса: сюда встаёт только призма. */
  crest(c: Cell) {
    return this.ctx.sim.level.hills.some(h => h.crest?.x === c.x && h.crest.z === c.z);
  }
  grab(x: number, y: number) {
    if (!this.enabled || this.tool || this.spell) return false;
    const s = this.near(x, y);
    if (!s || s === 'castle') return false;
    if ('crystal' in s) this.pulling = s.crystal;
    else {
      // тянем от башни: забираем её луч
      const b = this.beams(s.tower);
      if (!b.length) return false;
      this.pulling = b[b.length - 1].id;
    }
    this.log('grab', this.pulling);
    this.sel = null;
    this.over = null;
    this.ctx.events.emit('ui', 'pick');
    this.pull(x, y);
    return true;
  }
  pull(x: number, y: number) {
    if (this.pulling === null) return;
    const s = this.near(x, y);
    this.over = s && s !== 'castle' && 'tower' in s ? s.tower : null;
    const top = this.over !== null ? this.ctx.entities.muzzle(this.over) : null,
      at = this.ctx.stage.pick(x, y);
    if (top) this.v.copy(top);
    else if (at) this.v.set(at.x, groundY(this.ctx.sim.level, at.x, at.z) + 0.3, at.z);
    const goal = this.tower(this.over) ?? this.relay(this.over);
    this.trace(this.pulling, goal?.cell ?? { x: Math.floor(this.v.x), z: Math.floor(this.v.z) }, this.v);
  }
  drop(x: number, y: number, cancelled: boolean) {
    if (!cancelled) this.pull(x, y);
    const c = this.pulling,
      t = this.over;
    this.pulling = this.over = null;
    this.ctx.fx.ghostBeam(null);
    if (c !== null) this.log('drop', c, cancelled ? 'cancel' : t);
    if (c === null || cancelled) return;
    if (t !== null) this.aim(c, t);
    else this.say('Луч нужно довести до башни', true);
  }
  tap(x: number, y: number, touch: boolean) {
    if (!this.enabled) return;
    this.log('tap', Math.round(x), Math.round(y), +touch);
    if (this.spell) {
      this.cast(this.aimSpell(x, y));
      return;
    }
    const w = this.wish,
      q = w && this.ctx.stage.project(w.x, w.y, w.z),
      hit = (p: { x: number; y: number } | null) => !!p && Math.hypot(p.x - x, p.y - y) < 24,
      wished = w && (hit(q) || hit(this.wishAt)) ? w.sel : null;
    // касание метки важнее башни в руке
    if (wished) this.tool = this.cell = null;
    if (this.tool) {
      const c = this.aimCell(x, y, touch ? 34 : 16);
      if (!c) return;
      const same = this.cell && c.x === this.cell.x && c.z === this.cell.z;
      this.cell = c;
      const r = this.ctx.sim.can(this.plan(this.tool, c));
      if (!r.ok) this.refuse(this.plan(this.tool, c), r.why);
      else if (!touch || same) this.confirm();
      else this.ctx.events.emit('ui', 'tap');
      return;
    }
    const s = wished ?? this.near(x, y),
      gem = this.gem;
    if (gem && s && s !== 'castle' && 'tower' in s) {
      this.aim(gem.id, s.tower);
      this.sel = null;
      return;
    }
    // замок выбран и летает: касание земли — приказ лететь, касание самого замка закрывает карточку
    if (!s && this.helm && !this.onCastle(x, y)) {
      const to = this.ctx.stage.pick(x, y);
      if (to && this.do({ do: 'fly', to: { x: to.x, z: to.z } }).ok) {
        this.sel = this.spot = null;
        this.ctx.events.emit('ui', 'pick');
      }
      return;
    }
    const who = s ? null : this.who(x, y);
    if (who) return who();
    this.select(s ?? (this.onCastle(x, y) ? 'castle' : null));
  }
  hover(x: number | null, y: number) {
    if (this.enabled && this.spell) {
      this.spot = x === null ? null : this.aimSpell(x, y);
    }
    if (this.enabled && this.helm) this.spot = x === null ? null : this.ctx.stage.pick(x, y);
    if (!this.enabled || !this.tool) return;
    this.cell = x === null ? null : this.aimCell(x, y, 16);
  }
  onKey: (code: string) => boolean = () => false;
  /** Подпись отряда под пальцем: что открыть. Ставит панель боя. */
  who: (x: number, y: number) => (() => void) | null = () => null;
  key(code: string) {
    if (!this.enabled) return false;
    const n = { Digit1: 'spark', Digit2: 'flame', Digit3: 'frost', Digit4: 'relay', Digit5: 'ray', Digit6: 'gale', Digit7: 'depth' }[code] as Tool | undefined,
      m = { KeyQ: 'meteor', KeyE: 'quake', KeyR: 'dome', KeyT: 'tide' }[code] as SpellKind | undefined;
    if (n) this.pickTool(n);
    else if (m) this.pickSpell(m);
    else if (code === 'Enter' && this.spell === 'tide') this.cast(null);
    else if (code === 'Escape') this.cancel();
    else if (code === 'Enter' && this.tool && this.cell) this.confirm();
    else if (code === 'KeyU' && this.picked) this.upgrade(this.picked.id);
    else if ((code === 'KeyZ' || code === 'KeyC') && this.picked && forks(this.picked)) this.upgrade(this.picked.id, code === 'KeyZ' ? 'a' : 'b');
    else if (code === 'KeyV') this.rally();
    else if (code === 'KeyG' && this.s.roam) this.lead();
    else if (code === 'KeyF' && (this.picked ?? this.mast)) this.give((this.picked ?? this.mast)!.id);
    else return this.onKey(code);
    return true;
  }
  update(dt: number) {
    const { sim } = this.ctx,
      t = this.picked;
    if (this.sel && this.sel !== 'castle' && 'tower' in this.sel && !t && !this.mast) this.sel = null;
    // запас ушёл на лучи, пока игрок целился: иначе каждое касание отвечало бы отказом
    if (this.spell && this.s.store.mana < sim.spell(this.spell).cost - 1) {
      this.spell = this.spot = null;
      this.say('Запас ушёл на лучи: на заклинание не хватает', true);
    }
    const slots: Cell[] = [];
    if (this.tool)
      for (const h of sim.level.hills)
        for (const c of this.tool === 'relay' && h.crest ? [...h.slots, h.crest] : h.slots) if (!this.taken(c)) slots.push(c);
    const cell = this.tool ? this.cell : null,
      ok = !!cell && sim.can(this.plan(this.tool!, cell)).ok,
      mast = this.mast,
      range =
        (cell && this.tool === 'relay') || mast
          ? (mast ? mast.crest : this.crest(cell!))
            ? sim.crest.reach
            : sim.relay.reach
          : cell && this.tool && this.tool !== 'relay'
            ? sim.info(this.tool, 1, this.height(cell)).range
            : t
              ? sim.info(t.kind, t.level, this.height(t.cell), t.path).range
              : 0,
      // ретранслятору показываем, кому он раздаст ману
      feeds = cell && ok && this.tool === 'relay' ? sim.relayAt(cell).feeds : mast ? sim.relayAt(mast.cell).feeds : [],
      fed = feeds.flatMap(id => this.tower(id)?.cell ?? []);
    const roam = this.s.roam,
      // куда замок сядет на самом деле: между утёсами он не помещается
      berth = this.helm && this.spot ? sim.berth(this.spot) : (roam?.to ?? null);
    this.overlay.show({ slots, cell, ok, range, kind: this.tool, picked: t?.cell ?? mast?.cell ?? null, fed, shadow: this.tool || this.pulling !== null || this.gem || mast ? sim.shadow() : null, spot: this.spell && this.spot ? { ...sim.settle(this.spell, this.spot), r: sim.spell(this.spell).r } : berth ? { ...berth, r: 2.5 } : null }, dt);
    const peak = cell && ok && this.tool === 'relay' && this.crest(cell) ? cell : null;
    if (peak?.x !== this.peak?.x || peak?.z !== this.peak?.z) this.ctx.fx.ghostCrest?.((this.peak = peak));
    // до постройки виден и луч, который подхватит башню
    if (this.pulling === null) {
      // нет свободного — показываем путь от первого: важно, доходит ли сюда луч вообще
      const free = cell && this.tool && !this.taken(cell) && !this.crest(cell) && sim.level.layers.build[cell.z * sim.level.size + cell.x] ? (this.s.crystals.find(c => c.tower === null) ?? (sim.route(cell)?.length === 0 ? null : this.s.crystals[0])) : null;
      if (free && cell) {
        const top = this.tool === 'relay' ? RELAY_TOP : TOWER_TOP[this.tool as TowerKind];
        this.v.set(cell.x + 0.5, groundY(sim.level, cell.x + 0.5, cell.z + 0.5) + top, cell.z + 0.5);
        this.trace(free.id, cell, this.v);
        this.ghosted = true;
      } else if (this.ghosted) {
        this.ctx.fx.ghostBeam(null);
        this.ghosted = false;
      }
    }
  }
  private ghosted = false;
  private peak: Cell | null = null;
}
