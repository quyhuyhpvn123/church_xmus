// ============================================================================
//  Nhà Thờ Đêm Noel Online — server
//  - Express phục vụ màn hình game (public/)
//  - WebSocket /ws phát sự kiện game tới OBS / TikTok LIVE Studio / bảng Test Mode
//  - Nguồn sự kiện: TikFinity Desktop (ws://127.0.0.1:21213) và/hoặc tiktok-live-connector theo username
// ============================================================================
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { WebSocketServer } from 'ws';
import config from './config.js';
import { normalizeEvent, messageId, AVATAR_HOST } from './lib/normalize.js';
import { ChurchState } from './lib/church-state.js';
import { AutoPilot } from './lib/autopilot.js';
import { Fireworks } from './lib/fireworks.js';
import { Screens, cleanReport, screenNotes, describeScreen, describeFrame } from './lib/screens.js';
import { TikfinityBridge } from './lib/tikfinity-bridge.js';
import { TikTokConnector, cleanUsername } from './lib/tiktok-connector.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(__dirname, 'public');
const PORT = config.port;
const HOST = config.host;
const USERNAME = cleanUsername(process.argv[2] || config.tiktok.username || '');

// Cài đặt bảng Test Mode được lưu trong thư mục data/ (đặt DATA_DIR để dùng thư mục khác).
const DATA = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(__dirname, 'data');
const game = new ChurchState(config);
const autopilot = new AutoPilot(game, config, { file: path.join(DATA, 'auto.json') });
const fireworks = new Fireworks(config, { file: path.join(DATA, 'fireworks.json') });
const screens = new Screens({ file: path.join(DATA, 'screen.json'), onGuideOff: () => emit([screens.msg()]) });
const settings = { music: !!config.backgroundMusic, nowPlaying: '' };
const app = express();
const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 16 * 1024 });

// ------------------------------------------------------------------ phát sự kiện
function sendAll(payload) {
  const data = JSON.stringify({ now: Date.now(), ...payload });
  for (const ws of wss.clients) if (ws.readyState === 1 && ws.bufferedAmount < 1e6) ws.send(data);
}
// Mọi sự kiện game đi qua đây: chế độ Pháo Hoa đếm nến được tặng và thêm màn pháo hoa khi đủ mốc.
function emit(msgs) {
  if (!msgs || !msgs.length) return;
  let extra = [];
  try { extra = fireworks.observe(msgs); } catch (e) { console.error('[pháo hoa]', e); }
  sendAll({ msgs: extra.length ? [...msgs, ...extra] : msgs });
}
function snapshotMsg() {
  return {
    t: 'snapshot',
    state: {
      ...game.snapshot(), settings, auto: autopilot.publicState(),
      fw: fireworks.publicState(), fwShow: fireworks.currentShow(),
      frame: screens.publicState(), screens: screenList(),
    },
  };
}
// Màn hình LIVE (OBS / LIVE Studio) đang kết nối và kích thước trang mà chúng thật sự nhận được.
let screenSeq = 0, screensTimer = null;
function screenList() {
  const list = [];
  for (const ws of wss.clients) if (ws.screen && ws.readyState === 1) list.push(ws.screen);
  return list.sort((a, b) => a.id - b.id);
}
// Kéo thanh trượt gửi nhiều lệnh liên tiếp: chỉ ghi một dòng log khi đã dừng tay.
const frameLogTimers = {};
function logFrameSoon(k) {
  clearTimeout(frameLogTimers[k]);
  frameLogTimers[k] = setTimeout(() => {
    console.log(`[màn hình] Căn khung ${k === 'studio' ? 'LIVE Studio' : 'OBS / trình duyệt'}: ${describeFrame(screens.frame[k])}`);
  }, 900);
}
function pushScreens() {
  clearTimeout(screensTimer);
  screensTimer = setTimeout(() => emit([{ t: 'screens', list: screenList() }]), 200);
}
function status() { return { t: 'status', tikfinity: bridge?.snapshot() || null, tiktok: tiktok.snapshot() }; }
let statusTimer = null;
function pushStatus() { clearTimeout(statusTimer); statusTimer = setTimeout(() => emit([status()]), 150); }

// Khi cả TikFinity và tiktok-live-connector cùng nối một phòng, bỏ gói trùng theo msgId.
const seen = new Set();
function duplicate(data) {
  const id = messageId(data);
  if (!id) return false;
  if (seen.has(id)) return true;
  seen.add(id);
  if (seen.size > 5000) seen.delete(seen.values().next().value);
  return false;
}
function onTikTokEvent(event, data) {
  if (duplicate(data)) return false;
  const ev = normalizeEvent(event, data);
  if (!ev) return false;
  // Ghi tên quà ra cửa sổ server để dễ thêm vào config.gifts.byName
  if (ev.type === 'gift' && (!ev.gift.streakable || ev.gift.repeatEnd)) {
    console.log(`[Quà] ${ev.user.nickname}: ${ev.gift.name} ×${ev.gift.repeatCount} (${ev.gift.unitCoins} xu/quà)`);
  }
  try { emit(game.handle(ev)); } catch (e) { console.error('[game] Lỗi xử lý', event, e); }
  return true;
}

const bridge = config.tikfinity.enabled
  ? new TikfinityBridge({ url: config.tikfinity.url, onEvent: onTikTokEvent, onStatus: pushStatus })
  : null;
const tiktok = new TikTokConnector({ apiKey: config.tiktok.apiKey, onEvent: onTikTokEvent, onStatus: pushStatus });

// ------------------------------------------------------------------ HTTP
app.disable('x-powered-by');
// TikTok LIVE Studio kiểm tra trang bằng XHR trước khi thêm nguồn "Liên kết":
// chỉ trang HTML chính được phép đọc chéo nguồn.
function sendIndex(_req, res) {
  res.set({ 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' });
  res.sendFile(path.join(PUBLIC, 'index.html'));
}
app.get(['/', '/index.html'], sendIndex);
app.use(express.static(PUBLIC, { index: false, setHeaders: (res) => res.set('Cache-Control', 'no-store') }));

// Cấu hình phía client (bố cục, chữ, giọng đọc...)
const clientConfig = () => ({
  layout: config.layout,
  texts: config.texts,
  tts: config.tts,
  mass: { goal: config.mass.goal, durationSec: config.mass.durationSec },
  gifts: { goldCandleSec: config.gifts.goldCandleSec, smallMaxCoins: config.gifts.smallMaxCoins, mediumMaxCoins: config.gifts.mediumMaxCoins },
  stage: config.stage,
});
app.get('/config.json', (_req, res) => res.set('Cache-Control', 'no-store').json(clientConfig()));

// Danh sách file âm thanh đang có (client chỉ tải file tồn tại, còn lại dùng âm thanh tổng hợp).
// music: các bài trong public/assets/audio/music/ được phát luân phiên cùng các bài Giáng Sinh tổng hợp.
app.get('/audio-manifest.json', (_req, res) => {
  const dir = path.join(PUBLIC, 'assets', 'audio');
  const names = ['bgm_church', 'bell_chime', 'miracle_choir'];
  let music = [];
  try {
    music = fs.readdirSync(path.join(dir, 'music'))
      .filter((f) => /\.(mp3|ogg|m4a|wav)$/i.test(f) && !f.startsWith('.'))
      .sort((a, b) => a.localeCompare(b))
      .slice(0, 50)
      .map((f) => ({ file: 'assets/audio/music/' + encodeURIComponent(f), title: f.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ') }));
  } catch { /* chưa có thư mục nhạc */ }
  res.set('Cache-Control', 'no-store').json({ sfx: names.filter((n) => fs.existsSync(path.join(dir, n + '.mp3'))), music });
});

app.get('/api/state', (_req, res) => res.set('Cache-Control', 'no-store').json({ now: Date.now(), state: snapshotMsg().state, ...status() }));

// Giọng đọc dự phòng qua Google (chỉ khi config.tts.serverFallback = true)
app.get('/tts', async (req, res) => {
  if (!config.tts?.serverFallback) return res.status(404).end();
  const text = String(req.query.text || '').slice(0, 190);
  if (!text) return res.status(400).end();
  try {
    const url = 'https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=' +
      encodeURIComponent((config.tts.lang || 'vi-VN').slice(0, 2)) + '&q=' + encodeURIComponent(text);
    const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(8000) });
    if (!r.ok) return res.status(502).end();
    res.set('Content-Type', 'audio/mpeg').send(Buffer.from(await r.arrayBuffer()));
  } catch {
    res.status(502).end();
  }
});

// Ảnh đại diện TikTok được server tải hộ (chỉ CDN TikTok) để canvas luôn vẽ được, kèm bộ nhớ đệm.
const avatarCache = new Map(), avatarPending = new Map();
async function loadAvatar(src) {
  if (avatarCache.has(src)) return avatarCache.get(src);
  if (avatarPending.has(src)) return avatarPending.get(src);
  const job = (async () => {
    let result = null;
    try {
      let next = src, r = null;
      for (let hop = 0; hop < 4 && next; hop++) {
        const target = new URL(next);
        if (target.protocol !== 'https:' || !AVATAR_HOST.test(target.hostname)) return null;
        r = await fetch(target, { signal: AbortSignal.timeout(6000), redirect: 'manual', headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' } });
        next = r.status >= 300 && r.status < 400 && r.headers.get('location') ? new URL(r.headers.get('location'), target).href : null;
      }
      if (!r || next) return null;
      const type = (r.headers.get('content-type') || '').split(';')[0].trim();
      if (r.ok && /^image\/(jpeg|png|webp|gif|avif)$/.test(type)) {
        const data = Buffer.from(await r.arrayBuffer());
        if (data.length && data.length <= 800000) result = { type, data };
      }
    } catch { /* mạng lỗi: trả 404, client vẽ nhân vật hoạt hình thay thế */ }
    avatarCache.set(src, result);
    if (avatarCache.size > 600) avatarCache.delete(avatarCache.keys().next().value);
    return result;
  })();
  avatarPending.set(src, job);
  try { return await job; } finally { avatarPending.delete(src); }
}
app.get('/api/avatar', async (req, res) => {
  const src = String(req.query.u || '');
  let ok = false;
  try { const u = new URL(src); ok = u.protocol === 'https:' && AVATAR_HOST.test(u.hostname); } catch { /* URL hỏng */ }
  const hit = ok ? await loadAvatar(src) : null;
  if (!hit) return res.status(404).set('Cache-Control', 'no-store').end();
  res.set({ 'Content-Type': hit.type, 'Cache-Control': 'private, max-age=3600', 'X-Content-Type-Options': 'nosniff' }).send(hit.data);
});

// ------------------------------------------------------------------ WebSocket
wss.on('connection', (ws, req) => {
  ws.isAlive = true;
  ws.on('pong', () => { ws.isAlive = true; });
  // Lệnh điều khiển chỉ nhận từ chính trang của server này (không nhận từ trang web lạ).
  const origin = req.headers.origin;
  const trusted = !origin || origin === `http://${req.headers.host}` || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
  ws.send(JSON.stringify({ now: Date.now(), msgs: [snapshotMsg(), status()] }));
  ws.on('close', () => { if (ws.screen) pushScreens(); });
  ws.on('message', (raw) => {
    if (!trusted) return;
    let msg;
    try { msg = JSON.parse(String(raw)); } catch { return; }
    if (!msg || typeof msg !== 'object') return;
    try {
      switch (msg.action) {
        case 'simulate': {
          const kind = String(msg.kind || '');
          const out = game.simulate(kind, typeof msg.text === 'string' ? msg.text : '');
          emit(kind === 'reset' ? [snapshotMsg()] : out);
          break;
        }
        case 'music': settings.music = !!msg.on; emit([{ t: 'settings', settings }]); break;
        case 'musicNext': emit([{ t: 'musicNext' }]); break;
        case 'nowPlaying': {
          // Màn hình LIVE báo bài đang phát để bảng Test Mode hiển thị
          const title = String(msg.title || '').slice(0, 80);
          if (title !== settings.nowPlaying) { settings.nowPlaying = title; emit([{ t: 'settings', settings }]); }
          break;
        }
        case 'auto': autopilot.update(msg.patch); emit([autopilot.stateMsg()]); break;
        case 'fw': emit([fireworks.update(msg.patch)]); break;
        case 'fwReset': emit([fireworks.reset()]); break;
        case 'fwTest': emit([fireworks.test(msg.level)]); break;
        case 'screen': {
          const info = cleanReport(msg);
          info.id = ws.screenId ||= ++screenSeq;
          info.notes = screenNotes(info);
          const key = `${info.kind} ${info.w}x${info.h} ${info.dpr} ${info.s}`;
          if (ws.screenKey !== key) { ws.screenKey = key; console.log(describeScreen(info)); }
          ws.screen = info;
          pushScreens();
          break;
        }
        case 'frame': {
          const out = screens.update(msg.patch);
          for (const k of Object.keys(msg.patch || {})) if (k !== 'guide' && out.frame[k]) logFrameSoon(k);
          emit([out]);
          break;
        }
        case 'tiktokConnect': tiktok.connect(String(msg.username || '')); break;
        case 'tiktokDisconnect': tiktok.disconnect(); break;
        case 'tikfinityReconnect': bridge?.reconnect(); pushStatus(); break;
      }
    } catch (e) { console.error('[ws] Lỗi lệnh', msg.action, e); }
  });
});

// Mỗi giây: kết thúc Giờ Lễ đúng hạn, nến tàn, mời người im lặng quá lâu rời sân, dọn lịch cũ.
// Đồng thời chạy các chế độ tự động (câu chúc, rung chuông, người tặng tự động).
const ticker = setInterval(() => {
  try { emit([...game.tick(), ...autopilot.tick()]); } catch (e) { console.error('[tick]', e); }
}, 1000);

const heartbeat = setInterval(() => {
  for (const ws of wss.clients) {
    if (ws.isAlive === false) { ws.terminate(); continue; }
    ws.isAlive = false;
    try { ws.ping(); } catch { /* đã đóng */ }
  }
}, 20000);

// ------------------------------------------------------------------ khởi động
server.on('error', (err) => {
  console.error(err.code === 'EADDRINUSE' ? `Cổng ${PORT} đang được dùng. Đóng server cũ hoặc đặt PORT khác.` : err.message);
  process.exit(1);
});
server.listen(PORT, HOST, () => {
  const base = `http://localhost:${PORT}`;
  console.log(`
=== ⛪ NHÀ THỜ ĐÊM NOEL ONLINE ===
Chế độ test / điều khiển : ${base}/?debug=true
OBS (Browser 1080x1920)  : ${base}/
TikTok LIVE Studio (Link): http://127.0.0.1:${PORT}/#tiktok.studio
TikFinity Event API      : ${config.tikfinity.enabled ? config.tikfinity.url.split('?')[0] : 'TẮT'}
TikTok username          : ${USERNAME ? '@' + USERNAME : '(chưa đặt — nhập trong bảng Test Mode nếu cần)'}
Giữ cửa sổ này mở trong suốt buổi LIVE.
`);
  bridge?.start();
  if (USERNAME) tiktok.connect(USERNAME);
});

function shutdown() {
  clearInterval(heartbeat); clearInterval(ticker);
  if (fireworks.saveTimer) fireworks.save();
  if (screens.saveTimer) screens.save();
  bridge?.stop(); tiktok.disconnect(false);
  for (const ws of wss.clients) ws.terminate();
  server.close(); process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
