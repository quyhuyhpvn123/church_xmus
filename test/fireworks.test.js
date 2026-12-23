import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import config from '../config.js';
import { ChurchState } from '../lib/church-state.js';
import { AutoPilot } from '../lib/autopilot.js';
import { Fireworks } from '../lib/fireworks.js';

function setup({ file = null, fwCfg = {} } = {}) {
  const clock = { t: 9_000_000 };
  const opts = { now: () => clock.t, random: () => 0.3 };
  const cfg = { ...config, fireworks: { ...config.fireworks, ...fwCfg } };
  const game = new ChurchState(cfg, opts);
  const fw = new Fireworks(cfg, { ...opts, file });
  // giống emit() của server: mọi tin game đi qua fw.observe
  const run = (msgs) => [...msgs, ...fw.observe(msgs)];
  const user = (id) => ({ id, nickname: 'N_' + id, avatar: '' });
  const gift = (id, name, coins, repeat = 1) => run(game.handle({
    type: 'gift', user: user(id), gift: { id: name, name, unitCoins: coins, repeatCount: repeat, streakable: false, repeatEnd: true },
  }));
  return { clock, game, fw, run, gift, user };
}
const shows = (msgs) => msgs.filter((m) => m.t === 'fireworks');
const fwState = (msgs) => msgs.filter((m) => m.t === 'fw').pop()?.fw;

test('F1. milestones start at 1 candle and need one more candle each time (1, 2, 3, ...)', () => {
  const { gift, fw } = setup();
  assert.deepEqual([1, 2, 3, 4].map((l) => fw.need(l)), [1, 2, 3, 4]);
  const fireAt = [];
  for (let i = 1; i <= 10; i++) {
    const out = gift('u' + i, 'Rose', 1);
    const s = shows(out);
    if (s.length) { fireAt.push(i); assert.equal(s[0].level, fireAt.length); assert.equal(s[0].by.id, 'u' + i); }
    assert.ok(fwState(out), 'progress is broadcast after every candle');
  }
  assert.deepEqual(fireAt, [1, 3, 6, 10]);              // 1, +2, +3, +4 nến
  assert.deepEqual(fw.publicState(), { on: true, music: true, start: 1, step: 1, level: 5, count: 0, need: 5, total: 10 });
});

test('F2. a combo counts every candle and fires one show for the highest milestone reached', () => {
  const { gift, fw } = setup();
  const out = gift('c1', 'Rose', 1, 20);
  const s = shows(out);
  assert.equal(s.length, 1);
  assert.equal(s[0].level, 5);                         // 1+2+3+4+5 = 15 nến, còn 5 / 6
  assert.equal(s[0].from, 1);
  assert.equal(fw.state.level, 6);
  assert.equal(fw.state.count, 5);
  assert.ok(s[0].startAt > 9_000_000 && Number.isInteger(s[0].seed));
});

test('F3. only candle gifts count: matchmaking, bell and miracle gifts do not', () => {
  const { gift, fw } = setup();
  for (const [name, coins] of [['Finger Heart', 5], ['Doughnut', 30], ['Hand Hearts', 100]]) {
    const out = gift('x', name, coins);
    assert.equal(shows(out).length, 0, name);
    assert.equal(fwState(out), undefined, name);
  }
  assert.equal(fw.state.total, 0);
  assert.equal(shows(gift('x', 'Quà 10 xu', 10)).length, 1);   // quà nhỏ không có tên riêng = Nến Vàng
});

test('F4. turning the mode off stops counting; start/step are adjustable and clamped', () => {
  const { gift, fw } = setup();
  fw.update({ on: false });
  const off = gift('a', 'Rose', 1, 5);
  assert.equal(shows(off).length, 0);
  assert.equal(fwState(off), undefined);
  assert.equal(fw.state.total, 0);
  fw.update({ on: true, start: 3, step: 2 });
  assert.deepEqual([1, 2, 3].map((l) => fw.need(l)), [3, 5, 7]);
  fw.update({ start: -5, step: 999 });
  assert.equal(fw.state.start, 1);
  assert.equal(fw.state.step, 100);
  fw.update({ step: 0 });
  assert.deepEqual([1, 50].map((l) => fw.need(l)), [1, 1]);  // step 0 = mốc nào cũng cần đúng `start` nến
  fw.update({ start: 500, step: 100 });
  assert.equal(fw.need(9), 100);                              // tối đa maxNeed
});

test('F5. test shows and reset do not disturb the count; current show expires', () => {
  const { gift, fw, clock } = setup();
  gift('a', 'Rose', 1, 4);                                    // mốc 1 (1) + mốc 2 (2), còn 1/3
  const before = fw.publicState();
  const t = fw.test(12);
  assert.equal(t.t, 'fireworks');
  assert.equal(t.level, 12);
  assert.equal(t.test, true);
  assert.deepEqual(fw.publicState(), before);
  assert.equal(fw.currentShow(), t);
  clock.t += 20000;
  assert.equal(fw.currentShow(), null);
  const r = fw.reset();
  assert.deepEqual(r.fw, { on: true, music: true, start: 1, step: 1, level: 1, count: 0, need: 1, total: 0 });
});

test('F6. progress and settings persist to the JSON file', () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'church-fw-')), 'fireworks.json');
  const a = setup({ file });
  a.fw.update({ step: 2, music: false });
  a.gift('p', 'Rose', 1, 5);                                  // need 1, 3 → mốc 3 có 1/5
  a.fw.save();                                                // ghi ngay (bình thường gom 1,5 giây)
  const b = setup({ file });
  assert.deepEqual(b.fw.publicState(), { on: true, music: false, start: 1, step: 2, level: 3, count: 1, need: 5, total: 5 });
  fs.writeFileSync(file, '{ hỏng');
  assert.equal(setup({ file }).fw.state.level, 1);            // file hỏng: dùng mặc định
});

test('F7. auto gifts (Tự động) also light the fuse', () => {
  const { game, fw, run, clock } = setup();
  const auto = new AutoPilot(game, config, { now: () => clock.t, random: () => 0.3 });
  auto.update({ gifters: [{ on: true, mode: 'mock', coins: 1, everySec: 5 }] });
  clock.t += 2000;
  const out = run(auto.tick());
  assert.equal(shows(out).length, 1);
  assert.equal(fw.state.level, 2);
});

test('F8. people with no interaction leave the courtyard after 60 seconds', () => {
  const { game, clock } = setup();
  assert.equal(config.layout.avatarIdleSec, 60);
  const like = (id) => game.handle({ type: 'like', user: { id, nickname: 'N_' + id, avatar: '' } });
  like('quiet'); like('active');
  clock.t += 59_000;
  assert.equal(game.tick().some((m) => m.t === 'leave'), false);
  like('active');                                             // còn tương tác thì còn ở lại
  clock.t += 2_000;
  const leave = game.tick().find((m) => m.t === 'leave');
  assert.deepEqual(leave.ids, ['quiet']);
  assert.deepEqual(game.present, ['active']);
  clock.t += 60_000;
  assert.deepEqual(game.tick().find((m) => m.t === 'leave').ids, ['active']);
});
