// Страница ?test: голоса по одному — все на месте, звучат на паузе и до партии, новый обрывает прежний, запись дожидаются.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { code, fakeAC, fakeCtx, pack } from './audio-kit.mjs';
const A = await import('data:text/javascript;base64,' + Buffer.from(await code()).toString('base64')),
  packs = Object.fromEntries(Object.entries(A.PACKS).map(([n, { sr }]) => [n, pack(n, sr)])),
  STEP = 1 / 30;
function stand({ full = true, few = 9 } = {}) {
  const ctx = fakeCtx(A.Emitter),
    ac = fakeAC(),
    s = new A.Sound(ctx);
  ctx.run.paused = true;
  s.bank = new A.Bank(few);
  s.bank.records.load = async () => {};
  const fill = () => {
    for (const n in packs) s.bank.records.put(n, packs[n]);
    while (s.bank.left) s.bank.step();
  };
  if (full) fill();
  s.attach(ac);
  s.level();
  const go = sec => {
    for (let i = 0; i < Math.round(sec / STEP); i++) {
      s.update(STEP);
      ac.go(STEP);
    }
  };
  const solo = () => [...s.engine.voices].filter(v => v.bus === 'solo');
  return { ctx, ac, s, fill, go, solo };
}
const { s: any } = stand({ full: false }),
  GROUPS = any.voices(),
  ALL = GROUPS.flatMap(g => g.items);
test('голоса: каждая запись игры названа, имена и подписи не повторяются, подпись влезает в кнопку', () => {
  const names = ALL.map(i => i[0]);
  assert.deepEqual(Object.keys(A.CLIPS).filter(n => !names.includes(n)), []);
  assert.equal(new Set(names).size, names.length);
  assert.equal(new Set(ALL.map(i => i[1])).size, names.length);
  for (const [, label] of ALL) assert.ok(label.length <= 17 && label.split(' ').every(w => w.length <= 14) && /^[А-ЯЁ]/.test(label), label);
  assert.ok(GROUPS.length === 12 && GROUPS.every(g => g.items.length >= 3));
});
test('голоса звучат до партии и на паузе; новый обрывает прежний; узлы не копятся', () => {
  const { ac, s, go, solo } = stand();
  go(1);
  for (const [name] of ALL) {
    s.sample(name);
    const loop = s.solo.bed?.on,
      shots = solo().length;
    go(0.4);
    assert.ok(loop || shots === 1 || s.solo.tune?.live.size, name);
    assert.ok(solo().length <= 1, name);
  }
  go(12);
  assert.equal(solo().length, 0);
  assert.equal(s.solo.bed, null);
  assert.ok(ac.all.length < 30, `живых источников ${ac.all.length}`);
});
test('петля звучит около трёх секунд, музыка — девять; Луч накаляется', () => {
  const { s, go } = stand();
  go(0.2);
  s.sample('ray');
  go(0.2);
  const low = s.solo.bed.src.playbackRate.value;
  go(2.5);
  assert.ok(s.solo.bed.src.playbackRate.value > low * 1.3);
  go(3);
  assert.equal(s.solo.bed, null);
  s.sample('music_siege');
  go(6);
  assert.ok(s.solo.tune.live.size > 0);
  go(12);
  assert.equal(s.solo.tune.live.size, 0);
});
test('запись ещё качается: голос дождётся её; передумали — прозвучит последний', () => {
  const { s, go, solo, fill } = stand({ full: false });
  s.sample('boulder');
  s.sample('cast_dome');
  go(2);
  assert.equal(solo().length, 0);
  fill();
  go(0.1);
  assert.deepEqual(solo().map(v => v.name), ['cast_dome']);
});
test('нужный набор качается вне очереди', async () => {
  const seen = [],
    keep = globalThis.fetch;
  globalThis.fetch = async u => (seen.push(String(u).match(/(\w+)\.mp3/)[1]), { ok: false, status: 503 });
  const warn = console.warn;
  console.warn = () => {};
  try {
    const b = new A.Bank(9);
    b.records.hurry('boulder');
    await new Promise(r => setTimeout(r, 20));
    assert.equal(seen[0], 'foes');
    assert.equal(seen.length, Object.keys(A.PACKS).length);
  } finally {
    globalThis.fetch = keep;
    console.warn = warn;
  }
});
test('с ?qa и без звука в браузере ничего не падает', () => {
  const ctx = fakeCtx(A.Emitter);
  ctx.qa = true;
  const s = new A.Sound(ctx);
  assert.ok(s.voices().length);
  for (const [n] of ALL) s.sample(n);
  s.update(STEP);
  assert.equal(s.engine, null);
});
