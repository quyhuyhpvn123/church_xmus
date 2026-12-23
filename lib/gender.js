// Đoán nam / nữ từ tên hiển thị TikTok để chọn trang phục (nữ như Đức Mẹ, nam như Thánh Giuse).
// TikTok không cho biết giới tính, nên đây chỉ là đoán theo cách đặt tên tiếng Việt:
//   - tên chính là chữ cuối ("Lan Hương" -> Hương), chữ lót "Thị" là nữ, "Văn" là nam;
//   - tên dùng cho cả hai (Anh, Thanh, Tú...) thì xét chữ lót (Tuấn Anh -> nam, Quỳnh Anh -> nữ);
//   - xưng hô (chị, cô, chú, anh trai...), tên tiếng Anh phổ biến và vài emoji.
// Không đoán được thì trả '' để game chọn ngẫu nhiên theo ID (cố định cho mỗi người).

const words = (s) => s.trim().split(/\s+/);

const FEMALE_GIVEN = new Set(words(`
  ánh bích cúc diễm diệp dung duyên giao hà hạ hạnh hằng hân hiền hoa hồng huệ hương hường huyền
  kiều lan liên liễu linh loan ly lý mai my mỹ nga ngà ngân nghi ngọc nguyệt nhàn nhi nhung như oanh
  phương phượng quyên quỳnh sương thảo thắm thơ thu thư thùy thuỳ thủy thuỷ thúy thuý thương tiên trang
  trâm trinh tuyết uyên vân vi vy yến châm thoa lệ gấm hảo đào điệp mến nhạn xuyến chi trúc ngát
`));

const MALE_GIVEN = new Set(words(`
  bảo cường dũng duy đạt đức hải hào hiếu hiệp hoàng huy hùng hưng khang khải khoa khôi kiên kiệt
  lâm lộc long luân lực mạnh minh nam nghĩa nhân nhật phát phong phúc phú quân quang quốc quý sang sơn
  tài thái thắng thành thiện thịnh thông tiến toàn toản trí triều trọng trung trường tuấn tùng việt
  vinh vũ vương đông định đăng điền hiển huân khiêm lợi quyết sĩ thạch thuận tín trực tường vĩ vỹ
  chiến công cương danh đại hữu khương lĩnh tân thuần hậu
`));

// Tên dùng cho cả nam lẫn nữ: quyết định bằng chữ lót
const AMBIGUOUS = new Set(words('anh an ân châu giang khánh thanh tú xuân nguyên tâm bình hòa hoà'));

const FEMALE_MIDDLE = new Set(words('thị ngọc lan vân quỳnh phương kim mai diệu tú bích thu thùy thuỳ thúy thuý mỹ như hồng khánh bảo minh trâm hà diễm yến'));
const MALE_MIDDLE = new Set(words('văn đức tuấn quốc việt duy quang nhật trung thế hữu công đình mạnh trọng thành tiến chí đăng phúc bá khắc huy hoàng'));

const FEMALE_WORDS = new Set(words('chị cô bà mẹ má mợ dì thím nàng gái nữ vợ girl girls lady queen princess sis mom mommy mama miss mrs ms madam'));
const MALE_WORDS = new Set(words('chú ông bố cậu trai chồng thầy boy boys king prince bro daddy dad sir mr men man'));
const FEMALE_PHRASES = ['công chúa', 'em gái', 'bé gái', 'cô gái', 'con gái'];
const MALE_PHRASES = ['hoàng tử', 'anh trai', 'em trai', 'bé trai', 'chàng trai', 'con trai'];

const FEMALE_EN = new Set(words(`anna annie amy alice angela bella cindy chloe daisy emily emma ella elsa grace hannah helen
  irene iris jane jenny jennie jessica jasmine julia june katy kelly kitty lily linda lisa lucy luna mary maria mia
  nancy olivia rose rosie sandy sarah selena sophia sophie stella tiffany vivian wendy yuna`));
const MALE_EN = new Set(words(`andy ben bob brian daniel david dennis eric frank george harry henry jack jackson james jason
  jimmy john johnny justin kevin leo louis mark max michael nick paul peter ryan steve thomas tom tony vincent william adam`));

const FEMALE_EMOJI = ['👸', '👩', '👧', '💃', '🧕', '🙋‍♀️', '💁‍♀️', '🤰'];
const MALE_EMOJI = ['🤴', '👨', '👦', '🧔', '🙋‍♂️', '💁‍♂️', '🕺'];

const fold = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');

// Bảng tra cho tên gõ không dấu ("Lan Huong"): bỏ các chữ trùng nhau khi bỏ dấu (Dung/Dũng, Hiền/Hiển...)
function foldedTable(female, male, ambiguous) {
  const f = new Set([...female].map(fold)), m = new Set([...male].map(fold));
  const amb = new Set([...ambiguous].map(fold));
  for (const k of [...f]) if (m.has(k) || amb.has(k)) { f.delete(k); m.delete(k); }
  for (const k of [...m]) if (amb.has(k)) m.delete(k);
  return { f, m, amb };
}
const FOLD_GIVEN = foldedTable(FEMALE_GIVEN, MALE_GIVEN, AMBIGUOUS);
const FOLD_MIDDLE = foldedTable(FEMALE_MIDDLE, MALE_MIDDLE, new Set());

const isAscii = (w) => /^[a-z]+$/.test(w);

/** Trả về 'f' (nữ), 'm' (nam) hoặc '' (không đoán được). */
export function guessGender(nickname) {
  const raw = String(nickname ?? '').normalize('NFC').toLowerCase();
  if (!raw.trim()) return '';
  let f = 0, m = 0;
  for (const e of FEMALE_EMOJI) if (raw.includes(e)) f += 1;
  for (const e of MALE_EMOJI) if (raw.includes(e)) m += 1;
  const spaced = ' ' + raw.replace(/[^\p{L}]+/gu, ' ').replace(/\s+/g, ' ').trim() + ' ';
  for (const p of FEMALE_PHRASES) if (spaced.includes(' ' + p + ' ')) f += 3;
  for (const p of MALE_PHRASES) if (spaced.includes(' ' + p + ' ')) m += 3;

  const toks = spaced.trim().split(' ').filter((w) => Array.from(w).length > 1);   // bỏ chữ lẻ ("2k5" -> "k")
  if (!toks.length) return f > m ? 'f' : m > f ? 'm' : '';
  for (const w of toks) {
    if (FEMALE_WORDS.has(w)) f += 2;
    if (MALE_WORDS.has(w)) m += 2;
    if (FEMALE_EN.has(w)) f += 3;
    if (MALE_EN.has(w)) m += 3;
  }

  const given = toks[toks.length - 1];
  const middles = toks.slice(0, -1);
  const gAscii = isAscii(given);
  let ambiguous = false;
  if (FEMALE_GIVEN.has(given)) f += 3;
  else if (MALE_GIVEN.has(given)) m += 3;
  else if (AMBIGUOUS.has(given)) ambiguous = true;
  else if (gAscii) {
    if (FOLD_GIVEN.f.has(given)) f += 2.5;
    else if (FOLD_GIVEN.m.has(given)) m += 2.5;
    else if (FOLD_GIVEN.amb.has(given)) ambiguous = true;
    else if (toks.length === 1 && given.length >= 5) {
      // Tên viết liền kiểu username: "lanhuong", "tuananh"
      for (let i = 2; i <= given.length - 2; i++) {
        const head = given.slice(0, i), tail = given.slice(i);
        if (FOLD_GIVEN.f.has(tail)) { f += 2; break; }
        if (FOLD_GIVEN.m.has(tail)) { m += 2; break; }
        if (FOLD_GIVEN.amb.has(tail)) {
          if (FOLD_MIDDLE.f.has(head) || FOLD_GIVEN.f.has(head)) { f += 1.5; break; }
          if (FOLD_MIDDLE.m.has(head) || FOLD_GIVEN.m.has(head)) { m += 1.5; break; }
        }
      }
    }
  }

  for (const w of middles) {
    if (w === 'thị' || w === 'thi') f += 4;
    else if (w === 'văn' || (w === 'van' && gAscii)) m += 3;
    else if (ambiguous || !(FEMALE_GIVEN.has(given) || MALE_GIVEN.has(given))) {
      // Chữ lót chỉ quyết định khi tên chính chưa rõ
      if (FEMALE_MIDDLE.has(w) || (isAscii(w) && FOLD_MIDDLE.f.has(w))) f += 1.5;
      else if (MALE_MIDDLE.has(w) || (isAscii(w) && FOLD_MIDDLE.m.has(w))) m += 1.5;
    }
  }
  // "Anh Tú", "Anh Khánh": chữ "anh" đứng đầu trước một tên chưa rõ thường là cách xưng của nam
  if (ambiguous && toks.length >= 2 && toks[0] === 'anh' && f === 0) m += 1;

  if (f >= 1.5 && f > m) return 'f';
  if (m >= 1.5 && m > f) return 'm';
  return '';
}
