/* ============================================================================
   Nhà Thờ Đêm Noel Online — game.js
   Canvas 1080x1920 · Vanilla JS · 60 FPS
   ========================================================================== */
(() => {
  'use strict';

  const W = 1080, H = 1920;
  const QS = new URLSearchParams(location.search);
  const flag = (k, def) => {
    if (!QS.has(k)) return def;
    return !['0', 'false', 'off', 'no'].includes((QS.get(k) || '').toLowerCase());
  };
  const DEBUG = flag('debug', false);
  const STUDIO = location.hash.includes('tiktok.studio');

  // Giờ server: mọi màn hình (OBS, LIVE Studio, Test Mode) chạy hiệu ứng cùng thời điểm.
  let clockOffset = 0;
  const serverNow = () => Date.now() + clockOffset;
  /** Đổi mốc giờ server (ms) sang đồng hồ hoạt ảnh NOW (giây). */
  const toLocal = (ms) => NOW + (ms - serverNow()) / 1000;

  // ---------------------------------------------------------------------------
  //  Cấu hình mặc định (sẽ được ghi đè bởi /config.json từ server)
  // ---------------------------------------------------------------------------
  const DEFAULT_CFG = {
    layout: {
      bellTowers: [{ x: 0.26, y: 0.28 }, { x: 0.74, y: 0.28 }],
      roseWindow: { x: 0.5, y: 0.47, r: 0.09 },
      courtyard: { x0: 0.10, x1: 0.90, y0: 0.75, y1: 0.95 },
      exclusions: [{ x0: 0, x1: 0.31, y0: 0.70, y1: 0.915 }, { x0: 0.69, x1: 1, y0: 0.60, y1: 0.915 }],
      stage: { x: 0.5, y: 0.815 },
      door: { x: 0.5, y: 0.742 },
      figureHeight: 185, figureHeightCrowd: 150,
      nameSize: 28, nameSizeCrowd: 21,
      maxAvatars: 45,
      avatarIdleSec: 60,
    },
    texts: {
      bellBanner: '🔔 {name} đã rung chuông cầu bình an! 🔔',
      goldCandleBanner: '🕯️ {name} thắp Nến Vàng VIP! 🕯️',
      miracleTitle: '✨ PHÉP MÀU ĐÊM GIÁNG SINH ✨',
      miracleSpeech: 'Phép màu Giáng Sinh từ {name}. {wish}',
      massTitle: '⛪ GIỜ LỄ 0H · MỪNG CHÚA GIÁNG SINH ⛪',
      massSubtitle: 'Cảm ơn cả nhà đã cùng thắp sáng đêm an lành!',
      santaName: 'Ông Già Noel',
      blessingTitle: 'Lời chúc Giáng Sinh',
      autoBellText: '🔔 Chuông nhà thờ ngân vang · Chúc cả nhà Giáng Sinh an lành 🔔',
      fireworksBanner: '🎆 PHÁO HOA MỐC {level} 🎆',
      fireworksThanks: '🎆 Cảm ơn {name} đã châm ngòi pháo hoa mốc {level}!',
      fireworksHint: 'Tặng nến 🕯️',
      blessings: ['Chúc cả nhà Giáng Sinh an lành 🎄'],
      confessionVerdicts: ['Tha thứ! Nhưng phải rửa hết chồng bát sau tiệc Noel 🍽️'],
      matchmakingBlessings: ['Đêm Noel có đôi, khỏi lo lạnh 🧣'],
      miracleWishes: ['Chúc cả nhà một mùa Giáng Sinh an lành!'],
      mockNames: ['Minh Anh', 'Tuấn Kiệt', 'Bảo Ngọc', 'Hoàng Long', 'Thu Hà', 'Gia Huy'],
      mockWishes: ['Năm mới có người yêu', 'Cả nhà mạnh khỏe bình an'],
      mockConfessions: ['Con lỡ ăn vụng bánh của em'],
    },
    tts: { enabled: true, lang: 'vi-VN', rate: 1, pitch: 1.05, serverFallback: false },
    mass: { goal: 100, durationSec: 15 },
    gifts: { goldCandleSec: 60, smallMaxCoins: 14, mediumMaxCoins: 99 },
    stage: { matchMs: 5200, miracleMs: 9000 },
  };
  let CFG = DEFAULT_CFG;

  // ---------------------------------------------------------------------------
  //  Tiện ích
  // ---------------------------------------------------------------------------
  const $ = (s) => document.querySelector(s);
  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
  const easeInOutSine = (t) => -(Math.cos(Math.PI * t) - 1) / 2;
  const TAU = Math.PI * 2;
  const UI_FONT = '"Segoe UI", Roboto, "Noto Sans", Arial, sans-serif';
  const fill = (tpl, vars) => String(tpl).replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? ''));

  function deepMerge(base, over) {
    if (!over || typeof over !== 'object' || Array.isArray(over)) return over === undefined ? base : over;
    const out = Array.isArray(base) ? [...base] : { ...base };
    for (const k of Object.keys(over)) {
      out[k] = base && typeof base[k] === 'object' && !Array.isArray(base[k]) ? deepMerge(base[k], over[k]) : over[k];
    }
    return out;
  }

  function hashStr(s) {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }

  function shortName(name, max = 10) {
    const chars = Array.from(String(name || '').trim());
    return chars.length > max ? chars.slice(0, max - 1).join('') + '…' : chars.join('');
  }

  function makeCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.ceil(w));
    c.height = Math.max(1, Math.ceil(h));
    return c;
  }

  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function roundRect(g, x, y, w, h, r) {
    g.beginPath();
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r);
    g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r);
    g.arcTo(x, y, x + w, y, r);
    g.closePath();
  }

  function wrapText(g, text, maxW, maxLines) {
    const words = String(text).split(/\s+/).filter(Boolean);
    const lines = [];
    let cur = '';
    for (const w of words) {
      if (g.measureText(w).width > maxW) {
        let piece = cur ? cur + ' ' : '';
        for (const ch of Array.from(w)) {
          if (g.measureText(piece + ch).width > maxW && piece.trim()) { lines.push(piece.trim()); piece = ch; }
          else piece += ch;
        }
        cur = piece;
        continue;
      }
      const t = cur ? cur + ' ' + w : w;
      if (g.measureText(t).width > maxW && cur) { lines.push(cur); cur = w; } else cur = t;
    }
    if (cur) lines.push(cur);
    if (lines.length > maxLines) {
      lines.length = maxLines;
      let last = Array.from(lines[maxLines - 1]);
      while (last.length && g.measureText(last.join('') + '…').width > maxW) last.pop();
      lines[maxLines - 1] = last.join('') + '…';
    }
    return lines;
  }

  // ---------------------------------------------------------------------------
  //  DOM & scale khung 1080x1920 vừa cửa sổ
  // ---------------------------------------------------------------------------
  const stageEl = $('#stage');
  const canvas = $('#game');
  const ctx = canvas.getContext('2d');

  // Loại màn hình: LIVE Studio (link có #tiktok.studio), OBS (có window.obsstudio) hay tab trình duyệt.
  const KIND = DEBUG ? 'debug' : STUDIO ? 'studio' : window.obsstudio ? 'obs' : 'browser';
  const FRAME_KEY = KIND === 'studio' ? 'studio' : 'obs';
  // Căn khung do bảng Test Mode chỉnh (chỉ áp dụng cho màn hình LIVE, không áp dụng cho tab Test Mode).
  let frameCfg = null, frameAll = null;
  const fitNow = { w: 0, h: 0, dpr: 1, sx: 1, sy: 1 };

  // Khớp khung 1080x1920 vào trang. Kiểu khớp: contain = vừa khung (mặc định), cover = lấp đầy,
  // stretch = kéo giãn đủ trang, native = giữ nguyên 1080x1920 tại góc trên trái. Sau đó nhân % phóng to và dịch.
  // Test Mode trên màn hình rộng: chừa 392px bên phải cho bảng điều khiển.
  function fitStage() {
    const vw = innerWidth, vh = innerHeight;
    if (!(vw > 0 && vh > 0)) return; // LIVE Studio có lúc nạp trang ở 0×0: chờ trang có kích thước thật
    const wide = DEBUG && vw >= 760;
    document.body.classList.toggle('wide', wide);
    const f = DEBUG ? null : frameCfg;
    const fit = f?.fit || 'contain';
    let bw = vw - (wide ? 392 : 0), bh = vh;
    if (fit === 'native') { bw = W; bh = H; }
    let sx, sy;
    if (fit === 'stretch') { sx = bw / W; sy = bh / H; }
    else sx = sy = (fit === 'cover' ? Math.max : Math.min)(bw / W, bh / H);
    const z = (f?.zoom || 100) / 100;
    sx *= z; sy *= z;
    const ox = (bw - W * sx) / 2 + (f?.x || 0) * sx;
    const oy = (bh - H * sy) / 2 + (f?.y || 0) * sy;
    stageEl.style.transform = `translate(${ox}px, ${oy}px) scale(${sx}, ${sy})`;
    Object.assign(fitNow, { w: vw, h: vh, dpr: devicePixelRatio || 1, sx, sy });
    updateGuide();
    reportScreen();
  }
  // Một số trình duyệt nhúng (LIVE Studio, OBS) đổi cỡ trang mà không phát sự kiện resize:
  // nghe thêm visualViewport, ResizeObserver và kiểm tra lại mỗi 0,5 giây.
  addEventListener('resize', fitStage);
  window.visualViewport?.addEventListener('resize', fitStage);
  try { new ResizeObserver(() => fitStage()).observe(document.documentElement); } catch { /* trình duyệt cũ */ }
  let lastDim = '';
  setInterval(() => {
    const d = `${innerWidth}x${innerHeight}@${devicePixelRatio}`;
    if (d !== lastDim) { lastDim = d; fitStage(); }
  }, 500);

  function setFrame(all) {
    if (!all) return;
    frameAll = all;
    frameCfg = all[FRAME_KEY] || null;
    fitStage();
    if (DEBUG) applyFramePanel();
  }

  // Báo kích thước thật về server: bảng Test Mode và cửa sổ server hiện ra để biết khung có chuẩn không.
  let screenSent = '', screenTimer = 0;
  function reportScreen(force = false) {
    if (DEBUG) return;
    clearTimeout(screenTimer);
    screenTimer = setTimeout(() => {
      const info = {
        kind: KIND, w: innerWidth, h: innerHeight, dpr: devicePixelRatio || 1,
        sw: screen.width, sh: screen.height, s: +Math.min(fitNow.sx, fitNow.sy).toFixed(3),
        obs: !!window.obsstudio, chrome: (navigator.userAgent.match(/Chrome\/([\d.]+)/) || [])[1] || '',
      };
      const key = JSON.stringify(info);
      if (key === screenSent && !force) return;
      try {
        if (ws && ws.readyState === 1) { ws.send(JSON.stringify({ action: 'screen', ...info })); screenSent = key; }
      } catch { /* chưa kết nối: gửi lại khi WebSocket mở */ }
    }, 250);
  }

  // Khung căn chỉnh (bật trong bảng Test Mode): viền vàng = mép trang, viền hồng = mép khung game.
  let guideEls = null;
  function updateGuide() {
    const on = !DEBUG && !!frameAll?.guide;
    if (!on) { if (guideEls) { guideEls.page.remove(); guideEls.stage.remove(); guideEls = null; } return; }
    if (!guideEls) {
      const page = document.createElement('div');
      page.className = 'guide-page';
      page.innerHTML = '<span></span>';
      const stage = document.createElement('div');
      stage.className = 'guide-stage';
      stage.innerHTML = '<i class="c tl"></i><i class="c tr"></i><i class="c bl"></i><i class="c br"></i><i class="x"></i><div class="t"></div>';
      document.body.appendChild(page);
      stageEl.appendChild(stage);
      guideEls = { page, stage };
    }
    const f = frameCfg || { fit: 'contain', zoom: 100, x: 0, y: 0 };
    const fitName = { contain: 'Vừa khung', cover: 'Lấp đầy', stretch: 'Kéo giãn', native: 'Giữ nguyên 1080×1920' }[f.fit] || f.fit;
    const pw = Math.round(fitNow.w * fitNow.dpr), ph = Math.round(fitNow.h * fitNow.dpr);
    const name = { studio: 'TikTok LIVE Studio', obs: 'OBS', browser: 'Trình duyệt' }[KIND] || KIND;
    guideEls.page.firstChild.textContent = `Mép trang ${fitNow.w}×${fitNow.h}`;
    guideEls.stage.querySelector('.t').innerHTML =
      `<b>KHUNG GAME 1080×1920</b>` +
      `<p>${name}</p>` +
      `<p>Trang: ${fitNow.w}×${fitNow.h} · DPR ${+fitNow.dpr.toFixed(2)} → ${pw}×${ph} điểm ảnh</p>` +
      `<p>Game đang hiện ${Math.round(Math.min(fitNow.sx, fitNow.sy) * 100)}%</p>` +
      `<p>Căn khung: ${fitName} · ${f.zoom}% · dịch ${f.x}, ${f.y}</p>` +
      `<p class="k">Viền <span style="color:#ffd23f">vàng</span> = mép trang · viền <span style="color:#ff4fd8">hồng</span> = mép game.<br>Chỉnh cho 2 viền trùng mép khung LIVE.</p>`;
  }

  fitStage();

  // ---------------------------------------------------------------------------
  //  Tài nguyên hình ảnh
  // ---------------------------------------------------------------------------
  function loadImage(src, { noReferrer = false, timeout = 8000 } = {}) {
    return new Promise((resolve) => {
      const img = new Image();
      if (noReferrer) img.referrerPolicy = 'no-referrer';
      let done = false;
      const fin = (ok) => { if (done) return; done = true; resolve(ok && img.naturalWidth > 0 ? img : null); };
      img.onload = () => fin(true);
      img.onerror = () => fin(false);
      setTimeout(() => fin(img.complete), timeout);
      img.src = src;
    });
  }

  const ASSETS = { bg: null, chars: [], santa: null, wings: null, mistletoe: null, women: [], men: [], santaBody: null };
  const bgCanvas = makeCanvas(W, H);

  async function loadAssets() {
    const charFiles = Array.from({ length: 12 }, (_, i) => `assets/characters/char_${String(i + 1).padStart(2, '0')}.svg`);
    const peopleFiles = [1, 2, 3, 4].flatMap((i) => [`assets/people/woman_${i}.svg`, `assets/people/man_${i}.svg`]);
    const [bg, santa, wings, mistletoe, santaBody, ...rest] = await Promise.all([
      loadImage('assets/church_bg.png', { timeout: 20000 }),
      loadImage('assets/characters/char_santa.svg'),
      loadImage('assets/decor/angel_wings.svg'),
      loadImage('assets/decor/mistletoe.svg'),
      loadImage('assets/people/santa_body.svg'),
      ...peopleFiles.map((f) => loadImage(f)),
      ...charFiles.map((f) => loadImage(f)),
    ]);
    const ppl = rest.slice(0, peopleFiles.length), chars = rest.slice(peopleFiles.length);
    Object.assign(ASSETS, {
      bg, santa, wings, mistletoe, santaBody, chars: chars.filter(Boolean),
      women: ppl.filter((img, i) => img && i % 2 === 0), men: ppl.filter((img, i) => img && i % 2 === 1),
    });
    renderBackground();
  }

  function renderBackground() {
    const g = bgCanvas.getContext('2d');
    if (ASSETS.bg) {
      const iw = ASSETS.bg.naturalWidth, ih = ASSETS.bg.naturalHeight;
      const s = Math.max(W / iw, H / ih);
      const dw = iw * s, dh = ih * s;
      g.imageSmoothingQuality = 'high';
      g.drawImage(ASSETS.bg, (W - dw) / 2, (H - dh) / 2, dw, dh);
      try { prepareBells(ASSETS.bg, (W - dw) / 2, (H - dh) / 2, s); } catch (e) { bells = []; console.error('[chuông]', e); }
      return;
    }
    // Nền dự phòng khi chưa có church_bg.png
    const sky = g.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#0a1436'); sky.addColorStop(0.55, '#1b2c5e'); sky.addColorStop(0.72, '#2a3566');
    sky.addColorStop(0.73, '#cfd8ea'); sky.addColorStop(1, '#eef3fb');
    g.fillStyle = sky; g.fillRect(0, 0, W, H);
    const rnd = mulberry32(7);
    for (let i = 0; i < 140; i++) {
      g.fillStyle = `rgba(255,255,255,${0.3 + rnd() * 0.6})`;
      g.fillRect(rnd() * W, rnd() * H * 0.6, 2, 2);
    }
    g.fillStyle = 'rgba(20,24,50,0.85)';
    g.fillRect(W * 0.2, H * 0.25, W * 0.6, H * 0.49);
    g.font = `bold 34px ${UI_FONT}`; g.textAlign = 'center'; g.fillStyle = 'rgba(255,255,255,0.6)';
    g.fillText('Thiếu /assets/church_bg.png', W / 2, H * 0.5);
  }

  // --- Sprite ánh sáng -------------------------------------------------------
  function makeGlow(r, gr, b, size = 256) {
    const c = makeCanvas(size, size), g = c.getContext('2d');
    const grd = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    grd.addColorStop(0, `rgba(${r},${gr},${b},1)`);
    grd.addColorStop(0.22, `rgba(${r},${gr},${b},0.6)`);
    grd.addColorStop(0.55, `rgba(${r},${gr},${b},0.16)`);
    grd.addColorStop(1, `rgba(${r},${gr},${b},0)`);
    g.fillStyle = grd; g.fillRect(0, 0, size, size);
    return c;
  }
  const GLOW_WARM = makeGlow(255, 165, 60);
  const GLOW_GOLD = makeGlow(255, 212, 105);
  const GLOW_WHITE = makeGlow(255, 250, 235);
  const GLOW_PINK = makeGlow(255, 110, 170);
  const SPARK_COLORS = [[255, 215, 110], [255, 250, 235], [255, 150, 190], [150, 220, 255], [150, 255, 170]];
  const SPARK_SPRITES = SPARK_COLORS.map(([r, g, b]) => makeGlow(r, g, b, 64));

  const FLAKE = (() => {
    const c = makeCanvas(32, 32), g = c.getContext('2d');
    const grd = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(0.35, 'rgba(255,255,255,0.85)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd; g.fillRect(0, 0, 32, 32);
    return c;
  })();

  // Bông tuyết pha lê 6 cánh (tuyết rơi khi bắn pháo hoa)
  const SNOW_CRYSTAL = (() => {
    const s = 64, c = makeCanvas(s, s), g = c.getContext('2d');
    g.translate(s / 2, s / 2);
    const grd = g.createRadialGradient(0, 0, 0, 0, 0, s / 2);
    grd.addColorStop(0, 'rgba(255,255,255,0.5)'); grd.addColorStop(0.35, 'rgba(215,232,255,0.16)'); grd.addColorStop(1, 'rgba(215,232,255,0)');
    g.fillStyle = grd; g.fillRect(-s / 2, -s / 2, s, s);
    const R = s * 0.42;
    g.strokeStyle = 'rgba(255,255,255,0.95)'; g.lineCap = 'round'; g.lineWidth = 2.4;
    for (let i = 0; i < 6; i++) {
      g.save(); g.rotate((i * Math.PI) / 3);
      g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -R);
      for (const [d, l] of [[0.42, 0.22], [0.68, 0.16]]) {
        g.moveTo(0, -R * d); g.lineTo(-R * l, -R * d - R * l);
        g.moveTo(0, -R * d); g.lineTo(R * l, -R * d - R * l);
      }
      g.stroke(); g.restore();
    }
    g.fillStyle = '#fff'; g.beginPath(); g.arc(0, 0, 2.6, 0, TAU); g.fill();
    return c;
  })();

  const GOLD_SPARK = (() => {
    const s = 64, c = makeCanvas(s, s), g = c.getContext('2d');
    g.drawImage(makeGlow(255, 200, 90, s), 0, 0);
    g.translate(s / 2, s / 2);
    g.fillStyle = 'rgba(255,245,200,1)';
    for (let i = 0; i < 2; i++) {
      g.rotate(Math.PI / 4 * i);
      g.beginPath();
      g.moveTo(0, -s * 0.42); g.quadraticCurveTo(0, 0, s * 0.42, 0); g.quadraticCurveTo(0, 0, 0, s * 0.42);
      g.quadraticCurveTo(0, 0, -s * 0.42, 0); g.quadraticCurveTo(0, 0, 0, -s * 0.42);
      g.fill();
    }
    return c;
  })();

  const GOLD_STAR = (() => {
    const s = 48, c = makeCanvas(s, s), g = c.getContext('2d');
    g.translate(s / 2, s / 2);
    const grd = g.createRadialGradient(0, 0, 0, 0, 0, s * 0.45);
    grd.addColorStop(0, '#fffbe0'); grd.addColorStop(0.45, '#ffd23f'); grd.addColorStop(1, '#e08a00');
    g.fillStyle = grd; g.strokeStyle = 'rgba(140,80,0,0.8)'; g.lineWidth = 1.5;
    g.beginPath();
    for (let i = 0; i < 8; i++) {
      const r = i % 2 ? s * 0.13 : s * 0.45, ang = (i / 8) * TAU - Math.PI / 2;
      g.lineTo(Math.cos(ang) * r, Math.sin(ang) * r);
    }
    g.closePath(); g.fill(); g.stroke();
    return c;
  })();

  function drawGlow(sprite, x, y, radius, alpha) {
    if (alpha <= 0.004 || radius <= 0) return;
    ctx.globalAlpha = Math.min(1, alpha);
    ctx.drawImage(sprite, x - radius, y - radius, radius * 2, radius * 2);
  }

  // --- Avatar sprite ------------------------------------------------------------
  const AV_SPRITE = 128, AV_MARGIN = 8, AV_R = 32;

  function drawCover(g, img, x, y, w, h) {
    const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
    const s = Math.max(w / iw, h / ih);
    const dw = iw * s, dh = ih * s;
    g.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
  }

  function makeAvatarSprite(img, name, ring = 'rgba(255,236,180,0.95)') {
    const size = AV_SPRITE + AV_MARGIN * 2;
    const c = makeCanvas(size, size), g = c.getContext('2d');
    const cx = size / 2, r = AV_SPRITE / 2;
    g.save();
    g.beginPath(); g.arc(cx, cx, r, 0, TAU); g.clip();
    if (img) {
      g.imageSmoothingQuality = 'high';
      drawCover(g, img, cx - r, cx - r, r * 2, r * 2);
    } else {
      const hue = hashStr(String(name)) % 360;
      const grd = g.createLinearGradient(0, 0, size, size);
      grd.addColorStop(0, `hsl(${hue},55%,45%)`); grd.addColorStop(1, `hsl(${(hue + 40) % 360},60%,28%)`);
      g.fillStyle = grd; g.fillRect(0, 0, size, size);
      g.fillStyle = '#fff'; g.font = `bold 60px ${UI_FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText((Array.from(String(name || '?').trim())[0] || '?').toUpperCase(), cx, cx + 3);
    }
    g.restore();
    g.lineWidth = 6; g.strokeStyle = ring;
    g.beginPath(); g.arc(cx, cx, r - 2, 0, TAU); g.stroke();
    g.lineWidth = 2; g.strokeStyle = 'rgba(120,70,10,0.5)';
    g.beginPath(); g.arc(cx, cx, r + 1.5, 0, TAU); g.stroke();
    return c;
  }

  let charSprites = [];
  let santaSprite = null;
  function buildCharSprites() {
    charSprites = ASSETS.chars.map((img) => makeAvatarSprite(img, ''));
    santaSprite = makeAvatarSprite(ASSETS.santa, 'Noel', 'rgba(255,215,110,1)');
  }
  function defaultSprite(user) {
    if (charSprites.length) return charSprites[hashStr(String(user.id)) % charSprites.length];
    return makeAvatarSprite(null, user.name);
  }


  // ---------------------------------------------------------------------------
  //  Bố cục (pixel) & ô đứng trong sân
  // ---------------------------------------------------------------------------
  let LAY = null;
  let slots = [];

  function computeLayout() {
    const l = CFG.layout;
    LAY = {
      towers: l.bellTowers.map((p) => ({ x: p.x * W, y: p.y * H })),
      rose: { x: l.roseWindow.x * W, y: l.roseWindow.y * H, r: l.roseWindow.r * W },
      court: { x0: l.courtyard.x0 * W, x1: l.courtyard.x1 * W, y0: l.courtyard.y0 * H, y1: l.courtyard.y1 * H },
      excl: l.exclusions.map((e) => ({ x0: e.x0 * W, x1: e.x1 * W, y0: e.y0 * H, y1: e.y1 * H })),
      stage: { x: l.stage.x * W, y: l.stage.y * H },
      door: { x: (l.door || { x: 0.5 }).x * W, y: (l.door || { y: 0.742 }).y * H },
      // Cỡ nhân vật / thẻ tên: to khi sân vắng, thu dần khi đông (xem updateCrowdSize)
      figBig: l.figureHeight || 185,
      figSmall: Math.min(l.figureHeightCrowd || (l.figureHeight || 185) * 0.8, l.figureHeight || 185),
      nameBig: l.nameSize || 28,
      nameSmall: Math.min(l.nameSizeCrowd || (l.nameSize || 28) * 0.75, l.nameSize || 28),
      max: l.maxAvatars,
    };
    LAY.figH = LAY.figBig; LAY.nameH = LAY.nameBig; LAY.crowd = 0;
    buildSlots();
  }

  function inExclusion(x, y) {
    return LAY.excl.some((e) => x > e.x0 - 14 && x < e.x1 + 14 && y > e.y0 - 14 && y < e.y1 + 34);
  }

  function buildSlots() {
    const c = LAY.court, need = LAY.max + 10;
    let best = [];
    for (let d = 78; d >= 40; d -= 3) {
      const rnd = mulberry32(1224);
      const pts = [];
      for (let i = 0; i < 9000; i++) {
        const x = c.x0 + rnd() * (c.x1 - c.x0), y = c.y0 + rnd() * (c.y1 - c.y0);
        if (inExclusion(x, y)) continue;
        let ok = true;
        for (const p of pts) { if ((p.x - x) ** 2 + (p.y - y) ** 2 < d * d) { ok = false; break; } }
        if (ok) pts.push({ x, y, owner: null });
      }
      best = pts;
      if (pts.length >= need) break;
    }
    slots = best;
  }

  /** Sân vắng (≤ 10 người) thì nhân vật + thẻ tên to nhất, đông dần tới 40 người thì thu nhỏ dần để đỡ che nhau. */
  const crowdOf = (n) => clamp((n - 10) / 30, 0, 1);
  function updateCrowdSize(dt) {
    LAY.crowd = lerp(LAY.crowd, crowdOf(activeCount()), Math.min(1, dt * 1.2));
    LAY.figH = lerp(LAY.figBig, LAY.figSmall, LAY.crowd);
    LAY.nameH = lerp(LAY.nameBig, LAY.nameSmall, LAY.crowd);
  }

  /** Điểm trừ của một chỗ đứng: thẻ tên / thân người chồng lên người khác, hoặc đứng chắn Hang đá, bàn nến. */
  function slotPenalty(s, owner) {
    const tw = LAY.nameH * 7.6, th = LAY.nameH * 2.2, fh = LAY.figH;
    let pen = 0;
    for (const o of avatars.values()) {
      if (o === owner || o.npc || o.leaving) continue;
      const dx = Math.abs(s.x - o.homeX), dy = Math.abs(s.y - o.homeY);
      if (dx < tw && dy < th) pen += 3 * (1 - dx / tw) * (1 - dy / th);                       // hai thẻ tên chồng nhau
      if (dx < tw / 2 && dy < th + fh * 0.28) pen += 1.6 * (1 - dx / (tw / 2));                // thẻ người trước che mặt người sau
      if (dx < fh * 0.45 && dy < fh * 0.7) pen += 1.6 * (1 - dx / (fh * 0.45));                // thân che thân
    }
    if (LAY.excl.some((e) => s.y > e.y0 && s.x > e.x0 - 30 && s.x < e.x1 + 30)) pen += 2 * (1 - LAY.crowd * 0.7);
    return pen;
  }

  function takeSlot(owner, near = null) {
    let free = slots.filter((s) => !s.owner);
    if (near) {
      const close = free.filter((s) => Math.hypot(s.x - near.x, s.y - near.y) < 240);
      if (close.length) free = close;
    }
    if (!free.length) return null;
    let best = null, bestScore = Infinity;
    for (const s of free) {                       // chỗ thoáng nhất, hơi ưu tiên gần giữa sân
      const score = slotPenalty(s, owner) + Math.random() * (near ? 0.9 : 0.35)
        + (near ? 0 : Math.hypot(s.x - LAY.stage.x, (s.y - LAY.stage.y) * 1.5) / 900);
      if (score < bestScore) { best = s; bestScore = score; }
    }
    best.owner = owner;
    return best;
  }

  function releaseSlot(a) {
    if (a.slot && a.slot.owner === a) a.slot.owner = null;
    a.slot = null;
  }

  function depthScale(y) {
    const c = LAY.court;
    return lerp(0.86, 1.06, clamp((y - c.y0) / (c.y1 - c.y0), 0, 1));
  }

  // ---------------------------------------------------------------------------
  //  Trạng thái game
  // ---------------------------------------------------------------------------
  let NOW = performance.now() / 1000;
  const avatars = new Map();
  const floats = [];          // điều ước bay lên
  const floatQueue = [];
  let lastFloatAt = 0;
  let floatLane = 0;
  const particles = [];
  const ripples = [];
  const flashes = [];
  const rockets = [];
  const flakes = [];
  const strikes = [];         // thời điểm chuông đánh (rung chuông)
  let bellUntil = 0;
  let massUntil = 0;
  let nextMassStrike = 0, massStrikeIdx = 0, nextRocket = 0;
  let roseLevel = 0, towerLevel = 0, miracleLevel = 0;
  let stageCur = null;
  let npcCounter = 0;
  let showMarkers = false;

  const bellActive = () => NOW < bellUntil;
  const massActive = () => NOW < massUntil;

  // ---------------------------------------------------------------------------
  //  Avatar
  // ---------------------------------------------------------------------------
  const imgCache = new Map();

  function loadUserAvatar(a, url) {
    a.avatarUrl = url;
    let p = imgCache.get(url);
    if (!p) {
      p = loadImage(url, { noReferrer: true, timeout: 10000 });
      imgCache.set(url, p);
      if (imgCache.size > 400) imgCache.delete(imgCache.keys().next().value);
    }
    p.then((img) => {
      if (!img || avatars.get(a.id) !== a || a.avatarUrl !== url) return;
      a.sprite = makeAvatarSprite(img, a.name);
      a.tag = makeTag(a);
    });
  }

  function moveTo(a, tx, ty, { speed = 240, dur = null, hop = true, ease = easeInOutSine, onDone = null } = {}) {
    const d = Math.hypot(tx - a.x, ty - a.y);
    a.mv = { fx: a.x, fy: a.y, tx, ty, t0: NOW, dur: Math.max(0.25, dur ?? d / speed), hop, ease, onDone };
  }

  // --- Nhân vật toàn thân, trang phục như Đức Mẹ (nữ) / Thánh Giuse (nam) trong hang đá ---
  // File SVG khung 200x400: chân ở y=392, đỉnh khăn ~y=14, hai tay chắp ~(100,212).
  const FIG = { w: 200, h: 400, feet: 392, top: 14, hands: 212, k: 0.75 };
  const people = { f: [], m: [], santa: null };

  function rasterPerson(img) {
    const c = makeCanvas(FIG.w * FIG.k, FIG.h * FIG.k), g = c.getContext('2d');
    g.imageSmoothingQuality = 'high';
    g.drawImage(img, 0, 0, c.width, c.height);
    return c;
  }

  /** Dự phòng khi thiếu file SVG: áo choàng dài đơn giản. */
  function fallbackPerson(female, dress, mantle, skin = '#f1c9a5') {
    const c = makeCanvas(FIG.w * FIG.k, FIG.h * FIG.k), g = c.getContext('2d');
    g.scale(FIG.k, FIG.k);
    g.lineWidth = 3; g.strokeStyle = '#3b2414'; g.lineJoin = 'round';
    g.fillStyle = mantle;
    g.beginPath(); g.moveTo(100, 46); g.bezierCurveTo(30, 96, 30, 300, 34, 392); g.lineTo(166, 392); g.bezierCurveTo(170, 300, 170, 96, 100, 46); g.fill(); g.stroke();
    g.fillStyle = dress;
    g.beginPath(); g.moveTo(80, 140); g.lineTo(120, 140); g.lineTo(132, 392); g.lineTo(68, 392); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = female ? '#f4f1ea' : mantle;
    g.beginPath(); g.ellipse(100, 92, 40, 54, 0, 0, TAU); g.fill(); g.stroke();
    g.fillStyle = skin;
    g.beginPath(); g.ellipse(100, 88, 25, 29, 0, 0, TAU); g.fill(); g.stroke();
    g.beginPath(); g.ellipse(100, 212, 13, 18, 0, 0, TAU); g.fill(); g.stroke();
    return c;
  }

  function buildPeople() {
    people.f = ASSETS.women.map(rasterPerson);
    people.m = ASSETS.men.map(rasterPerson);
    if (!people.f.length) people.f = [fallbackPerson(true, '#b5452f', '#3d6fb6')];
    if (!people.m.length) people.m = [fallbackPerson(false, '#efe6cf', '#7a4a26')];
    people.santa = ASSETS.santaBody ? rasterPerson(ASSETS.santaBody) : fallbackPerson(false, '#c8202a', '#a01820');
  }

  /**
   * Mỗi người xem luôn giữ một nhân vật: nữ (như Đức Mẹ) / nam (như Thánh Giuse) theo tên do server đoán (g),
   * tên không rõ thì chọn theo ID. Dáng mặt chọn theo ID nên không đổi giữa các lần vào sân.
   */
  function bodyFor(id, g = '') {
    const h = hashStr(String(id));
    const female = g === 'f' ? true : g === 'm' ? false : !!((h >>> 7) & 1);
    const list = female ? people.f : people.m;
    return list[(h >>> 9) % list.length];
  }

  /** Thẻ [ảnh đại diện TikTok + tên] đặt trên đầu nhân vật. Vẽ sẵn ở cỡ chữ TAG_FONT, drawTag thu về cỡ cần hiện. */
  const TAG_FONT = 32;
  function makeTag(a) {
    const text = shortName(a.name, 12);
    const font = `700 ${TAG_FONT}px ${UI_FONT}`;
    const m = makeCanvas(10, 10).getContext('2d');
    m.font = font;
    const th = 70, D = 64;
    const w = Math.ceil(D + 12 + m.measureText(text).width + 20);
    const c = makeCanvas(w, th), g = c.getContext('2d');
    g.fillStyle = 'rgba(8,12,34,0.74)';
    roundRect(g, D / 2, 10, w - D / 2 - 2, th - 20, (th - 20) / 2); g.fill();
    g.lineWidth = 2.4; g.strokeStyle = 'rgba(255,226,150,0.65)'; g.stroke();
    const k = D / AV_SPRITE, ax = 2, ay = (th - D) / 2;
    g.drawImage(a.sprite, ax - AV_MARGIN * k, ay - AV_MARGIN * k, a.sprite.width * k, a.sprite.height * k);
    g.font = font; g.textBaseline = 'middle'; g.textAlign = 'left'; g.lineJoin = 'round';
    g.lineWidth = 6; g.strokeStyle = 'rgba(0,0,0,0.6)';
    g.strokeText(text, D + 12, th / 2 + 2);
    g.fillStyle = '#fffaf0'; g.fillText(text, D + 12, th / 2 + 2);
    c.avX = ax + D / 2; c.avY = ay + D / 2; c.avR = D / 2;
    return c;
  }

  /** Tỉ lệ vẽ (px trên 1 đơn vị SVG) và chiều cao nhân vật tại vị trí hiện tại. */
  function figScale(a) {
    const s = depthScale(a.held ? LAY.court.y1 : a.y) * a.scale * (a.tripScale || 1) * (a.doorScale || 1);
    return { s, f: (LAY.figH * s) / (FIG.feet - FIG.top) };
  }
  const headY = (a) => a.y - LAY.figH * figScale(a).s;
  const handsY = (a) => a.y - (FIG.feet - FIG.hands) * figScale(a).f;

  /** Chuẩn hoá người chơi từ server ({id, nickname, avatar, lit, gold, goldUntil}). */
  const userOf = (p) => ({ id: String(p.id), name: p.nickname || p.name || 'Khách', avatar: p.avatar || '', g: p.g || '' });

  function createAvatar(user, { npc = false, instant = false } = {}) {
    const a = {
      id: user.id, name: user.name || 'Khách', npc,
      sprite: npc ? santaSprite : defaultSprite(user), tag: null,
      body: npc ? people.santa : bodyFor(user.id, user.g), g: user.g || '',
      slot: null, x: 0, y: 0, homeX: 0, homeY: 0, mv: null, hopY: 0, jumpY: 0,
      scale: 1, scaleTarget: 1, alpha: 1, raise: 0, tripLift: 0, tripScale: 1, doorScale: 1, tagS: 1,
      lit: false, goldLit: false, goldUntil: 0, goldSpan: 10, unlitUntil: 0, trip: null,
      busy: 0, held: false, miracle: false, leaving: false, pendingLeave: false,
      wingAlpha: 0, phase: Math.random() * TAU, nextStroll: NOW + rand(10, 25), nextSmoke: 0, avatarUrl: '',
    };
    a.tag = makeTag(a);
    if (!npc) {
      a.slot = takeSlot(a);
      if (a.slot) { a.homeX = a.slot.x; a.homeY = a.slot.y; }
      else { a.homeX = rand(LAY.court.x0 + 260, LAY.court.x1 - 260); a.homeY = rand(LAY.court.y0 + 20, LAY.court.y1 - 20); }
    } else {
      a.homeX = LAY.stage.x; a.homeY = H + 160;
    }
    if (instant) { a.x = a.homeX; a.y = a.homeY; }
    else {
      a.x = clamp(a.homeX + rand(-90, 90), 60, W - 60);
      a.y = H + 150;
      if (!npc) moveTo(a, a.homeX, a.homeY, { speed: 260 });
    }
    if (user.avatar && !npc) loadUserAvatar(a, user.avatar);
    avatars.set(a.id, a);
    return a;
  }

  function activeCount() {
    let n = 0;
    for (const a of avatars.values()) if (!a.npc && !a.leaving) n++;
    return n;
  }

  function leave(a) {
    if (a.leaving) return;
    if (a.trip) endTrip(a);
    a.leaving = true;
    releaseSlot(a);
    moveTo(a, clamp(a.x + rand(-80, 80), 40, W - 40), H + 160, {
      speed: 230, onDone: () => { if (avatars.get(a.id) === a) avatars.delete(a.id); },
    });
  }

  /** Server quyết định ai ở trong sân: tạo mới hoặc cập nhật tên / ảnh / nến / Nến Vàng. */
  function upsertAvatar(p, opts = {}) {
    if (!p || p.id == null) return null;
    const user = userOf(p);
    let a = avatars.get(user.id);
    if (a && a.leaving) { avatars.delete(a.id); a = null; }
    if (!a) a = createAvatar(user, opts);
    else {
      if (user.name !== a.name) { a.name = user.name; a.tag = makeTag(a); }
      if (!a.npc && p.g !== undefined && user.g !== a.g) { a.g = user.g; a.body = bodyFor(a.id, a.g); }
      if (user.avatar && user.avatar !== a.avatarUrl) loadUserAvatar(a, user.avatar);
    }
    if (typeof p.lit === 'boolean') {
      if (p.lit) { a.unlitUntil = 0; if (a.trip) endTrip(a); }
      a.lit = p.lit;
    }
    if (typeof p.gold === 'boolean') a.goldLit = p.gold;
    if (Number.isFinite(p.goldUntil) && p.goldUntil !== a.goldUntil) {
      a.goldUntil = p.goldUntil;
      a.goldSpan = Math.max(CFG.gifts.goldCandleSec || 10, (p.goldUntil - serverNow()) / 1000);
    }
    return a;
  }

  // --- Nến tàn: đi vào cửa nhà thờ, biến mất, rồi đi ra với cây nến đã tắt ---------------
  function startTrip(a, startAt, endAt) {
    if (!a || a.npc || a.leaving) return;
    if (a.held) { candleOut(a); return; }
    const t0 = toLocal(startAt), T = toLocal(endAt) - t0;
    if (T < 2.5) { candleOut(a); return; }
    const tx = LAY.door.x + rand(-24, 24), ty = LAY.door.y + rand(-3, 3);
    a.trip = { t0, T, tx, ty, phase: 'in' };
    moveTo(a, tx, ty, { dur: Math.max(0.6, T * 0.36 - (NOW - t0)) });
  }

  /** Huỷ chuyến đi (thắp lại nến / lên sân khấu / rời sân): hiện lại ở cửa và về chỗ. */
  function endTrip(a) {
    const tr = a.trip;
    if (!tr) return;
    a.trip = null;
    if (tr.phase === 'inside' || tr.phase === 'enter') { a.x = tr.tx; a.y = tr.ty; }
    a.alpha = 1; a.tripLift = 0; a.tripScale = 1;
    if (a.unlitUntil === Infinity) a.unlitUntil = NOW + 2.5;
    if (!a.held && !a.leaving) moveTo(a, a.homeX, a.homeY, { speed: 200 });
  }

  function updateTrip(a) {
    const tr = a.trip;
    const e = NOW - tr.t0;
    const tIn = tr.T * 0.36, fade = 0.6, tShow = tr.T * 0.64 - 0.5;
    if (tr.phase === 'in' && e >= tIn) tr.phase = 'enter';
    if (tr.phase === 'enter') {
      const k = clamp((e - tIn) / fade, 0, 1);
      a.alpha = 1 - k; a.tripLift = -16 * k; a.tripScale = 1 - 0.12 * k;
      if (k >= 1) tr.phase = 'inside';
    }
    if (tr.phase === 'inside' && e >= tShow) {
      tr.phase = 'out';
      a.lit = false; a.goldLit = false; a.unlitUntil = Infinity;   // quay ra với cây nến đã tắt
      a.x = tr.tx; a.y = tr.ty;
      moveTo(a, a.homeX, a.homeY, { dur: Math.max(0.6, tr.T - tShow) });
    }
    if (tr.phase === 'out') {
      const k = clamp((e - tShow) / 0.5, 0, 1);
      a.alpha = k; a.tripLift = -16 * (1 - k); a.tripScale = 1 - 0.12 * (1 - k);
      if (e >= tr.T && !a.mv) {
        a.trip = null; a.alpha = 1; a.tripLift = 0; a.tripScale = 1;
        a.unlitUntil = NOW + 2.5; a.nextStroll = NOW + rand(8, 20);
      }
    }
  }

  /** Nến tắt tại chỗ (đang trên sân khấu / quá nhiều người cùng đi vào nhà thờ). */
  function candleOut(a) {
    if (!a) return;
    const was = a.lit || a.goldLit;
    a.lit = false; a.goldLit = false;
    if (was) { a.unlitUntil = NOW + 2.5; smokePuff(a, 4); }
  }

  /** Đỉnh bấc nến (nến cầm ở tay chắp, xem drawAvatar). */
  const wickY = (a) => a.y + a.hopY - (FIG.feet - FIG.hands + 32) * figScale(a).f;

  /** Làn khói mảnh từ bấc, uốn sang một bên để không che mặt nhân vật. */
  function smokePuff(a, n = 1) {
    const { s } = figScale(a), dir = a.phase > Math.PI ? 1 : -1;
    for (let i = 0; i < n; i++) {
      particles.push({
        kind: 'smoke', x: a.x + rand(-1.5, 1.5), y: wickY(a), vx: dir * rand(10, 20) * s, vy: rand(-26, -16) * s,
        life: rand(0.9, 1.4), t0: NOW, size: rand(2.5, 4) * s, drag: 0.99, gravity: 0, ph: Math.random() * TAU,
      });
    }
  }

  const FIG_STAGE = 135, DOOR_FIG = 118;      // px: chiều cao chuẩn trên sân khấu, chiều cao vừa cửa nhà thờ
  function updateAvatar(a, dt) {
    if (a.mv) {
      const m = a.mv;
      const t = clamp((NOW - m.t0) / m.dur, 0, 1);
      const e = m.ease(t);
      a.x = lerp(m.fx, m.tx, e);
      a.y = lerp(m.fy, m.ty, e);
      a.hopY = m.hop ? -Math.abs(Math.sin((NOW - m.t0) * 9)) * 5 : 0;
      if (t >= 1) { a.mv = null; a.hopY = 0; if (m.onDone) m.onDone(); }
    } else if (!a.held && !a.leaving && !a.busy && !a.trip && NOW > a.nextStroll) {
      // Đi dạo nhẹ sang ô trống gần đó
      a.nextStroll = NOW + rand(12, 30);
      const s = takeSlot(a, { x: a.homeX, y: a.homeY });
      if (s) {
        releaseSlot(a);
        a.slot = s; a.homeX = s.x; a.homeY = s.y;
        moveTo(a, s.x, s.y, { speed: 55 });
      }
    }
    if (a.trip) updateTrip(a);

    // Nhún nhảy khi Giờ Lễ (rung chuông thì chỉ nâng nến, không nhảy)
    let jump = 0;
    if (massActive() && !a.held && !a.mv && !a.trip) jump = -Math.abs(Math.sin(NOW * 7.5 + a.phase)) * 13;
    a.jumpY = lerp(a.jumpY || 0, jump, Math.min(1, dt * 14));

    const raiseTarget = bellActive() || massActive() || fwActive() || a.miracle ? 1 : 0;
    a.raise = lerp(a.raise, raiseTarget, Math.min(1, dt * 5));
    // Trên sân khấu: scaleTarget tính theo chiều cao chuẩn FIG_STAGE, không phụ thuộc sân đông hay vắng
    a.scale = lerp(a.scale, a.scaleTarget === 1 ? 1 : a.scaleTarget * FIG_STAGE / LAY.figH, Math.min(1, dt * 4));
    a.tagS = lerp(a.tagS, a.miracle ? 1.1 : a.held ? 0.9 : 1, Math.min(1, dt * 4));
    // Đi vào nhà thờ: nhỏ dần cho vừa khung cửa
    const nearDoor = a.trip ? clamp(1.25 - Math.hypot(a.x - LAY.door.x, a.y - LAY.door.y) / 240, 0, 1) : 0;
    a.doorScale = lerp(a.doorScale, lerp(1, Math.min(1, DOOR_FIG / (LAY.figH * depthScale(LAY.door.y))), nearDoor), Math.min(1, dt * 6));
    a.wingAlpha = lerp(a.wingAlpha, a.miracle ? 1 : 0, Math.min(1, dt * 3));

    // Bụi vàng quanh Nến Vàng / Phép Màu
    if ((a.goldLit || a.miracle) && a.alpha > 0.5 && Math.random() < dt * (a.miracle ? 30 : 6)) {
      const { s } = figScale(a), hgt = LAY.figH * s;
      particles.push({
        kind: 'dust', x: a.x + rand(-40, 40) * s, y: a.y - rand(0.1, 1) * hgt,
        vx: rand(-10, 10), vy: rand(-60, -25), life: rand(1.2, 2.2), t0: NOW, size: rand(5, 11), drag: 1, gravity: 0,
      });
    }
    // Khói mảnh từ bấc nến vừa tắt
    if (!a.lit && a.unlitUntil > NOW && a.alpha > 0.5 && NOW > a.nextSmoke) {
      a.nextSmoke = NOW + 0.22;
      smokePuff(a);
    }
  }

  function flameFlicker(ph) {
    return 0.5 * Math.sin(NOW * 13 + ph) + 0.3 * Math.sin(NOW * 23.7 + ph * 2) + 0.2 * Math.sin(NOW * 6.1 + ph * 3);
  }

  /** Cây nến đứng trên đôi tay chắp. (cx, cy) = chân nến. lit=false: nến đã tắt (không lửa). */
  function drawCandle(cx, cy, s, gold, ph, lit = true) {
    const flick = flameFlicker(ph);
    const w = (gold ? 12 : 9) * s, h = (gold ? 32 : 25) * s;
    const fh = (gold ? 25 : 18) * s * (0.92 + 0.12 * flick);
    const fw = (gold ? 7 : 5.4) * s;
    const fx = cx, fy = cy - h - 1.5 * s;
    const gy = fy - fh * 0.45;
    if (lit) {
      // Quầng ấm (source-over để vẫn thấy trên nền tuyết trắng)
      ctx.globalCompositeOperation = 'source-over';
      drawGlow(gold ? GLOW_GOLD : GLOW_WARM, fx, gy, (gold ? 46 : 28) * s * (0.95 + 0.06 * flick), gold ? 0.42 : 0.3);
    }
    const alpha = ctx.globalAlpha;
    // Thân nến
    const body = ctx.createLinearGradient(cx - w / 2, 0, cx + w / 2, 0);
    if (gold) { body.addColorStop(0, '#8a5a00'); body.addColorStop(0.45, '#ffd54a'); body.addColorStop(0.6, '#fff3b0'); body.addColorStop(1, '#9a6a05'); }
    else { body.addColorStop(0, '#7d1414'); body.addColorStop(0.45, '#e2463a'); body.addColorStop(0.6, '#ff8f80'); body.addColorStop(1, '#7d1414'); }
    ctx.fillStyle = body;
    roundRect(ctx, cx - w / 2, cy - h, w, h, Math.min(3 * s, w / 2));
    ctx.fill();
    ctx.lineWidth = 1.3 * s; ctx.strokeStyle = gold ? 'rgba(90,50,0,0.75)' : 'rgba(50,5,5,0.7)';
    ctx.stroke();
    // Sáp chảy trên đỉnh
    ctx.fillStyle = gold ? '#fff6cf' : '#fff1e6';
    ctx.beginPath(); ctx.ellipse(cx, cy - h + 1.5 * s, w * 0.5, 2.2 * s, 0, 0, TAU); ctx.fill();
    // Bấc
    ctx.strokeStyle = '#2a1a0a'; ctx.lineWidth = 1.4 * s;
    ctx.beginPath(); ctx.moveTo(cx, cy - h); ctx.lineTo(cx + (lit ? 0 : 1.5 * s), cy - h - 3.5 * s); ctx.stroke();
    if (!lit) return;
    // Ngọn lửa
    const tipX = fx + Math.sin(NOW * 8 + ph) * fw * 0.35;
    const grd = ctx.createRadialGradient(fx, fy - fh * 0.25, 0, fx, fy - fh * 0.35, fh * 0.78);
    grd.addColorStop(0, 'rgba(255,255,235,1)');
    grd.addColorStop(0.3, gold ? 'rgba(255,232,120,1)' : 'rgba(255,220,100,1)');
    grd.addColorStop(0.7, gold ? 'rgba(255,160,20,1)' : 'rgba(255,125,20,1)');
    grd.addColorStop(1, 'rgba(230,70,0,0.95)');
    ctx.fillStyle = grd;
    ctx.beginPath();
    ctx.moveTo(tipX, fy - fh);
    ctx.bezierCurveTo(fx + fw * 1.15, fy - fh * 0.45, fx + fw, fy, fx, fy);
    ctx.bezierCurveTo(fx - fw, fy, fx - fw * 1.15, fy - fh * 0.45, tipX, fy - fh);
    ctx.fill();
    ctx.lineWidth = 1 * s; ctx.strokeStyle = 'rgba(200,70,0,0.55)';
    ctx.stroke();
    // Ánh sáng cộng (rực trên nền tối)
    ctx.globalCompositeOperation = 'lighter';
    drawGlow(gold ? GLOW_GOLD : GLOW_WARM, fx, gy, (gold ? 104 : 46) * s * (0.94 + 0.08 * flick), (gold ? 0.85 : 0.55) * alpha);
    drawGlow(GLOW_WHITE, fx, gy, (gold ? 24 : 12) * s, (gold ? 0.6 : 0.4) * alpha);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = alpha;
  }

  function drawHeart(x, y, size, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x, y + size * 0.35);
    ctx.bezierCurveTo(x - size, y - size * 0.35, x - size * 0.45, y - size, x, y - size * 0.45);
    ctx.bezierCurveTo(x + size * 0.45, y - size, x + size, y - size * 0.35, x, y + size * 0.35);
    ctx.fill();
  }

  /** Nhân vật toàn thân: (a.x, a.y) là vị trí chân. Thẻ tên vẽ riêng bằng drawTag(). */
  function drawAvatar(a) {
    const alpha = a.alpha;
    if (alpha <= 0.01) return;
    const { s, f } = figScale(a);
    const x = a.x, y = a.y + a.hopY + (a.jumpY || 0) + (a.tripLift || 0);
    const moving = a.mv && a.mv.hop;
    const sway = moving ? Math.sin((NOW - a.mv.t0) * 9) * 0.05 : Math.sin(NOW * 0.9 + a.phase) * 0.012;
    const shoulderY = y - (FIG.feet - 150) * f;

    // Bóng dưới chân
    ctx.globalAlpha = 0.3 * alpha;
    ctx.fillStyle = '#0a0f26';
    ctx.beginPath(); ctx.ellipse(a.x, a.y + 2 * s, 34 * s, 8 * s, 0, 0, TAU); ctx.fill();

    // Cánh thiên thần + hào quang phía sau
    if (a.wingAlpha > 0.01) {
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'lighter';
      drawGlow(GLOW_GOLD, x, shoulderY, 190 * f * (1 + 0.05 * Math.sin(NOW * 2)), 0.75 * a.wingAlpha);
      ctx.globalCompositeOperation = 'source-over';
      const flap = 1 + 0.05 * Math.sin(NOW * 3.2);
      const ww = 380 * f * flap, wh = ww / 2;
      ctx.globalAlpha = a.wingAlpha * alpha;
      if (ASSETS.wings) ctx.drawImage(ASSETS.wings, x - ww / 2, shoulderY - wh * 0.62, ww, wh);
      else drawFallbackWings(x, shoulderY, 60 * f, flap);
    }
    if (a.goldLit) {
      ctx.globalAlpha = alpha;
      drawGlow(GLOW_GOLD, x, y - 190 * f, 170 * f, 0.3 + 0.1 * Math.sin(NOW * 3 + a.phase));
      ctx.globalCompositeOperation = 'lighter';
      drawGlow(GLOW_GOLD, x, y - 190 * f, 150 * f, 0.22);
      ctx.globalCompositeOperation = 'source-over';
    }

    // Thân (lắc nhẹ quanh chân khi đi)
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(sway);
    ctx.globalAlpha = alpha;
    ctx.drawImage(a.body, -(FIG.w / 2) * f, -FIG.feet * f, FIG.w * f, FIG.h * f);

    // Vầng hào quang trên đầu (Phép Màu)
    if (a.wingAlpha > 0.01) {
      const hy = -(FIG.feet - FIG.top + 8) * f + Math.sin(NOW * 2.4) * 2;
      ctx.globalCompositeOperation = 'lighter';
      drawGlow(GLOW_GOLD, 0, hy, 60 * f, 0.7 * a.wingAlpha);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = a.wingAlpha * alpha;
      ctx.strokeStyle = '#ffe58a'; ctx.lineWidth = 3.2 * s;
      ctx.beginPath(); ctx.ellipse(0, hy, 40 * f, 11 * f, 0, 0, TAU); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,240,0.9)'; ctx.lineWidth = 1.1 * s;
      ctx.stroke();
      ctx.globalAlpha = alpha;
    }

    // Nến cầm trong đôi tay chắp: đế dưới tay, ngọn lửa dừng dưới cằm để không che mặt
    const lit = a.lit || a.goldLit || a.miracle || (massActive() && !a.npc);
    const unlit = !lit && a.unlitUntil > NOW;
    if ((lit || unlit) && alpha > 0.05) {
      const cy = -(FIG.feet - FIG.hands - 24) * f - 18 * f * a.raise;
      drawCandle(0, cy, f * 1.94, a.goldLit && lit, a.phase, lit);
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  /** Khung thẻ tên ngay trên đầu nhân vật (chưa tính phần nhích tránh nhau). */
  function tagRect(a) {
    const { s } = figScale(a), t = a.tag;
    const ls = LAY.nameH / TAG_FONT * (a.held ? 1 : clamp(depthScale(a.y), 0.88, 1.06)) * a.tagS;
    const w = t.width * ls, h = t.height * ls;
    const y = a.y + a.hopY + (a.jumpY || 0) + (a.tripLift || 0) - LAY.figH * s - (a.wingAlpha > 0.3 ? 22 * s : 4 * s) - h;
    return { x: a.x - w / 2 + t.avR * ls * 0.3, y, w, h, ls };
  }

  // Các vị trí nhích thử của thẻ: [ngang theo bề rộng thẻ, dọc theo chiều cao thẻ]
  const TAG_NUDGE = [[0, 0], [-0.18, 0], [0.18, 0], [0, -0.5], [-0.34, 0], [0.34, 0], [-0.2, -0.5], [0.2, -0.5], [0, -0.95], [-0.34, -0.5], [0.34, -0.5], [-0.25, -0.95], [0.25, -0.95], [0, -1.4]];
  const overlap = (x, y, w, h, b) => Math.max(0, Math.min(x + w, b.x + b.w) - Math.max(x, b.x)) * Math.max(0, Math.min(y + h, b.y + b.h) - Math.max(y, b.y));
  let tagLayoutAt = 0;
  /** Xếp thẻ tên từ người đứng trước ra sau: thẻ nào đè lên thẻ khác hoặc che mặt người khác thì nhích sang bên / lên trên. */
  function layoutTags(list, dt) {
    if (NOW >= tagLayoutAt) {
      tagLayoutAt = NOW + 0.2;
      const faces = list.map((a) => { const fh = LAY.figH * figScale(a).s; return { a, x: a.x - fh * 0.13, y: a.y - fh, w: fh * 0.26, h: fh * 0.3 }; });
      const placed = [];
      for (let i = list.length - 1; i >= 0; i--) {
        const a = list[i];
        if (!a.tag) continue;
        const r = tagRect(a), area = r.w * r.h;
        let best = 0, bestCost = Infinity;
        for (let k = 0; k < TAG_NUDGE.length; k++) {
          const [nx, ny] = TAG_NUDGE[k];
          const x = clamp(r.x + nx * r.w, 6, W - r.w - 6), y = r.y + ny * r.h;
          let cost = Math.abs(nx) * 0.5 + Math.abs(ny) * 0.22 - (k === a.tagK ? 0.12 : 0);
          for (const b of placed) cost += 3 * overlap(x, y, r.w, r.h, b) / area;
          for (const f of faces) if (f.a !== a) cost += 0.8 * overlap(x, y, r.w, r.h, f) / (f.w * f.h);
          if (cost < bestCost) { bestCost = cost; best = k; }
        }
        a.tagK = best;
        placed.push({ x: clamp(r.x + TAG_NUDGE[best][0] * r.w, 6, W - r.w - 6), y: r.y + TAG_NUDGE[best][1] * r.h, w: r.w, h: r.h });
      }
    }
    const e = Math.min(1, dt * 6);
    for (const a of list) {
      const n = TAG_NUDGE[a.tagK || 0];
      a.tagOx = lerp(a.tagOx || 0, n[0], e); a.tagOy = lerp(a.tagOy || 0, n[1], e);
    }
  }

  /** Thẻ [avatar TikTok + tên] trên đầu, kèm vòng đếm ngược Nến Vàng. */
  function drawTag(a) {
    if (a.alpha <= 0.05 || !a.tag) return;
    const t = a.tag, r0 = tagRect(a), ls = r0.ls, tw = r0.w, th = r0.h;
    const free = a.held ? 0 : 1;                                  // trên sân khấu: thẻ luôn ngay trên đầu
    const tx = clamp(r0.x + (a.tagOx || 0) * tw * free, 6, W - tw - 6), top = r0.y + (a.tagOy || 0) * th * free;
    if (DEBUG) a.tagBox = { x: tx, y: top, w: tw, h: th };
    ctx.globalAlpha = a.alpha;
    ctx.drawImage(t, tx, top, tw, th);
    if (a.goldLit && a.goldUntil > serverNow()) {
      const left = clamp((a.goldUntil - serverNow()) / 1000 / a.goldSpan, 0, 1);
      const cx = tx + t.avX * ls, cy = top + t.avY * ls, r = t.avR * ls + 2;
      ctx.lineWidth = 7; ctx.strokeStyle = 'rgba(90,50,0,0.6)';
      ctx.beginPath(); ctx.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + TAU * left); ctx.stroke();
      ctx.lineWidth = 4.5; ctx.strokeStyle = '#ffc21a';
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  function drawFallbackWings(x, y, R, flap) {
    ctx.fillStyle = 'rgba(255,250,235,0.92)';
    for (const dir of [-1, 1]) {
      for (let i = 0; i < 4; i++) {
        ctx.beginPath();
        ctx.ellipse(x + dir * R * (1.25 + i * 0.32) * flap, y - R * (0.25 + i * 0.12), R * 0.62, R * 0.24, dir * (0.5 + i * 0.12), 0, TAU);
        ctx.fill();
      }
    }
  }

  // ---------------------------------------------------------------------------
  //  Điều ước bay lên
  // ---------------------------------------------------------------------------
  function renderWishSprite(name, text, icon = '🕯️') {
    const pad = 14, maxW = 540;
    const m = makeCanvas(10, 10).getContext('2d');
    const nameFont = `700 22px ${UI_FONT}`, textFont = `italic 600 30px ${UI_FONT}`;
    m.font = textFont;
    const lines = wrapText(m, text, maxW, 3);
    const lineWs = lines.map((l) => m.measureText(l).width);
    m.font = nameFont;
    const nameText = icon + ' ' + shortName(name, icon === '🕯️' ? 16 : 26);
    const nameW = m.measureText(nameText).width;
    const w = Math.ceil(Math.max(nameW, ...lineWs) + pad * 2), h = Math.ceil(28 + lines.length * 38 + pad * 2);
    const c = makeCanvas(w + 24, h + 24), g = c.getContext('2d');
    g.translate(12, 12);
    g.fillStyle = 'rgba(10,14,40,0.42)';
    roundRect(g, 0, 0, w, h, 18); g.fill();
    g.strokeStyle = 'rgba(255,220,140,0.45)'; g.lineWidth = 1.5; g.stroke();
    g.textAlign = 'center'; g.textBaseline = 'top';
    g.font = nameFont; g.fillStyle = '#ffd86b';
    g.shadowColor = 'rgba(0,0,0,0.8)'; g.shadowBlur = 4;
    g.fillText(nameText, w / 2, pad);
    g.font = textFont;
    lines.forEach((l, i) => {
      g.shadowColor = 'rgba(255,200,90,0.9)'; g.shadowBlur = 14;
      g.fillStyle = '#fffaf0';
      g.fillText(l, w / 2, pad + 30 + i * 38);
    });
    return c;
  }

  function queueWish(a, name, text, icon = '🕯️') {
    if (floatQueue.length > 25) floatQueue.shift();
    floatQueue.push({ a, name, text, icon });
  }

  /** Câu chúc tự động: bay lên từ một chỗ bất kỳ trong sân; nhường chỗ cho điều ước thật của người xem. */
  function queueBlessing(text) {
    if (!text || floatQueue.length >= 3) return;
    floatQueue.push({ a: null, name: CFG.texts.blessingTitle || 'Lời chúc Giáng Sinh', text, icon: '🎄', blessing: true });
  }

  function updateFloats() {
    if (floatQueue.length && floats.length < 7 && NOW - lastFloatAt > 1.25) {
      const q = floatQueue.shift();
      lastFloatAt = NOW;
      const sx = q.a ? q.a.x : rand(LAY.court.x0 + 120, LAY.court.x1 - 120);
      const sy = q.a ? Math.min(headY(q.a) - 20, H - 200) : rand(LAY.court.y0 + 20, LAY.court.y1 - 60);
      const lane = [330, 750, 540][floatLane++ % 3];
      const sprite = renderWishSprite(q.name, q.text, q.icon);
      const half = sprite.width / 2 + 10;
      floats.push({
        sprite, x0: clamp(sx, half, W - half), xl: clamp(lane, half, W - half), y0: sy,
        y1: 330, t0: NOW, dur: 10, ph: Math.random() * TAU,
      });
    }
    for (let i = floats.length - 1; i >= 0; i--) if (NOW - floats[i].t0 > floats[i].dur) floats.splice(i, 1);
  }

  function drawFloats() {
    for (const f of floats) {
      const t = (NOW - f.t0) / f.dur;
      const y = lerp(f.y0, f.y1, t);
      const x = lerp(f.x0, f.xl, easeOutCubic(Math.min(1, t * 2.5))) + Math.sin(t * 5 + f.ph) * 14;
      const a = t < 0.08 ? t / 0.08 : t > 0.55 ? Math.max(0, 1 - (t - 0.55) / 0.45) : 1;
      const sc = lerp(0.85, 1, Math.min(1, t * 6));
      ctx.globalAlpha = a;
      ctx.drawImage(f.sprite, x - (f.sprite.width * sc) / 2, y - (f.sprite.height * sc) / 2, f.sprite.width * sc, f.sprite.height * sc);
    }
    ctx.globalAlpha = 1;
  }

  // ---------------------------------------------------------------------------
  //  Hạt (tim, bụi vàng, pháo hoa)
  // ---------------------------------------------------------------------------
  function updateParticles(dt) {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      if (NOW - p.t0 > p.life) { particles.splice(i, 1); continue; }
      p.vy += (p.gravity || 0) * dt;
      p.vx *= p.drag ?? 1; p.vy *= p.drag ?? 1;
      p.x += p.vx * dt; p.y += p.vy * dt;
    }
    if (particles.length > 1200) particles.splice(0, particles.length - 1200);
  }

  function drawParticles() {
    for (const p of particles) {
      const t = (NOW - p.t0) / p.life;
      const a = t < 0.1 ? t / 0.1 : 1 - (t - 0.1) / 0.9;
      if (p.kind === 'heart') {
        ctx.globalAlpha = Math.max(0, a);
        drawHeart(p.x + Math.sin(NOW * 4 + p.ph) * 6, p.y, p.size, p.color || '#ff5a8a');
      } else if (p.kind === 'smoke') {
        const t2 = (NOW - p.t0) / p.life;
        ctx.globalAlpha = Math.max(0, 0.34 * (1 - t2));
        ctx.fillStyle = '#d9dde6';
        ctx.beginPath();
        ctx.arc(p.x + Math.sin(NOW * 3 + p.ph) * 4 * t2, p.y, p.size * (1 + t2 * 1.6), 0, TAU);
        ctx.fill();
      } else if (p.kind === 'note') {
        if (t < 0) continue;
        const al = Math.min(1, t / 0.2) * Math.pow(1 - t, 1.2);
        const nx = p.x + Math.sin(NOW * 1.5 + p.ph) * 7, ny = p.y;
        ctx.globalCompositeOperation = 'lighter';
        drawGlow(GLOW_GOLD, nx, ny, p.size * 1.1, al * 0.5);
        ctx.globalCompositeOperation = 'source-over';
        ctx.save();
        ctx.globalAlpha = al;
        ctx.font = `bold ${Math.round(p.size)}px "Segoe UI Symbol", "Noto Sans Symbols 2", "DejaVu Sans", serif`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.lineJoin = 'round'; ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(110,60,0,0.55)';
        ctx.strokeText(p.glyph, nx, ny);
        ctx.fillStyle = '#ffdf86';
        ctx.fillText(p.glyph, nx, ny);
        ctx.restore();
      } else if (p.kind === 'dust') {
        const tw = 0.55 + 0.45 * Math.sin(NOW * 9 + p.t0 * 13);
        drawGlow(GOLD_STAR, p.x, p.y, p.size * 0.75 * (0.7 + 0.3 * tw), Math.max(0, a));
      } else {
        ctx.globalCompositeOperation = 'lighter';
        drawGlow(SPARK_SPRITES[p.color || 0], p.x, p.y, p.size, Math.max(0, a));
        ctx.globalCompositeOperation = 'source-over';
      }
    }
    ctx.globalAlpha = 1;
  }

  function heartBurst(x, y, n = 8) {
    for (let i = 0; i < n; i++) {
      particles.push({
        kind: 'heart', x: x + rand(-30, 30), y: y + rand(-10, 10), vx: rand(-40, 40), vy: rand(-140, -70),
        life: rand(1.4, 2.4), t0: NOW, size: rand(9, 16), gravity: 20, drag: 0.99, ph: Math.random() * TAU,
        color: pick(['#ff5a8a', '#ff8fb1', '#ff3b6b', '#ffd1e0']),
      });
    }
  }

  // --- Pháo sáng (Giờ Lễ 0h) ---------------------------------------------------
  function launchRocket() {
    const side = Math.random() < 0.55;
    const x = side ? (Math.random() < 0.5 ? rand(60, 190) : rand(W - 190, W - 60)) : rand(220, W - 220);
    rockets.push({ x, y: rand(720, 820), vy: rand(-700, -600), ty: side ? rand(330, 640) : rand(170, 300), color: Math.floor(Math.random() * SPARK_COLORS.length) });
  }

  function updateRockets(dt) {
    for (let i = rockets.length - 1; i >= 0; i--) {
      const r = rockets[i];
      r.y += r.vy * dt;
      r.vy += 260 * dt;
      if (Math.random() < 0.7) particles.push({ kind: 'spark', x: r.x + rand(-2, 2), y: r.y, vx: rand(-10, 10), vy: rand(10, 40), life: 0.5, t0: NOW, size: 7, color: 0, drag: 0.98 });
      if (r.y <= r.ty || r.vy > -80) {
        rockets.splice(i, 1);
        const n = 44;
        for (let k = 0; k < n; k++) {
          const ang = (k / n) * TAU + rand(-0.06, 0.06);
          const sp = rand(120, 250);
          particles.push({ kind: 'spark', x: r.x, y: r.y, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, life: rand(1.3, 2.0), t0: NOW, size: rand(13, 19), color: r.color, gravity: 60, drag: 0.982 });
        }
        flashes.push({ x: r.x, y: r.y, t0: NOW, dur: 0.7, r: 200, sprite: SPARK_SPRITES[r.color] });
      }
    }
  }

  // ---------------------------------------------------------------------------
  //  Pháo hoa theo số nến (mốc 1, 2, 3...). Server phát { t:'fireworks', seed, level, startAt };
  //  mọi màn hình dựng cùng một "kịch bản" từ seed nên bắn giống hệt nhau, cùng lúc.
  //  Mốc càng cao: càng nhiều quả, màn càng dài, mở thêm kiểu mới (tim, sao, cây thông, bông tuyết...).
  // ---------------------------------------------------------------------------
  const FW_COLORS = [
    [255, 72, 84], [255, 204, 92], [96, 255, 140], [92, 168, 255], [196, 120, 255],
    [255, 118, 206], [240, 246, 255], [104, 238, 255], [255, 150, 64],
  ];
  const FW_RED = 0, FW_GOLD = 1, FW_GREEN = 2, FW_BLUE = 3, FW_PINK = 5, FW_SILVER = 6, FW_CYAN = 7, FW_ORANGE = 8;
  const FW_RGB = FW_COLORS.map(([r, g, b]) => `rgb(${r},${g},${b})`);
  function makeFwSpark(r, g, b, s = 32) {
    const c = makeCanvas(s, s), x = c.getContext('2d');
    const grd = x.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    const mix = (k) => `${Math.round(r + (255 - r) * k)},${Math.round(g + (255 - g) * k)},${Math.round(b + (255 - b) * k)}`;
    grd.addColorStop(0, 'rgba(255,255,255,1)');
    grd.addColorStop(0.14, `rgba(${mix(0.5)},1)`);
    grd.addColorStop(0.32, `rgba(${r},${g},${b},0.8)`);
    grd.addColorStop(0.6, `rgba(${r},${g},${b},0.22)`);
    grd.addColorStop(1, `rgba(${r},${g},${b},0)`);
    x.fillStyle = grd; x.fillRect(0, 0, s, s);
    return c;
  }
  const FW_SPARK = FW_COLORS.map(([r, g, b]) => makeFwSpark(r, g, b));
  const FW_GLOW = FW_COLORS.map(([r, g, b]) => makeGlow(r, g, b, 128));
  // Vệt sáng vẽ ở nửa độ phân giải rồi phóng to (mềm mà nhẹ máy):
  // lớp "nhanh" tan nhanh cho tia thường, lớp "chậm" giữ vệt lâu cho pháo liễu, cành cọ, đuôi rocket.
  const fwFast = makeCanvas(W / 2, H / 2), fwSlow = makeCanvas(W / 2, H / 2);
  const FW_LAYERS = [fwFast.getContext('2d'), fwSlow.getContext('2d')];
  for (const g of FW_LAYERS) { g.setTransform(0.5, 0, 0, 0.5, 0, 0); g.lineCap = 'round'; }
  const FW_FADE = [7, 2.2];                  // tốc độ tan vệt mỗi giây của 2 lớp
  const FW_LINE = [2.4, 3.2];
  const FW_BUCKET_A = [1, 0.6, 0.28];
  const fwSegs = FW_LAYERS.map(() => FW_COLORS.flatMap(() => [[], [], []]));
  const FW_MAX = 2800;                       // số tia tối đa cùng lúc
  const FW_G = 320;                          // trọng lực của quả pháo đang bay lên
  const fwSparks = [];
  const fwShells = [];
  const fwBursts = [];                       // chớp sáng + ánh sáng hắt lên nhà thờ
  const fwShows = [];
  const fwSeen = new Set();
  let fwUntil = 0, fwDim = 0, fwDirty = false, fwLastBusy = 0;
  const fwActive = () => NOW < fwUntil;
  const fwMusicOn = () => !fwState || fwState.music !== false;

  // Kiểu pháo mở dần theo mốc; mỗi mốc có kiểu mới thì chắc chắn được bắn kiểu đó
  const FW_UNLOCK = [
    [1, 'peony'], [1, 'ring'], [2, 'heart'], [3, 'willow'], [4, 'star'], [4, 'chrys'],
    [5, 'crossette'], [6, 'tree'], [7, 'glitter'], [8, 'snow'], [9, 'palm'],
  ];
  const FW_SHAPES = ['heart', 'star', 'tree', 'snow'];
  const fwBig = (t) => FW_SHAPES.includes(t) || t === 'willow' || t === 'palm';

  function fwColors(type, R) {
    const any = () => Math.floor(R() * FW_COLORS.length);
    switch (type) {
      case 'heart': return [R() < 0.6 ? FW_PINK : FW_RED, -1];
      case 'star': return [R() < 0.55 ? FW_GOLD : FW_SILVER, -1];
      case 'tree': return [FW_GREEN, FW_GOLD];
      case 'snow': return [R() < 0.5 ? FW_SILVER : FW_CYAN, -1];
      case 'willow': case 'palm': return [R() < 0.7 ? FW_GOLD : FW_ORANGE, -1];
      case 'glitter': return [R() < 0.5 ? FW_GOLD : FW_SILVER, -1];
      case 'number': return [FW_GOLD, FW_SILVER];
      default: {
        const c = any();
        let c2 = R() < 0.5 ? any() : -1;
        if (c2 === c) c2 = c === FW_SILVER ? FW_GOLD : FW_SILVER;
        return [c, c2];
      }
    }
  }

  /** Kịch bản 1 màn pháo hoa: danh sách quả pháo (thời điểm bắn, kiểu, màu, vị trí nổ). */
  function fwProgram(level, seed) {
    const R = mulberry32((seed >>> 0) || 1);
    const pr = (arr) => arr[Math.floor(R() * arr.length)];
    const L = Math.max(1, Math.floor(level) || 1);
    const types = FW_UNLOCK.filter(([lv]) => lv <= L).map(([, t]) => t);
    const fresh = FW_UNLOCK.filter(([lv]) => lv === L).map(([, t]) => t);
    if (!fresh.length) fresh.push(pr(FW_SHAPES.filter((t) => types.includes(t))));
    const dur = Math.min(4 + L * 0.6, 15);
    const n = Math.min(3 + Math.round(L * 1.6), 34);
    const grow = 1 + Math.min(L, 20) * 0.012;
    const items = [];
    let lastX = 540;
    const add = (t, type, o = {}) => {
      let x = o.x;
      if (x == null) for (let k = 0; k < 5; k++) { x = 170 + R() * 740; if (Math.abs(x - lastX) > 230) break; }
      lastX = x;
      const y = o.y ?? (fwBig(type) ? 600 + R() * 220 : 480 + R() * 380);
      const [c, c2] = fwColors(type, R);
      const s = o.s ?? (0.85 + R() * 0.3) * grow;
      const x0 = o.x0 ?? clamp(x + (R() - 0.5) * 220, 60, W - 60);
      const it = { t, type, x, y, c, c2, s, x0, flight: o.flight ?? 1.05 + R() * 0.45 };
      items.push(it);
      return it;
    };
    const freshAt = new Map(fresh.map((t, i) => [Math.min(n - 1, Math.floor(n * (0.3 + 0.3 * i))), t]));
    for (let i = 0; i < n; i++) {
      const type = freshAt.get(i) || pr(types);
      const it = add((i + R() * 0.55) * (dur / n), type);
      // Từ mốc 4: thỉnh thoảng bắn cặp đối xứng hai bên
      if (L >= 4 && !fwBig(type) && R() < 0.28) items.push({ ...it, x: W - it.x, x0: W - it.x0, t: it.t + 0.05 });
    }
    // Màn kết: một loạt pháo nổ cùng lúc rồi số mốc hiện lên bằng pháo hoa
    const tf = dur + 0.6, nf = Math.min(2 + Math.floor(L / 2), 9);
    const finale = ['peony', 'chrys', 'peony', types.includes('glitter') ? 'glitter' : 'ring'];
    for (let i = 0; i < nf; i++) {
      add(tf + i * 0.07, pr(finale), { x: nf === 1 ? 540 : 200 + (680 * i) / (nf - 1), y: 500 + R() * 160, flight: 1.15 });
    }
    add(tf + 0.75, 'number', { x: 540, y: 640, x0: 540, s: 1, flight: 1.25 });
    items.sort((a, b) => a.t - b.t);
    return { items, end: tf + 0.75 + 1.25 + 4.6 };
  }

  // --- Hình dạng (toạ độ chuẩn hoá -1..1) ---------------------------------------
  function polyPoints(verts, n) {
    const segs = [];
    let total = 0;
    for (let i = 0; i < verts.length; i++) {
      const [ax, ay] = verts[i], [bx, by] = verts[(i + 1) % verts.length];
      const len = Math.hypot(bx - ax, by - ay);
      segs.push([ax, ay, bx, by, len]);
      total += len;
    }
    const pts = [];
    for (let i = 0; i < n; i++) {
      let d = (i / n) * total;
      for (const [ax, ay, bx, by, len] of segs) {
        if (d <= len) { const f = d / len; pts.push([ax + (bx - ax) * f, ay + (by - ay) * f]); break; }
        d -= len;
      }
    }
    return pts;
  }
  const heartPoints = (n) => Array.from({ length: n }, (_, i) => {
    const t = (i / n) * TAU;
    return [16 * Math.pow(Math.sin(t), 3) / 17, -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) / 17];
  });
  const starVerts = (r1 = 1, r2 = 0.42) => Array.from({ length: 10 }, (_, i) => {
    const a = -Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? r2 : r1;
    return [Math.cos(a) * r, Math.sin(a) * r];
  });
  const TREE_VERTS = [
    [0, -1], [0.36, -0.55], [0.2, -0.55], [0.6, -0.05], [0.38, -0.05], [0.86, 0.5], [0.13, 0.5], [0.13, 0.78],
    [-0.13, 0.78], [-0.13, 0.5], [-0.86, 0.5], [-0.38, -0.05], [-0.6, -0.05], [-0.2, -0.55], [-0.36, -0.55],
  ];
  function snowPoints() {
    const pts = [];
    for (let j = 0; j < 6; j++) {
      const a = -Math.PI / 2 + (j * Math.PI) / 3, ca = Math.cos(a), sa = Math.sin(a);
      for (let r = 0.12; r <= 1.001; r += 0.088) pts.push([ca * r, sa * r]);
      for (const [r0, len] of [[0.48, 0.3], [0.74, 0.22]]) {
        for (const side of [-1, 1]) {
          const b = a + side * 0.8;
          for (let k = 1; k <= 2; k++) pts.push([ca * r0 + Math.cos(b) * len * k / 2, sa * r0 + Math.sin(b) * len * k / 2]);
        }
      }
    }
    return pts;
  }
  const fwTextCache = new Map();
  /** Các điểm tạo thành chữ số mốc (lấy mẫu từ chữ vẽ trên canvas phụ). */
  function fwTextPoints(text) {
    if (fwTextCache.has(text)) return fwTextCache.get(text);
    const fs = 290, w = Math.max(240, Math.round(fs * 0.64 * text.length + 80)), h = 340;
    const c = makeCanvas(w, h), g = c.getContext('2d');
    g.font = `900 ${fs}px ${UI_FONT}`;
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff';
    g.fillText(text, w / 2, h / 2 + fs * 0.04);
    const data = g.getImageData(0, 0, w, h).data;
    let pts = [];
    for (let step = 10; step <= 20; step++) {
      pts = [];
      for (let y = 0; y < h; y += step) for (let x = 0; x < w; x += step) if (data[(y * w + x) * 4 + 3] > 140) pts.push([x - w / 2, y - h / 2]);
      if (pts.length <= 460) break;
    }
    fwTextCache.set(text, pts);
    return pts;
  }

  // --- Tia lửa -------------------------------------------------------------------
  function fwSpark(x, y, vx, vy, o) {
    if (fwSparks.length >= FW_MAX) return null;
    const s = {
      x, y, px: x, py: y, vx, vy, age: 0, life: 1.6, c: FW_GOLD, c2: -1, sw: 2, k: 1.6, g: 70, size: 7, layer: 1,
      tw: 0, ph: Math.random(), split: 0, drip: 0, form: null, rel: 0, alpha: 0, cc: FW_GOLD, ...o,
    };
    fwSparks.push(s);
    return s;
  }
  const fwBudget = () => (fwSparks.length > FW_MAX * 0.65 ? 0.55 : 1);

  function fwSphere(x, y, n, R, o) {
    const k = o.k ?? 1.7, v = R * k;
    for (let i = 0; i < n; i++) {
      const z = Math.random() * 2 - 1, a = Math.random() * TAU, r = Math.sqrt(1 - z * z) * rand(0.93, 1.02);
      fwSpark(x, y, Math.cos(a) * r * v, Math.sin(a) * r * v, { ...o, k, life: (o.life ?? 1.8) * rand(0.88, 1.08) });
    }
  }

  /** Pháo hình (tim, sao, cây thông...): mọi tia cùng lực cản nên hình nở đều và giữ nguyên dáng. */
  function fwShape(x, y, pts, R, o) {
    const k = o.k ?? 2.6, rot = o.rot ?? 0, cs = Math.cos(rot), sn = Math.sin(rot);
    for (const [px, py] of pts) {
      const ux = px * cs - py * sn, uy = px * sn + py * cs, j = k * R * rand(0.98, 1.02);
      fwSpark(x, y, ux * j, uy * j, { g: 20, size: 7, ...o, k, life: (o.life ?? 2.2) * rand(0.94, 1.04) });
    }
  }

  function fwBurst(sh) {
    const { type, c, c2, s } = sh.it;
    const x = sh.x, y = sh.y, b = fwBudget();
    const N = (n) => Math.max(8, Math.round(n * b));
    switch (type) {
      case 'peony':
        fwSphere(x, y, N(115 * s), 250 * s, { c, k: 1.7, g: 75, life: 1.8, size: 7.5 });
        if (c2 >= 0) fwSphere(x, y, N(36 * s), 105 * s, { c: c2, k: 2, g: 60, life: 1.4, size: 6.5 });
        break;
      case 'chrys':      // hoa cúc: tia vàng kéo vệt dài rồi đổi màu
        fwSphere(x, y, N(105 * s), 270 * s, { c: FW_GOLD, c2: c, sw: 0.38, k: 1.5, g: 70, life: 2.2, size: 6.5, layer: 2 });
        break;
      case 'willow':     // liễu vàng: rủ xuống chậm, vệt dài lấp lánh
        fwSphere(x, y, N(85 * s), 215 * s, { c, k: 1.9, g: 48, life: 3.6, size: 5.5, layer: 2, drip: 5 });
        break;
      case 'palm': {     // cành cọ: vài vệt to bay lên rồi rủ xuống
        const n = 9;
        for (let i = 0; i < n; i++) {
          const a = -Math.PI / 2 + (i / (n - 1) - 0.5) * 2.5 + rand(-0.08, 0.08), v = 300 * s * rand(0.9, 1.1);
          fwSpark(x, y, Math.cos(a) * v, Math.sin(a) * v, { c, k: 1.05, g: 150, life: 2.4, size: 10, layer: 2, drip: 12 });
        }
        fwSphere(x, y, N(30), 60 * s, { c: FW_SILVER, k: 2.4, g: 40, life: 1.1, size: 5 });
        break;
      }
      case 'ring': {
        const n = N(66 * s), tilt = rand(0.25, 1), rot = rand(0, Math.PI), k = 2, v = 255 * s * k;
        const cs = Math.cos(rot), sn = Math.sin(rot);
        for (let i = 0; i < n; i++) {
          const a = (i / n) * TAU, ux = Math.cos(a), uy = Math.sin(a) * tilt;
          fwSpark(x, y, (ux * cs - uy * sn) * v, (ux * sn + uy * cs) * v, { c, k, g: 55, life: rand(1.5, 1.7), size: 7.5 });
        }
        fwSphere(x, y, N(22), 70 * s, { c: c2 >= 0 ? c2 : FW_SILVER, k: 2.2, g: 50, life: 1.2, size: 6 });
        break;
      }
      case 'heart':
        fwShape(x, y, heartPoints(N(110)), 220 * s, { c, rot: rand(-0.15, 0.15), size: 8.5 });
        fwSphere(x, y, N(14), 45 * s, { c: FW_SILVER, k: 2.6, g: 20, life: 1.6, size: 6, tw: 1 });
        break;
      case 'star':
        fwShape(x, y, polyPoints(starVerts(), N(110)), 230 * s, { c, rot: rand(-0.2, 0.2), tw: 1, size: 8.5 });
        break;
      case 'tree': {
        const R = 250 * s;
        fwShape(x, y, polyPoints(TREE_VERTS, N(150)), R, { c: FW_GREEN, life: 2.6, g: 14, size: 8 });
        // quả châu lấp lánh trong thân cây
        const orn = [];
        for (let i = 0; i < 16; i++) {
          const v = rand(-0.85, 0.42), half = 0.2 + (v + 1) * 0.42;
          orn.push([rand(-half, half) * 0.8, v]);
        }
        for (const [px, py] of orn) {
          fwSpark(x, y, px * R * 2.6, py * R * 2.6, { c: pick([FW_RED, FW_GOLD, FW_BLUE, FW_PINK, FW_SILVER]), k: 2.6, g: 14, life: 2.6, size: 9, tw: 1 });
        }
        // ngôi sao trên ngọn
        const top = starVerts(0.13, 0.06).map(([px, py]) => [px, py - 1.12]);
        fwShape(x, y, polyPoints(top, 20), R, { c: FW_GOLD, life: 2.6, g: 14, size: 7.5 });
        break;
      }
      case 'snow':
        fwShape(x, y, snowPoints(), 230 * s, { c, rot: rand(0, Math.PI / 3), tw: 1, size: 7.5, life: 2.4, g: 16 });
        break;
      case 'crossette':  // tia to bay ra rồi tách chữ thập
        for (let i = 0, n = 16; i < n; i++) {
          const a = (i / n) * TAU + rand(-0.1, 0.1), v = 175 * s * 1.6;
          fwSpark(x, y, Math.cos(a) * v, Math.sin(a) * v, { c, c2, k: 1.6, g: 60, life: 2, size: 8.5, split: rand(0.55, 0.7) });
        }
        break;
      case 'glitter':    // lấp lánh nhấp nháy, kêu lách tách
        fwSphere(x, y, N(95 * s), 240 * s, { c, k: 1.8, g: 60, life: 2.2, size: 6.5, tw: 1 });
        Sound.fwCrackle(x, 0.8);
        break;
      case 'number': {   // số mốc hiện lên giữa trời
        const pts = fwTextPoints(String(sh.level));
        for (const [ox, oy] of pts) {
          const jx = ox + rand(-1.5, 1.5), jy = oy + rand(-1.5, 1.5);
          fwSpark(x, y, 0, 0, { c: FW_GOLD, life: 0.85 + 1.9 + 1.4, size: 8.5, layer: 1, form: { cx: x, cy: y, ox: jx, oy: jy }, rel: 0.85 + 1.9 });
        }
        fwSphere(x, y, N(80), 380, { c: FW_SILVER, k: 2.4, g: 40, life: 1.6, size: 6.5, tw: 1 });
        if (!fwMusicOn()) setTimeout(() => Sound.match(), 650);   // có nhạc chúc mừng thì đã có hợp âm kết
        break;
      }
    }
    fwBursts.push({ x, y, c: type === 'number' ? FW_GOLD : c, t0: NOW, s: type === 'number' ? 1.4 : s });
    Sound.fwBoom(fwBig(type) || type === 'number' ? 1.15 : 0.9 * s, x);
  }

  // --- Chạy màn pháo hoa ------------------------------------------------------------
  function launchFwShell(it, level, fromGauge) {
    const x0 = fromGauge ? 1000 : it.x0, y0 = fromGauge ? 472 : 1240;
    const T = it.flight;
    fwShells.push({
      it, level, x0, y0, x: x0, y: y0, px: x0, py: y0, t0: NOW, T,
      vx: (it.x - x0) / T, vy: (it.y - y0 - 0.5 * FW_G * T * T) / T, fade: 0,
    });
    Sound.fwLaunch(T, x0);
  }

  function startFwShow(m, { resume = false } = {}) {
    if (!m || !Number.isFinite(m.startAt)) return;
    const key = `${m.id}:${m.seed}`;
    if (fwSeen.has(key)) return;
    fwSeen.add(key);
    if (fwSeen.size > 60) fwSeen.delete(fwSeen.values().next().value);
    const prog = fwProgram(m.level, m.seed);
    const start = toLocal(m.startAt), elapsed = NOW - start;
    const show = { start, level: m.level, items: prog.items, idx: 0, gauge: !m.test && !!(fwState && fwState.on) };
    while (show.idx < show.items.length && show.items[show.idx].t < elapsed - 0.3) show.idx++;   // tải lại giữa chừng
    if (show.idx >= show.items.length) return;
    fwShows.push(show);
    fwUntil = Math.max(fwUntil, start + prog.end);
    if (resume && elapsed > 2) return;
    if (fwMusicOn()) {
      const num = prog.items.find((it) => it.type === 'number');
      Sound.fwMusic(start - NOW, num ? start + num.t + num.flight - NOW : prog.end - 4);
    }
    const level = m.level;
    showBanner(m.test ? `🎆 Bắn thử pháo hoa mốc ${level} 🎆` : fill(CFG.texts.fireworksBanner, { level }), 'fw', 4);
    if (!m.test && m.by) ticker(fill(CFG.texts.fireworksThanks, { name: shortName(m.by.nickname, 16), level }), 'gold');
    if (!m.test) pulseGauge();
  }

  function updateFireworks(dt) {
    for (let i = fwShows.length - 1; i >= 0; i--) {
      const sh = fwShows[i];
      while (sh.idx < sh.items.length && NOW >= sh.start + sh.items[sh.idx].t) {
        const it = sh.items[sh.idx++];
        if (NOW - (sh.start + it.t) > 1.5) continue;     // tab bị ẩn / máy khựng: bỏ quả đã trễ
        launchFwShell(it, sh.level, sh.gauge && sh.idx === 1);
      }
      if (sh.idx >= sh.items.length) fwShows.splice(i, 1);
    }
    for (let i = fwShells.length - 1; i >= 0; i--) {
      const r = fwShells[i], tau = NOW - r.t0;
      r.px = r.x; r.py = r.y;
      r.x = r.x0 + r.vx * tau;
      r.y = r.y0 + r.vy * tau + 0.5 * FW_G * tau * tau;
      r.fade = clamp(tau / 0.25, 0, 1);
      if (Math.random() < dt * 50) {
        fwSpark(r.x, r.y, rand(-18, 18), rand(20, 80), { c: Math.random() < 0.5 ? FW_GOLD : FW_ORANGE, k: 2, g: 160, life: rand(0.35, 0.6), size: 3.2, layer: 0 });
      }
      if (tau >= r.T) { fwShells.splice(i, 1); fwBurst(r); }
    }
    for (let i = fwSparks.length - 1; i >= 0; i--) {
      const s = fwSparks[i];
      s.age += dt;
      if (s.age >= s.life) { fwSparks.splice(i, 1); continue; }
      s.px = s.x; s.py = s.y;
      const t = s.age / s.life;
      if (s.form) {
        const f = s.form;
        if (s.age < s.rel) {
          const e = easeOutCubic(Math.min(1, s.age / 0.85));
          s.x = f.cx + f.ox * e + Math.sin(NOW * 3 + s.ph * 9) * 0.8;
          s.y = f.cy + f.oy * e + Math.cos(NOW * 2.6 + s.ph * 7) * 0.8;
          s.alpha = 0.82 + 0.18 * Math.sin(NOW * 12 + s.ph * 40);
        } else {                                       // giữ hình xong thì rơi xuống, tắt dần
          s.form = null;
          s.vx = f.ox * 0.5 + rand(-25, 25); s.vy = f.oy * 0.25 + rand(-35, 5);
          s.k = 1.3; s.g = 80; s.tw = 1;
        }
        s.cc = s.c;
        continue;
      }
      const d = Math.exp(-s.k * dt);
      s.vx *= d; s.vy = s.vy * d + s.g * dt;
      s.x += s.vx * dt; s.y += s.vy * dt;
      s.cc = s.c2 >= 0 && t > s.sw ? s.c2 : s.c;
      let a;
      if (s.rel) a = 1 - (s.age - s.rel) / (s.life - s.rel);
      else a = t < 0.04 ? t / 0.04 : t < 0.55 ? 1 : Math.pow(1 - (t - 0.55) / 0.45, 1.3);
      if (s.tw && t > 0.3) a *= ((NOW * 21 + s.ph * 7) % 1) < 0.55 ? 1 : 0.12;
      else if (t > 0.6) a *= 0.72 + 0.28 * Math.random();
      s.alpha = a;
      if (s.split && s.age >= s.split) {               // pháo chữ thập tách 4
        const base = Math.random() * TAU;
        for (let j = 0; j < 4; j++) {
          const ang = base + (j * Math.PI) / 2;
          fwSpark(s.x, s.y, Math.cos(ang) * 160 + s.vx * 0.3, Math.sin(ang) * 160 + s.vy * 0.3,
            { c: s.c2 >= 0 ? s.c2 : s.c, k: 2.2, g: 70, life: rand(0.8, 1), size: 6 });
        }
        s.life = s.age;
        if (Math.random() < 0.15) Sound.fwCrackle(s.x, 0.4);
      }
      if (s.drip && Math.random() < dt * s.drip) {
        fwSpark(s.x, s.y, rand(-8, 8), rand(0, 30), { c: s.c, k: 3, g: 50, life: rand(0.5, 0.9), size: 2.6, layer: 0 });
      }
    }
    fwDim = lerp(fwDim, fwActive() ? 0.38 : 0, Math.min(1, dt * (fwActive() ? 1.6 : 0.7)));
  }

  function fwFadeLayer(g, a) {
    g.save();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = 'destination-out';
    g.fillStyle = `rgba(0,0,0,${a.toFixed(3)})`;
    g.fillRect(0, 0, W / 2, H / 2);
    g.restore();
  }

  function drawFireworks(dt) {
    // Trời tối lại một chút cho pháo hoa nổi bật (người trong sân vẽ sau nên vẫn sáng)
    if (fwDim > 0.004) {
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      ctx.fillStyle = `rgba(3,6,22,${fwDim.toFixed(3)})`;
      ctx.fillRect(0, 0, W, H);
    }
    const busy = fwSparks.length || fwShells.length;
    if (busy) fwLastBusy = NOW;
    else if (!fwBursts.length) {
      if (fwDirty && NOW - fwLastBusy > 1.5) {
        for (const g of FW_LAYERS) { g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, W / 2, H / 2); g.restore(); }
        fwDirty = false;
      }
      if (!fwDirty) return;
    }
    // 1) vệt cũ mờ dần, 2) vẽ thêm đoạn vệt mới (gom theo màu để vẽ ít lần)
    FW_LAYERS.forEach((g, li) => fwFadeLayer(g, 1 - Math.exp(-dt * FW_FADE[li])));
    for (const L of fwSegs) for (const arr of L) arr.length = 0;
    for (const s of fwSparks) {
      if (!s.layer || s.alpha < 0.03) continue;
      fwSegs[s.layer - 1][s.cc * 3 + (s.alpha > 0.7 ? 0 : s.alpha > 0.4 ? 1 : 2)].push(s.px, s.py, s.x, s.y);
    }
    for (const r of fwShells) fwSegs[1][FW_GOLD * 3 + (r.fade > 0.6 ? 1 : 2)].push(r.px, r.py, r.x, r.y);
    FW_LAYERS.forEach((g, li) => {
      g.globalCompositeOperation = 'lighter';
      g.lineWidth = FW_LINE[li];
      fwSegs[li].forEach((arr, key) => {
        if (!arr.length) return;
        g.globalAlpha = FW_BUCKET_A[key % 3];
        g.strokeStyle = FW_RGB[Math.floor(key / 3)];
        g.beginPath();
        for (let i = 0; i < arr.length; i += 4) { g.moveTo(arr[i], arr[i + 1]); g.lineTo(arr[i + 2] + 0.01, arr[i + 3]); }
        g.stroke();
      });
      g.globalAlpha = 1;
    });
    fwDirty = true;
    // 3) ghép 2 lớp vệt lên màn hình, 4) đầu tia sáng rõ nét, 5) chớp sáng + ánh hắt lên mặt tiền nhà thờ
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 1;
    ctx.drawImage(fwSlow, 0, 0, W, H);
    ctx.drawImage(fwFast, 0, 0, W, H);
    for (const s of fwSparks) {
      if (s.alpha < 0.02) continue;
      const r = s.size;
      ctx.globalAlpha = Math.min(1, s.alpha);
      ctx.drawImage(FW_SPARK[s.cc], s.x - r, s.y - r, r * 2, r * 2);
    }
    for (const r of fwShells) {
      drawGlow(GLOW_WARM, r.x, r.y, 22, 0.45 * r.fade);
      drawGlow(FW_SPARK[FW_GOLD], r.x, r.y, 7, r.fade);
    }
    for (let i = fwBursts.length - 1; i >= 0; i--) {
      const b = fwBursts[i], t = NOW - b.t0;
      if (t > 1.1) { fwBursts.splice(i, 1); continue; }
      drawGlow(FW_GLOW[b.c], b.x, b.y, 640 * b.s, 0.17 * Math.pow(1 - t / 1.1, 2));
      if (t < 0.4) drawGlow(FW_GLOW[b.c], b.x, b.y, 150 * b.s * (0.6 + t * 1.5), 0.7 * Math.pow(1 - t / 0.4, 2));
      if (t < 0.18) drawGlow(GLOW_WHITE, b.x, b.y, 55 * b.s, 0.95 * (1 - t / 0.18));
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
  }

  // --- Thước "Pháo hoa" bên phải màn hình ------------------------------------------
  const fwGaugeEl = $('#fwGauge');
  let fwState = null, fwFillTimer = 0;

  function setFw(st) {
    if (!st || !fwGaugeEl) return;
    const prev = fwState;
    fwState = st;
    fwGaugeEl.classList.toggle('off', !st.on);
    const need = Math.max(1, st.need || 1), count = clamp(st.count || 0, 0, need);
    byId('fwLevel').textContent = st.level;
    byId('fwCount').textContent = count;
    byId('fwNeed').textContent = need;
    byId('fwHint').textContent = `Còn ${need - count} nến`;
    byId('fwSub').textContent = CFG.texts.fireworksHint || '';
    fwGaugeEl.classList.toggle('near', need > 1 && need - count === 1);
    const ticks = byId('fwTicks');
    if (ticks.dataset.need !== String(need)) {
      ticks.dataset.need = String(need);
      ticks.innerHTML = need <= 12 ? Array.from({ length: need - 1 }, (_, k) => `<i style="bottom:${((k + 1) / need) * 100}%"></i>`).join('') : '';
    }
    const fillEl = byId('fwFill'), pct = `${(count / need) * 100}%`;
    clearTimeout(fwFillTimer);
    if (prev && st.level > prev.level) {               // vừa đủ mốc: ống đầy rồi mới hạ xuống mốc mới
      fillEl.style.height = '100%';
      fwFillTimer = setTimeout(() => { fillEl.style.height = pct; }, 1300);
    } else fillEl.style.height = pct;
    if (DEBUG) applyFwPanel(st);
  }

  function pulseGauge() {
    if (!fwGaugeEl) return;
    fwGaugeEl.classList.remove('boom');
    void fwGaugeEl.offsetWidth;
    fwGaugeEl.classList.add('boom');
  }

  // ---------------------------------------------------------------------------
  //  Tuyết
  // ---------------------------------------------------------------------------
  function snowTarget() {
    if (massActive()) return 560;
    if (fwActive()) return 330;      // bắn pháo hoa: tuyết rơi dày hơn, có bông tuyết pha lê to
    return 150;
  }

  function newFlake(top) {
    const gold = massActive();
    const crystal = !gold && fwActive() && Math.random() < 0.22;
    const r = gold ? rand(2, 5) : crystal ? rand(7, 13) : rand(1.3, 4.3);
    return {
      x: rand(-20, W + 20), y: top ? rand(-40, -5) : crystal ? rand(-40, H * 0.6) : rand(-40, H), r, gold, crystal,
      vy: crystal ? rand(48, 78) : 45 + r * 26 + (gold ? 25 : 0), vx: rand(-12, 12),
      sw: crystal ? rand(18, 38) : rand(8, 26), fr: rand(0.6, 1.6), ph: Math.random() * TAU,
      a: crystal ? rand(0.75, 1) : rand(0.55, 0.95), born: NOW, rot: Math.random() * TAU, spin: rand(-0.9, 0.9), out: 0,
    };
  }

  /** Ánh pháo hoa hắt lên bông tuyết: quả nổ gần nhất, còn sáng nhất. Trả về [độ sáng 0..1, màu]. */
  function fwLightAt(x, y) {
    let best = 0, c = 0;
    for (const b of fwBursts) {
      const t = NOW - b.t0;
      if (t > 1.1) continue;
      const v = Math.pow(1 - t / 1.1, 2) * Math.max(0, 1 - Math.hypot(x - b.x, y - b.y) / (760 * b.s));
      if (v > best) { best = v; c = b.c; }
    }
    return [best, c];
  }

  function updateSnow(dt) {
    const target = snowTarget();
    let spawn = 0;
    while (flakes.length < target && spawn < 14) { flakes.push(newFlake(false)); spawn++; }
    const mul = massActive() ? 1.35 : 1;
    for (let i = flakes.length - 1; i >= 0; i--) {
      const f = flakes[i];
      f.y += f.vy * dt * mul;
      f.x += (f.vx + Math.sin(NOW * f.fr + f.ph) * f.sw) * dt;
      if (f.crystal) {
        f.rot += f.spin * dt;
        if (!fwActive()) f.out += dt;                  // hết pháo hoa: bông tuyết pha lê tan dần trong 3 giây
        if (f.out > 3) { flakes.splice(i, 1); continue; }
      }
      if (f.y > H + 30 || f.x < -40 || f.x > W + 40) {
        if (flakes.length > target) flakes.splice(i, 1);
        else flakes[i] = newFlake(true);
      }
    }
  }

  function drawSnow() {
    const lit = fwBursts.length > 0;
    for (const f of flakes) {
      const fade = Math.min(1, (NOW - f.born) / 0.8);
      if (f.crystal) {
        const al = f.a * fade * (1 - f.out / 3) * (0.82 + 0.18 * Math.sin(NOW * 3 + f.ph));
        ctx.setTransform(Math.cos(f.rot), Math.sin(f.rot), -Math.sin(f.rot), Math.cos(f.rot), f.x, f.y);
        ctx.globalAlpha = al;
        ctx.drawImage(SNOW_CRYSTAL, -f.r * 2, -f.r * 2, f.r * 4, f.r * 4);
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        if (lit) {
          const [lv, lc] = fwLightAt(f.x, f.y);
          if (lv > 0.03) {
            ctx.globalCompositeOperation = 'lighter';
            drawGlow(FW_GLOW[lc], f.x, f.y, f.r * 3.6, lv * al);
            drawGlow(FW_SPARK[lc], f.x, f.y, f.r * 1.4, lv * al * 0.8);
            ctx.globalCompositeOperation = 'source-over';
          }
        }
        continue;
      }
      if (f.gold) {
        ctx.globalCompositeOperation = 'lighter';
        const tw = 0.55 + 0.45 * Math.sin(NOW * 7 + f.ph);
        drawGlow(GOLD_SPARK, f.x, f.y, f.r * 3.2, f.a * fade * tw);
        ctx.globalCompositeOperation = 'source-over';
      } else {
        ctx.globalAlpha = f.a * fade;
        ctx.drawImage(FLAKE, f.x - f.r * 2, f.y - f.r * 2, f.r * 4, f.r * 4);
        if (lit && f.r > 2.8) {                        // bông tuyết lớn cũng ánh màu pháo hoa
          const [lv, lc] = fwLightAt(f.x, f.y);
          if (lv > 0.05) {
            ctx.globalCompositeOperation = 'lighter';
            drawGlow(FW_GLOW[lc], f.x, f.y, f.r * 3, lv * f.a * fade * 0.8);
            ctx.globalCompositeOperation = 'source-over';
          }
        }
      }
    }
    ctx.globalAlpha = 1;
  }

  // ---------------------------------------------------------------------------
  //  Hiệu ứng ánh sáng: chuông, cửa kính hoa hồng, tia sáng, spotlight
  // ---------------------------------------------------------------------------
  // ---------------------------------------------------------------------------
  //  Chuông lắc: 4 quả chuông vẽ sẵn trong ảnh nền được tách ra, mỗi tiếng chuông đẩy nhẹ
  //  cho chuông đung đưa quanh xà treo như con lắc rồi lắng dần. Lúc đứng yên ảnh nền giữ nguyên.
  // ---------------------------------------------------------------------------
  // Theo church_bg.png trên khung 1080x1920: tâm chuông x và mép trong hai cột của ô cửa tháp.
  const BELL_SPOTS = [
    { x: 258.5, open: [233, 280] },
    { x: 322.25, open: [299.5, 345] },
    { x: 757.6, open: [736.4, 780.75] },
    { x: 822.25, open: [800.75, 844.5] },
  ];
  const BELL_PIVOT = 505, BELL_TOP = 512;          // trục treo (mép dưới xà gỗ) và đỉnh thân chuông
  // Nửa bề rộng thân chuông theo độ sâu tính từ đỉnh (px khung)
  const BELL_PROFILE = [[0, 6.5], [1, 8.5], [3, 10], [8, 11.6], [13, 13.3], [18, 15.2], [23, 17.7], [27, 19.6], [30, 20], [32, 19.8], [34, 17.5], [36, 13], [37.6, 6], [38.2, 0]];
  const BELL_W0 = TAU / 1.7;                        // chu kỳ lắc 1,7 giây = nhịp chuông đánh
  const BELL_DAMP = 0.9;                            // lắng dần trong khoảng 4–5 giây
  const BELL_KICK = 6 * Math.PI / 180, BELL_MAX = 10 * Math.PI / 180;
  const BELL_DELAY = [0, 0.22, 0.1, 0.32];          // hai quả trong một tháp lệch nhịp một chút
  let bells = [];

  function bellOutline(g, cx) {
    g.beginPath();
    g.moveTo(cx - 6.5, BELL_PIVOT);
    g.lineTo(cx + 6.5, BELL_PIVOT);
    for (const [dy, hw] of BELL_PROFILE) g.lineTo(cx + hw, BELL_TOP + dy);
    for (let i = BELL_PROFILE.length - 1; i >= 0; i--) g.lineTo(cx - BELL_PROFILE[i][1], BELL_TOP + BELL_PROFILE[i][0]);
    g.closePath();
  }
  /** Tô vùng chuông, nới thêm `grow` px để lấy trọn viền đen. */
  function fillBell(g, cx, grow) {
    bellOutline(g, cx);
    g.fill();
    g.lineWidth = grow * 2; g.lineJoin = 'round';
    g.stroke();
  }

  /** Vá nền sau chuông: nội suy điều hòa (Laplace) từ các điểm ảnh xung quanh. */
  function inpaint(id, unknown) {
    const { width: w, height: h, data } = id, n = w * h;
    const ch = [0, 1, 2].map((c) => { const a = new Float32Array(n); for (let i = 0; i < n; i++) a[i] = data[i * 4 + c]; return a; });
    for (let y = 0; y < h; y++) {                   // khởi tạo: nội suy theo hàng cho hội tụ nhanh
      for (let x = 0; x < w;) {
        if (!unknown[y * w + x]) { x++; continue; }
        let x1 = x;
        while (x1 < w && unknown[y * w + x1]) x1++;
        const L = x - 1, R = x1;
        for (const a of ch) {
          const vl = L >= 0 ? a[y * w + L] : a[y * w + Math.min(R, w - 1)];
          const vr = R < w ? a[y * w + R] : vl;
          for (let k = x; k < x1; k++) a[y * w + k] = vl + (vr - vl) * (k - L) / (R - L);
        }
        x = x1;
      }
    }
    const idx = [];
    for (let i = 0; i < n; i++) if (unknown[i]) idx.push(i);
    for (let it = 0; it < 260; it++) {
      for (const a of ch) {
        for (const i of idx) {
          const x = i % w;
          let s = 0, c = 0;
          if (x > 0) { s += a[i - 1]; c++; }
          if (x < w - 1) { s += a[i + 1]; c++; }
          if (i >= w) { s += a[i - w]; c++; }
          if (i < n - w) { s += a[i + w]; c++; }
          a[i] += 1.8 * (s / c - a[i]);
        }
      }
    }
    for (const i of idx) for (let c = 0; c < 3; c++) data[i * 4 + c] = Math.max(0, Math.min(255, Math.round(ch[c][i])));
  }

  /** Tách 4 quả chuông khỏi ảnh nền (gọi sau khi vẽ ảnh nền vào bgCanvas). */
  function prepareBells(img, ox, oy, s) {
    bells = [];
    // Chỉ dùng với ảnh nền gốc 1512x2688: ảnh khác thì vị trí chuông không còn đúng, chuông đứng yên như cũ
    if (img.naturalWidth !== 1512 || img.naturalHeight !== 2688) return;
    const g = bgCanvas.getContext('2d', { willReadFrequently: true });
    const R = 1 / s;                                   // độ phân giải gốc của ảnh: chuông nét hơn khi xoay
    BELL_SPOTS.forEach((sp, k) => {
      const px = Math.floor(sp.open[0]) - 6, py = BELL_PIVOT - 7;
      const pw = Math.ceil(sp.open[1]) + 6 - px, ph = 60;
      // Ảnh gốc của ô cửa (để trả lại khi chuông đứng yên)
      const orig = makeCanvas(pw, ph);
      orig.getContext('2d').drawImage(bgCanvas, px, py, pw, ph, 0, 0, pw, ph);
      // Mặt nạ vùng chuông
      const m = makeCanvas(pw, ph), mg = m.getContext('2d', { willReadFrequently: true });
      mg.translate(-px, -py);
      mg.fillStyle = mg.strokeStyle = '#000';
      fillBell(mg, sp.x, 2.2);
      const ma = mg.getImageData(0, 0, pw, ph).data;
      const unknown = new Uint8Array(pw * ph);
      for (let i = 0; i < unknown.length; i++) unknown[i] = ma[i * 4 + 3] > 0 ? 1 : 0;
      // Nền đã vá (không có chuông)
      const id = g.getImageData(px, py, pw, ph);
      inpaint(id, unknown);
      const plate = makeCanvas(pw, ph);
      plate.getContext('2d').putImageData(id, 0, 0);
      // Hình chuông cắt từ ảnh gốc, kèm 1,6px viền mềm
      const bx = sp.x - 24, by = BELL_PIVOT - 1, bw = 48, bh = 49;
      const spr = makeCanvas(bw * R, bh * R), sg = spr.getContext('2d');
      sg.setTransform(R, 0, 0, R, -bx * R, -by * R);
      sg.imageSmoothingQuality = 'high';
      sg.drawImage(img, ox, oy, img.naturalWidth * s, img.naturalHeight * s);
      // Mặt nạ vẽ riêng rồi áp một lần (tô + viền trực tiếp bằng destination-in sẽ chỉ còn phần viền)
      const sm = makeCanvas(spr.width, spr.height), smg = sm.getContext('2d');
      smg.setTransform(R, 0, 0, R, -bx * R, -by * R);
      smg.fillStyle = smg.strokeStyle = '#000';
      fillBell(smg, sp.x, 1.6);
      sg.setTransform(1, 0, 0, 1, 0, 0);
      sg.globalCompositeOperation = 'destination-in';
      sg.drawImage(sm, 0, 0);
      bells.push({
        k, x: sp.x, open: sp.open, px, py, pw, ph, orig, plate, spr, bx, by, bw, bh,
        a: 0, w: 0, kicks: [], moving: false, dir: k % 2 ? -1 : 1,
      });
    });
  }

  /** Vẽ lại ô cửa tháp vào bgCanvas: nền đã vá + chuông xoay (bị hai cột che khi lắc ra ngoài). */
  function paintBell(b) {
    const g = bgCanvas.getContext('2d');
    if (!b.moving) { g.drawImage(b.orig, b.px, b.py); return; }
    g.drawImage(b.plate, b.px, b.py);
    g.save();
    g.beginPath();
    g.rect(b.open[0], BELL_PIVOT - 1, b.open[1] - b.open[0], b.py + b.ph - BELL_PIVOT + 1);
    g.clip();
    g.translate(b.x, BELL_PIVOT);
    g.rotate(b.a);
    g.imageSmoothingQuality = 'high';
    g.drawImage(b.spr, b.bx - b.x, b.by - BELL_PIVOT, b.bw, b.bh);
    g.restore();
  }

  function kickBells() {
    for (const b of bells) b.kicks.push(NOW + BELL_DELAY[b.k]);
  }

  function updateBells(dt) {
    for (const b of bells) {
      if (b.frozen) continue;
      const was = b.moving;
      while (b.kicks.length && NOW >= b.kicks[0]) {
        b.kicks.shift();
        // Đẩy theo chiều đang lắc để chuông đưa cao dần, nhưng không quá BELL_MAX
        const dir = Math.abs(b.w) > 0.02 ? Math.sign(b.w) : b.dir;
        b.w += dir * BELL_KICK * BELL_W0;
        const A = Math.hypot(b.a, b.w / BELL_W0);
        if (A > BELL_MAX) { b.a *= BELL_MAX / A; b.w *= BELL_MAX / A; }
        b.moving = true;
      }
      if (!b.moving) continue;
      for (let left = dt; left > 1e-6; left -= 1 / 120) {
        const h = Math.min(left, 1 / 120);
        b.w += (-BELL_W0 * BELL_W0 * b.a - BELL_DAMP * b.w) * h;
        b.a += b.w * h;
      }
      if (Math.abs(b.a) < 0.0015 && Math.abs(b.w) < 0.006) { b.a = b.w = 0; b.moving = false; }
      if (b.moving || was) paintBell(b);
    }
  }

  /** Một tiếng chuông: tháp sáng dịu lên rồi lắng xuống, vài làn sóng âm mảnh và nốt nhạc vàng bay lên. */
  function bellStrike(i) {
    kickBells();
    for (const t of LAY.towers) {
      flashes.push({ x: t.x, y: t.y, t0: NOW, dur: 2.4, r: 140, sprite: GLOW_GOLD, soft: true });
      for (let k = 0; k < 2; k++) ripples.push({ x: t.x, y: t.y, t0: NOW + k * 0.5, dur: 2.8, maxR: 95 });
      for (let k = 0; k < 2; k++) {
        const side = k ? 1 : -1;
        particles.push({
          kind: 'note', glyph: pick(['♪', '♫', '♪', '♩']), x: t.x + side * rand(125, 150), y: t.y - rand(10, 50),
          vx: side * rand(5, 12), vy: rand(-24, -15), life: rand(2.8, 3.6), t0: NOW + k * 0.35,
          size: rand(48, 60), drag: 1, gravity: 0, ph: Math.random() * TAU,
        });
      }
    }
    Sound.bellStrike(i);
  }

  function updateStrikes() {
    for (let i = strikes.length - 1; i >= 0; i--) {
      if (NOW >= strikes[i].at) { bellStrike(strikes[i].i); strikes.splice(i, 1); }
    }
    for (let i = ripples.length - 1; i >= 0; i--) if (NOW - ripples[i].t0 > ripples[i].dur) ripples.splice(i, 1);
    for (let i = flashes.length - 1; i >= 0; i--) if (NOW - flashes[i].t0 > flashes[i].dur) flashes.splice(i, 1);
  }

  function drawRipples() {
    ctx.globalCompositeOperation = 'lighter';
    // Sóng âm chuông: hai cung mảnh hai bên tháp, lan chậm rồi tan (không chồng lên mặt tiền)
    ctx.lineCap = 'round';
    for (const r of ripples) {
      const t = (NOW - r.t0) / r.dur;
      if (t < 0) continue;
      const rad = 105 + easeOutCubic(t) * r.maxR;
      const a = (t < 0.15 ? t / 0.15 : Math.pow((1 - t) / 0.85, 1.4)) * 0.6;
      ctx.globalAlpha = a;
      ctx.strokeStyle = 'rgb(255,226,160)';
      ctx.lineWidth = 3.4 * (1 - t) + 1.3;
      for (const dir of [0, Math.PI]) { ctx.beginPath(); ctx.arc(r.x, r.y, rad, dir - 0.55, dir + 0.55); ctx.stroke(); }
    }
    ctx.lineCap = 'butt';
    for (const f of flashes) {
      const t = (NOW - f.t0) / f.dur;
      if (f.soft) {   // sáng lên rồi lắng xuống như hơi thở
        drawGlow(f.sprite, f.x, f.y, f.r * (0.9 + 0.25 * t), Math.sin(Math.PI * t) * 0.58);
        continue;
      }
      const a = Math.pow(1 - t, 2);
      drawGlow(f.sprite, f.x, f.y, f.r * (0.7 + 0.5 * t), a);
      if (f.sprite === GLOW_GOLD) drawGlow(GLOW_WHITE, f.x, f.y, f.r * 0.35, a);
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
  }

  function boostRegion(x, y, rx, ry, alpha) {
    if (alpha <= 0.01) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = Math.min(1, alpha);
    ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, TAU); ctx.clip();
    ctx.drawImage(bgCanvas, x - rx, y - ry, rx * 2, ry * 2, x - rx, y - ry, rx * 2, ry * 2);
    ctx.restore();
  }

  function drawWindowGlows() {
    const pulse = 1 + 0.06 * Math.sin(NOW * 2.2);
    // Tháp chuông
    if (towerLevel > 0.01) {
      for (const t of LAY.towers) {
        boostRegion(t.x, t.y, 85, 100, towerLevel * 0.75);
        ctx.globalCompositeOperation = 'lighter';
        drawGlow(GLOW_GOLD, t.x, t.y, 190 * pulse, 0.55 * towerLevel);
        drawGlow(GLOW_WHITE, t.x, t.y, 60 * pulse, 0.35 * towerLevel);
        ctx.globalCompositeOperation = 'source-over';
      }
    }
    // Cửa kính hoa hồng
    if (roseLevel > 0.01) {
      const { x, y, r } = LAY.rose;
      boostRegion(x, y, r * 1.08, r * 1.08, roseLevel * 0.95);
      ctx.globalCompositeOperation = 'lighter';
      drawGlow(GLOW_GOLD, x, y, r * 3.3 * pulse, 0.6 * roseLevel);
      drawGlow(GLOW_WHITE, x, y, r * 1.25 * pulse, 0.4 * roseLevel);
      ctx.globalCompositeOperation = 'source-over';
    }
    ctx.globalAlpha = 1;
  }

  let rayGrad = null;
  function drawRays(level) {
    if (level <= 0.01) return;
    const { x, y, r } = LAY.rose;
    if (!rayGrad) {
      rayGrad = ctx.createLinearGradient(r * 0.5, 0, 1100, 0);
      rayGrad.addColorStop(0, 'rgba(255,240,190,0.55)');
      rayGrad.addColorStop(0.35, 'rgba(255,215,130,0.22)');
      rayGrad.addColorStop(1, 'rgba(255,200,110,0)');
    }
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.translate(x, y);
    ctx.rotate(NOW * 0.13);
    const N = 16;
    for (let i = 0; i < N; i++) {
      ctx.save();
      ctx.rotate((i / N) * TAU);
      const half = i % 2 ? 0.045 : 0.075;
      const len = i % 3 === 0 ? 1100 : 820;
      ctx.globalAlpha = level * (0.55 + 0.45 * Math.sin(NOW * 1.7 + i * 1.3));
      ctx.fillStyle = rayGrad;
      ctx.beginPath();
      ctx.moveTo(r * 0.5, 0);
      ctx.lineTo(len, -len * half);
      ctx.lineTo(len, len * half);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  function drawSpotlight(level) {
    if (level <= 0.01) return;
    const { x, y, r } = LAY.rose;
    const sx = LAY.stage.x, sy = LAY.stage.y;
    const top = y + r * 0.6, bottom = sy + 70;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createLinearGradient(0, top, 0, bottom);
    g.addColorStop(0, `rgba(255,236,170,${0.42 * level})`);
    g.addColorStop(1, `rgba(255,215,130,${0.16 * level})`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(x - r * 0.55, top); ctx.lineTo(x + r * 0.55, top);
    ctx.lineTo(sx + 175, bottom); ctx.lineTo(sx - 175, bottom);
    ctx.closePath(); ctx.fill();
    ctx.translate(sx, bottom - 20);
    ctx.scale(1, 0.3);
    drawGlow(GLOW_GOLD, 0, 0, 260, 0.7 * level);
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  // ---------------------------------------------------------------------------
  //  "Sân khấu": Cầu Duyên & Phép Màu — server xếp lịch (startAt/endAt theo giờ server)
  // ---------------------------------------------------------------------------
  const stagePending = [];     // sự kiện đã lên lịch, sắp theo startAt
  const stageSeen = new Set();

  function scheduleStage(ev) {
    if (!ev || ev.id == null || stageSeen.has(ev.id)) return;
    stageSeen.add(ev.id);
    if (stageSeen.size > 400) stageSeen.delete(stageSeen.values().next().value);
    if (ev.endAt <= serverNow() + 300) return;            // đã diễn xong
    const item = ev.t === 'matchmaking' ? makeMatchItem(ev) : makeMiracleItem(ev);
    item.ev = ev;
    stagePending.push(item);
    stagePending.sort((x, y) => x.ev.startAt - y.ev.startAt);
  }

  function flyTo(a, x, y, dur) {
    moveTo(a, x, y, { dur, hop: false, ease: easeInOutSine });
  }

  function goHome(a) {
    if (a.npc || a.pendingLeave) { leave(a); return; }
    if (!a.slot) { const s = takeSlot(a); if (s) { a.slot = s; a.homeX = s.x; a.homeY = s.y; } }
    moveTo(a, a.homeX, a.homeY, { dur: 1.1, hop: false });
    a.nextStroll = NOW + rand(10, 25);
  }

  function renderMatchCard(nameA, nameB, blessing) {
    const w = 660, pad = 18;
    const m = makeCanvas(10, 10).getContext('2d');
    m.font = `italic 600 27px ${UI_FONT}`;
    const lines = wrapText(m, blessing, w - pad * 2, 2);
    const h = 122 + lines.length * 36 + pad;
    const c = makeCanvas(w, h), g = c.getContext('2d');
    const bg = g.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, 'rgba(90,14,44,0.9)'); bg.addColorStop(1, 'rgba(40,10,40,0.9)');
    g.fillStyle = bg; roundRect(g, 2, 2, w - 4, h - 4, 26); g.fill();
    g.strokeStyle = 'rgba(255,170,200,0.9)'; g.lineWidth = 3; g.stroke();
    g.textAlign = 'center'; g.textBaseline = 'top';
    g.font = `700 29px ${UI_FONT}`; g.fillStyle = '#fff';
    g.fillText(`${shortName(nameA, 12)}  💞  ${shortName(nameB, 12)}`, w / 2, pad);
    g.font = `italic 600 27px ${UI_FONT}`; g.fillStyle = '#ffe3ee';
    lines.forEach((l, i) => g.fillText(l, w / 2, 112 + i * 36));
    return c;
  }

  function santaNpc() {
    const b = createAvatar({ id: 'npc_santa_' + (++npcCounter), name: CFG.texts.santaName || 'Ông Già Noel' }, { npc: true });
    b.x = LAY.stage.x + 200; b.y = H + 80;
    return b;
  }

  function makeMatchItem(ev) {
    return {
      kind: 'match',
      start() {
        const a = upsertAvatar(ev.a);
        if (!a) { this.endAt = NOW; return; }
        let b = ev.b ? upsertAvatar(ev.b) : null;
        if (!b || b === a) b = santaNpc();
        this.a = a; this.b = b; this.t0 = NOW;
        this.percent = clamp(Number(ev.percent) || 80, 0, 100);
        this.card = renderMatchCard(a.name, b.name, ev.blessing || pick(CFG.texts.matchmakingBlessings));
        this.nextHeart = NOW + 0.9;
        for (const [p, dx] of [[a, -118], [b, 118]]) {
          if (p.trip) endTrip(p);
          p.busy++; p.held = true; p.scaleTarget = 1.6;
          flyTo(p, LAY.stage.x + dx, LAY.stage.y, 0.9);
        }
        Sound.match();
      },
      update() {
        if (this.a && NOW > this.nextHeart && NOW < this.endAt - 0.6) {
          this.nextHeart = NOW + 0.45;
          heartBurst(LAY.stage.x, LAY.stage.y - 40, 3);
        }
      },
      draw() {
        if (!this.a) return;
        const t = NOW - this.t0, life = this.endAt - this.t0;
        const fade = Math.min(1, t / 0.6) * Math.min(1, (life - t) / 0.5);
        if (fade <= 0) return;
        const figTop = FIG_STAGE * 1.06 * 1.6;
        const mx = LAY.stage.x, my = LAY.stage.y - figTop - 150 + Math.sin(NOW * 2) * 4;
        ctx.globalCompositeOperation = 'lighter';
        drawGlow(GLOW_GOLD, mx, my, 150 * (1 + 0.06 * Math.sin(NOW * 3)), 0.55 * fade);
        drawGlow(GLOW_PINK, LAY.stage.x, LAY.stage.y - figTop * 0.5, 190, 0.35 * fade);
        ctx.globalCompositeOperation = 'source-over';
        ctx.save();
        ctx.globalAlpha = fade;
        ctx.translate(mx, my - 60);
        ctx.rotate(Math.sin(NOW * 1.6) * 0.06);
        if (ASSETS.mistletoe) ctx.drawImage(ASSETS.mistletoe, -105, -45, 210, 210);
        else { ctx.fillStyle = '#2f8f46'; ctx.beginPath(); ctx.ellipse(-20, 50, 36, 14, -0.6, 0, TAU); ctx.ellipse(20, 50, 36, 14, 0.6, 0, TAU); ctx.fill(); ctx.fillStyle = '#fff'; for (const dx of [-8, 0, 8]) { ctx.beginPath(); ctx.arc(dx, 62, 6, 0, TAU); ctx.fill(); } }
        ctx.restore();
      },
      drawTop() {
        if (!this.a) return;
        const t = NOW - this.t0, life = this.endAt - this.t0;
        const fade = Math.min(1, Math.max(0, t - 0.5) / 0.5) * Math.min(1, (life - t) / 0.5);
        if (fade <= 0) return;
        const c = this.card;
        const cx = LAY.stage.x, cy = LAY.stage.y + 78;
        ctx.globalAlpha = fade;
        ctx.drawImage(c, cx - c.width / 2, cy);
        const pct = Math.round(this.percent * easeOutCubic(clamp((t - 0.6) / 1.3, 0, 1)));
        ctx.font = `800 50px ${UI_FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
        ctx.lineWidth = 6; ctx.strokeStyle = 'rgba(60,0,20,0.8)';
        ctx.strokeText(`Hợp nhau ${pct}%`, cx, cy + 55);
        ctx.fillStyle = '#ffd86b';
        ctx.fillText(`Hợp nhau ${pct}%`, cx, cy + 55);
        ctx.globalAlpha = 1;
      },
      end() {
        for (const p of [this.a, this.b]) {
          if (!p) continue;
          p.busy = Math.max(0, p.busy - 1); p.held = false; p.scaleTarget = 1;
          goHome(p);
        }
      },
    };
  }

  /** Sân khấu đang kín lịch quá lâu: server cho Cầu Duyên diễn ngay tại chỗ (không lên sân khấu). */
  function quickMatch(ev) {
    const a = upsertAvatar(ev.a);
    const b = ev.b ? upsertAvatar(ev.b) : null;
    if (a) heartBurst(a.x, headY(a), 7);
    if (b) heartBurst(b.x, headY(b), 7);
    const nb = b ? b.name : (CFG.texts.santaName || 'Ông Già Noel');
    ticker(`💘 ${shortName(a ? a.name : '', 14)} ghép đôi với ${shortName(nb, 14)} — hợp nhau ${ev.percent}%!`, 'pink');
    Sound.match();
  }

  const miracleCap = $('#miracleCap');
  function makeMiracleItem(ev) {
    return {
      kind: 'miracle',
      start() {
        const a = upsertAvatar(ev.p);
        if (!a) { this.endAt = NOW; return; }
        this.a = a; this.t0 = NOW;
        if (a.trip) endTrip(a);
        a.busy++; a.held = true; a.miracle = true; a.scaleTarget = 1.8;
        flyTo(a, LAY.stage.x, LAY.stage.y + 48, 1.2);       // thấp xuống để thẻ tên không bị khung điều ước che
        const wish = ev.wish || pick(CFG.texts.miracleWishes);
        miracleCap.querySelector('.mc-title').textContent = CFG.texts.miracleTitle;
        miracleCap.querySelector('.mc-name').textContent = a.name;
        miracleCap.querySelector('.mc-wish').textContent = wish;
        miracleCap.classList.add('show');
        const left = this.endAt - NOW;
        if (left > 4) {                         // vào giữa chừng (vừa tải lại trang) thì không đọc lại
          Sound.choir(left - 0.5);
          setTimeout(() => speak(ev.speech || fill(CFG.texts.miracleSpeech, { name: a.name, wish })), 900);
        }
      },
      update() {},
      draw() {},
      drawTop() {},
      end() {
        miracleCap.classList.remove('show');
        const a = this.a;
        if (!a) return;
        a.busy = Math.max(0, a.busy - 1); a.held = false; a.miracle = false; a.scaleTarget = 1;
        goHome(a);
      },
    };
  }

  function updateStage() {
    const now = serverNow();
    if (!stageCur) {
      while (stagePending.length && stagePending[0].ev.endAt <= now + 300) stagePending.shift();
      if (stagePending.length && stagePending[0].ev.startAt <= now) {
        stageCur = stagePending.shift();
        stageCur.endAt = toLocal(stageCur.ev.endAt);
        stageCur.start();
      }
    }
    if (stageCur) {
      stageCur.update();
      if (NOW >= stageCur.endAt) { stageCur.end(); stageCur = null; }
    }
  }

  // ---------------------------------------------------------------------------
  //  Banner, ticker, Top 3 & Popup Xưng Tội (DOM, dùng textContent để an toàn)
  // ---------------------------------------------------------------------------
  const bannerEl = $('#banner');
  const bannerQ = [];
  let bannerBusy = false;

  function showBanner(text, cls = '', dur = 3.6) {
    if (bannerQ.length > 6) bannerQ.shift();
    bannerQ.push({ text, cls, dur });
    pumpBanner();
  }

  function pumpBanner() {
    if (bannerBusy || !bannerQ.length) return;
    bannerBusy = true;
    const b = bannerQ.shift();
    bannerEl.textContent = b.text;
    bannerEl.className = 'banner ' + b.cls;
    void bannerEl.offsetWidth;
    bannerEl.classList.add('show');
    setTimeout(() => {
      bannerEl.classList.remove('show');
      setTimeout(() => { bannerBusy = false; pumpBanner(); }, 450);
    }, b.dur * 1000);
  }

  // Ticker: dòng chữ chạy dưới HUD — báo quà vừa nhận, lúc vắng thì gợi ý cách chơi.
  const tickerEl = $('#ticker');
  const tickerSpan = tickerEl.querySelector('span');
  const tickerQ = [];
  let tickerCur = null, idleIdx = 0;
  const IDLE_HINTS = [
    '❤️ Thả tim hoặc Follow để bước vào sân nhà thờ!',
    '🕯️ Comment "uoc + điều ước" để thắp nến cầu nguyện',
    '🙏 Comment "xungtoi + lời thú tội" để vào Phòng Xưng Tội',
    '🌹 Tặng Hoa Hồng: thắp Nến Vàng lấp lánh 10 giây',
    '⛪ Nến tàn: bạn sẽ vào nhà thờ dâng nến rồi quay ra sân',
    '💗 Tặng Finger Heart: Cầu Duyên dưới cây tầm gửi',
    '🔔 Quà 15–99 xu: rung chuông cầu bình an cho cả sân',
    '✨ Quà từ 100 xu: Phép Màu Giáng Sinh — đọc tên và điều ước của bạn!',
    '⛪ Thanh Giờ Lễ đầy 100% → pháo hoa, tuyết vàng và chuông ngân!',
  ];

  /** key: gộp các thông báo cùng loại của một người (combo quà) thành một dòng. */
  function ticker(text, cls = '', key = '') {
    if (key && tickerCur && !tickerCur.idle && tickerCur.key === key) {
      tickerCur.text = text; tickerCur.t0 = Math.max(tickerCur.t0, NOW - 1.5);
      tickerSpan.textContent = text;
      return;
    }
    const q = key && tickerQ.find((x) => x.key === key);
    if (q) { q.text = text; return; }
    tickerQ.push({ text, cls, key });
    while (tickerQ.length > 6) tickerQ.shift();
  }

  function showTicker(item) {
    tickerEl.className = 'ticker ' + (item.cls || '');
    tickerSpan.textContent = item.text;
    for (const an of tickerSpan.getAnimations()) an.cancel();
    const over = tickerSpan.offsetWidth - (tickerEl.clientWidth - 44);
    tickerEl.classList.toggle('long', over > 0);
    tickerSpan.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260, easing: 'ease-out' });
    if (over > 0) {
      item.dur = Math.max(item.dur, 2.2 + over / 110);
      tickerSpan.animate([{ transform: 'translateX(0)' }, { transform: `translateX(${-over}px)` }],
        { duration: (item.dur - 1.6) * 1000, delay: 800, fill: 'forwards', easing: 'linear' });
    }
  }

  function updateTicker() {
    if (!tickerCur || NOW - tickerCur.t0 > tickerCur.dur || (tickerCur.idle && tickerQ.length && NOW - tickerCur.t0 > 0.4)) {
      const next = tickerQ.shift();
      tickerCur = next
        ? { ...next, t0: NOW, dur: tickerQ.length > 2 ? 2.8 : 4.2 }
        : { text: IDLE_HINTS[idleIdx++ % IDLE_HINTS.length], cls: 'idle', idle: true, t0: NOW, dur: 5.5 };
      showTicker(tickerCur);
    }
  }

  const top3El = $('#top3');
  function setTop(list) {
    top3El.textContent = '';
    const medals = ['🥇', '🥈', '🥉'];
    (list || []).slice(0, 3).forEach((p, i) => {
      const chip = document.createElement('div');
      chip.className = 'chip';
      const name = document.createElement('b');
      name.textContent = `${medals[i]} ${shortName(p.nickname, 9)}`;
      const coins = document.createElement('span');
      coins.textContent = Math.round(p.coins || 0).toLocaleString('vi-VN');
      chip.append(name, coins);
      top3El.append(chip);
    });
    top3El.classList.toggle('empty', !top3El.childElementCount);
  }

  const confessEl = $('#confess');
  const confessQ = [];
  let confessBusy = false;

  function queueConfession(c, a) {
    if (confessQ.length > 15) confessQ.shift();
    confessQ.push({ c, a });
    pumpConfession();
  }

  function pumpConfession() {
    if (confessBusy || !confessQ.length) return;
    confessBusy = true;
    const { c, a } = confessQ.shift();
    confessEl.querySelector('.cf-name').textContent = c.name || 'Ẩn danh';
    confessEl.querySelector('.cf-text').textContent = c.text;
    confessEl.querySelector('.cf-verdict').textContent = c.verdict || pick(CFG.texts.confessionVerdicts);
    const cv = confessEl.querySelector('.cf-avatar');
    const g = cv.getContext('2d');
    g.clearRect(0, 0, cv.width, cv.height);
    const spr = a ? a.sprite : defaultSprite({ id: c.id || c.name, name: c.name });
    const k = cv.width / AV_SPRITE;
    g.drawImage(spr, -AV_MARGIN * k, -AV_MARGIN * k, spr.width * k, spr.height * k);
    confessEl.classList.add('show');
    Sound.chime();
    setTimeout(() => {
      confessEl.classList.remove('show');
      setTimeout(() => { confessBusy = false; pumpConfession(); }, 500);
    }, 4000);
  }

  // ---------------------------------------------------------------------------
  //  Thanh "Giờ Lễ 0h" & sự kiện tập thể
  // ---------------------------------------------------------------------------
  const massFill = $('#massFill'), massText = $('#massText'), massCap = $('#massCap');
  let progress = { value: 0, goal: 100 };
  let massDur = 15;

  function setProgress(value, goal) {
    progress = { value: Number(value) || 0, goal: goal || progress.goal };
    if (massActive()) return;
    const pct = clamp(Math.floor((progress.value / progress.goal) * 100), 0, 100);
    massFill.style.width = pct + '%';
    massText.textContent = `${pct}%  ·  ${progress.value}/${progress.goal}`;
  }

  function updateMassHud() {
    if (!massActive()) return;
    const left = Math.max(0, massUntil - NOW);
    massFill.style.width = (left / massDur) * 100 + '%';
    massText.textContent = `⛪ ĐANG CỬ HÀNH THÁNH LỄ · ${Math.ceil(left)}s`;
  }

  function onMass(m) {
    if (m && m.active) {
      const until = toLocal(m.endsAt);
      if (massActive()) { massUntil = until; return; }   // snapshot lặp lại: chỉ chỉnh giờ
      if (until - NOW < 0.5) return;
      massUntil = until;
      massDur = Math.max(1, (m.endsAt - m.startAt) / 1000 || CFG.mass.durationSec || 15);
      massStrikeIdx = 0; nextMassStrike = NOW + 0.3; nextRocket = NOW + 0.4;
      stageEl.classList.add('mass-on');
      massCap.querySelector('.mc-title').textContent = CFG.texts.massTitle;
      massCap.querySelector('.mc-sub').textContent = CFG.texts.massSubtitle;
      massCap.classList.add('show');
      massFill.style.transition = 'none';
      Sound.choir(until - NOW);
    } else if (massUntil) {
      endMass();
    }
  }

  function endMass() {
    massUntil = 0;
    stageEl.classList.remove('mass-on');
    massCap.classList.remove('show');
    massFill.style.transition = '';
    setProgress(progress.value, progress.goal);
  }

  function updateMass() {
    if (!massActive()) {
      if (massUntil && NOW >= massUntil) endMass();
      return;
    }
    if (NOW >= nextMassStrike && NOW < massUntil - 1.5) {
      bellStrike(massStrikeIdx++);
      nextMassStrike = NOW + 1.25;
    }
    if (NOW >= nextRocket) { launchRocket(); nextRocket = NOW + rand(0.45, 0.95); }
    updateMassHud();
  }

  // ---------------------------------------------------------------------------
  //  Tin nhắn từ server
  // ---------------------------------------------------------------------------
  let settings = { music: true };
  let gotSnapshot = false;

  function onSnapshot(s) {
    const ids = new Set((s.courtyard || []).map((p) => String(p.id)));
    for (const a of [...avatars.values()]) {
      if (a.npc || ids.has(a.id)) continue;
      if (a.held) a.pendingLeave = true;
      else { releaseSlot(a); avatars.delete(a.id); }
    }
    if (!gotSnapshot) { LAY.crowd = crowdOf(ids.size); updateCrowdSize(0); }   // vừa mở trang: đặt đúng cỡ ngay
    for (const p of s.courtyard || []) upsertAvatar(p, { instant: !gotSnapshot });
    gotSnapshot = true;
    if (s.frame) setFrame(s.frame);
    if (DEBUG && s.screens) renderScreens(s.screens);
    if (Number.isFinite(s.capacity)) LAY.max = s.capacity;
    setProgress(s.progress, s.goal);
    onMass(s.mass);
    setTop(s.top);
    const live = new Set((s.stage || []).map((e) => e.id));
    for (let i = stagePending.length - 1; i >= 0; i--) if (!live.has(stagePending[i].ev.id)) stagePending.splice(i, 1);
    for (const ev of s.stage || []) scheduleStage(ev);
    if (s.settings) applySettings(s.settings);
    if (s.auto && DEBUG) applyAuto(s.auto);
    if (s.fw) setFw(s.fw);
    if (s.fwShow) startFwShow(s.fwShow, { resume: true });
  }

  function onBell(m) {
    const a = m.p ? upsertAvatar(m.p) : null;
    bellUntil = Math.min(Math.max(bellUntil, NOW) + 6, NOW + 14);
    const base = strikes.length ? Math.max(...strikes.map((s) => s.at)) + 1.7 : NOW;
    for (let i = 0; i < 3; i++) strikes.push({ at: base + i * 1.7, i });
    if (!m.p) { ticker(CFG.texts.autoBellText || '🔔 Chuông nhà thờ ngân vang 🔔', 'gold'); return; }   // chuông tự động
    const text = fill(CFG.texts.bellBanner, { name: shortName(a ? a.name : m.p?.nickname, 18) });
    if (massActive()) ticker(text, 'gold');
    else showBanner(text, '', 3.8);
  }

  function onGoldCandle(m) {
    const a = upsertAvatar(m.p);
    if (!a) return;
    flashes.push({ x: a.x, y: handsY(a) - 20, t0: NOW, dur: 0.8, r: 120, sprite: GLOW_GOLD });
    Sound.chime();
    const name = shortName(a.name, 16);
    const secs = Math.max(1, Math.round((a.goldUntil - serverNow()) / 1000));
    ticker(m.extended ? `🕯️ ${name} nối dài Nến Vàng · còn ${secs}s` : `${fill(CFG.texts.goldCandleBanner, { name })} · ${secs}s`, 'gold', 'gold:' + a.id);
  }

  /** Quà Cầu Duyên / Phép Màu phải chờ lượt: báo ngay để người tặng biết quà đã nhận. */
  function ackQueued(m, who, label) {
    const wait = Math.round((m.startAt - serverNow()) / 1000);
    if (wait >= 2) ticker(`${label} của ${shortName(who, 14)} đã vào hàng chờ · ~${wait}s`, m.t === 'miracle' ? 'gold' : 'pink');
  }

  function handle(m) {
    switch (m.t) {
      case 'snapshot': onSnapshot(m.state || {}); break;
      case 'join': upsertAvatar(m.p); break;
      case 'leave':
        for (const id of m.ids || []) {
          const a = avatars.get(String(id));
          if (!a || a.npc) continue;
          if (a.held) a.pendingLeave = true; else leave(a);
        }
        break;
      case 'like': {
        const a = avatars.get(String(m.id));
        if (a && !a.leaving && a.alpha > 0.5) heartBurst(a.x, headY(a), 2);
        break;
      }
      case 'wish': {
        const a = upsertAvatar(m.p);
        if (m.text) queueWish(a, a ? a.name : m.p?.nickname, m.text);
        break;
      }
      case 'confess': {
        const a = upsertAvatar(m.p);
        queueConfession({ id: m.p?.id, name: a ? a.name : m.p?.nickname, text: m.text, verdict: m.verdict }, a);
        break;
      }
      case 'goldCandle': onGoldCandle(m); break;
      case 'church': startTrip(avatars.get(String(m.id)), m.startAt, m.endAt); break;
      case 'candleOut': candleOut(avatars.get(String(m.id))); break;
      case 'goldOut': { const a = avatars.get(String(m.id)); if (a) a.goldLit = false; break; }
      case 'matchmaking':
        if (m.instant) quickMatch(m);
        else { upsertAvatar(m.a); scheduleStage(m); ackQueued(m, m.a?.nickname, '💘 Cầu Duyên'); }
        break;
      case 'miracle': upsertAvatar(m.p); scheduleStage(m); ackQueued(m, m.p?.nickname, '✨ Phép Màu'); break;
      case 'bell': onBell(m); break;
      case 'blessing': queueBlessing(m.text); break;
      case 'auto': if (DEBUG) applyAuto(m.auto); break;
      case 'musicNext': Sound.nextTrack(); break;
      case 'fw': setFw(m.fw); break;
      case 'frame': setFrame(m.frame); break;
      case 'screens': if (DEBUG) renderScreens(m.list); break;
      case 'fireworks': startFwShow(m); break;
      case 'top': setTop(m.top); break;
      case 'progress': setProgress(m.value, m.goal); break;
      case 'mass': onMass(m); break;
      case 'settings': applySettings(m.settings); break;
      case 'status': if (DEBUG) showStatus(m); break;
    }
  }

  function applySettings(s) {
    settings = { ...settings, ...(s || {}) };
    Sound.setMusic(!!settings.music && flag('music', true));
    if (DEBUG) refreshDebugButtons();
  }

  // ---------------------------------------------------------------------------
  //  Âm thanh: file mp3 nếu có, nếu không dùng Web Audio tổng hợp
  // ---------------------------------------------------------------------------
  // Nhạc nền Giáng Sinh tự tổng hợp — giai điệu truyền thống (public domain), phát luân phiên.
  // Mỗi nốt: [midi, số móc đơn] (0 = nghỉ). bar = số móc đơn mỗi ô nhịp; chords: hợp âm từng ô nhịp
  // ('C|G7' = nửa đầu C, nửa sau G7).
  const SILENT_NIGHT = [
    [67, 3], [69, 1], [67, 2], [64, 6], [67, 3], [69, 1], [67, 2], [64, 6],
    [74, 4], [74, 2], [71, 6], [72, 4], [72, 2], [67, 6],
    [69, 4], [69, 2], [72, 3], [71, 1], [69, 2], [67, 3], [69, 1], [67, 2], [64, 6],
    [69, 4], [69, 2], [72, 3], [71, 1], [69, 2], [67, 3], [69, 1], [67, 2], [64, 6],
    [74, 4], [74, 2], [77, 3], [74, 1], [71, 2], [72, 6], [76, 6],
    [72, 3], [67, 1], [64, 2], [67, 3], [65, 1], [62, 2], [60, 6], [0, 6], [0, 6],
  ];
  const JINGLE_BELLS = [
    [76, 2], [76, 2], [76, 4], [76, 2], [76, 2], [76, 4], [76, 2], [79, 2], [72, 3], [74, 1], [76, 8],
    [77, 2], [77, 2], [77, 3], [77, 1], [77, 2], [76, 2], [76, 2], [76, 1], [76, 1],
    [76, 2], [74, 2], [74, 2], [76, 2], [74, 4], [79, 4],
    [76, 2], [76, 2], [76, 4], [76, 2], [76, 2], [76, 4], [76, 2], [79, 2], [72, 3], [74, 1], [76, 8],
    [77, 2], [77, 2], [77, 3], [77, 1], [77, 2], [76, 2], [76, 2], [76, 1], [76, 1],
    [79, 2], [79, 2], [77, 2], [74, 2], [72, 6], [0, 2],
  ];
  const WE_WISH = [
    [0, 4], [67, 2],
    [72, 2], [72, 1], [74, 1], [72, 1], [71, 1], [69, 2], [69, 2], [69, 2],
    [74, 2], [74, 1], [76, 1], [74, 1], [72, 1], [71, 2], [67, 2], [67, 2],
    [76, 2], [76, 1], [77, 1], [76, 1], [74, 1], [72, 2], [69, 2], [67, 1], [67, 1],
    [69, 2], [74, 2], [71, 2], [72, 4], [67, 2],
    [72, 2], [72, 2], [72, 2], [71, 4], [71, 2], [72, 2], [71, 2], [69, 2], [67, 4], [74, 2],
    [76, 2], [74, 2], [72, 2], [79, 2], [67, 2], [67, 1], [67, 1], [69, 2], [74, 2], [71, 2], [72, 4], [0, 2],
  ];
  const DECK_LINE = [
    [79, 3], [77, 1], [76, 2], [74, 2], [72, 2], [74, 2], [76, 2], [72, 2],
    [74, 1], [76, 1], [77, 1], [74, 1], [76, 3], [74, 1], [72, 2], [71, 2], [72, 4],
  ];
  const DECK_THE_HALLS = [
    ...DECK_LINE, ...DECK_LINE,
    [74, 3], [76, 1], [77, 2], [74, 2], [76, 3], [77, 1], [79, 2], [74, 2],
    [76, 1], [78, 1], [79, 2], [81, 1], [83, 1], [84, 2], [83, 2], [81, 2], [79, 4],
    [79, 3], [77, 1], [76, 2], [74, 2], [72, 2], [74, 2], [76, 2], [72, 2],
    [81, 1], [81, 1], [81, 1], [81, 1], [79, 3], [77, 1], [76, 2], [74, 2], [72, 4],
  ];
  const ANGELS_VERSE = [
    [76, 2], [76, 2], [76, 2], [79, 2], [79, 3], [77, 1], [76, 4],
    [76, 2], [74, 2], [76, 2], [79, 2], [76, 3], [74, 1], [72, 4],
  ];
  const GLORIA = [
    [79, 4], [81, 1], [79, 1], [77, 1], [76, 1], [77, 4], [79, 1], [77, 1], [76, 1], [74, 1],
    [76, 4], [77, 1], [76, 1], [74, 1], [72, 1], [74, 3], [67, 1], [67, 4],
  ];
  const ANGELS = [
    ...ANGELS_VERSE, ...ANGELS_VERSE,
    ...GLORIA, [72, 2], [74, 2], [76, 2], [77, 2], [76, 4], [74, 4],
    ...GLORIA, [72, 2], [74, 2], [76, 2], [77, 2], [76, 4], [74, 4], [72, 8],
  ];
  const CHORDS = {
    C: [48, 55, 64], G: [43, 50, 59], G7: [43, 53, 59], F: [41, 57, 60], Am: [45, 52, 60],
    Dm: [50, 53, 57], D7: [50, 54, 60], E7: [52, 56, 62],
  };
  const SONGS = [
    {
      title: 'Đêm Thánh Vô Cùng (Silent Night)', voice: 'musicBox', unit: 0.36, bar: 6, loops: 2, melody: SILENT_NIGHT,
      chords: ['C', 'C', 'C', 'C', 'G', 'G', 'C', 'C', 'F', 'C', 'C', 'C', 'F', 'C', 'C', 'C', 'G', 'G7', 'C', 'C', 'C', 'G7', 'C', 'C', 'C'],
    },
    {
      title: 'Jingle Bells', voice: 'glock', unit: 0.2, bar: 8, loops: 3, sleigh: true, melody: JINGLE_BELLS,
      chords: ['C', 'C', 'C', 'C', 'F', 'C', 'D7', 'G7', 'C', 'C', 'C', 'C', 'F', 'C', 'G7', 'C'],
    },
    {
      title: 'We Wish You a Merry Christmas', voice: 'celesta', unit: 0.21, bar: 6, loops: 3, melody: WE_WISH,
      chords: ['C', 'C', 'F', 'D7', 'G', 'E7', 'Am', 'F|G7', 'C', 'C', 'G', 'G7', 'G', 'C', 'G', 'F|G7', 'C'],
    },
    {
      title: 'Deck the Halls', voice: 'harp', unit: 0.19, bar: 8, loops: 2, melody: DECK_THE_HALLS,
      chords: ['C', 'C', 'G7|C', 'G7|C', 'C', 'C', 'G7|C', 'G7|C', 'G', 'C|G', 'D7', 'G', 'C', 'C', 'F|C', 'G7|C'],
    },
    {
      title: 'Angels We Have Heard on High (Gloria)', voice: 'chime', unit: 0.22, bar: 8, loops: 2, melody: ANGELS,
      chords: ['C', 'G7|C', 'C', 'G7|C', 'C', 'G7|C', 'C', 'G7|C', 'C', 'F|G7', 'C|Am', 'G', 'C|F', 'C|G', 'C', 'F|G7', 'C|Am', 'G', 'C|F', 'C|G7', 'C'],
    },
  ];

  /** Hợp âm đệm của bài: [{ at (móc đơn từ đầu bài), notes, len }]. */
  function chordTrack(song) {
    if (song.chordEv) return song.chordEv;
    const ev = [];
    song.chords.forEach((name, i) => {
      const parts = String(name).split('|');
      const seg = song.bar / parts.length;
      parts.forEach((p, k) => { if (CHORDS[p]) ev.push({ at: i * song.bar + k * seg, notes: CHORDS[p], len: seg }); });
    });
    return (song.chordEv = ev);
  }
  const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

  const Sound = {
    ctx: null, master: null, bgm: null, sfx: null, reverb: null,
    enabled: true, musicOn: true, buffers: {}, bgmStarted: false,
    musicFiles: [], playlist: [], trackIdx: -1, track: null, noiseBuf: null,

    init() {
      // Tab Test Mode: mặc định TẮT (tránh nghe 2 lần khi OBS cũng phát). OBS / LIVE Studio: BẬT.
      this.enabled = DEBUG ? flag('sound', false) : flag('sound', true);
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const c = (this.ctx = new AC());
      this.master = c.createGain();
      this.master.gain.value = this.enabled ? 1 : 0;
      const comp = c.createDynamicsCompressor();
      this.master.connect(comp).connect(c.destination);
      this.reverb = c.createConvolver();
      this.reverb.buffer = this.makeImpulse(3.2);
      const wet = c.createGain(); wet.gain.value = 0.35;
      this.reverb.connect(wet).connect(this.master);
      this.bgm = c.createGain(); this.bgm.gain.value = this.musicOn ? 0.55 : 0;
      this.sfx = c.createGain(); this.sfx.gain.value = 0.9;
      // duck: vặn nhỏ nhạc nền khi đang phát nhạc chúc mừng pháo hoa
      this.duck = c.createGain();
      this.bgm.connect(this.duck);
      for (const n of [this.duck, this.sfx]) { n.connect(this.master); n.connect(this.reverb); }
      const resume = () => { if (c.state === 'suspended') c.resume().catch(() => {}); };
      addEventListener('pointerdown', resume);
      addEventListener('keydown', resume);
      c.onstatechange = () => { if (DEBUG) refreshDebugButtons(); };
      resume();
      this.loadFiles();
    },

    makeImpulse(sec) {
      const c = this.ctx, len = Math.floor(c.sampleRate * sec);
      const buf = c.createBuffer(2, len, c.sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const d = buf.getChannelData(ch);
        for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6);
      }
      return buf;
    },

    async loadFiles() {
      let names = [];
      try {
        const r = await fetch('audio-manifest.json', { cache: 'no-store' });
        if (r.ok) {
          const man = await r.json();
          names = Array.isArray(man) ? man : man.sfx || [];
          this.musicFiles = Array.isArray(man.music) ? man.music : [];
        }
      } catch { /* không có server -> âm thanh tổng hợp */ }
      for (const name of names) {
        try {
          const r = await fetch(`assets/audio/${name}.mp3`);
          if (!r.ok) continue;
          this.buffers[name] = await this.ctx.decodeAudioData(await r.arrayBuffer());
        } catch { /* dùng âm thanh tổng hợp */ }
      }
      this.startBgm();
    },

    setEnabled(on) {
      this.enabled = on;
      if (!this.ctx) return;
      if (on && this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      this.master.gain.setTargetAtTime(on ? 1 : 0, this.ctx.currentTime, 0.05);
      if (!on && window.speechSynthesis) speechSynthesis.cancel();
    },

    /** Nhạc nền bật/tắt cho mọi màn hình (lệnh từ bảng Test Mode, đồng bộ qua server). */
    setMusic(on) {
      this.musicOn = on;
      if (this.bgm) this.bgm.gain.setTargetAtTime(on ? 0.55 : 0, this.ctx.currentTime, 0.3);
    },

    ready() { return this.ctx && this.ctx.state === 'running' && this.enabled; },

    playBuffer(name, gain = 1, loop = false, dest = this.sfx) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.buffers[name]; src.loop = loop;
      const g = this.ctx.createGain(); g.gain.value = gain;
      src.connect(g).connect(dest);
      src.start();
      return src;
    },

    // ---- Nhạc nền: danh sách phát luân phiên (file trong assets/audio/music/ + các bài tổng hợp) ----
    startBgm() {
      if (this.bgmStarted || !this.ctx) return;
      this.bgmStarted = true;
      const synth = SONGS.map((song) => ({ title: song.title, song }));
      const files = this.musicFiles.map((f) => ({ title: f.title, file: f.file }));
      if (this.buffers.bgm_church) files.unshift({ title: 'Nhạc nền nhà thờ', buffer: 'bgm_church' });
      // Xen kẽ: bài file, bài tổng hợp, bài file...
      const list = [];
      for (let i = 0; i < Math.max(files.length, synth.length); i++) {
        if (files[i]) list.push(files[i]);
        if (synth[i]) list.push(synth[i]);
      }
      this.playlist = list;
      this.trackIdx = DEBUG ? -1 : Math.floor(Math.random() * list.length) - 1;
      this.nextTrack();
      setInterval(() => this.pump(), 200);
    },

    /** Chuyển bài: bài cũ nhỏ dần rồi dừng, bài mới bắt đầu. */
    nextTrack() {
      if (!this.ctx || !this.playlist.length) return;
      const old = this.track;
      if (old) {
        old.dead = true;
        const t = this.ctx.currentTime;
        old.gain.gain.cancelScheduledValues(t);
        old.gain.gain.setValueAtTime(old.gain.gain.value, t);
        old.gain.gain.linearRampToValueAtTime(0.0001, t + 0.8);
        setTimeout(() => { try { if (old.src) old.src.stop(); } catch { /* đã dừng */ } old.gain.disconnect(); }, 1100);
      }
      this.trackIdx = (this.trackIdx + 1) % this.playlist.length;
      const item = this.playlist[this.trackIdx];
      const gain = this.ctx.createGain();
      gain.connect(this.bgm);
      const tr = (this.track = { item, gain, note: 0, units: 0, chordI: 0, loop: 0, t: 0, done: false, endAt: 0, dead: false, src: null });
      this.reportTrack();
      if (DEBUG) refreshDebugButtons();
      if (item.song) return;
      this.trackBuffer(item).then((buf) => {
        if (tr.dead) return;
        if (!buf) { this.nextTrack(); return; }          // file hỏng: sang bài khác
        const src = this.ctx.createBufferSource();
        src.buffer = buf;
        src.connect(gain);
        src.onended = () => { if (!tr.dead && this.track === tr) this.nextTrack(); };
        src.start();
        tr.src = src;
      });
    },

    /** Màn hình LIVE báo tên bài cho bảng Test Mode. */
    reportTrack() {
      if (!DEBUG && this.track) send({ action: 'nowPlaying', title: this.track.item.title });
    },

    async trackBuffer(item) {
      if (item.buffer) return this.buffers[item.buffer] || null;
      try {
        const r = await fetch(item.file);
        if (!r.ok) return null;
        return await this.ctx.decodeAudioData(await r.arrayBuffer());
      } catch { return null; }
    },

    /** Lên lịch nốt nhạc của bài tổng hợp (trước ~0,9 giây). Tạm dừng khi tắt nhạc / tắt âm thanh. */
    pump() {
      const c = this.ctx, tr = this.track;
      if (!c || !tr || !tr.item.song) return;
      if (c.state !== 'running' || !this.musicOn || !this.enabled) { tr.t = 0; return; }
      if (tr.done) { if (c.currentTime >= tr.endAt) this.nextTrack(); return; }
      const song = tr.item.song, chords = chordTrack(song);
      if (tr.t < c.currentTime) tr.t = c.currentTime + 0.15;
      while (tr.t < c.currentTime + 0.9) {
        const [m, u] = song.melody[tr.note];
        const dur = u * song.unit;
        while (tr.chordI < chords.length && chords[tr.chordI].at < tr.units + u) {
          const ch = chords[tr.chordI++];
          this.pad(ch.notes, tr.t + (ch.at - tr.units) * song.unit, ch.len * song.unit, tr.gain);
        }
        if (song.sleigh) {
          for (let q = Math.ceil(tr.units / 2) * 2; q < tr.units + u; q += 2) {
            this.sleigh(tr.t + (q - tr.units) * song.unit, tr.gain, q % song.bar === 0);
          }
        }
        if (m) this.voice(song.voice, m, tr.t, dur, tr.gain);
        tr.t += dur; tr.units += u; tr.note++;
        if (tr.note >= song.melody.length) {
          tr.note = 0; tr.units = 0; tr.chordI = 0; tr.loop++;
          if (tr.loop >= (song.loops || 2)) { tr.done = true; tr.endAt = tr.t + 2.5; break; }
        }
      }
    },

    voice(kind, m, t, dur, dest) {
      switch (kind) {
        case 'glock': return this.tone(m, t, dest, { partials: [[1, 1], [2.76, 0.2], [5.4, 0.05]], peak: 0.13, decay: 1.2 });
        case 'celesta': return this.tone(m, t, dest, { partials: [[1, 1], [2, 0.3], [4, 0.08]], peak: 0.14, decay: Math.min(2.2, dur + 1.2) });
        case 'chime': return this.tone(m, t, dest, { partials: [[1, 1], [2, 0.38], [3, 0.1], [4.2, 0.04]], peak: 0.12, decay: Math.min(2.6, dur + 1.5), attack: 0.012 });
        case 'harp': return this.harp(m, t, dest);
        default: return this.musicBox(m, t, dur, dest);
      }
    },

    tone(m, t, dest, { partials, peak, decay, attack = 0.006 }) {
      const c = this.ctx, f = mtof(m), g = c.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(peak, t + attack);
      g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
      g.connect(dest);
      for (const [mul, amp] of partials) {
        const o = c.createOscillator(), og = c.createGain();
        o.type = 'sine'; o.frequency.value = f * mul; og.gain.value = amp;
        o.connect(og).connect(g); o.start(t); o.stop(t + decay + 0.05);
      }
    },

    harp(m, t, dest) {
      const c = this.ctx, f = mtof(m);
      const lp = c.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(4200, t);
      lp.frequency.exponentialRampToValueAtTime(800, t + 0.9);
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.15, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 1.8);
      lp.connect(g).connect(dest);
      for (const [type, mul, amp] of [['triangle', 1, 0.9], ['sine', 2, 0.25], ['sawtooth', 1, 0.05]]) {
        const o = c.createOscillator(), og = c.createGain();
        o.type = type; o.frequency.value = f * mul; og.gain.value = amp;
        o.connect(og).connect(lp); o.start(t); o.stop(t + 1.85);
      }
    },

    /** Chuông xe tuần lộc (Jingle Bells): tiếng xào xạc rất nhẹ mỗi phách. */
    sleigh(t, dest, accent) {
      const c = this.ctx;
      if (!this.noiseBuf) {
        const len = Math.floor(c.sampleRate * 0.25);
        const b = c.createBuffer(1, len, c.sampleRate), d = b.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
        this.noiseBuf = b;
      }
      const src = c.createBufferSource();
      src.buffer = this.noiseBuf;
      const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 6500;
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(accent ? 0.05 : 0.03, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.17);
      src.connect(hp).connect(g).connect(dest);
      src.start(t); src.stop(t + 0.22);
    },

    musicBox(m, t, dur, dest = this.bgm) {
      const c = this.ctx, f = mtof(m);
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.16, t + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, t + Math.min(2.4, dur + 1.2));
      g.connect(dest);
      for (const [mul, amp] of [[1, 1], [2.003, 0.28], [3.01, 0.07]]) {
        const o = c.createOscillator(), og = c.createGain();
        o.type = 'sine'; o.frequency.value = f * mul; og.gain.value = amp;
        o.connect(og).connect(g); o.start(t); o.stop(t + 2.6);
      }
    },

    pad(notes, t, dur, dest = this.bgm) {
      const c = this.ctx;
      const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900;
      const g = c.createGain();
      const rise = Math.min(0.7, dur * 0.35);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.05, t + rise);
      g.gain.setValueAtTime(0.05, t + Math.max(rise, dur - 0.4));
      g.gain.linearRampToValueAtTime(0.0001, t + dur + 0.6);
      lp.connect(g).connect(dest);
      for (const m of notes) {
        for (const det of [-5, 5]) {
          const o = c.createOscillator();
          o.type = 'triangle'; o.frequency.value = mtof(m); o.detune.value = det;
          o.connect(lp); o.start(t); o.stop(t + dur + 0.8);
        }
      }
    },

    bellStrike(i = 0) {
      if (!this.ready()) return;
      if (this.buffers.bell_chime) { if (i % 3 === 0) this.playBuffer('bell_chime', 0.9); return; }
      const c = this.ctx, t = c.currentTime + 0.01;
      const base = [220, 165, 196][i % 3];
      // Tiếng chuông ngân êm: tiếng ù trầm nhẹ hơn, bắt nhịp mềm (không "đập" mạnh)
      const partials = [[0.5, 0.18, 4.5], [1, 0.5, 3.6], [1.19, 0.24, 2.6], [1.5, 0.18, 2.2], [2, 0.26, 2], [2.52, 0.1, 1.4], [3.01, 0.07, 1.1], [4.07, 0.04, 0.8]];
      for (const [r, amp, dec] of partials) {
        const o = c.createOscillator(), g = c.createGain();
        o.type = 'sine'; o.frequency.value = base * r;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(amp * 0.4, t + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t + dec);
        o.connect(g).connect(this.sfx); o.start(t); o.stop(t + dec + 0.05);
      }
    },

    choir(dur = 8) {
      if (!this.ready()) return;
      if (this.buffers.miracle_choir) { this.playBuffer('miracle_choir', 0.9); return; }
      const c = this.ctx, t = c.currentTime + 0.02;
      const out = c.createGain();
      out.gain.setValueAtTime(0.0001, t);
      out.gain.linearRampToValueAtTime(0.32, t + 1.4);
      out.gain.setValueAtTime(0.32, t + Math.max(1.5, dur - 2));
      out.gain.linearRampToValueAtTime(0.0001, t + dur + 0.4);
      out.connect(this.sfx);
      const formants = [[650, 5, 1], [1080, 7, 0.55], [2650, 9, 0.18]].map(([f, q, gain]) => {
        const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = q;
        const g = c.createGain(); g.gain.value = gain;
        bp.connect(g).connect(out);
        return bp;
      });
      const lfo = c.createOscillator(), lfoG = c.createGain();
      lfo.frequency.value = 5.2; lfoG.gain.value = 6;
      lfo.connect(lfoG); lfo.start(t); lfo.stop(t + dur + 0.6);
      for (const m of [48, 60, 64, 67, 72, 76]) {
        for (const det of [-8, 0, 8]) {
          const o = c.createOscillator();
          o.type = 'sawtooth'; o.frequency.value = mtof(m); o.detune.value = det;
          lfoG.connect(o.detune);
          const vg = c.createGain(); vg.gain.value = m < 55 ? 0.05 : 0.035;
          o.connect(vg);
          formants.forEach((f) => vg.connect(f));
          o.start(t); o.stop(t + dur + 0.6);
        }
      }
      const pent = [84, 86, 88, 91, 93, 96];
      for (let k = 0; k < Math.floor(dur * 2.2); k++) this.ping(mtof(pick(pent)), t + 0.6 + k * 0.45 + Math.random() * 0.2, 0.05);
    },

    ping(freq, t, amp = 0.08, dec = 1.2) {
      const c = this.ctx, o = c.createOscillator(), g = c.createGain();
      o.type = 'sine'; o.frequency.value = freq;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(amp, t + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dec);
      o.connect(g).connect(this.sfx); o.start(t); o.stop(t + dec + 0.05);
    },

    chime() {
      if (!this.ready()) return;
      const t = this.ctx.currentTime + 0.01;
      this.ping(mtof(88), t, 0.09); this.ping(mtof(95), t + 0.09, 0.07);
    },

    match() {
      if (!this.ready()) return;
      const t = this.ctx.currentTime + 0.01;
      [84, 88, 91, 96, 100].forEach((m, i) => this.ping(mtof(m), t + i * 0.1, 0.08));
    },

    // --- Pháo hoa: tiếng xì bay lên, tiếng nổ trầm êm (không chói), tiếng lách tách ---
    fwNoise() {
      if (!this.fwNoiseBuf) {
        const c = this.ctx, len = Math.floor(c.sampleRate * 2);
        const b = c.createBuffer(1, len, c.sampleRate), d = b.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
        this.fwNoiseBuf = b;
      }
      return this.fwNoiseBuf;
    },

    panner(x) {
      const c = this.ctx;
      if (!c.createStereoPanner) return c.createGain();
      const p = c.createStereoPanner();
      p.pan.value = clamp((x / W) * 2 - 1, -1, 1) * 0.6;
      return p;
    },

    fwLaunch(T, x) {
      if (!this.ready()) return;
      const c = this.ctx, t = c.currentTime + 0.01;
      const src = c.createBufferSource(); src.buffer = this.fwNoise();
      const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 1.4;
      bp.frequency.setValueAtTime(420, t); bp.frequency.exponentialRampToValueAtTime(2600, t + T);
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.045, t + 0.15);
      g.gain.setValueAtTime(0.045, t + T * 0.55);
      g.gain.exponentialRampToValueAtTime(0.0001, t + T);
      src.connect(bp).connect(g).connect(this.panner(x)).connect(this.sfx);
      src.start(t, Math.random() * 0.5); src.stop(t + T + 0.05);
    },

    fwBoom(size, x) {
      if (!this.ready()) return;
      const c = this.ctx, t = c.currentTime + 0.01, s = clamp(size, 0.5, 1.5);
      const out = this.panner(x); out.connect(this.sfx);
      const src = c.createBufferSource(); src.buffer = this.fwNoise();
      const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 0.8;
      lp.frequency.setValueAtTime(1600, t); lp.frequency.exponentialRampToValueAtTime(140, t + 0.8);
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.22 * s, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 1.5);
      src.connect(lp).connect(g).connect(out);
      src.start(t, Math.random() * 0.4); src.stop(t + 1.55);
      const o = c.createOscillator(), og = c.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(82, t); o.frequency.exponentialRampToValueAtTime(36, t + 0.5);
      og.gain.setValueAtTime(0.0001, t);
      og.gain.linearRampToValueAtTime(0.2 * s, t + 0.006);
      og.gain.exponentialRampToValueAtTime(0.0001, t + 0.6);
      o.connect(og).connect(out); o.start(t); o.stop(t + 0.65);
    },

    // --- Nhạc chúc mừng khi bắn pháo hoa -------------------------------------------------
    // Kèn hiệu "ta-ta-ta-taaa" → giai điệu "Joy to the World" (lặp nếu màn dài) → chuỗi chuông
    // lấp lánh + chuông tuần lộc → đúng lúc số mốc hiện lên: hợp âm "ta-daa" + chũm chọe + chuỗi chuông vút lên.
    fwMusicUntil: 0,

    /** delay: giây tới lúc màn pháo hoa bắt đầu; numberIn: giây tới lúc số mốc nổ trên trời. */
    fwMusic(delay, numberIn) {
      if (!this.ready()) return;
      const c = this.ctx, now = c.currentTime;
      const dest = c.createGain();                               // kênh riêng của nhạc chúc mừng
      dest.gain.value = 0.75;
      dest.connect(this.sfx);
      const t0 = now + Math.max(0.03, delay), tN = Math.max(t0 + 1.6, now + numberIn);
      const q = 0.42;                                            // 1 phách
      const CH = { C: [48, 60, 64, 67], F: [41, 60, 65, 69], G: [43, 59, 62, 67] };
      if (this.fwMusicUntil <= now) {
        // 1) Kèn hiệu
        for (let i = 0; i < 3; i++) { this.brass(67, t0 + i * 0.14, 0.1, dest, 0.08); this.brass(64, t0 + i * 0.14, 0.1, dest, 0.05); }
        for (const [m, a] of [[72, 0.085], [67, 0.055], [64, 0.05], [48, 0.06]]) this.brass(m, t0 + 0.42, 1.05, dest, a);
        this.cymbal(t0 + 0.42, { swell: 0.4, amp: 0.045, decay: 1.6, dest });
        this.timp(48, t0 + 0.42, 0.22, dest);
        // 2) "Joy to the World" (Antioch, 1839 — giai điệu không còn bản quyền), giọng Đô trưởng
        const THEME = [
          [72, 0, 1], [71, 1, 0.75], [69, 1.75, 0.25], [67, 2, 1.5], [65, 3.5, 0.5], [64, 4, 1], [62, 5, 1], [60, 6, 1.5],
          [67, 7.5, 0.5], [69, 8, 1.5], [69, 9.5, 0.5], [71, 10, 1.5], [71, 11.5, 0.5], [72, 12, 3],
        ];
        const HARM = [['C', 0, 5], ['G', 5, 1], ['C', 6, 2], ['F', 8, 2], ['G', 10, 2], ['C', 12, 3]];
        let t = t0 + 1.65;
        const play = (upTo, lift) => {
          for (const [m, at, len] of THEME) {
            if (at >= upTo) break;
            const ts = t + at * q, d = Math.min(len, upTo - at) * q;
            this.brass(m + lift, ts, d * 0.92, dest, 0.08);
            this.voice('glock', m + 12 + lift, ts, d, dest);
          }
          for (const [ch, at, len] of HARM) {
            if (at >= upTo) break;
            const notes = CH[ch].map((m) => m + lift);
            const d = Math.min(len, upTo - at) * q;
            this.pad(notes.slice(1), t + at * q, d, dest);
            this.brass(notes[0], t + at * q, d * 0.9, dest, 0.045);
          }
          t += upTo * q;
        };
        if (tN - t >= 15 * q + 0.3) {
          play(15, 0);
          if (tN - t >= 15 * q + 0.5) play(15, 0);             // màn dài: hát thêm một lượt
        } else if (tN - t >= 7.5 * q + 0.3) play(7.5, 0);       // màn ngắn: nửa câu đầu
        // 3) Chuỗi chuông lấp lánh + chuông tuần lộc tới màn kết
        const ARP = [[72, 76, 79, 84], [72, 77, 81, 84], [71, 74, 79, 83], [72, 76, 79, 84]];
        const e = q / 2;
        for (let bar = 0; t + 4 * e <= tN - 0.1; bar++, t += 4 * e) {
          const notes = ARP[bar % 4];
          notes.forEach((m, k) => this.voice('celesta', m, t + k * e, e, dest));
          this.pad(CH['CFGC'[bar % 4]].slice(1), t, 4 * e, dest);
          for (let k = 0; k < 4; k++) this.sleigh(t + k * e, dest, k === 0);
        }
      }
      // 4) Màn kết: "ta-daa"
      this.fwFinale(tN, dest);
      this.fwMusicUntil = Math.max(this.fwMusicUntil, tN + 2.8);
      this.duckBgm(t0, this.fwMusicUntil);
    },

    fwFinale(t, dest = this.sfx) {
      for (const [m, a] of [[72, 0.08], [67, 0.05], [64, 0.05], [48, 0.06]]) this.brass(m, t, 0.14, dest, a);
      for (const [m, a] of [[84, 0.07], [79, 0.05], [76, 0.05], [72, 0.05], [48, 0.065], [36, 0.05]]) this.brass(m, t + 0.2, 1.9, dest, a);
      this.cymbal(t + 0.2, { amp: 0.06, decay: 2.4, dest });
      this.timp(48, t, 0.2, dest); this.timp(43, t + 0.2, 0.24, dest);
      [72, 74, 76, 79, 81, 84, 86, 88, 91, 96].forEach((m, i) => this.voice('glock', m, t + 0.22 + i * 0.055, 0.3, dest));
    },

    duckBgm(from, until) {
      if (!this.duck) return;
      const g = this.duck.gain, now = this.ctx.currentTime;
      g.cancelScheduledValues(now);
      g.setValueAtTime(g.value, now);
      g.setTargetAtTime(0.22, Math.max(now, from - 0.2), 0.25);
      g.setTargetAtTime(1, until, 0.9);
    },

    /** Kèn đồng tổng hợp: 2 dây răng cưa lệch nhẹ + bộ lọc mở nhanh khi thổi, rung nhẹ ở nốt dài. */
    brass(m, t, dur, dest, amp = 0.08) {
      const c = this.ctx, f = mtof(m), end = t + dur;
      const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 1.1;
      lp.frequency.setValueAtTime(f * 1.4, t);
      lp.frequency.linearRampToValueAtTime(Math.min(f * 7, 5200), t + 0.05);
      lp.frequency.exponentialRampToValueAtTime(Math.min(f * 3.6, 3200), t + 0.3);
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(amp, t + 0.03);
      g.gain.setTargetAtTime(amp * 0.72, t + 0.03, 0.12);
      g.gain.setTargetAtTime(0.0001, end, 0.06);
      lp.connect(g).connect(dest);
      let lfo = null;
      if (dur > 0.5) {
        lfo = c.createOscillator(); lfo.frequency.value = 5.4;
        const lg = c.createGain();
        lg.gain.setValueAtTime(0, t); lg.gain.linearRampToValueAtTime(7, t + 0.45);
        lfo.connect(lg);
        lfo.lg = lg;
        lfo.start(t); lfo.stop(end + 0.5);
      }
      for (const det of [-6, 6]) {
        const o = c.createOscillator();
        o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = det;
        if (lfo) lfo.lg.connect(o.detune);
        o.connect(lp); o.start(t); o.stop(end + 0.5);
      }
    },

    timp(m, t, amp = 0.2, dest = this.sfx) {
      const c = this.ctx, o = c.createOscillator(), g = c.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(mtof(m) * 1.08, t); o.frequency.exponentialRampToValueAtTime(mtof(m), t + 0.09);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(amp, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 1.5);
      o.connect(g).connect(dest); o.start(t); o.stop(t + 1.55);
    },

    cymbal(t, { swell = 0, amp = 0.05, decay = 1.8, dest = this.sfx } = {}) {
      const c = this.ctx, t0 = Math.max(c.currentTime + 0.005, t - swell);
      const src = c.createBufferSource(); src.buffer = this.fwNoise(); src.loop = true;
      const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 5200;
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      if (swell) g.gain.exponentialRampToValueAtTime(amp, t);
      else g.gain.linearRampToValueAtTime(amp, t + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
      src.connect(hp).connect(g).connect(dest);
      src.start(t0, Math.random() * 1.5); src.stop(t + decay + 0.05);
    },

    fwCrackle(x, dur = 0.8) {
      if (!this.ready()) return;
      const c = this.ctx, t0 = c.currentTime + 0.25;
      const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 2400;
      hp.connect(this.panner(x)).connect(this.sfx);
      for (let i = 0, n = Math.round(dur * 30); i < n; i++) {
        const t = t0 + Math.random() * dur;
        const src = c.createBufferSource(); src.buffer = this.fwNoise();
        const g = c.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.035 + Math.random() * 0.03, t + 0.002);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.02 + Math.random() * 0.02);
        src.connect(g).connect(hp);
        src.start(t, Math.random() * 1.8); src.stop(t + 0.05);
      }
    },
  };

  // --- Giọng đọc (Web Speech API) ----------------------------------------------
  let viVoice = null;
  function pickVoice() {
    if (!window.speechSynthesis) return;
    const lang = (CFG.tts.lang || 'vi-VN').toLowerCase();
    const voices = speechSynthesis.getVoices();
    viVoice = voices.find((v) => v.lang.toLowerCase() === lang) ||
      voices.find((v) => v.lang.toLowerCase().startsWith(lang.slice(0, 2))) || null;
  }
  if (window.speechSynthesis) { pickVoice(); speechSynthesis.onvoiceschanged = pickVoice; }

  function speak(text) {
    if (!CFG.tts.enabled || !Sound.enabled) return;
    const hasVoices = window.speechSynthesis && speechSynthesis.getVoices().length > 0;
    if (hasVoices && (viVoice || !CFG.tts.serverFallback)) {
      const u = new SpeechSynthesisUtterance(text);
      u.lang = CFG.tts.lang || 'vi-VN';
      if (viVoice) u.voice = viVoice;
      u.rate = CFG.tts.rate || 1; u.pitch = CFG.tts.pitch || 1;
      u.volume = 1;
      speechSynthesis.speak(u);
    } else if (CFG.tts.serverFallback) {
      const au = new Audio('tts?text=' + encodeURIComponent(text.slice(0, 190)));
      au.play().catch(() => {});
    }
  }

  // ---------------------------------------------------------------------------
  //  Kết nối WebSocket tới server ({now, msgs:[...]})
  // ---------------------------------------------------------------------------
  let ws = null, wsOk = false, wsRetry = 800;

  function connectWS() {
    if (location.protocol === 'file:') {
      if (DEBUG) setDot('stWs', 'err', 'hãy mở qua http://localhost:3000');
      return;
    }
    ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
    ws.onopen = () => { wsOk = true; wsRetry = 800; if (DEBUG) setDot('stWs', 'ok', 'đã kết nối'); Sound.reportTrack(); reportScreen(true); };
    ws.onmessage = (e) => {
      let data;
      try { data = JSON.parse(e.data); } catch { return; }
      if (Number.isFinite(data.now)) clockOffset = data.now - Date.now();
      for (const m of data.msgs || []) {
        try { handle(m); } catch (err) { console.error(err); }
      }
    };
    ws.onclose = () => {
      wsOk = false;
      if (DEBUG) setDot('stWs', 'err', 'mất kết nối, đang thử lại…');
      setTimeout(connectWS, wsRetry);
      wsRetry = Math.min(4000, wsRetry * 1.6);
    };
    ws.onerror = () => { try { ws.close(); } catch { /* đã đóng */ } };
  }
  function send(obj) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(obj)); }

  // ---------------------------------------------------------------------------
  //  Bảng điều khiển Test Mode (?debug=true)
  // ---------------------------------------------------------------------------
  const byId = (id) => document.getElementById(id);

  function setDot(id, cls, text) {
    const d = byId(id);
    if (!d) return;
    d.className = 'dot ' + (cls || '');
    const t = byId(id + 'Text');
    if (t) t.textContent = text || '';
  }

  function showStatus(m) {
    const tf = m.tikfinity;
    if (!tf) setDot('stTf', '', 'tắt trong config');
    else if (tf.connected) setDot('stTf', 'ok', `đã nối · ${tf.packets} gói`);
    else setDot('stTf', 'err', tf.lastError || 'chưa nối (cổng 21213)');
    const tt = m.tiktok || {};
    const map = {
      idle: ['', 'chưa kết nối'],
      connecting: ['warn', `đang nối @${tt.username}…`],
      connected: ['ok', `@${tt.username} · ${tt.events} sự kiện`],
      retrying: ['warn', `thử lại: ${tt.lastError || ''}`],
      error: ['err', tt.lastError || 'lỗi'],
      ended: ['warn', 'LIVE đã kết thúc'],
    };
    const [cls, text] = map[tt.state] || ['', tt.state || ''];
    setDot('stTt', cls, text);
    byId('stTtText').title = tt.lastError || '';
  }

  function refreshDebugButtons() {
    const snd = byId('btnSound'), mus = byId('btnMusic');
    if (!snd) return;
    const running = Sound.ctx && Sound.ctx.state === 'running';
    snd.textContent = !Sound.enabled ? '🔇 Âm thanh tab này: TẮT'
      : running ? '🔊 Âm thanh tab này: BẬT' : '🔈 Bấm để bật âm thanh';
    snd.classList.toggle('on', Sound.enabled);
    mus.textContent = settings.music ? '🎵 Nhạc nền: BẬT' : '🎵 Nhạc nền: TẮT';
    mus.classList.toggle('on', !!settings.music);
    const np = byId('nowPlaying');
    if (np) {
      const own = Sound.track ? Sound.track.item.title : '';
      np.textContent = settings.nowPlaying ? `🎶 Màn hình LIVE đang phát: ${settings.nowPlaying}`
        : own ? `🎶 Bài hiện tại: ${own}` : '🎶 Đang chuẩn bị nhạc…';
    }
  }

  // --- Tự động: câu chúc, rung chuông, 3 người tặng định kỳ (chạy trên server) ---------------
  let autoState = null;

  function autoPatch(patch) { send({ action: 'auto', patch }); }

  function gifterRow(i) {
    const row = document.createElement('div');
    row.className = 'gifter';
    row.innerHTML = `
      <div class="gh"><label class="check"><input type="checkbox" class="gOn"> 🎁 Người tặng ${i + 1}</label><small class="gNext"></small></div>
      <select class="gWho" title="Ai sẽ tặng"></select>
      <div class="gnums"><input type="number" class="gCoins" min="1" max="100000" step="1"> xu, mỗi
        <input type="number" class="gSec" min="3" max="3600" step="1"> giây</div>`;
    const who = row.querySelector('.gWho');
    const fillWho = () => {
      const g = autoState && autoState.gifters[i];
      const opts = [['random', '🎲 Người ngẫu nhiên trong sân'], ['mock', '🧪 Khách mô phỏng (cố định)']];
      const people = [...avatars.values()].filter((a) => !a.npc && !a.leaving).sort((a, b) => a.name.localeCompare(b.name, 'vi'));
      const seen = new Set();
      let html = opts.map(([v, t]) => `<option value="${v}">${t}</option>`).join('');
      let group = '';
      if (g && g.mode === 'user' && g.user) { group += `<option value="user:${escAttr(g.user.id)}">👤 ${escHtml(g.user.nickname)}</option>`; seen.add(g.user.id); }
      for (const a of people) {
        if (seen.has(a.id)) continue;
        seen.add(a.id);
        const real = !String(a.id).startsWith('mock_');
        group += `<option value="user:${escAttr(a.id)}">${real ? '📱' : '🧪'} ${escHtml(a.name)}</option>`;
      }
      if (group) html += `<optgroup label="Đang trong sân (📱 người xem TikTok, 🧪 mô phỏng)">${group}</optgroup>`;
      who.innerHTML = html;
      who.value = !g ? 'random' : g.mode === 'user' && g.user ? 'user:' + g.user.id : g.mode;
    };
    row.fillWho = fillWho;
    who.addEventListener('mousedown', fillWho);
    who.addEventListener('focus', fillWho);
    who.addEventListener('change', () => {
      const v = who.value;
      const gifters = [];
      gifters[i] = v.startsWith('user:') ? { mode: 'user', id: v.slice(5) } : { mode: v };
      autoPatch({ gifters });
    });
    const num = (cls, key) => row.querySelector(cls).addEventListener('change', (e) => {
      const gifters = [];
      gifters[i] = { [key]: Number(e.target.value) };
      autoPatch({ gifters });
    });
    num('.gCoins', 'coins');
    num('.gSec', 'everySec');
    row.querySelector('.gOn').addEventListener('change', (e) => {
      const gifters = [];
      gifters[i] = { on: e.target.checked };
      autoPatch({ gifters });
    });
    return row;
  }

  const escHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const escAttr = escHtml;

  function setIfIdle(el, value) {
    if (el && document.activeElement !== el) el.value = value;
  }

  function applyAuto(st) {
    if (!st || !DEBUG) return;
    autoState = st;
    byId('autoWishOn').checked = !!st.wishes.on;
    setIfIdle(byId('autoWishSec'), st.wishes.everySec);
    setIfIdle(byId('autoWishList'), (st.wishes.list || []).join('\n'));
    byId('autoBellOn').checked = !!st.bell.on;
    setIfIdle(byId('autoBellSec'), st.bell.everySec);
    document.querySelectorAll('#gifters .gifter').forEach((row, i) => {
      const g = st.gifters[i];
      if (!g) return;
      row.querySelector('.gOn').checked = !!g.on;
      setIfIdle(row.querySelector('.gCoins'), g.coins);
      setIfIdle(row.querySelector('.gSec'), g.everySec);
      if (document.activeElement !== row.querySelector('.gWho')) row.fillWho();
      row.classList.toggle('on', !!g.on);
    });
    updateAutoCountdown();
  }

  function updateAutoCountdown() {
    if (!autoState) return;
    const left = (at) => (at ? `· lần tới ${Math.max(0, Math.ceil((at - serverNow()) / 1000))}s` : '');
    byId('autoWishNext').textContent = autoState.wishes.on ? left(autoState.wishes.nextAt) : '';
    byId('autoBellNext').textContent = autoState.bell.on ? left(autoState.bell.nextAt) : '';
    document.querySelectorAll('#gifters .gifter').forEach((row, i) => {
      const g = autoState.gifters[i];
      row.querySelector('.gNext').textContent = g && g.on ? left(g.nextAt) : '';
    });
  }

  function initAutoPanel() {
    const box = byId('gifters');
    for (let i = 0; i < 3; i++) box.appendChild(gifterRow(i));
    byId('autoWishOn').onchange = (e) => autoPatch({ wishes: { on: e.target.checked } });
    byId('autoWishSec').onchange = (e) => autoPatch({ wishes: { everySec: Number(e.target.value) } });
    byId('autoBellOn').onchange = (e) => autoPatch({ bell: { on: e.target.checked } });
    byId('autoBellSec').onchange = (e) => autoPatch({ bell: { everySec: Number(e.target.value) } });
    byId('autoWishSave').onclick = () => {
      const list = byId('autoWishList').value.split('\n').map((l) => l.trim()).filter(Boolean);
      autoPatch({ wishes: { list } });
      byId('autoWishSave').textContent = list.length ? `✔ Đã lưu ${list.length} câu` : '✔ Dùng câu chúc có sẵn';
      setTimeout(() => { byId('autoWishSave').textContent = '💾 Lưu danh sách'; }, 1800);
    };
    setInterval(updateAutoCountdown, 500);
  }

  // --- Pháo hoa theo số nến -----------------------------------------------------------
  function applyFwPanel(st) {
    if (!DEBUG || !st) return;
    byId('fwOn').checked = !!st.on;
    byId('fwMusic').checked = st.music !== false;
    setIfIdle(byId('fwStart'), st.start);
    setIfIdle(byId('fwStep'), st.step);
    if (!byId('fwTestLevel').value) byId('fwTestLevel').value = st.level;
    byId('fwStatus').textContent = st.on
      ? `🎆 Mốc ${st.level}: ${st.count}/${st.need} nến · đã nhận ${st.total} nến`
      : `🎆 Đang tắt · dừng ở mốc ${st.level} (${st.count}/${st.need} nến)`;
  }

  function initFwPanel() {
    const patch = (p) => send({ action: 'fw', patch: p });
    byId('fwOn').onchange = (e) => patch({ on: e.target.checked });
    byId('fwMusic').onchange = (e) => patch({ music: e.target.checked });
    byId('fwStart').onchange = (e) => patch({ start: Number(e.target.value) });
    byId('fwStep').onchange = (e) => patch({ step: Number(e.target.value) });
    byId('fwTest').onclick = () => send({ action: 'fwTest', level: Number(byId('fwTestLevel').value) || 1 });
    byId('fwReset').onclick = () => {
      if (confirm('Đưa pháo hoa về mốc 1 (xóa số nến đã tích)?')) send({ action: 'fwReset' });
    };
  }

  // ---- Khung hình LIVE: danh sách màn hình đang kết nối + căn khung
  const SCREEN_NAMES = { studio: 'TikTok LIVE Studio', obs: 'OBS', browser: 'Trình duyệt' };
  function renderScreens(list) {
    const box = byId('screenList');
    if (!box) return;
    if (!list || !list.length) {
      box.innerHTML = '<p class="hint">Chưa có màn hình LIVE nào kết nối. Mở LIVE Studio/OBS (hoặc bấm "Mở màn hình LIVE" ở mục Khác) để xem kích thước.</p>';
      return;
    }
    box.innerHTML = '';
    for (const sc of list) {
      const el = document.createElement('div');
      el.className = 'screen-item ' + (sc.notes?.length ? 'warn' : 'ok');
      const head = document.createElement('div');
      head.className = 'screen-head';
      head.textContent = `${sc.kind === 'studio' ? '📱' : '🖥️'} ${SCREEN_NAMES[sc.kind] || sc.kind}: trang ${sc.w}×${sc.h} · DPR ${sc.dpr} · game ${Math.round(sc.s * 100)}%`;
      el.appendChild(head);
      const notes = sc.notes?.length ? sc.notes : ['Chuẩn 1080×1920 ✓'];
      for (const n of notes) {
        const p = document.createElement('div');
        p.className = 'screen-note';
        p.textContent = (sc.notes?.length ? '⚠ ' : '') + n;
        el.appendChild(p);
      }
      box.appendChild(el);
    }
  }

  function applyFramePanel() {
    if (!DEBUG || !frameAll) return;
    const k = byId('frameKind').value || 'studio';
    const f = frameAll[k];
    if (!f) return;
    if (document.activeElement !== byId('frameFit')) byId('frameFit').value = f.fit;
    setIfIdle(byId('frameZoom'), f.zoom);
    setIfIdle(byId('frameZoomN'), f.zoom);
    setIfIdle(byId('frameX'), f.x);
    setIfIdle(byId('frameY'), f.y);
    byId('frameGuide').checked = !!frameAll.guide;
  }

  function initFramePanel() {
    const kind = () => byId('frameKind').value || 'studio';
    const patch = (p) => send({ action: 'frame', patch: { [kind()]: p } });
    let zt = 0, zLast = 0;
    const zoom = (v, now) => {
      v = Math.max(25, Math.min(300, Math.round(Number(v) || 100)));
      byId('frameZoom').value = v;
      byId('frameZoomN').value = v;
      clearTimeout(zt);
      const t = performance.now();
      if (now || t - zLast > 80) { zLast = t; patch({ zoom: v }); } else zt = setTimeout(() => zoom(v, true), 90);
    };
    byId('frameKind').onchange = applyFramePanel;
    byId('frameFit').onchange = (e) => patch({ fit: e.target.value });
    byId('frameZoom').oninput = (e) => zoom(e.target.value);
    byId('frameZoom').onchange = (e) => zoom(e.target.value, true);
    byId('frameZoomN').onchange = (e) => zoom(e.target.value, true);
    byId('frameX').onchange = (e) => patch({ x: Number(e.target.value) || 0 });
    byId('frameY').onchange = (e) => patch({ y: Number(e.target.value) || 0 });
    byId('frameGuide').onchange = (e) => send({ action: 'frame', patch: { guide: e.target.checked } });
    byId('frameReset').onclick = () => patch({ reset: true });
  }

  // Phím tắt: trùng với chữ trên nút
  const KEYS = {
    c: 'comment', u: 'wish', x: 'confess', l: 'like', f: 'follow', 0: 'crowd',
    1: 'goldCandle', 2: 'matchmaking', 3: 'bell', 4: 'miracle', 5: 'combo', 9: 'progress',
  };

  function sim(kind) {
    const input = byId('dbgText');
    const text = ['comment', 'wish', 'confess'].includes(kind) ? (input.value || '').trim() : '';
    send({ action: 'simulate', kind, text });
  }

  function initDebug() {
    if (!DEBUG) return;
    document.body.classList.add('debug');
    const panel = byId('debug');
    panel.hidden = false;
    byId('dbgCollapse').onclick = () => {
      panel.classList.toggle('collapsed');
      byId('dbgCollapse').textContent = panel.classList.contains('collapsed') ? '+' : '–';
    };
    panel.querySelectorAll('[data-sim]').forEach((b) => { b.onclick = () => sim(b.dataset.sim); });

    const user = byId('ttUser');
    try { user.value = localStorage.getItem('church.tiktokUser') || ''; } catch { /* bỏ qua */ }
    byId('ttConnect').onclick = () => {
      const u = user.value.trim().replace(/^@/, '');
      if (!u) { user.focus(); return; }
      try { localStorage.setItem('church.tiktokUser', u); } catch { /* bỏ qua */ }
      send({ action: 'tiktokConnect', username: u });
    };
    user.onkeydown = (e) => { if (e.key === 'Enter') byId('ttConnect').click(); };
    byId('ttDisconnect').onclick = () => send({ action: 'tiktokDisconnect' });
    byId('tfReconnect').onclick = () => send({ action: 'tikfinityReconnect' });

    byId('btnSound').onclick = () => {
      const running = Sound.ctx && Sound.ctx.state === 'running';
      if (Sound.enabled && !running && Sound.ctx) Sound.ctx.resume().catch(() => {});
      else {
        Sound.setEnabled(!Sound.enabled);
        if (Sound.enabled) Sound.chime();
      }
      setTimeout(refreshDebugButtons, 60);
    };
    byId('btnMusic').onclick = () => send({ action: 'music', on: !settings.music });
    byId('btnNext').onclick = () => send({ action: 'musicNext' });
    initAutoPanel();
    initFwPanel();
    initFramePanel();
    byId('btnReset').onclick = () => {
      if (confirm('Xóa toàn bộ người trong sân, Nến Vàng, bảng xếp hạng và thanh Giờ Lễ của phiên này?')) sim('reset');
    };
    const live = location.origin + '/';
    byId('obsUrl').textContent = live;
    byId('studioUrl').textContent = `http://127.0.0.1:${location.port || 80}/#tiktok.studio`;
    byId('obsLink').href = live;
    byId('dbgMarkers').onchange = (e) => { showMarkers = e.target.checked; };
    if (flag('markers', false)) { showMarkers = true; byId('dbgMarkers').checked = true; }

    addEventListener('keydown', (e) => {
      const tg = e.target;
      if (tg instanceof HTMLInputElement || tg instanceof HTMLTextAreaElement || tg instanceof HTMLSelectElement) return;
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      const k = e.key.toLowerCase();
      if (KEYS[k]) { sim(KEYS[k]); e.preventDefault(); }
      else if (k === 'm') byId('btnMusic').click();
      else if (k === 'n') byId('btnNext').click();
      else if (k === 's') byId('btnSound').click();
    });
    setDot('stWs', 'warn', 'đang kết nối…');
    refreshDebugButtons();
    // Dành cho kiểm thử tự động
    window.__church = {
      sim, handle, avatars, Sound, autoState: () => autoState,
      snow: () => ({ flakes: flakes.length, crystals: flakes.filter((f) => f.crystal).length }),
      bells: () => bells.map((b) => ({ deg: +(b.a * 180 / Math.PI).toFixed(2), moving: b.moving, kicks: b.kicks.length })),
      // Kiểm thử: giữ chuông ở một góc cố định (null = thả ra)
      setBells: (deg) => {
        for (const b of bells) {
          b.frozen = deg != null;
          b.a = (deg || 0) * Math.PI / 180; b.w = 0; b.moving = deg != null && deg !== 0;
          paintBell(b);
        }
      },
      fw: () => ({ sparks: fwSparks.length, shells: fwShells.length, shows: fwShows.length, active: fwActive(), dim: fwDim, state: fwState }),
      stats: () => ({ avatars: activeCount(), fps: Math.round(fps), slots: slots.length, stage: stagePending.length + (stageCur ? 1 : 0) }),
    };
  }

  function drawMarkers() {
    ctx.save();
    ctx.globalAlpha = 1;
    ctx.lineWidth = 3;
    const c = LAY.court;
    ctx.strokeStyle = 'rgba(0,255,255,0.9)';
    ctx.strokeRect(c.x0, c.y0, c.x1 - c.x0, c.y1 - c.y0);
    ctx.fillStyle = 'rgba(255,0,0,0.18)';
    ctx.strokeStyle = 'rgba(255,60,60,0.9)';
    for (const e of LAY.excl) { ctx.fillRect(e.x0, e.y0, e.x1 - e.x0, e.y1 - e.y0); ctx.strokeRect(e.x0, e.y0, e.x1 - e.x0, e.y1 - e.y0); }
    ctx.fillStyle = 'rgba(0,255,180,0.8)';
    for (const s of slots) { ctx.beginPath(); ctx.arc(s.x, s.y, 4, 0, TAU); ctx.fill(); }
    const cross = (x, y, label, col) => {
      ctx.strokeStyle = col; ctx.beginPath();
      ctx.moveTo(x - 24, y); ctx.lineTo(x + 24, y); ctx.moveTo(x, y - 24); ctx.lineTo(x, y + 24); ctx.stroke();
      ctx.beginPath(); ctx.arc(x, y, 14, 0, TAU); ctx.stroke();
      ctx.font = `bold 20px ${UI_FONT}`; ctx.fillStyle = col; ctx.fillText(label, x + 18, y - 18);
    };
    LAY.towers.forEach((t, i) => cross(t.x, t.y, 'Chuông ' + (i + 1), '#ffeb3b'));
    cross(LAY.rose.x, LAY.rose.y, 'Hoa hồng', '#ff80ff');
    ctx.strokeStyle = '#ff80ff'; ctx.beginPath(); ctx.arc(LAY.rose.x, LAY.rose.y, LAY.rose.r, 0, TAU); ctx.stroke();
    cross(LAY.stage.x, LAY.stage.y, 'Sân khấu', '#7cf');
    cross(LAY.door.x, LAY.door.y, 'Cửa', '#9f9');
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.setLineDash([8, 8]);
    ctx.beginPath(); ctx.moveTo(0, H * 0.15); ctx.lineTo(W, H * 0.15); ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  // ---------------------------------------------------------------------------
  //  Vòng lặp chính
  // ---------------------------------------------------------------------------
  let last = performance.now() / 1000;
  let fps = 60;
  let infoAt = 0;

  function frame() {
    requestAnimationFrame(frame);
    const t = performance.now() / 1000;
    const dt = Math.min(0.05, t - last);
    last = t;
    NOW = t;
    if (dt > 0) fps = lerp(fps, 1 / dt, 0.05);

    // --- Cập nhật ---
    updateStrikes();
    updateMass();
    updateStage();
    updateTicker();
    updateCrowdSize(dt);
    for (const a of [...avatars.values()]) updateAvatar(a, dt);
    updateFloats();
    updateBells(dt);
    updateRockets(dt);
    updateFireworks(dt);
    updateParticles(dt);
    updateSnow(dt);

    const miracleOn = stageCur && stageCur.kind === 'miracle' && stageCur.a;
    roseLevel = lerp(roseLevel, miracleOn || massActive() ? 1 : 0, Math.min(1, dt * 2.5));
    towerLevel = lerp(towerLevel, massActive() ? 1 : bellActive() ? 0.5 : 0, Math.min(1, dt * (massActive() ? 3 : 1.4)));
    miracleLevel = lerp(miracleLevel, miracleOn ? 1 : 0, Math.min(1, dt * 2.2));

    // --- Vẽ ---
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(bgCanvas, 0, 0);

    drawRays(Math.max(miracleLevel, roseLevel * 0.55));
    drawWindowGlows();
    drawRipples();
    drawFireworks(dt);

    // Avatar thường (sắp theo chiều sâu), avatar trên sân khấu vẽ sau cùng
    const list = [...avatars.values()];
    const normal = list.filter((a) => !a.held).sort((a, b) => a.y - b.y);
    const held = list.filter((a) => a.held).sort((a, b) => a.y - b.y);
    for (const a of normal) drawAvatar(a);
    layoutTags(normal, dt);
    for (const a of normal) drawTag(a);
    drawSpotlight(miracleLevel);
    if (stageCur && stageCur.draw) stageCur.draw();
    for (const a of held) drawAvatar(a);
    for (const a of held) drawTag(a);
    if (stageCur && stageCur.drawTop) stageCur.drawTop();

    drawParticles();
    drawFloats();
    drawSnow();
    if (showMarkers) drawMarkers();

    if (DEBUG && NOW > infoAt) {
      infoAt = NOW + 0.5;
      byId('fpsText').textContent = `FPS: ${Math.round(fps)} · Trong sân: ${activeCount()}/${LAY.max} · ô trống: ${slots.filter((x) => !x.owner).length}`;
    }
  }

  // ---------------------------------------------------------------------------
  //  Khởi động
  // ---------------------------------------------------------------------------
  async function boot() {
    try {
      const r = await fetch('config.json', { cache: 'no-store' });
      if (r.ok) CFG = deepMerge(DEFAULT_CFG, await r.json());
    } catch { /* dùng cấu hình mặc định */ }
    computeLayout();
    renderBackground();
    setProgress(0, CFG.mass.goal);
    setTop([]);
    if (STUDIO) document.title += ' · LIVE Studio';
    showMarkers = flag('markers', false);   // ?markers=1: xem điểm neo / vùng sân trên mọi màn hình
    await loadAssets();
    buildCharSprites();
    buildPeople();
    Sound.init();
    Sound.setMusic(flag('music', true));
    initDebug();
    connectWS();
    requestAnimationFrame(frame);
  }

  boot();
})();
