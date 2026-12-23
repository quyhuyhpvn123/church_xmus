// ============================================================================
//  Màn hình LIVE: kích thước thật mà OBS / TikTok LIVE Studio cấp cho trang game,
//  cảnh báo khi khung sai, và cài đặt căn khung (kiểu khớp, % phóng to, dịch vị trí).
// ============================================================================
import fs from 'node:fs';
import path from 'node:path';

export const FITS = ['contain', 'cover', 'stretch', 'native'];
export const FRAME_KINDS = ['studio', 'obs'];
export const KIND_NAMES = { studio: 'TikTok LIVE Studio', obs: 'OBS', browser: 'Trình duyệt' };
const FIT_NAMES = { contain: 'Vừa khung', cover: 'Lấp đầy', stretch: 'Kéo giãn', native: 'Giữ nguyên 1080×1920' };
const DEFAULT_FRAME = { fit: 'contain', zoom: 100, x: 0, y: 0 };
const GUIDE_MAX_MS = 10 * 60 * 1000;

const num = (v, lo, hi, def) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : def;
};

/** Làm sạch gói { action:'screen', ... } mà màn hình LIVE gửi lên. */
export function cleanReport(m = {}) {
  const px = (v) => Math.round(num(v, 0, 20000, 0));
  return {
    kind: ['studio', 'obs', 'browser'].includes(m.kind) ? m.kind : 'browser',
    w: px(m.w), h: px(m.h),
    dpr: Math.round(num(m.dpr, 0.1, 8, 1) * 100) / 100,
    sw: px(m.sw), sh: px(m.sh),
    s: Math.round(num(m.s, 0, 20, 0) * 1000) / 1000,
    obs: !!m.obs,
    chrome: String(m.chrome || '').replace(/[^\d.]/g, '').slice(0, 16),
  };
}

/** Cảnh báo tiếng Việt cho một màn hình; [] nghĩa là chuẩn 1080×1920. */
export function screenNotes(i) {
  if (!i.w || !i.h) return ['Trang chưa có kích thước (0×0): nguồn chưa hiển thị hoặc bị ẩn.'];
  const notes = [];
  const ratio = i.w / i.h;
  const pw = Math.round(i.w * i.dpr), ph = Math.round(i.h * i.dpr);
  const default800 = i.w === 800 && i.h === 600;
  if (default800) {
    notes.push('Trang đang ở cỡ mặc định 800×600: chưa bật "Độ phân giải tùy chỉnh" 1080×1920, game bị thu nhỏ ở giữa.');
  } else if (Math.abs(ratio - 9 / 16) > 0.01) {
    notes.push(`Trang ${i.w}×${i.h} không phải khung dọc 9:16 nên game bị thu nhỏ, viền tối ${ratio > 9 / 16 ? 'hai bên' : 'trên và dưới'}.`);
  }
  if (Math.abs(i.dpr - 1) > 0.01) {
    notes.push(`Trang bị phóng ${Math.round(i.dpr * 100)}% (thu phóng màn hình Windows): ${i.w}×${i.h} điểm trang = ${pw}×${ph} điểm ảnh.`);
  }
  if (!default800 && i.sh && i.h < 1900 && Math.abs(i.h - i.sh) <= 120) {
    notes.push(`Chiều cao trang (${i.h}) gần bằng chiều cao màn hình máy (${i.sh}): cửa sổ nguồn có thể bị giới hạn theo màn hình.`);
  }
  if (!notes.length && (pw < 1070 || ph < 1900)) notes.push(`Đúng tỉ lệ 9:16 nhưng độ nét thấp hơn 1080×1920 (${pw}×${ph}).`);
  return notes;
}

/** Một dòng log cho cửa sổ server. */
export function describeScreen(i) {
  const name = KIND_NAMES[i.kind] || i.kind;
  const head = `[màn hình] ${name}: trang ${i.w}×${i.h}, DPR ${i.dpr}, game hiển thị ${Math.round(i.s * 100)}%`;
  return i.notes?.length ? `${head}\n  ⚠ ${i.notes.join('\n  ⚠ ')}` : `${head} — chuẩn 1080×1920 ✓`;
}

export function describeFrame(f) {
  return `${FIT_NAMES[f.fit] || f.fit} · ${f.zoom}% · dịch ${f.x}, ${f.y}`;
}

export class Screens {
  /**
   * @param {{ file?: string, saveDelayMs?: number, onGuideOff?: () => void }} opts
   */
  constructor({ file = null, saveDelayMs = 600, onGuideOff = null } = {}) {
    this.file = file;
    this.saveDelayMs = saveDelayMs;
    this.onGuideOff = onGuideOff;
    this.frame = Object.fromEntries(FRAME_KINDS.map((k) => [k, { ...DEFAULT_FRAME }]));
    this.guide = false;
    this.guideTimer = null;
    this.saveTimer = null;
    this.load();
  }

  apply(patch) {
    if (!patch || typeof patch !== 'object') return;
    for (const k of FRAME_KINDS) {
      const p = patch[k];
      if (!p || typeof p !== 'object') continue;
      const f = this.frame[k];
      if (p.reset) Object.assign(f, DEFAULT_FRAME);
      if (FITS.includes(p.fit)) f.fit = p.fit;
      if ('zoom' in p) f.zoom = Math.round(num(p.zoom, 25, 300, f.zoom));
      if ('x' in p) f.x = Math.round(num(p.x, -1080, 1080, f.x));
      if ('y' in p) f.y = Math.round(num(p.y, -1920, 1920, f.y));
    }
  }

  /** Bảng Test Mode đổi cài đặt: { studio:{fit,zoom,x,y,reset}, obs:{...}, guide } */
  update(patch) {
    this.apply(patch);
    if (patch && 'guide' in patch) this.setGuide(!!patch.guide);
    this.saveSoon();
    return this.msg();
  }

  // Khung căn chỉnh chỉ dùng lúc chuẩn bị: không lưu, tự tắt sau 10 phút để không lọt lên sóng.
  setGuide(on) {
    clearTimeout(this.guideTimer);
    this.guide = on;
    if (!on) return;
    this.guideTimer = setTimeout(() => { this.guide = false; this.onGuideOff?.(); }, GUIDE_MAX_MS);
    this.guideTimer.unref?.();
  }

  publicState() {
    return { ...Object.fromEntries(FRAME_KINDS.map((k) => [k, { ...this.frame[k] }])), guide: this.guide };
  }

  msg() { return { t: 'frame', frame: this.publicState() }; }

  load() {
    if (!this.file) return;
    try { this.apply(JSON.parse(fs.readFileSync(this.file, 'utf8'))); } catch { /* chưa có file hoặc file hỏng: dùng mặc định */ }
  }

  saveSoon() {
    if (!this.file) return;
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.save(), this.saveDelayMs);
    this.saveTimer.unref?.();
  }

  save() {
    clearTimeout(this.saveTimer);
    this.saveTimer = null;
    if (!this.file) return;
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      fs.writeFileSync(this.file, JSON.stringify(this.frame, null, 2));
    } catch (e) { console.error('[màn hình] Không lưu được cài đặt khung:', e.message); }
  }
}
