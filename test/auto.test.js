import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import config from '../config.js';
import { ChurchState } from '../lib/church-state.js';
import { AutoPilot } from '../lib/autopilot.js';
import { guessGender } from '../lib/gender.js';

function setup({ file = null } = {}) {
  const clock = { t: 5_000_000 };
  const opts = { now: () => clock.t, random: () => 0.3 };
  const game = new ChurchState(config, opts);
  const auto = new AutoPilot(game, config, { ...opts, file });
  const step = (ms) => { clock.t += ms; return auto.tick(); };
  return { game, auto, clock, step };
}
const types = (msgs) => msgs.map((m) => m.t);
const join = (game, id, nickname) => game.handle({ type: 'like', user: { id, nickname, avatar: '' } });

// ---------------------------------------------------------------- đoán nam / nữ theo tên
test('A1. gender is guessed from Vietnamese given names, middle names and titles', () => {
  const female = ['Lan Hương', 'Anh Thư', 'Nguyễn Thị Dung', 'Quỳnh Anh 🌸', 'Minh Anh', 'Lan Huong', 'Chị Hằng bán hàng', 'Jenny Trần', 'lanhuong_99', 'Hải Yến'];
  const male = ['Tuấn Kiệt', 'Văn Toàn', 'Đức Anh', 'Tuấn Anh 98', 'Nguyen Van Nam', 'Dũng', 'Hoàng tử gió', 'David Lê', 'tuananh2k5', 'Quốc Bảo'];
  for (const n of female) assert.equal(guessGender(n), 'f', n);
  for (const n of male) assert.equal(guessGender(n), 'm', n);
  for (const n of ['Thiên Ân', 'bé heo 🐷', 'Thanh', '12345', '', null]) assert.equal(guessGender(n), '', String(n));
});

test('A2. every mock name except the truly ambiguous ones gets a gender', () => {
  const unknown = config.texts.mockNames.filter((n) => !guessGender(n));
  assert.deepEqual(unknown, ['Thiên Ân']);
});

test('A3. players carry g in pub() and it follows nickname changes', () => {
  const { game } = setup();
  const [j] = join(game, 'u1', 'Lan Hương');
  assert.equal(j.p.g, 'f');
  game.handle({ type: 'chat', user: { id: 'u1', nickname: 'Tuấn Kiệt', avatar: '' }, comment: 'hi' });
  assert.equal(game.pub(game.players.get('u1')).g, 'm');
});

// ---------------------------------------------------------------- tự động
test('A4. auto wishes fire ~1.5 s after switching on, then every everySec, using the custom list when set', () => {
  const { auto, step } = setup();
  auto.update({ wishes: { on: true, everySec: 10 } });
  assert.deepEqual(step(1000), []);
  const first = step(600);
  assert.deepEqual(types(first), ['blessing', 'auto']);
  assert.ok(config.texts.blessings.includes(first[0].text));
  assert.deepEqual(step(9000), []);
  auto.update({ wishes: { list: ['  Câu chúc riêng  ', '', 'Thứ hai'] } });
  const second = step(1100);
  assert.equal(second[0].t, 'blessing');
  assert.ok(['Câu chúc riêng', 'Thứ hai'].includes(second[0].text));
  auto.update({ wishes: { on: false } });
  assert.deepEqual(step(60000), []);
});

test('A5. auto bell rings without a gifter and stays quiet during the mass', () => {
  const { game, auto, step } = setup();
  auto.update({ bell: { on: true, everySec: 30 } });
  const out = step(2000);
  assert.deepEqual(out[0], { t: 'bell', auto: true });
  game.startMass([]);
  assert.deepEqual(types(step(30000)), ['auto']);       // tới giờ nhưng đang Giờ Lễ: không rung
});

test('A6. a chosen viewer gifts the entered coins on schedule; effects run but Top 3 is untouched', () => {
  const { game, auto, step } = setup();
  join(game, 'real_1', 'Lan Hương');
  auto.update({ gifters: [{ mode: 'user', id: 'real_1', coins: 1, everySec: 20, on: true }] });
  assert.equal(auto.publicState().gifters[0].user.nickname, 'Lan Hương');
  const out = step(1600);
  assert.ok(types(out).includes('goldCandle'));
  assert.equal(out.find((m) => m.t === 'goldCandle').p.id, 'real_1');
  assert.ok(!types(out).includes('top'));
  assert.equal(game.board.size, 0);
  // Người đó đã rời sân: quà tự động đưa họ trở lại
  game.remove('real_1');
  auto.update({ gifters: [{ coins: 30 }] });
  const later = step(20000);
  assert.ok(types(later).includes('join'));
  assert.equal(later.find((m) => m.t === 'bell').p.id, 'real_1');
});

test('A7. three gifter slots run independently; random and mock modes resolve a viewer', () => {
  const { game, auto, step } = setup();
  auto.update({ gifters: [
    { mode: 'random', coins: 1, everySec: 5, on: true },
    { mode: 'mock', coins: 100, everySec: 50, on: true },
    { mode: 'random', coins: 1, everySec: 5, on: false },
  ] });
  const mockId = auto.publicState().gifters[1].user.id;
  const out = step(1600);
  assert.equal(out.filter((m) => m.t === 'goldCandle').length, 1);   // sân trống -> khách mô phỏng mới
  assert.equal(out.filter((m) => m.t === 'miracle').length, 1);
  assert.equal(out.find((m) => m.t === 'miracle').p.id, mockId);
  assert.ok(game.present.length >= 2);
  // Chọn lại 'mock' giữ nguyên khách mô phỏng cũ
  auto.update({ gifters: [null, { mode: 'mock' }] });
  assert.equal(auto.publicState().gifters[1].user.id, mockId);
});

test('A8. inputs are clamped and an unknown viewer id keeps the previous choice', () => {
  const { auto } = setup();
  auto.update({ wishes: { everySec: 0 }, bell: { everySec: 99999 }, gifters: [{ coins: -5, everySec: 'abc', mode: 'user', id: 'nobody' }] });
  const st = auto.publicState();
  assert.equal(st.wishes.everySec, 3);
  assert.equal(st.bell.everySec, 3600);
  assert.equal(st.gifters[0].coins, 1);
  assert.equal(st.gifters[0].everySec, config.auto.giftEverySec);
  assert.equal(st.gifters[0].mode, 'random');
});

test('A9. settings persist to the JSON file and load on the next start', () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'church-auto-')), 'auto.json');
  const a = setup({ file });
  join(a.game, 'real_9', 'Tuấn Kiệt');
  a.auto.update({ bell: { on: true, everySec: 45 }, gifters: [{ mode: 'user', id: 'real_9', coins: 30, everySec: 90, on: true }] });
  const b = setup({ file });
  const st = b.auto.publicState();
  assert.equal(st.bell.on, true);
  assert.equal(st.bell.everySec, 45);
  assert.deepEqual(st.gifters[0].user, { id: 'real_9', nickname: 'Tuấn Kiệt' });
  assert.equal(st.gifters[0].coins, 30);
  // Sau khi mở lại, chờ đủ 1 chu kỳ mới chạy lần đầu
  assert.deepEqual(b.step(44000), []);
  assert.ok(types(b.step(1000)).includes('bell'));
  fs.rmSync(path.dirname(file), { recursive: true, force: true });
});
