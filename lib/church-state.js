// Trạng thái game do server nắm giữ: ai đang đứng trong sân nhà thờ, nến / Nến Vàng, thanh Giờ Lễ,
// bảng xếp hạng, lịch "sân khấu" (Cầu Duyên / Phép Màu). Server quyết định mọi kết quả ngẫu nhiên
// (người được ghép đôi, % hợp nhau, phán quyết...) rồi phát cho tất cả màn hình (OBS, LIVE Studio,
// Test Mode) nên mọi nơi hiển thị giống hệt nhau, tải lại nguồn OBS cũng khôi phục đúng cảnh.

import { guessGender } from './gender.js';

const pickWith = (rnd, arr) => (arr && arr.length ? arr[Math.floor(rnd() * arr.length)] : '');
export const fill = (tpl, vars) => String(tpl ?? '').replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? ''));

/** Bỏ dấu tiếng Việt, giữ nguyên số ký tự (để cắt đúng phần nội dung sau lệnh). */
export function foldChars(str) {
  return Array.from(String(str ?? '').normalize('NFC')).map((ch) => {
    if (ch === 'đ') return 'd';
    if (ch === 'Đ') return 'D';
    const base = ch.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    return Array.from(base).length === 1 ? base : ch;
  });
}

export const plain = (s) => foldChars(s).join('').toLowerCase().replace(/\s+/g, ' ').trim();

/** Trả về phần nội dung nếu `text` bắt đầu bằng một trong các `prefixes` (so sau khi bỏ dấu), ngược lại null. */
export function matchCommand(text, prefixes) {
  const orig = Array.from(String(text ?? '').normalize('NFC'));
  const folded = foldChars(text).join('').toLowerCase();
  for (const p of prefixes || []) {
    const re = new RegExp('^[!/#.]?' + plain(p).replace(/\s+/g, '\\s*') + '(?=$|[\\s:,.\\-!])[\\s:,.\\-]*', 'i');
    const m = folded.match(re);
    if (m) return orig.slice(Array.from(m[0]).length).join('').trim();
  }
  return null;
}

const RANK = { goldCandle: 0, matchmaking: 0, bell: 1, miracle: 2 };
const ACTIONS = Object.keys(RANK);
const newStreak = () => ({ count: 0, at: 0, total: 0, ended: false, n: {} });

export class ChurchState {
  constructor(cfg, { now = () => Date.now(), random = Math.random } = {}) {
    this.cfg = cfg;
    this.now = now;
    this.random = random;
    this.byName = new Map(Object.entries(cfg.gifts?.byName || {}).map(([k, v]) => [plain(k), v]));
    this.reset();
  }

  reset() {
    this.players = new Map();      // id -> hồ sơ (kể cả người đã rời sân)
    this.present = [];             // id người đang trong sân, người vào sớm nhất đứng đầu
    this.progress = 0;
    this.mass = { active: false, startAt: 0, endsAt: 0 };
    this.board = new Map();        // id -> tổng xu trong phiên
    this.streaks = new Map();      // combo quà đang diễn ra
    this.stageFreeAt = 0;
    this.stageEvents = [];         // Cầu Duyên / Phép Màu đã lên lịch (để khôi phục khi tải lại)
    this.stageSerial = 0;
    this.followed = new Set();
    this.mockSerial = 0;
  }

  // ---------------------------------------------------------------- tiện ích
  pick(arr) { return pickWith(this.random, arr); }
  get capacity() { return Math.max(1, Math.floor(this.cfg.layout?.maxAvatars || 45)); }
  get goal() { return Math.max(1, this.cfg.mass?.goal || 100); }

  clampText(s) {
    const max = this.cfg.chat?.maxTextLength || 70;
    const chars = Array.from(String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim());
    return chars.length > max ? chars.slice(0, max - 1).join('') + '…' : chars.join('');
  }

  ensure(user) {
    let p = this.players.get(user.id);
    if (!p) {
      p = { id: user.id, nickname: user.nickname || 'Khách', avatar: user.avatar || '', candleUntil: 0, goldUntil: 0,
        tripUntil: 0, lastActive: 0, busyUntil: 0, joinPointAt: -Infinity, likeAt: 0, lastWish: '' };
      p.g = guessGender(p.nickname);
      this.players.set(user.id, p);
      if (this.players.size > 3000) this.prunePlayers();
    } else {
      if (user.nickname && user.nickname !== p.nickname) { p.nickname = user.nickname; p.g = guessGender(p.nickname); }
      if (user.avatar) p.avatar = user.avatar;
    }
    return p;
  }

  prunePlayers() {
    const now = this.now();
    const keep = new Set([...this.present, ...this.board.keys()]);
    for (const [id, p] of this.players) {
      if (this.players.size <= 2000) break;
      if (!keep.has(id) && !(p.busyUntil > now)) this.players.delete(id);
    }
  }

  pub(p) {
    if (!p) return null;
    const now = this.now();
    return {
      id: p.id, nickname: p.nickname, g: p.g || '',
      avatar: p.avatar ? '/api/avatar?u=' + encodeURIComponent(p.avatar) : '',
      lit: p.candleUntil > now, gold: p.goldUntil > now, goldUntil: p.goldUntil,
    };
  }

  /** Thắp / giữ nến cháy thêm `ms` (0 = không tắt). Đang trên đường vào nhà thờ thì quay lại sân. */
  light(p, ms) {
    const now = this.now();
    p.candleUntil = ms > 0 ? Math.max(p.candleUntil, now + ms) : Number.MAX_SAFE_INTEGER;
    if (p.tripUntil > now) {
      if (p.busyUntil === p.tripUntil) p.busyUntil = now;
      p.tripUntil = 0;
    }
  }

  isPresent(id) { return this.present.includes(id); }
  isProtected(p, now = this.now()) { return p.goldUntil > now || p.busyUntil > now; }

  remove(id) {
    const i = this.present.indexOf(id);
    if (i >= 0) this.present.splice(i, 1);
    const p = this.players.get(id);
    if (p) { p.candleUntil = 0; p.tripUntil = 0; }
  }

  top(n = 3) {
    return [...this.board.entries()].sort((a, b) => b[1] - a[1]).slice(0, n)
      .map(([id, coins]) => ({ ...this.pub(this.players.get(id)), coins }));
  }

  progressMsg() { return { t: 'progress', value: this.progress, goal: this.goal }; }
  massMsg() { return { t: 'mass', active: this.mass.active, startAt: this.mass.startAt, endsAt: this.mass.endsAt }; }

  snapshot() {
    const now = this.now();
    return {
      courtyard: this.present.map((id) => this.pub(this.players.get(id))),
      progress: this.progress, goal: this.goal,
      mass: { active: this.mass.active, startAt: this.mass.startAt, endsAt: this.mass.endsAt },
      top: this.top(),
      stage: this.stageEvents.filter((e) => e.endAt > now),
      capacity: this.capacity,
    };
  }

  // ---------------------------------------------------------------- vào / rời sân
  /**
   * Vào sân. Sân đầy thì người im lặng lâu nhất (không có Nến Vàng, không đang lên sân khấu) rời đi.
   * force: người comment / tặng quà luôn được vào (vượt sức chứa nếu ai cũng đang được giữ chỗ).
   */
  join(user, reason, out, { force = false, points = true } = {}) {
    const p = this.ensure(user);
    const now = this.now();
    p.lastActive = now;
    if (this.isPresent(p.id)) return p;
    if (this.present.length >= this.capacity) {
      let victim = null;
      for (const id of this.present) {
        const q = this.players.get(id);
        if (!this.isProtected(q, now) && (!victim || q.lastActive < victim.lastActive)) victim = q;
      }
      if (victim) { this.remove(victim.id); out.push({ t: 'leave', ids: [victim.id], reason: 'full' }); }
      else if (!force) return null;
    }
    this.present.push(p.id);
    out.push({ t: 'join', p: this.pub(p), reason });
    if (points && now - p.joinPointAt >= (this.cfg.mass?.joinCooldownSec ?? 120) * 1000) {
      p.joinPointAt = now;
      this.addProgress(this.cfg.mass?.pointsPerJoin ?? 1, out);
    }
    return p;
  }

  like(user, out) {
    const now = this.now();
    if (this.isPresent(user.id)) {
      const p = this.ensure(user);
      p.lastActive = now;
      if (now - p.likeAt >= (this.cfg.likeHeartCooldownMs ?? 1200)) { p.likeAt = now; out.push({ t: 'like', id: p.id }); }
      return;
    }
    if (this.cfg.joinOnLike !== false) {
      const p = this.join(user, 'like', out);
      if (p) p.likeAt = now;       // vừa bước vào sân: tim tiếp theo tính từ lúc này
    }
  }

  follow(user, out) {
    const p = this.cfg.joinOnFollow !== false ? this.join(user, 'follow', out, { points: false }) : this.ensure(user);
    if (p && !this.followed.has(p.id)) {
      this.followed.add(p.id);
      p.joinPointAt = this.now();
      this.addProgress(this.cfg.mass?.pointsPerFollow ?? 1, out);
    }
  }

  // ---------------------------------------------------------------- comment
  chat(user, comment, out) {
    const raw = String(comment ?? '').trim();
    const p = this.join(user, 'chat', out, { force: true });
    if (!raw) return;
    const c = this.cfg.chat || {};
    const confess = matchCommand(raw, c.confessPrefixes);
    if (confess !== null) {
      out.push({ t: 'confess', p: this.pub(p), text: this.clampText(confess) || '…', verdict: this.pick(this.cfg.texts?.confessionVerdicts) });
      return;
    }
    const wish = matchCommand(raw, c.wishPrefixes);
    if (wish === null && c.anyCommentIsWish === false) return;
    const content = this.clampText(wish ?? raw);
    this.light(p, (c.candleSec ?? 20) * 1000);
    if (content) p.lastWish = content;
    out.push({ t: 'wish', p: this.pub(p), text: content, explicit: wish !== null });
    if (content) this.addProgress(this.cfg.mass?.pointsPerWish ?? 0, out);
  }

  // ---------------------------------------------------------------- quà tặng
  /** Phân loại theo tên (byName) rồi theo giá 1 quà. */
  giftAction(gift) {
    const g = this.cfg.gifts || {};
    const mapped = this.byName.get(plain(gift.name));
    if (ACTIONS.includes(mapped)) return mapped;
    if (gift.unitCoins > (g.mediumMaxCoins ?? 99)) return 'miracle';
    if (gift.unitCoins > (g.smallMaxCoins ?? 14)) return 'bell';
    if (g.smallDefault === 'random') return this.random() < 0.5 ? 'goldCandle' : 'matchmaking';
    return ACTIONS.includes(g.smallDefault) ? g.smallDefault : 'goldCandle';
  }

  /** Combo: chỉ xử lý phần repeatCount tăng thêm để hiệu ứng chạy ngay khi người xem bấm. */
  giftDelta(user, gift) {
    if (!gift.streakable) return { delta: gift.repeatCount, streak: newStreak() };
    const now = this.now();
    for (const [k, s] of this.streaks) if (now - s.at > 60000) this.streaks.delete(k);
    const key = user.id + '|' + (gift.id || plain(gift.name));
    let s = this.streaks.get(key);
    if (s && s.ended) {
      if (gift.repeatEnd && gift.repeatCount === s.count) return { delta: 0, streak: s };   // gói kết thúc gửi lặp
      s = null;                                                                               // combo mới
    }
    if (!s || gift.repeatCount < s.count) s = newStreak();
    const delta = gift.repeatCount - s.count;
    s.count = gift.repeatCount;
    s.at = now;
    s.ended = gift.repeatEnd;
    this.streaks.set(key, s);
    return { delta, streak: s };
  }

  /** auto: quà tự động (bảng Tự động) chạy hiệu ứng như quà thật nhưng không tính vào Top người tặng. */
  gift(user, gift, out, { auto = false } = {}) {
    const { delta, streak } = this.giftDelta(user, gift);
    if (delta <= 0) return;
    const g = this.cfg.gifts || {};
    const coins = gift.unitCoins * delta;
    const p = this.join(user, 'gift', out, { force: true });
    if (!auto) this.board.set(p.id, (this.board.get(p.id) || 0) + coins);

    const action = this.giftAction(gift);
    const prevTotal = streak.total;
    streak.total += coins;
    const cap = { matchmaking: g.maxMatchPerCombo ?? 2, bell: g.maxBellPerCombo ?? 3, miracle: g.maxMiraclePerCombo ?? 2 };
    const acts = [];
    if (action === 'goldCandle') acts.push('goldCandle');
    else for (let i = 0; i < Math.min(delta, cap[action] - (streak.n[action] || 0)); i++) acts.push(action);
    // Nâng cấp khi tổng xu của combo vượt mức quà vừa / quà lớn
    const small = g.smallMaxCoins ?? 14, medium = g.mediumMaxCoins ?? 99;
    if (RANK[action] < 1 && prevTotal <= small && streak.total > small) acts.push('bell');
    if (RANK[action] < 2 && prevTotal <= medium && streak.total > medium) acts.push('miracle');

    const info = { name: gift.name, count: streak.count || gift.repeatCount, coins: streak.total };
    for (const a of acts) {
      streak.n[a] = (streak.n[a] || 0) + 1;
      if (a === 'goldCandle') this.goldCandle(p, info, out, delta);
      else if (a === 'matchmaking') this.matchmaking(p, info, out);
      else if (a === 'bell') out.push({ t: 'bell', p: this.pub(p), gift: info });
      else if (a === 'miracle') this.miracle(p, info, out);
    }
    if (!auto) out.push({ t: 'top', top: this.top() });
    this.addProgress(Math.round(coins * (this.cfg.mass?.pointsPerCoin || 0)), out);
  }

  /** n: số quà nến trong lần tặng này (combo bấm nhanh có thể gộp nhiều quà) — dùng cho chế độ Pháo Hoa. */
  goldCandle(p, gift, out, n = 1) {
    const now = this.now();
    const g = this.cfg.gifts || {};
    const extended = p.goldUntil > now;
    p.goldUntil = extended
      ? Math.min(p.goldUntil + (g.goldCandleExtendSec ?? 10) * 1000, now + (g.goldCandleMaxSec ?? 300) * 1000)
      : now + (g.goldCandleSec ?? 10) * 1000;
    this.light(p, p.goldUntil - now);
    out.push({ t: 'goldCandle', p: this.pub(p), extended, gift, n });
  }

  /** Xếp lịch sân khấu: các tiết mục chạy lần lượt, mọi màn hình bắt đầu cùng thời điểm (giờ server). */
  schedule(durMs, allowInstant) {
    const st = this.cfg.stage || {};
    const now = this.now();
    const startAt = Math.max(now, this.stageFreeAt);
    if (allowInstant && startAt - now > (st.maxWaitMs ?? 45000)) return { instant: true, startAt: now, endAt: now + 3000 };
    const endAt = startAt + durMs;
    this.stageFreeAt = endAt + (st.gapMs ?? 500);
    return { instant: false, startAt, endAt };
  }

  matchmaking(p, gift, out) {
    const now = this.now();
    const slot = this.schedule(this.cfg.stage?.matchMs ?? 5200, true);
    const partners = this.present.filter((id) => id !== p.id).map((id) => this.players.get(id)).filter((q) => !(q.busyUntil > now));
    const b = partners.length ? partners[Math.floor(this.random() * partners.length)] : null;
    if (!slot.instant) {
      p.busyUntil = Math.max(p.busyUntil, slot.endAt);
      if (b) b.busyUntil = Math.max(b.busyUntil, slot.endAt);
    }
    const ev = {
      t: 'matchmaking', id: ++this.stageSerial, a: this.pub(p), b: b ? this.pub(b) : null,
      percent: 60 + Math.floor(this.random() * 41), blessing: this.pick(this.cfg.texts?.matchmakingBlessings),
      startAt: slot.startAt, endAt: slot.endAt, instant: slot.instant, gift,
    };
    if (!slot.instant) this.stageEvents.push(ev);
    out.push(ev);
  }

  miracle(p, gift, out) {
    const slot = this.schedule(this.cfg.stage?.miracleMs ?? 9000, false);
    p.busyUntil = Math.max(p.busyUntil, slot.endAt);
    const wish = p.lastWish || this.pick(this.cfg.texts?.miracleWishes);
    const ev = {
      t: 'miracle', id: ++this.stageSerial, p: this.pub(p), wish,
      speech: fill(this.cfg.texts?.miracleSpeech || '{name}. {wish}', { name: p.nickname, wish }),
      startAt: slot.startAt, endAt: slot.endAt, gift,
    };
    this.stageEvents.push(ev);
    out.push(ev);
  }

  // ---------------------------------------------------------------- Giờ Lễ 0h
  addProgress(points, out) {
    if (!(points > 0) || this.mass.active) return;
    this.progress = Math.min(this.goal, this.progress + points);
    if (this.progress >= this.goal) this.startMass(out);
    else out.push(this.progressMsg());
  }

  startMass(out) {
    const now = this.now();
    this.mass = { active: true, startAt: now, endsAt: now + (this.cfg.mass?.durationSec ?? 15) * 1000 };
    this.progress = this.goal;
    out.push(this.massMsg(), this.progressMsg());
  }

  /**
   * Nến tàn (ngoài giờ Lễ): người đó đi vào cửa nhà thờ rồi quay ra với cây nến đã tắt.
   * Đang lên sân khấu hoặc đã có quá nhiều người đang đi thì nến tắt tại chỗ.
   */
  burnOut(out, now) {
    const ch = this.cfg.church || {};
    const tripMs = ch.tripMs ?? 8500;
    let trips = 0;
    for (const id of this.present) if (this.players.get(id).tripUntil > now) trips++;
    for (const id of this.present) {
      const p = this.players.get(id);
      if (p.candleUntil && p.candleUntil <= now) {
        p.candleUntil = 0;
        p.goldUntil = 0;
        if (tripMs > 0 && !(p.busyUntil > now) && trips < (ch.maxConcurrentTrips ?? 6)) {
          trips++;
          p.tripUntil = now + tripMs;
          p.busyUntil = Math.max(p.busyUntil, p.tripUntil);
          out.push({ t: 'church', id, startAt: now, endAt: p.tripUntil });
        } else {
          out.push({ t: 'candleOut', id });
        }
      } else if (p.goldUntil && p.goldUntil <= now) {
        p.goldUntil = 0;                       // hết Nến Vàng nhưng nến đỏ (comment) vẫn còn cháy
        out.push({ t: 'goldOut', id });
      }
    }
  }

  /** Số mili giây không tương tác thì rời sân (TikTok không báo khi ai đó thoát phòng). */
  get idleMs() {
    const l = this.cfg.layout || {};
    const sec = Number.isFinite(l.avatarIdleSec) ? l.avatarIdleSec : (l.avatarIdleMinutes ?? 1) * 60;
    return Math.max(10, sec) * 1000;
  }

  /** Gọi định kỳ (mỗi giây): kết thúc Giờ Lễ, nến tàn, mời người im lặng quá lâu rời sân, dọn lịch cũ. */
  tick() {
    const out = [];
    const now = this.now();
    if (this.mass.active && now >= this.mass.endsAt) {
      this.mass = { active: false, startAt: 0, endsAt: 0 };
      this.progress = 0;
      out.push(this.massMsg(), this.progressMsg());
    }
    if (!this.mass.active) this.burnOut(out, now);    // trong Giờ Lễ mọi người giữ nến tới cuối
    const limit = this.idleMs;
    const idle = this.present.filter((id) => {
      const p = this.players.get(id);
      return now - p.lastActive > limit && !this.isProtected(p, now);
    });
    for (const id of idle) this.remove(id);
    if (idle.length) out.push({ t: 'leave', ids: idle, reason: 'idle' });
    this.stageEvents = this.stageEvents.filter((e) => e.endAt > now);
    return out;
  }

  // ---------------------------------------------------------------- sự kiện TikTok đã chuẩn hóa
  handle(ev) {
    const out = [];
    if (!ev || !ev.user || !ev.user.id) return out;
    const c = this.cfg;
    switch (ev.type) {
      case 'chat': this.chat(ev.user, ev.comment, out); break;
      case 'like': this.like(ev.user, out); break;
      case 'follow': this.follow(ev.user, out); break;
      case 'share': if (c.joinOnShare !== false) this.join(ev.user, 'share', out); break;
      case 'subscribe': this.join(ev.user, 'subscribe', out, { force: true }); break;
      case 'member': if (c.joinOnMemberEnter) this.join(ev.user, 'member', out); break;
      case 'gift': if (ev.gift) this.gift(ev.user, ev.gift, out); break;
    }
    return out;
  }

  // ---------------------------------------------------------------- Test Mode
  mockUser(reuse = 0.4) {
    if (this.present.length && this.random() < reuse) {
      const p = this.players.get(this.pick(this.present));
      return { id: p.id, nickname: p.nickname, avatar: p.avatar };
    }
    const n = ++this.mockSerial;
    return { id: `mock_${Date.now().toString(36)}_${n}`, nickname: this.pick(this.cfg.texts?.mockNames) || `Khách ${n}`, avatar: '' };
  }

  /** Giả lập sự kiện. text: nội dung gõ trong bảng test (để trống = ngẫu nhiên). */
  simulate(kind, text = '') {
    const t = this.clampText(text);
    const tx = this.cfg.texts || {};
    const gift = (name, coins, repeat = 1, reuse = 0.6) => ({ type: 'gift', user: this.mockUser(reuse),
      gift: { id: 'mock_' + plain(name).replace(/\W+/g, '_'), name, unitCoins: coins, repeatCount: repeat, streakable: false, repeatEnd: true } });
    switch (kind) {
      case 'like': return this.handle({ type: 'like', user: this.mockUser(0.3) });
      case 'follow': return this.handle({ type: 'follow', user: this.mockUser(0) });
      case 'comment': return this.handle({ type: 'chat', user: this.mockUser(0.5), comment: t || this.pick(tx.mockWishes) });
      case 'wish': return this.handle({ type: 'chat', user: this.mockUser(0.6), comment: 'uoc ' + (t || this.pick(tx.mockWishes)) });
      case 'confess': return this.handle({ type: 'chat', user: this.mockUser(0.6), comment: 'xungtoi ' + (t || this.pick(tx.mockConfessions)) });
      case 'crowd': {
        const out = [];
        for (let i = 0; i < 10; i++) out.push(...this.handle({ type: 'like', user: this.mockUser(0) }));
        return out;
      }
      case 'goldCandle': return this.handle(gift('Rose', 1));
      case 'combo': return this.handle(gift('Rose', 1, 20));
      case 'matchmaking': return this.handle(gift('Finger Heart', 5));
      case 'bell': return this.handle(gift('Doughnut', 30));
      case 'miracle': return this.handle(gift('Hand Hearts', 100));
      case 'progress': { const out = []; this.addProgress(Math.ceil(this.goal * 0.25), out); return out; }
      case 'resetProgress':
        if (this.mass.active) return [];
        this.progress = 0;
        return [this.progressMsg()];
      case 'reset': this.reset(); return [];
      default: return null;
    }
  }
}
