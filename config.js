// ============================================================================
//  CẤU HÌNH GAME "NHÀ THỜ ĐÊM NOEL ONLINE"
//  Sửa file này rồi khởi động lại server (node server.js).
// ============================================================================

export default {
  // --- Máy chủ ----------------------------------------------------------------
  port: Number(process.env.PORT) || 3000,
  // Chỉ mở trên máy này (OBS / TikTok LIVE Studio cùng máy). Đặt HOST=0.0.0.0 nếu cần máy khác truy cập.
  host: process.env.HOST || '127.0.0.1',

  // --- Nguồn sự kiện TikTok (dùng 1 trong 2, bật cả 2 thì gói trùng tự bị bỏ) ---
  // A) TikFinity Desktop: Event API WebSocket cục bộ cổng 21213 (khuyên dùng).
  tikfinity: {
    enabled: process.env.TIKFINITY !== '0',
    url: process.env.TIKFINITY_WS_URL || 'ws://127.0.0.1:21213/?service=CHURCH_NOEL&version=1',
  },
  // B) tiktok-live-connector theo username. Để trống = không tự kết nối khi mở server
  //    (có thể nhập username trong bảng Test Mode ?debug=true, hoặc: node server.js ten_tiktok).
  tiktok: {
    username: process.env.TIKTOK_USERNAME || '',
    // Khóa Euler Stream (không bắt buộc, giúp kết nối ổn định hơn): https://www.eulerstream.com
    apiKey: process.env.EULER_API_KEY || '',
  },

  // Nhạc nền khi mở server (bật/tắt trong bảng Test Mode, áp dụng cho mọi màn hình)
  backgroundMusic: true,

  // --- Thanh "Giờ Lễ 0h" -------------------------------------------------------
  mass: {
    goal: 100,               // số điểm để đầy 100%
    durationSec: 15,         // thời lượng sự kiện tập thể
    pointsPerJoin: 1,        // mỗi người vào sân (Thả tim / Comment / Share)
    pointsPerFollow: 1,      // Follow (mỗi người 1 lần trong phiên)
    joinCooldownSec: 120,    // 1 người chỉ được cộng điểm "vào sân" 1 lần mỗi N giây
    pointsPerWish: 0,        // điểm cho mỗi comment điều ước (0 = tắt)
    pointsPerCoin: 0,        // điểm cho mỗi xu quà tặng (0 = tắt, vd 0.5)
  },

  // --- Quà tặng ----------------------------------------------------------------
  // Phân loại theo GIÁ 1 QUÀ (xu):
  //   1..smallMaxCoins           -> Quà nhỏ  (Nến Vàng / Cầu Duyên)
  //   smallMaxCoins+1..mediumMax -> Quà vừa  (Rung Chuông)
  //   > mediumMaxCoins           -> Quà lớn  (Phép Màu)
  // Combo (bấm liên tục) chạy hiệu ứng ngay khi bấm. Tổng xu của 1 combo vượt mức quà vừa / quà lớn
  // thì được "nâng cấp" thêm 1 lần Rung Chuông / Phép Màu (vd combo 20 Rose = Nến Vàng + Rung Chuông).
  gifts: {
    smallMaxCoins: 14,
    mediumMaxCoins: 99,
    // Quà nhỏ không có trong byName sẽ dùng hành động này: 'goldCandle' | 'matchmaking' | 'random'
    smallDefault: 'goldCandle',
    // Gán cứng tên quà -> hành động (không phân biệt hoa/thường, bỏ dấu).
    // Hành động: 'goldCandle' | 'matchmaking' | 'bell' | 'miracle'
    byName: {
      'Rose': 'goldCandle',
      'Hoa hồng': 'goldCandle',
      'TikTok': 'goldCandle',
      'GG': 'goldCandle',
      'Ice Cream Cone': 'goldCandle',
      'Heart Me': 'matchmaking',
      'Finger Heart': 'matchmaking',
      'Trái tim ngón tay': 'matchmaking',
      'Friendship Necklace': 'matchmaking',
      'Rosa': 'matchmaking',
      'Love you': 'matchmaking',
    },
    goldCandleSec: 10,       // Nến Vàng cháy N giây (trong lúc cháy người tặng không bị đẩy khỏi sân)
    goldCandleExtendSec: 5,  // tặng thêm khi nến còn cháy: +N giây
    goldCandleMaxSec: 30,    // nến còn cháy tối đa N giây
    // Giới hạn số lần lặp hiệu ứng trong 1 combo để màn hình không bị ngập
    maxMatchPerCombo: 2,
    maxBellPerCombo: 3,
    maxMiraclePerCombo: 2,
  },

  // --- "Sân khấu" (Cầu Duyên / Phép Màu chạy lần lượt) ---------------------------
  stage: {
    matchMs: 5200,           // Cầu Duyên
    miracleMs: 9000,         // Phép Màu
    gapMs: 500,              // nghỉ giữa 2 tiết mục
    maxWaitMs: 45000,        // Cầu Duyên phải chờ lâu hơn -> hiện nhanh (không lên sân khấu)
  },

  // --- Comment -------------------------------------------------------------------
  chat: {
    anyCommentIsWish: true,                 // comment thường cũng thắp nến + bay chữ
    // So khớp sau khi bỏ dấu ("ước ...", "uoc ..."). Đặt cụm dài trước cụm ngắn.
    wishPrefixes: ['uoc gi', 'uoc la', 'cau uoc', 'uoc'],
    confessPrefixes: ['xungtoi', 'xung toi'],
    maxTextLength: 70,
    candleSec: 20,                          // nến đỏ khi comment / ước cháy N giây (0 = không bao giờ tắt)
  },

  // --- Nến tàn: nhân vật đi vào cửa nhà thờ, biến mất, rồi đi ra với cây nến đã tắt ----
  church: {
    tripMs: 8500,            // tổng thời gian đi vào rồi quay ra
    maxConcurrentTrips: 6,   // nhiều người tàn nến cùng lúc hơn mức này: nến tắt tại chỗ (có khói)
  },

  // --- Chế độ tự động (bật / tắt và chỉnh số giây trong bảng Test Mode, mục "Tự động") ---
  // Đây chỉ là số giây mặc định lúc chưa chỉnh; cài đặt trong bảng được lưu vào data/auto.json.
  auto: {
    wishEverySec: 20,        // thả câu chúc (texts.blessings) bay lên mỗi N giây
    bellEverySec: 120,       // rung chuông mỗi N giây
    giftEverySec: 60,        // người tặng tự động: tặng mỗi N giây
  },

  // --- Pháo hoa theo số nến -------------------------------------------------------
  // Cứ đủ số nến được tặng (quà Nến Vàng 1–14 xu, tính cả combo và quà tự động) thì bắn pháo hoa.
  // Mốc 1 cần `start` nến, mỗi mốc sau cần thêm `step` nến: 1, 2, 3, 4... Mốc càng cao pháo hoa càng lớn.
  // Bật/tắt và chỉnh trong bảng Test Mode (mục "Pháo hoa"); cài đặt + mốc hiện tại lưu ở data/fireworks.json.
  fireworks: {
    enabled: true,
    music: true,             // nhạc chúc mừng khi bắn (kèn hiệu + "Joy to the World" + hợp âm kết)
    start: 1,                // mốc 1 cần 1 nến
    step: 1,                 // mỗi mốc sau cần thêm 1 nến
    maxNeed: 100,            // 1 mốc cần tối đa N nến
  },

  // --- Hành vi khác -------------------------------------------------------------
  joinOnLike: true,          // thả tim vào sân
  joinOnFollow: true,
  joinOnShare: true,         // chia sẻ live cũng vào sân
  joinOnMemberEnter: false,  // true = người vừa vào phòng live cũng xuất hiện trong sân
  likeHeartCooldownMs: 1200, // người đã trong sân thả tim: hiện trái tim tối đa 1 lần / N ms

  // --- Giọng đọc (Phép Màu) -----------------------------------------------------
  tts: {
    enabled: true,
    lang: 'vi-VN',
    rate: 1.0,
    pitch: 1.05,
    // Nếu trình duyệt/OBS không có giọng đọc, dùng giọng Google Translate qua server.
    // Lưu ý: tên + lời chúc sẽ được gửi tới Google. Mặc định tắt.
    serverFallback: false,
  },

  // --- Bố cục khớp ảnh nền /assets/church_bg.png (tỉ lệ 0..1 theo 1080x1920) ----
  layout: {
    bellTowers: [ { x: 0.26, y: 0.28 }, { x: 0.74, y: 0.28 } ],
    roseWindow: { x: 0.50, y: 0.47, r: 0.09 },              // r tính theo chiều rộng
    courtyard: { x0: 0.10, x1: 0.90, y0: 0.75, y1: 0.95 },
    // Vùng cấm đứng: Hang đá (trái dưới) và Cây thông + Bàn nến (phải dưới)
    // (tính theo vị trí chân nhân vật; nhân vật cao hơn 120px nên vùng kéo xuống thấp hơn hình)
    exclusions: [
      { x0: 0.00, x1: 0.31, y0: 0.70, y1: 0.915 },
      { x0: 0.69, x1: 1.00, y0: 0.60, y1: 0.915 },
    ],
    stage: { x: 0.50, y: 0.815 },                           // điểm "sân khấu" Cầu Duyên / Phép Màu (chân nhân vật)
    door: { x: 0.50, y: 0.742 },                            // cửa chính nhà thờ (nến tàn thì đi vào đây)
    // Cỡ nhân vật và thẻ tên (px trên khung 1080x1920). Sân vắng (≤ 10 người) dùng cỡ to, đông dần thì thu về cỡ "Crowd".
    // Trên điện thoại khung hình thu còn khoảng 1/3: chữ 28px hiện ra cỡ 10px.
    figureHeight: 185, figureHeightCrowd: 150,              // chiều cao nhân vật ở giữa sân
    nameSize: 28, nameSizeCrowd: 21,                        // cỡ chữ tên (ảnh đại diện to gấp đôi cỡ chữ)
    maxAvatars: 45,
    // TikTok không báo khi người xem thoát phòng: ai không tương tác (thả tim, comment, quà, share,
    // follow) trong N giây thì coi như đã rời và đi ra khỏi sân. Người đang cầm Nến Vàng / lên sân khấu được giữ lại.
    avatarIdleSec: 60,
  },

  // --- Nội dung chữ ------------------------------------------------------------
  texts: {
    bellBanner: '🔔 {name} đã rung chuông cầu bình an! 🔔',
    goldCandleBanner: '🕯️ {name} thắp Nến Vàng VIP! 🕯️',
    miracleTitle: '✨ PHÉP MÀU ĐÊM GIÁNG SINH ✨',
    miracleSpeech: 'Phép màu Giáng Sinh từ {name}. {wish}',
    massTitle: '⛪ GIỜ LỄ 0H · MỪNG CHÚA GIÁNG SINH ⛪',
    massSubtitle: 'Cảm ơn cả nhà đã cùng thắp sáng đêm an lành!',
    santaName: 'Ông Già Noel',
    blessingTitle: 'Lời chúc Giáng Sinh',                    // tiêu đề câu chúc tự động bay lên
    autoBellText: '🔔 Chuông nhà thờ ngân vang · Chúc cả nhà Giáng Sinh an lành 🔔',
    fireworksBanner: '🎆 PHÁO HOA MỐC {level} 🎆',
    fireworksThanks: '🎆 Cảm ơn {name} đã châm ngòi pháo hoa mốc {level}!',
    fireworksHint: 'Tặng nến 🕯️',                          // dòng nhỏ dưới thước pháo hoa

    // Câu chúc tự động (bảng Test Mode có thể thay bằng danh sách riêng)
    blessings: [
      'Chúc cả nhà Giáng Sinh an lành 🎄',
      'Merry Christmas! Bình an và hạnh phúc ❄️',
      'Bình an dưới thế cho người thiện tâm ✨',
      'Chúc mọi người một mùa Noel thật ấm áp 🕯️',
      'Cầu mong gia đình luôn mạnh khỏe, bình an 🙏',
      'Năm mới vạn sự như ý, an khang thịnh vượng 🌟',
      'Yêu thương và tiếng cười luôn đong đầy 💖',
      'Chúa Hài Đồng ban phúc lành cho mọi nhà 👶',
      'Giáng Sinh vui vẻ, quà nhiều như tuyết rơi 🎁',
      'Tuyết rơi, lòng ấm, tình thương lan tỏa ❄️',
      'Chúc ai đang xa nhà sớm được đoàn tụ 🏠',
      'Mong mọi ước nguyện đêm nay đều thành hiện thực 🌠',
      'Hang đá sáng đèn, lòng người an vui ⭐',
      'Chúc cả nhà một đêm Thánh vô cùng 🎶',
      'Bình an cho người già, niềm vui cho trẻ nhỏ 🧸',
      'Chuông ngân vang, chúc mọi người luôn mạnh khỏe 🔔',
      'Một mùa Giáng Sinh đầy ắp yêu thương 💝',
      'Chúc các bạn trẻ thi đâu đỗ đó, làm đâu thắng đó 📚',
      'Chúc ai còn độc thân sớm có đôi có cặp 💑',
      'Cảm ơn cả nhà đã ghé thăm nhà thờ đêm nay 🙏',
    ],

    confessionVerdicts: [
      'Tha thứ! Nhưng phải rửa hết chồng bát sau tiệc Noel 🍽️',
      'Ông Noel đã ghi tên bạn vào sổ… mục "Hư nhẹ" 📒',
      'Hình phạt: hát "Jingle Bells" 3 lần trước gương 🎤',
      'Được tha, với điều kiện thả 100 tim cho chủ live ❤️',
      'Quà năm nay: một cục than… nhưng là than hoa thơm 🔥',
      'Vô tội! Vì quá dễ thương, tòa không nỡ phạt 😇',
      'Các thiên thần đã nghe… và đang cười lăn lộn 😂',
      'Đền tội: chúc Giáng Sinh 10 người trong live này 🎄',
      'Năm nay chỉ được tặng đôi tất… bên trong trống rỗng 🧦',
      'Tha bổng! Nhưng crush sẽ biết chuyện này 👀',
      'Án treo 12 tháng, theo dõi đến Noel năm sau 📅',
      'Giảm án vì thành khẩn khai báo 🤝',
      'Phạt đội mũ ông già Noel suốt đêm nay 🎅',
      'Ông Noel cảm động vì sự thật thà, tặng thêm 1 món quà 🎁',
      'Phải nhắn "Merry Christmas" cho mẹ ngay lập tức 💌',
      'Tội này nặng quá, phải hỏi ý kiến bà Noel 👵',
      'Phạt đứng gác cây thông đến đúng 0h 🎄',
      'Tha thứ vô điều kiện, vì đêm nay là đêm an lành ✨',
      'Hình phạt: bao cả nhóm trà sữa sau lễ 🧋',
      'Bông tuyết đầu tiên sẽ rơi trúng đầu bạn ❄️',
      'Tuần lộc đã bỏ phiếu: 8 tha – 1 phạt 🦌',
      'Đền tội: ăn hết khay bánh gừng một mình 🍪',
      'Phạt kể 3 chuyện cười cho cả sân nhà thờ nghe 🤭',
      'Được tha, nhưng năm sau phải ngoan gấp đôi nhé 😌',
    ],

    matchmakingBlessings: [
      'Hợp nhau như cây thông với đèn nháy 🎄',
      'Đêm Noel có đôi, khỏi lo lạnh 🧣',
      'Ông Noel duyệt rồi, còn chần chừ gì nữa 💍',
      'Tầm gửi đã treo, hai bạn tự hiểu nhé 😘',
      'Ngọt như ca cao nóng với kẹo dẻo ☕',
      'Một người cầm nến, một người che gió 🕯️',
      'Sang năm đi lễ hai người nhé 💑',
      'Tuần lộc cũng phải ghen tị với cặp này 🦌',
      'Duyên trời định, tuyết rơi làm chứng ❄️',
      'Hợp 100%… sai số chỉ là khoảng cách địa lý 😆',
      'Như chuông nhà thờ với đêm Noel, thiếu là không trọn 🔔',
      'Bánh khúc cây chia đôi, hạnh phúc nhân đôi 🍰',
    ],

    miracleWishes: [
      'Chúc cả nhà một mùa Giáng Sinh an lành và thật nhiều hạnh phúc!',
      'Cầu mong bình an và yêu thương đến với mọi nhà!',
      'Chúc mọi người năm mới mạnh khỏe, vạn sự như ý!',
      'Giáng Sinh ấm áp, ước mơ nào cũng thành hiện thực!',
    ],

    // Dữ liệu giả lập cho Test Mode (?debug=true)
    mockNames: [
      'Minh Anh', 'Tuấn Kiệt', 'Bảo Ngọc', 'Hoàng Long', 'Thu Hà', 'Gia Huy',
      'Khánh Linh', 'Đức Phúc', 'Mai Chi', 'Quốc Bảo', 'Ngọc Trâm', 'Thanh Tùng',
      'Phương Vy', 'Nhật Nam', 'Hải Yến', 'Bích Phương', 'Trọng Nhân', 'Lan Hương',
      'Anh Thư', 'Văn Toàn', 'Kim Ngân', 'Hữu Đạt', 'Mỹ Duyên', 'Thiên Ân',
    ],
    mockWishes: [
      'Năm mới có người yêu', 'Cả nhà mạnh khỏe bình an', 'Thi đỗ đại học',
      'Lương tăng gấp đôi', 'Crush rep tin nhắn', 'Hết ế trước Tết',
      'Bố mẹ luôn khỏe mạnh', 'Thế giới hòa bình', 'Giáng Sinh có tuyết rơi thật',
      'Được ông Noel tặng điện thoại mới', 'Năm sau đi lễ cùng người thương',
    ],
    mockConfessions: [
      'Con lỡ ăn vụng bánh của em', 'Hôm qua con ngủ quên không đi lễ',
      'Con nói dối mẹ là đi học thêm', 'Con đã ngắm ảnh crush 3 tiếng liền',
      'Con hứa giảm cân nhưng ăn liền 5 cái bánh', 'Con lướt TikTok trong giờ làm',
      'Con quên mua quà Noel cho bạn thân', 'Con chê áo len mẹ đan',
    ],
  },
};
