// Chế độ Pháo Hoa: cứ đủ số nến được tặng (quà Nến Vàng, tính cả combo) thì bắn pháo hoa.
// Mốc 1 cần `start` nến, mỗi mốc sau cần thêm `step` nến (mặc định 1, 2, 3, 4...).
// Mốc càng cao màn pháo hoa càng dài và càng nhiều kiểu. Server giữ tiến độ và phát
// { t:'fireworks', seed, level, startAt } để mọi màn hình bắn cùng một màn pháo hoa cùng lúc.
// Cài đặt + mốc hiện tại được lưu vào file JSON để mở lại server vẫn giữ nguyên.

import fs from 'node:fs';
import path from 'node:path';

const LIMITS = { start: [1, 1000], step: [0, 100], level: [1, 1000000], count: [0, 1000000], total: [0, 1e9] };
const SHOW_DELAY_MS = 400;        // bắn sau 0,4 giây để mọi màn hình kịp nhận
const SHOW_RESUME_MS = 16000;     // màn hình tải lại trong khoảng này vẫn xem tiếp màn đang bắn

const toInt = (v, [lo, hi], def) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : def;
};

export class Fireworks {
  /**
   * @param cfg   config.js (dùng cfg.fireworks)
   * @param file  đường dẫn file lưu (null = không lưu)
   */
  constructor(cfg, { now = () => Date.now(), random = Math.random, file = null, saveDelayMs = 1500 } = {}) {
    const d = cfg.fireworks || {};
    this.now = now;
    this.random = random;
    this.file = file;
    this.saveDelayMs = saveDelayMs;
    this.maxNeed = toInt(d.maxNeed, [1, 100000], 100);
    this.state = {
      on: d.enabled !== false,
      music: d.music !== false, // nhạc chúc mừng khi bắn
      start: toInt(d.start, LIMITS.start, 1),
      step: toInt(d.step, LIMITS.step, 1),
      level: 1,      // mốc đang tích nến
      count: 0,      // số nến đã có trong mốc này
      total: 0,      // tổng số nến đã tính
    };
    this.show = null;
    this.serial = 0;
    this.saveTimer = null;
    this.load();
  }

  // ---------------------------------------------------------------- lưu / nạp
  load() {
    if (!this.file) return;
    let s;
    try { s = JSON.parse(fs.readFileSync(this.file, 'utf8')); } catch { return; }
    if (!s || typeof s !== 'object') return;
    const st = this.state;
    if ('on' in s) st.on = !!s.on;
    if ('music' in s) st.music = !!s.music;
    st.start = toInt(s.start, LIMITS.start, st.start);
    st.step = toInt(s.step, LIMITS.step, st.step);
    st.level = toInt(s.level, LIMITS.level, 1);
    st.count = toInt(s.count, LIMITS.count, 0);
    st.total = toInt(s.total, LIMITS.total, 0);
  }

  save() {
    clearTimeout(this.saveTimer);
    this.saveTimer = null;
    if (!this.file) return;
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      fs.writeFileSync(this.file, JSON.stringify(this.state, null, 2));
    } catch (e) { console.error('[pháo hoa] Không lưu được tiến độ:', e.message); }
  }

  /** Nến đến dồn dập (combo) thì gom lại, ghi file tối đa 1 lần / saveDelayMs. */
  saveSoon() {
    if (!this.file || this.saveTimer) return;
    this.saveTimer = setTimeout(() => this.save(), this.saveDelayMs);
    this.saveTimer.unref?.();
  }

  // ---------------------------------------------------------------- tính nến
  /** Số nến cần cho mốc `level`. */
  need(level = this.state.level) {
    const st = this.state;
    return Math.min(this.maxNeed, Math.max(1, st.start + (level - 1) * st.step));
  }

  /**
   * Xem các sự kiện game vừa xảy ra, cộng số nến từ các tin 'goldCandle' (trường n = số quà nến).
   * Trả về tin cần phát thêm: màn pháo hoa (nếu vừa đủ mốc) và tiến độ mới.
   */
  observe(msgs) {
    const st = this.state;
    if (!st.on || !Array.isArray(msgs)) return [];
    let add = 0, by = null;
    for (const m of msgs) {
      if (m && m.t === 'goldCandle' && m.n > 0) { add += Math.round(m.n); by = m.p || by; }
    }
    if (!(add > 0)) return [];
    st.count += add;
    st.total += add;
    const fromLevel = st.level;
    let fired = 0;
    while (st.count >= this.need() && fired < 1000) {
      st.count -= this.need();
      st.level++;
      fired++;
    }
    const out = [];
    if (fired) out.push(this.fire(st.level - 1, by, { from: fromLevel }));
    out.push(this.stateMsg());
    this.saveSoon();
    return out;
  }

  /** Tạo màn pháo hoa cho mốc `level` (from: mốc đầu tiên vừa đạt khi một lần tặng vượt nhiều mốc). */
  fire(level, by = null, { test = false, from = level } = {}) {
    this.show = {
      t: 'fireworks', id: ++this.serial, seed: Math.floor(this.random() * 2147483647),
      level, from: Math.min(from, level), by: by || null, test, startAt: this.now() + SHOW_DELAY_MS,
    };
    return this.show;
  }

  /** Bắn thử (bảng Test Mode): không đổi tiến độ. */
  test(level) {
    return this.fire(toInt(level, LIMITS.level, this.state.level), null, { test: true });
  }

  /** Về mốc 1. */
  reset() {
    Object.assign(this.state, { level: 1, count: 0, total: 0 });
    this.save();
    return this.stateMsg();
  }

  /** patch: { on?, music?, start?, step? } */
  update(patch) {
    if (!patch || typeof patch !== 'object') return this.stateMsg();
    const st = this.state;
    if ('on' in patch) st.on = !!patch.on;
    if ('music' in patch) st.music = !!patch.music;
    if ('start' in patch) st.start = toInt(patch.start, LIMITS.start, st.start);
    if ('step' in patch) st.step = toInt(patch.step, LIMITS.step, st.step);
    this.save();
    return this.stateMsg();
  }

  // ---------------------------------------------------------------- gửi cho màn hình
  publicState() {
    const st = this.state;
    return { on: st.on, music: st.music, start: st.start, step: st.step, level: st.level, count: st.count, need: this.need(), total: st.total };
  }

  stateMsg() { return { t: 'fw', fw: this.publicState() }; }

  /** Màn pháo hoa đang bắn (cho màn hình vừa kết nối / tải lại), hoặc null. */
  currentShow() {
    return this.show && this.now() - this.show.startAt < SHOW_RESUME_MS ? this.show : null;
  }
}
