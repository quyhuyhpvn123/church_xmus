import test from 'node:test';
import assert from 'node:assert/strict';
import config from '../config.js';
import { ChurchState, matchCommand } from '../lib/church-state.js';
import { normalizeEvent } from '../lib/normalize.js';

function makeGame(opts = {}) {
  const clock = { t: 1_000_000 };
  const game = new ChurchState(config, {
    now: () => clock.t,
    random: opts.random ?? (() => 0.3),
  });
  return { game, clock };
}

const u = (id) => ({ id, nickname: 'N_' + id, avatar: '' });

const gift = (name, unitCoins, repeatCount = 1, { streakable = false, repeatEnd = true, id = name } = {}) => ({
  id,
  name,
  unitCoins,
  repeatCount,
  streakable,
  repeatEnd,
});

const types = (msgs) => msgs.map((m) => m.t);

// 1. matchCommand
test('1. matchCommand parses wish and confess prefixes and ignores non-commands', () => {
  assert.equal(matchCommand('Ước gì năm sau có người yêu', config.chat.wishPrefixes), 'năm sau có người yêu');
  assert.equal(matchCommand('uoc: giàu to', config.chat.wishPrefixes), 'giàu to');

  assert.equal(matchCommand('xungtoi ăn vụng', config.chat.confessPrefixes), 'ăn vụng');
  assert.equal(matchCommand('Xưng tội: ăn vụng', config.chat.confessPrefixes), 'ăn vụng');
  assert.equal(matchCommand('!xungtoi ăn vụng', config.chat.confessPrefixes), 'ăn vụng');

  assert.equal(matchCommand('uocmo', config.chat.wishPrefixes), null);
  assert.equal(matchCommand('hello', config.chat.wishPrefixes), null);
});

// 2. First like of a new user and like cooldown
test('2. first like joins with progress and subsequent likes obey likeHeartCooldownMs', () => {
  const { game, clock } = makeGame();

  const first = game.handle({ type: 'like', user: u('a') });
  assert.deepEqual(types(first), ['join', 'progress']);
  assert.equal(first[0].reason, 'like');
  assert.equal(first[0].p.id, 'a');
  assert.equal(first[1].value, 1);

  // Joining by like starts the heart cooldown: no heart 100 ms later
  clock.t += 100;
  assert.deepEqual(game.handle({ type: 'like', user: u('a') }), []);

  // 1300 ms after the first like (cooldown 1200 ms) -> heart
  clock.t += 1200;
  assert.deepEqual(game.handle({ type: 'like', user: u('a') }), [{ t: 'like', id: 'a' }]);

  // and again rate-limited right after
  clock.t += 100;
  assert.deepEqual(game.handle({ type: 'like', user: u('a') }), []);
});

// 3. Three different users liking
test('3. three different users liking increments progress and courtyard count to 3', () => {
  const { game } = makeGame();
  game.handle({ type: 'like', user: u('u1') });
  game.handle({ type: 'like', user: u('u2') });
  game.handle({ type: 'like', user: u('u3') });

  assert.equal(game.progress, 3);
  assert.equal(game.present.length, 3);
});

// 4. Follow
test('4. follow joins user and grants progress only once per user', () => {
  const { game } = makeGame();

  const first = game.handle({ type: 'follow', user: u('f') });
  const joinMsg = first.find((m) => m.t === 'join');
  assert.ok(joinMsg);
  assert.equal(joinMsg.reason, 'follow');
  assert.equal(game.progress, 1);

  game.handle({ type: 'follow', user: u('f') });
  assert.equal(game.progress, 1);
});

// 5. Chat: explicit wish, implicit wish, confession
test('5. chat handles explicit wish, implicit wish, and confession', () => {
  const { game, clock } = makeGame();

  const r1 = game.handle({ type: 'chat', user: u('w'), comment: 'uoc abc' });
  assert.ok(types(r1).includes('join'));
  assert.ok(types(r1).includes('wish'));
  const w1 = r1.find((m) => m.t === 'wish');
  assert.equal(w1.text, 'abc');
  assert.equal(w1.explicit, true);
  assert.equal(game.players.get('w').candleUntil, clock.t + config.chat.candleSec * 1000);
  assert.equal(w1.p.lit, true);

  const r2 = game.handle({ type: 'chat', user: u('w2'), comment: 'xin chào' });
  const w2 = r2.find((m) => m.t === 'wish');
  assert.ok(w2);
  assert.equal(w2.text, 'xin chào');
  assert.equal(w2.explicit, false);

  const r3 = game.handle({ type: 'chat', user: u('w3'), comment: 'xungtoi abc' });
  const c3 = r3.find((m) => m.t === 'confess');
  assert.ok(c3);
  assert.equal(c3.text, 'abc');
  assert.ok(config.texts.confessionVerdicts.includes(c3.verdict));
  assert.equal(types(r3).includes('wish'), false);
});

// 6. Clamping long comments
test('6. long comment is truncated to maxTextLength with trailing ellipsis', () => {
  const { game } = makeGame();
  const res = game.handle({ type: 'chat', user: u('long'), comment: 'a'.repeat(200) });
  const wish = res.find((m) => m.t === 'wish');
  assert.ok(wish);
  assert.equal(Array.from(wish.text).length, config.chat.maxTextLength);
  assert.ok(wish.text.endsWith('…'));
});

// 7. Gift tiers
test('7. gift tiers map by name and coin thresholds and always emit top', () => {
  const tierSet = new Set(['goldCandle', 'matchmaking', 'bell', 'miracle']);
  const runGift = (g, userId = 'g') => {
    const { game } = makeGame();
    const res = game.handle({ type: 'gift', user: u(userId), gift: g });
    assert.ok(types(res).includes('top'));
    return { res, tiers: types(res).filter((t) => tierSet.has(t)) };
  };

  assert.deepEqual(runGift(gift('Rose', 1)).tiers, ['goldCandle']);
  assert.deepEqual(runGift(gift('Foo', 14)).tiers, ['goldCandle']);
  assert.deepEqual(runGift(gift('Finger Heart', 5)).tiers, ['matchmaking']);
  assert.deepEqual(runGift(gift('Foo', 15)).tiers, ['bell']);
  assert.deepEqual(runGift(gift('Foo', 99)).tiers, ['bell']);
  assert.deepEqual(runGift(gift('Foo', 100)).tiers, ['miracle']);

  const { res, tiers } = runGift(gift('Hand Hearts', 100), 'hero');
  assert.deepEqual(tiers, ['miracle']);
  const miracle = res.find((m) => m.t === 'miracle');
  assert.ok(miracle.speech.includes('N_'));
  assert.equal(typeof miracle.startAt, 'number');
  assert.equal(typeof miracle.endAt, 'number');
  assert.equal(miracle.endAt - miracle.startAt, config.stage.miracleMs);
});

// 8. Gold candle timing
test('8. gold candle sets duration, extends on repeat, and caps at goldCandleMaxSec', () => {
  const { game, clock } = makeGame();
  const t0 = clock.t;

  game.handle({ type: 'gift', user: u('g'), gift: gift('Rose', 1) });
  assert.equal(game.players.get('g').goldUntil, t0 + config.gifts.goldCandleSec * 1000);

  const r2 = game.handle({ type: 'gift', user: u('g'), gift: gift('Rose', 1) });
  const gc2 = r2.find((m) => m.t === 'goldCandle');
  assert.ok(gc2);
  assert.equal(gc2.extended, true);
  assert.equal(
    game.players.get('g').goldUntil,
    t0 + (config.gifts.goldCandleSec + config.gifts.goldCandleExtendSec) * 1000,
  );

  for (let i = 0; i < 40; i++) {
    game.handle({ type: 'gift', user: u('g'), gift: gift('Rose', 1) });
  }
  assert.equal(game.players.get('g').goldUntil, t0 + config.gifts.goldCandleMaxSec * 1000);
});

// 9. Combo (streakable Rose)
test('9. streakable combo processes deltas, upgrades to bell, deduplicates end packet, and restarts', () => {
  const { game } = makeGame();
  const rose = (repeatCount, repeatEnd) =>
    gift('Rose', 1, repeatCount, { streakable: true, repeatEnd, id: '5655' });

  const p1 = game.handle({ type: 'gift', user: u('c'), gift: rose(1, false) });
  assert.ok(types(p1).includes('goldCandle'));
  assert.equal(types(p1).includes('bell'), false);

  const p2 = game.handle({ type: 'gift', user: u('c'), gift: rose(5, false) });
  const gc2 = p2.find((m) => m.t === 'goldCandle');
  assert.ok(gc2);
  assert.equal(gc2.extended, true);
  assert.equal(types(p2).includes('bell'), false);

  const p3 = game.handle({ type: 'gift', user: u('c'), gift: rose(16, false) });
  assert.ok(types(p3).includes('goldCandle'));
  assert.ok(types(p3).includes('bell'));

  const p4 = game.handle({ type: 'gift', user: u('c'), gift: rose(16, true) });
  assert.deepEqual(p4, []);

  const p5 = game.handle({ type: 'gift', user: u('c'), gift: rose(16, true) });
  assert.deepEqual(p5, []);

  assert.equal(game.board.get('c'), 16);

  const p6 = game.handle({ type: 'gift', user: u('c'), gift: rose(1, false) });
  assert.ok(types(p6).includes('goldCandle'));
  assert.equal(game.board.get('c'), 17);
});

// 10. Per-combo caps
test('10. per-combo caps limit matchmaking and miracle repeats while allowing bell upgrade', () => {
  const { game: g1 } = makeGame();
  const r1 = g1.handle({
    type: 'gift',
    user: u('c1'),
    gift: gift('Finger Heart', 5, 5, { streakable: true, repeatEnd: false }),
  });
  assert.equal(r1.filter((m) => m.t === 'matchmaking').length, config.gifts.maxMatchPerCombo);
  assert.equal(r1.filter((m) => m.t === 'bell').length, 1);

  const { game: g2 } = makeGame();
  const r2 = g2.handle({
    type: 'gift',
    user: u('c2'),
    gift: gift('Hand Hearts', 100, 5, { streakable: true, repeatEnd: false }),
  });
  assert.equal(r2.filter((m) => m.t === 'miracle').length, config.gifts.maxMiraclePerCombo);
});

// 11. Stage scheduling
test('11. stage queues miracles with gapMs and falls back to instant matchmaking when queue is full', () => {
  const { game, clock } = makeGame();
  const r1 = game.handle({ type: 'gift', user: u('m1'), gift: gift('Hand Hearts', 100) });
  const r2 = game.handle({ type: 'gift', user: u('m2'), gift: gift('Hand Hearts', 100) });
  const m1 = r1.find((m) => m.t === 'miracle');
  const m2 = r2.find((m) => m.t === 'miracle');

  assert.equal(m1.startAt, clock.t);
  assert.equal(m2.startAt, m1.endAt + config.stage.gapMs);

  const { game: g2 } = makeGame();
  for (let i = 1; i <= 6; i++) {
    g2.handle({ type: 'gift', user: u('m' + i), gift: gift('Hand Hearts', 100) });
  }
  const rm = g2.handle({ type: 'gift', user: u('x'), gift: gift('Finger Heart', 5) });
  const mm = rm.find((m) => m.t === 'matchmaking');
  assert.ok(mm);
  assert.equal(mm.instant, true);

  const stage = g2.snapshot().stage;
  assert.equal(stage.length, 6);
  assert.ok(stage.every((e) => e.t === 'miracle'));
});

// 12. Matchmaking partner
test('12. matchmaking picks available partner and skips busy or absent partners', () => {
  const { game: g1 } = makeGame();
  const r1 = g1.handle({ type: 'gift', user: u('solo'), gift: gift('Finger Heart', 5) });
  assert.equal(r1.find((m) => m.t === 'matchmaking').b, null);

  const { game: g2 } = makeGame();
  g2.handle({ type: 'like', user: u('p') });
  const r2 = g2.handle({ type: 'gift', user: u('q'), gift: gift('Finger Heart', 5) });
  assert.equal(r2.find((m) => m.t === 'matchmaking').b.id, 'p');

  const { game: g3 } = makeGame();
  g3.handle({ type: 'like', user: u('p') });
  g3.handle({ type: 'gift', user: u('p'), gift: gift('Hand Hearts', 100) });
  const r3 = g3.handle({ type: 'gift', user: u('q'), gift: gift('Finger Heart', 5) });
  assert.equal(r3.find((m) => m.t === 'matchmaking').b, null);
});

// 13. Capacity and eviction
test('13. capacity evicts oldest unprotected user and protects gold candle holders', () => {
  const { game } = makeGame();
  for (let i = 0; i < 45; i++) {
    game.handle({ type: 'like', user: u('u' + i) });
  }
  assert.equal(game.present.length, 45);

  const res1 = game.handle({ type: 'like', user: u('new1') });
  const leave1 = res1.find((m) => m.t === 'leave');
  const join1 = res1.find((m) => m.t === 'join');
  assert.ok(leave1);
  assert.deepEqual(leave1.ids, ['u0']);
  assert.equal(leave1.reason, 'full');
  assert.ok(join1);
  assert.equal(join1.p.id, 'new1');
  assert.equal(game.present.length, 45);

  const { game: g2, clock: c2 } = makeGame();
  g2.handle({ type: 'like', user: u('u0') });
  g2.handle({ type: 'gift', user: u('u0'), gift: gift('Rose', 1) });
  for (let i = 1; i < 45; i++) {
    c2.t += 10;
    g2.handle({ type: 'like', user: u('u' + i) });
  }
  c2.t += 10;
  const res2 = g2.handle({ type: 'like', user: u('new1') });
  const leave2 = res2.find((m) => m.t === 'leave');
  assert.ok(leave2);
  assert.deepEqual(leave2.ids, ['u1']);
});

// 14. Forced join
test('14. when all 45 users are gold-protected, like is rejected but chat forces join', () => {
  const { game } = makeGame();
  for (let i = 0; i < 45; i++) {
    game.handle({ type: 'gift', user: u('g' + i), gift: gift('Rose', 1) });
  }
  assert.equal(game.present.length, 45);

  const likeRes = game.handle({ type: 'like', user: u('late') });
  assert.equal(types(likeRes).includes('join'), false);
  assert.equal(game.present.length, 45);

  const chatRes = game.handle({ type: 'chat', user: u('late2'), comment: 'uoc hi' });
  assert.equal(types(chatRes).includes('join'), true);
  assert.equal(game.present.length, 46);
});

// 15. Mass
test('15. mass triggers at goal, pauses progress during mass, and resets after duration', () => {
  const { game, clock } = makeGame();

  let last;
  for (let i = 0; i < 4; i++) {
    last = game.simulate('progress');
  }
  const massStart = last.find((m) => m.t === 'mass');
  assert.ok(massStart);
  assert.equal(massStart.active, true);
  assert.equal(massStart.endsAt, clock.t + config.mass.durationSec * 1000);
  assert.equal(game.progress, config.mass.goal);

  const during = game.handle({ type: 'like', user: u('during') });
  assert.equal(types(during).includes('progress'), false);

  clock.t += config.mass.durationSec * 1000 + 1;
  const ended = game.tick();
  const massEnd = ended.find((m) => m.t === 'mass');
  const progReset = ended.find((m) => m.t === 'progress');
  assert.ok(massEnd);
  assert.equal(massEnd.active, false);
  assert.ok(progReset);
  assert.equal(progReset.value, 0);
});

// 16. Idle leave
test('16. tick removes idle users after avatarIdleSec', () => {
  const { game, clock } = makeGame();
  game.handle({ type: 'like', user: u('idle1') });

  clock.t += config.layout.avatarIdleSec * 1000 + 1000;
  const out = game.tick();
  const leave = out.find((m) => m.t === 'leave' && m.reason === 'idle');
  assert.ok(leave);
  assert.ok(leave.ids.includes('idle1'));
  assert.equal(game.present.includes('idle1'), false);
});

// 17. Snapshot
test('17. snapshot proxies avatar URL, exposes active stage events, and reports capacity', () => {
  const { game } = makeGame();
  const avatarUrl = 'https://p16-sign.tiktokcdn.com/a.webp';
  game.handle({ type: 'like', user: { id: 'av', nickname: 'Ava', avatar: avatarUrl } });

  const snap1 = game.snapshot();
  assert.equal(snap1.courtyard[0].avatar, '/api/avatar?u=' + encodeURIComponent(avatarUrl));
  assert.equal(snap1.capacity, 45);

  game.handle({ type: 'gift', user: u('av'), gift: gift('Hand Hearts', 100) });
  const snap2 = game.snapshot();
  assert.equal(snap2.stage.length, 1);
  assert.equal(snap2.stage[0].t, 'miracle');
});

// 18. top()
test('18. top() returns top 3 gifters sorted descending by total coins', () => {
  const { game } = makeGame();
  game.handle({ type: 'gift', user: u('a'), gift: gift('Doughnut', 30) });
  game.handle({ type: 'gift', user: u('b'), gift: gift('Hand Hearts', 100) });
  game.handle({ type: 'gift', user: u('c'), gift: gift('Finger Heart', 5) });
  game.handle({ type: 'gift', user: u('d'), gift: gift('Rose', 1) });

  const top = game.top();
  assert.deepEqual(top.map((x) => x.id), ['b', 'a', 'c']);
  assert.equal(top[0].coins, 100);
});

// 19. normalizeEvent
test('19. normalizeEvent normalizes chat, gift, social follow, and ignores unknown events', () => {
  const chatEv = normalizeEvent('chat', {
    user: {
      displayId: 'abc',
      nickname: 'Nn',
      avatarThumb: {
        urlList: ['https://p16.tiktokcdn.com/x.heic', 'https://p16.tiktokcdn.com/x.webp'],
      },
    },
    content: 'hi',
  });
  assert.deepEqual(chatEv, {
    type: 'chat',
    user: { id: 'abc', nickname: 'Nn', avatar: 'https://p16.tiktokcdn.com/x.webp' },
    comment: 'hi',
  });

  const giftEv = normalizeEvent('gift', {
    user: { uniqueId: 'g1', nickname: 'G' },
    giftId: 5655,
    repeatCount: 3,
    repeatEnd: false,
    giftDetails: { giftName: 'Rose', diamondCount: 1, giftType: 1 },
  });
  assert.equal(giftEv.type, 'gift');
  assert.equal(giftEv.gift.name, 'Rose');
  assert.equal(giftEv.gift.unitCoins, 1);
  assert.equal(giftEv.gift.repeatCount, 3);
  assert.equal(giftEv.gift.streakable, true);
  assert.equal(giftEv.gift.repeatEnd, false);

  const followEv = normalizeEvent('social', {
    user: { uniqueId: 's1' },
    common: { displayText: { key: 'pm_main_follow_message_viewer_2' } },
  });
  assert.equal(followEv.type, 'follow');

  assert.equal(normalizeEvent('unknownEvent', { user: { uniqueId: 'z' } }), null);
});

// 20. simulate
test('20. simulate returns arrays for supported kinds, null for unknown, and resets state', () => {
  const { game } = makeGame();
  const kinds = [
    'like',
    'follow',
    'comment',
    'wish',
    'confess',
    'crowd',
    'goldCandle',
    'combo',
    'matchmaking',
    'bell',
    'miracle',
    'progress',
    'resetProgress',
  ];
  for (const kind of kinds) {
    assert.ok(Array.isArray(game.simulate(kind)), `simulate('${kind}') should return an Array`);
  }
  assert.equal(game.simulate('nope'), null);

  game.simulate('reset');
  assert.equal(game.present.length, 0);
  assert.equal(game.progress, 0);
});

// 21. Candle burn-out -> walk into the church
test('21. gold candle burns out after goldCandleSec and the viewer walks into the church', () => {
  const { game, clock } = makeGame();
  const r = game.handle({ type: 'gift', user: u('g'), gift: gift('Rose', 1) });
  assert.equal(r.find((m) => m.t === 'goldCandle').p.gold, true);

  clock.t += config.gifts.goldCandleSec * 1000 - 1;
  assert.deepEqual(types(game.tick()), []);                 // still burning

  clock.t += 2;
  const out = game.tick();
  const trip = out.find((m) => m.t === 'church');
  assert.ok(trip);
  assert.equal(trip.id, 'g');
  assert.equal(trip.endAt - trip.startAt, config.church.tripMs);
  const p = game.players.get('g');
  assert.equal(p.candleUntil, 0);
  assert.ok(p.busyUntil >= trip.endAt);                     // not evicted / not matched while walking
  assert.equal(game.pub(p).lit, false);
  assert.deepEqual(types(game.tick()), []);                 // only once
});

test('22. comment candle burns candleSec; a new comment during the trip relights and cancels it', () => {
  const { game, clock } = makeGame();
  game.handle({ type: 'chat', user: u('w'), comment: 'uoc an lanh' });
  clock.t += config.chat.candleSec * 1000 + 1;
  assert.ok(game.tick().some((m) => m.t === 'church' && m.id === 'w'));
  clock.t += 1000;
  game.handle({ type: 'chat', user: u('w'), comment: 'them mot dieu uoc' });
  const p = game.players.get('w');
  assert.equal(p.tripUntil, 0);
  assert.ok(p.busyUntil <= clock.t);
  assert.equal(game.pub(p).lit, true);
});

test('23. gold ending while the comment candle still burns only turns the candle red', () => {
  const { game, clock } = makeGame();
  game.handle({ type: 'chat', user: u('x'), comment: 'uoc vui' });          // 20 s red candle
  game.handle({ type: 'gift', user: u('x'), gift: gift('Rose', 1) });        // 10 s gold
  clock.t += config.gifts.goldCandleSec * 1000 + 1;
  assert.deepEqual(game.tick(), [{ t: 'goldOut', id: 'x' }]);
  assert.equal(game.pub(game.players.get('x')).lit, true);
});

test('24. trips are limited; extra burn-outs go out in place; nothing burns out during the mass', () => {
  const { game, clock } = makeGame();
  for (let i = 0; i < 10; i++) game.handle({ type: 'gift', user: u('t' + i), gift: gift('Rose', 1) });
  clock.t += config.gifts.goldCandleSec * 1000 + 1;
  const out = game.tick();
  assert.equal(out.filter((m) => m.t === 'church').length, config.church.maxConcurrentTrips);
  assert.equal(out.filter((m) => m.t === 'candleOut').length, 10 - config.church.maxConcurrentTrips);

  const { game: g2, clock: c2 } = makeGame();
  g2.handle({ type: 'gift', user: u('m'), gift: gift('Rose', 1) });
  for (let i = 0; i < 4; i++) g2.simulate('progress');                       // Giờ Lễ starts
  c2.t += config.gifts.goldCandleSec * 1000 + 1;
  assert.equal(g2.tick().some((m) => m.t === 'church' || m.t === 'candleOut'), false);
  c2.t += config.mass.durationSec * 1000;
  const after = g2.tick();
  assert.ok(after.some((m) => m.t === 'mass' && m.active === false));
  assert.ok(after.some((m) => m.t === 'church' && m.id === 'm'));
});
