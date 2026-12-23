import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Screens, cleanReport, screenNotes, describeScreen } from '../lib/screens.js';

test('S1: trang chuẩn 1080×1920, DPR 1 không có cảnh báo', () => {
  const i = cleanReport({ kind: 'studio', w: 1080, h: 1920, dpr: 1, sw: 1920, sh: 1080, s: 1 });
  assert.deepEqual(screenNotes(i), []);
  assert.match(describeScreen({ ...i, notes: [] }), /chuẩn 1080×1920/);
});

test('S2: cảnh báo 800×600, sai tỉ lệ, thu phóng Windows, cửa sổ bị giới hạn, 0×0', () => {
  const n800 = screenNotes(cleanReport({ kind: 'studio', w: 800, h: 600, dpr: 1, sh: 600 }));
  assert.equal(n800.length, 1);
  assert.match(n800[0], /800×600/);

  const wide = screenNotes(cleanReport({ kind: 'obs', w: 1080, h: 1024, dpr: 1, sh: 1024 }));
  assert.ok(wide.some((n) => /9:16/.test(n) && /hai bên/.test(n)));
  assert.ok(wide.some((n) => /chiều cao màn hình máy/.test(n)));

  const dpr = screenNotes(cleanReport({ kind: 'studio', w: 864, h: 1536, dpr: 1.25 }));
  assert.equal(dpr.length, 1, 'đúng 9:16 và đủ điểm ảnh: chỉ báo thu phóng');
  assert.match(dpr[0], /125%/);
  assert.match(dpr[0], /1080×1920/);

  const small = screenNotes(cleanReport({ kind: 'studio', w: 720, h: 1280, dpr: 1 }));
  assert.match(small[0], /độ nét thấp/);

  assert.match(screenNotes(cleanReport({ kind: 'studio', w: 0, h: 0 }))[0], /0×0/);
});

test('S3: làm sạch gói báo cáo', () => {
  const i = cleanReport({ kind: 'lạ', w: '99999', h: -5, dpr: 'x', s: 1.23456, chrome: '120.0<script>' });
  assert.equal(i.kind, 'browser');
  assert.equal(i.w, 20000);
  assert.equal(i.h, 0);
  assert.equal(i.dpr, 1);
  assert.equal(i.s, 1.235);
  assert.equal(i.chrome, '120.0');
});

test('S4: căn khung: giới hạn giá trị, về mặc định, lưu và đọc lại', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'church-screens-'));
  const file = path.join(dir, 'screen.json');
  const a = new Screens({ file });
  assert.deepEqual(a.publicState().studio, { fit: 'contain', zoom: 100, x: 0, y: 0 });

  let m = a.update({ studio: { fit: 'cover', zoom: 999, x: -5000, y: 12.6 }, obs: { fit: 'không có' } });
  assert.equal(m.t, 'frame');
  assert.deepEqual(m.frame.studio, { fit: 'cover', zoom: 300, x: -1080, y: 13 });
  assert.equal(m.frame.obs.fit, 'contain');
  a.save();

  const b = new Screens({ file });
  assert.deepEqual(b.publicState().studio, { fit: 'cover', zoom: 300, x: -1080, y: 13 });

  m = b.update({ studio: { reset: true } });
  assert.deepEqual(m.frame.studio, { fit: 'contain', zoom: 100, x: 0, y: 0 });

  fs.writeFileSync(file, '{hỏng');
  assert.equal(new Screens({ file }).publicState().studio.zoom, 100);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('S5: khung căn chỉnh không được lưu và tự tắt', async () => {
  let off = 0;
  const s = new Screens({ onGuideOff: () => off++ });
  assert.equal(s.update({ guide: true }).frame.guide, true);
  s.setGuide(false);
  assert.equal(s.publicState().guide, false);
  assert.equal(off, 0);
  clearTimeout(s.guideTimer);
});
