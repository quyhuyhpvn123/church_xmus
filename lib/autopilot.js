// Chế độ tự động (điều khiển trong bảng Test Mode, chạy trên server để mọi màn hình giống nhau):
//   - Thả câu chúc định kỳ: câu chúc Giáng Sinh ngẫu nhiên bay lên trong sân
//   - Rung chuông định kỳ
//   - 3 "người tặng tự động": người chọn sẵn (khách mô phỏng hoặc người xem TikTok đang trong sân)
//     định kỳ tặng số xu đã nhập. Quà tự động chạy hiệu ứng như quà thật nhưng không tính vào Top.
// Cài đặt được lưu vào file JSON để mở lại server vẫn giữ nguyên.

import fs from 'node:fs';
import path from 'node:path';

export const GIFTER_SLOTS = 3;
const LIMITS = { wishSec: [3, 3600], bellSec: [10, 3600], giftSec: [3, 3600], coins: [1, 100000] };
const MAX_WISHES = 60;

const toInt = (v, [lo, hi], def) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : def;
};
const cleanText = (s, max = 90) => {
  const chars = Array.from(String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim());
  return chars.length > max ? chars.slice(0, max - 1).join('') + '…' : chars.join('');
};
const cleanUser = (u) => (u && u.id ? { id: String(u.id), nickname: cleanText(u.nickname || 'Khách', 40), avatar: String(u.avatar || '') } : null);

export class AutoPilot {
  /**
   * @param game  ChurchState
   * @param cfg   config.js
   * @param file  đường dẫn file lưu cài đặt (null = không lưu)
   */
  constructor(game, cfg, { now = () => Date.now(), random = Math.random, file = null } = {}) {
    this.game = game;
    this.cfg = cfg;
    this.now = now;
    this.random = random;
    this.file = file;
    const d = cfg.auto || {};
    this.state = {
      wishes: { on: false, everySec: toInt(d.wishEverySec, LIMITS.wishSec, 20), list: [] },
      bell: { on: false, everySec: toInt(d.bellEverySec, LIMITS.bellSec, 120) },
      gifters: Array.from({ length: GIFTER_SLOTS }, () => ({
        on: false, mode: 'random', user: null, coins: 1, everySec: toInt(d.giftEverySec, LIMITS.giftSec, 60),
      })),
    };
    this.next = { wishes: 0, bell: 0, gifters: Array(GIFTER_SLOTS).fill(0) };
    this.load();
  }

  // ---------------------------------------------------------------- lưu / nạp
  load() {
    if (!this.file) return;
    let saved;
    try { saved = JSON.parse(fs.readFileSync(this.file, 'utf8')); } catch { return; }
    this.apply(saved || {}, { fromFile: true });
  }

  save() {
    if (!this.file) return;
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      fs.writeFileSync(this.file, JSON.stringify(this.state, null, 2));
    } catch (e) { console.error('[auto] Không lưu được cài đặt:', e.message); }
  }

  // ---------------------------------------------------------------- cập nhật từ bảng điều khiển
  /** patch: { wishes?: {on, everySec, list}, bell?: {on, everySec}, gifters?: [{on, mode, id, coins, everySec}] } */
  update(patch) {
    this.apply(patch || {}, { fromFile: false });
    this.save();
  }

  apply(patch, { fromFile }) {
    const now = this.now();
    const st = this.state;
    // Bật lên: chạy lần đầu sau ~1,5 giây để thấy ngay; đổi số giây khi đang bật: tính lại từ bây giờ.
    const arm = (key, i, wasOn, oldSec, item) => {
      if (!item.on) return;
      const set = (v) => { if (i == null) this.next[key] = v; else this.next[key][i] = v; };
      if (!wasOn || fromFile) set(now + (fromFile ? item.everySec * 1000 : 1500));
      else if (item.everySec !== oldSec) set(now + item.everySec * 1000);
    };

    if (patch.wishes && typeof patch.wishes === 'object') {
      const w = st.wishes, was = w.on, sec = w.everySec;
      if ('on' in patch.wishes) w.on = !!patch.wishes.on;
      if ('everySec' in patch.wishes) w.everySec = toInt(patch.wishes.everySec, LIMITS.wishSec, w.everySec);
      if (Array.isArray(patch.wishes.list)) w.list = patch.wishes.list.map((s) => cleanText(s)).filter(Boolean).slice(0, MAX_WISHES);
      arm('wishes', null, was, sec, w);
    }
    if (patch.bell && typeof patch.bell === 'object') {
      const b = st.bell, was = b.on, sec = b.everySec;
      if ('on' in patch.bell) b.on = !!patch.bell.on;
      if ('everySec' in patch.bell) b.everySec = toInt(patch.bell.everySec, LIMITS.bellSec, b.everySec);
      arm('bell', null, was, sec, b);
    }
    if (Array.isArray(patch.gifters)) {
      patch.gifters.slice(0, GIFTER_SLOTS).forEach((p, i) => {
        if (!p || typeof p !== 'object') return;
        const g = st.gifters[i], was = g.on, sec = g.everySec;
        if ('coins' in p) g.coins = toInt(p.coins, LIMITS.coins, g.coins);
        if ('everySec' in p) g.everySec = toInt(p.everySec, LIMITS.giftSec, g.everySec);
        if (fromFile) {
          g.mode = ['random', 'mock', 'user'].includes(p.mode) ? p.mode : 'random';
          g.user = g.mode === 'random' ? null : cleanUser(p.user);
          if (g.mode !== 'random' && !g.user) g.mode = 'random';
        } else if ('mode' in p) {
          this.chooseGifter(g, p.mode, p.id);
        }
        if ('on' in p) g.on = !!p.on;
        arm('gifters', i, was, sec, g);
      });
    }
  }

  /** mode 'random': người ngẫu nhiên trong sân mỗi lần; 'mock': tạo 1 khách mô phỏng cố định; 'user': người có id trong sân. */
  chooseGifter(g, mode, id) {
    if (mode === 'user') {
      const p = id != null ? this.game.players.get(String(id)) : null;
      if (!p) return;                              // người đó không còn trong danh sách: giữ lựa chọn cũ
      g.mode = 'user';
      g.user = cleanUser(p);
    } else if (mode === 'mock') {
      if (g.mode === 'mock' && g.user) return;     // giữ khách mô phỏng đang có
      g.mode = 'mock';
      g.user = cleanUser(this.game.mockUser(0));
    } else {
      g.mode = 'random';
      g.user = null;
    }
  }

  // ---------------------------------------------------------------- chạy định kỳ (mỗi giây)
  tick() {
    const out = [];
    const now = this.now();
    let fired = false;
    const st = this.state;
    if (st.wishes.on && now >= this.next.wishes) {
      this.next.wishes = now + st.wishes.everySec * 1000;
      this.fireWish(out);
      fired = true;
    }
    if (st.bell.on && now >= this.next.bell) {
      this.next.bell = now + st.bell.everySec * 1000;
      if (!this.game.mass.active) out.push({ t: 'bell', auto: true });   // Giờ Lễ đã có chuông riêng
      fired = true;
    }
    st.gifters.forEach((g, i) => {
      if (!g.on || now < this.next.gifters[i]) return;
      this.next.gifters[i] = now + g.everySec * 1000;
      this.fireGift(g, out);
      fired = true;
    });
    if (fired) out.push(this.stateMsg());
    return out;
  }

  fireWish(out) {
    const list = this.state.wishes.list.length ? this.state.wishes.list : this.cfg.texts?.blessings || [];
    if (!list.length) return;
    out.push({ t: 'blessing', text: list[Math.floor(this.random() * list.length)] });
  }

  giftFor(coins) {
    // 1 xu = Hoa hồng (Nến Vàng) như quà thật; giá khác: phân loại theo số xu (Nến Vàng / Chuông / Phép Màu)
    const name = coins === 1 ? 'Rose' : `Quà ${coins} xu`;
    return { id: 'auto_' + coins, name, unitCoins: coins, repeatCount: 1, streakable: false, repeatEnd: true };
  }

  fireGift(g, out) {
    let user = g.user;
    if (g.mode === 'random' || !user) {
      const ids = this.game.present;
      const p = ids.length ? this.game.players.get(ids[Math.floor(this.random() * ids.length)]) : null;
      user = p ? { id: p.id, nickname: p.nickname, avatar: p.avatar } : this.game.mockUser(0);
    }
    this.game.gift(user, this.giftFor(g.coins), out, { auto: true });
  }

  // ---------------------------------------------------------------- gửi cho bảng điều khiển
  publicState() {
    const st = this.state;
    return {
      wishes: { on: st.wishes.on, everySec: st.wishes.everySec, list: st.wishes.list, nextAt: st.wishes.on ? this.next.wishes : 0 },
      bell: { on: st.bell.on, everySec: st.bell.everySec, nextAt: st.bell.on ? this.next.bell : 0 },
      gifters: st.gifters.map((g, i) => ({
        on: g.on, mode: g.mode, coins: g.coins, everySec: g.everySec,
        user: g.user ? { id: g.user.id, nickname: g.user.nickname } : null,
        nextAt: g.on ? this.next.gifters[i] : 0,
      })),
    };
  }

  stateMsg() { return { t: 'auto', auto: this.publicState() }; }
}
