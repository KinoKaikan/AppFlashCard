/**
 * QuizParser - Shared Parsing, PDF Geometry/Image/Bold/Underline Engine,
 * Critical Question Detection, and C1 Driving License Exam Builder.
 *
 * Works in both Browser (window.QuizParser) and Node.js (module.exports).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.QuizParser = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // Official 60 critical questions (Câu điểm liệt) in the 2025 600-question driving bank
  // (Bộ Công An - Cục Cảnh sát giao thông, Công văn 2262/CSGT-P5)
  const OFFICIAL_60_CRITICAL_NUMS = new Set([
    19, 20, 21, 22, 23, 24, 25, 26, 27, 28,
    30, 32, 34, 35,
    47, 48, 52, 53, 55, 58,
    63, 64, 65, 66, 67, 68, 70, 71, 72, 73, 74,
    85, 86, 87, 88, 89, 90, 91, 92, 93, 97, 98,
    102, 117,
    163, 165, 167,
    197, 198,
    206, 215, 226, 234, 245, 246, 252, 253, 254, 255, 260
  ]);

  const DRIVING_CHAPTER_RANGES = [
    { min: 1, max: 180, name: 'CHƯƠNG I. QUY ĐỊNH CHUNG VÀ QUY TẮC GIAO THÔNG ĐƯỜNG BỘ', c1Quota: 10 },
    { min: 181, max: 205, name: 'CHƯƠNG II. VĂN HÓA GIAO THÔNG, ĐẠO ĐỨC NGƯỜI LÁI XE, KỸ NĂNG PCCC VÀ CỨU HỘ, CỨU NẠN', c1Quota: 1 },
    { min: 206, max: 263, name: 'CHƯƠNG III. KỸ THUẬT LÁI XE', c1Quota: 2 },
    { min: 264, max: 300, name: 'CHƯƠNG IV. CẤU TẠO VÀ SỬA CHỮA', c1Quota: 1 },
    { min: 301, max: 485, name: 'CHƯƠNG V. BÁO HIỆU ĐƯỜNG BỘ', c1Quota: 10 },
    { min: 486, max: 600, name: 'CHƯƠNG VI. GIẢI THẾ SA HÌNH VÀ KỸ NĂNG XỬ LÝ TÌNH HUỐNG GIAO THÔNG', c1Quota: 10 }
  ];

  // Official 250-question bank chapter layout (Cục CSGT 2025: Hạng A1, A — 5 chapters, no Ch.IV)
  const MOTO_250_CHAPTER_RANGES = [
    { min: 1, max: 100, name: 'CHƯƠNG I. QUY ĐỊNH CHUNG VÀ QUY TẮC GIAO THÔNG ĐƯỜNG BỘ' },
    { min: 101, max: 110, name: 'CHƯƠNG II. VĂN HÓA GIAO THÔNG VÀ ĐẠO ĐỨC NGƯỜI LÁI XE' },
    { min: 111, max: 125, name: 'CHƯƠNG III. KỸ THUẬT LÁI XE' },
    null,
    { min: 126, max: 215, name: 'CHƯƠNG V. BÁO HIỆU ĐƯỜNG BỘ' },
    { min: 216, max: 250, name: 'CHƯƠNG VI. GIẢI THẾ SA HÌNH VÀ KỸ NĂNG XỬ LÝ TÌNH HUỐNG GIAO THÔNG' }
  ];

  // Official 300-question bank chapter layout (Cục CSGT 2025: Hạng B1 — mô tô 3 bánh, no Ch.IV)
  const MOTO_300_CHAPTER_RANGES = [
    { min: 1, max: 115, name: 'CHƯƠNG I. QUY ĐỊNH CHUNG VÀ QUY TẮC GIAO THÔNG ĐƯỜNG BỘ' },
    { min: 116, max: 128, name: 'CHƯƠNG II. VĂN HÓA GIAO THÔNG VÀ ĐẠO ĐỨC NGƯỜI LÁI XE' },
    { min: 129, max: 148, name: 'CHƯƠNG III. KỸ THUẬT LÁI XE' },
    null,
    { min: 149, max: 245, name: 'CHƯƠNG V. BÁO HIỆU ĐƯỜNG BỘ' },
    { min: 246, max: 300, name: 'CHƯƠNG VI. GIẢI THẾ SA HÌNH VÀ KỸ NĂNG XỬ LÝ TÌNH HUỐNG GIAO THÔNG' }
  ];

  /**
   * Official Cục CSGT (Bộ Công An) 2025 question bank groupings.
   * Only license classes that share the exact same official question bank are shown together:
   *  - 250-question bank: A1, A
   *  - 300-question bank: B1 (mô tô 3 bánh)
   *  - 600-question bank: B, C1, C, D1/D2/D, BE–DE
   */
  const DRIVING_BANK_GROUPS = {
    MOTO_250: {
      code: 'MOTO_250',
      label: 'Bộ 250 câu sát hạch mô tô (Hạng A1, A)',
      eligibleClasses: ['A1', 'A'],
      defaultClass: 'A1',
      chapterRanges: MOTO_250_CHAPTER_RANGES,
      note: 'Bộ 250 câu chỉ dùng chung cho Hạng A1 và Hạng A. Để học/thi Hạng B1 hãy nạp đúng file bộ 300 câu; các hạng ô tô (B, C1, C, D, BE–DE) hãy nạp đúng file bộ 600 câu.'
    },
    MOTO_300: {
      code: 'MOTO_300',
      label: 'Bộ 300 câu sát hạch mô tô 3 bánh (Hạng B1)',
      eligibleClasses: ['B1'],
      defaultClass: 'B1',
      chapterRanges: MOTO_300_CHAPTER_RANGES,
      note: 'Bộ 300 câu dành riêng cho Hạng B1 (mô tô 3 bánh). Để học/thi Hạng A1, A hãy nạp đúng file bộ 250 câu; các hạng ô tô (B, C1, C, D, BE–DE) hãy nạp đúng file bộ 600 câu.'
    },
    CAR_600: {
      code: 'CAR_600',
      label: 'Bộ 600 câu sát hạch ô tô (Hạng B, C1, C, D1/D2/D, BE–DE)',
      eligibleClasses: ['B', 'C1', 'C', 'D', 'E'],
      defaultClass: 'C1',
      chapterRanges: DRIVING_CHAPTER_RANGES,
      note: 'Bộ 600 câu chỉ dùng chung cho các hạng ô tô (B, C1, C, D1/D2/D, BE–DE). Để học/thi Hạng A1, A vui lòng nạp đúng file bộ 250 câu; Hạng B1 vui lòng nạp đúng file bộ 300 câu.'
    }
  };

  const C1_EXAM_CONFIG = {
    TOTAL_QUESTIONS: 35,
    PASS_SCORE: 32,
    DURATION_SECONDS: 22 * 60
  };

  /**
   * Official Vietnam Driving License Exam Profiles
   * Per Luật Trật tự, an toàn giao thông đường bộ 2024 (36/2024/QH15)
   * & Thông tư 12/2025/TT-BCA (effective 2025).
   *
   * chapterQuotas corresponds to the 6 chapters of the 600-question bank
   * (non-critical slots; + 1 random critical question = totalQuestions).
   */
  const LICENSE_EXAM_PROFILES = {
    A1: {
      code: 'A1',
      label: 'Hạng A1',
      group: 'moto',
      bankGroup: 'MOTO_250',
      vehicleDesc: 'Mô tô 2 bánh ≤ 125 cm³ (hoặc điện ≤ 11 kW)',
      totalQuestions: 25,
      passScore: 21,
      durationMinutes: 19,
      durationSeconds: 19 * 60,
      chapterQuotas: [8, 1, 1, 0, 8, 6],
      bankHint: 'Bộ 250 câu riêng (Cục CSGT 2025) · Đề xếp Chương I → VI'
    },
    A: {
      code: 'A',
      label: 'Hạng A',
      group: 'moto',
      bankGroup: 'MOTO_250',
      vehicleDesc: 'Mô tô 2 bánh > 125 cm³ (và các xe hạng A1)',
      totalQuestions: 25,
      passScore: 23,
      durationMinutes: 19,
      durationSeconds: 19 * 60,
      chapterQuotas: [8, 1, 1, 0, 8, 6],
      bankHint: 'Bộ 250 câu riêng (Cục CSGT 2025) · Đề xếp Chương I → VI'
    },
    B1: {
      code: 'B1',
      label: 'Hạng B1',
      group: 'moto',
      bankGroup: 'MOTO_300',
      vehicleDesc: 'Mô tô 3 bánh và các loại xe hạng A1',
      totalQuestions: 25,
      passScore: 23,
      durationMinutes: 19,
      durationSeconds: 19 * 60,
      chapterQuotas: [8, 1, 1, 0, 8, 6],
      bankHint: 'Bộ 300 câu riêng (Cục CSGT 2025) · Đề xếp Chương I → VI'
    },
    B: {
      code: 'B',
      label: 'Hạng B',
      group: 'car',
      bankGroup: 'CAR_600',
      vehicleDesc: 'Ô tô chở người ≤ 8 chỗ (không kể lái), tải ≤ 3,5 tấn',
      totalQuestions: 30,
      passScore: 27,
      durationMinutes: 20,
      durationSeconds: 20 * 60,
      chapterQuotas: [8, 1, 1, 1, 9, 9],
      bankHint: 'Bộ 600 câu ô tô · Xếp Chương I → VI chuẩn máy sát hạch CSGT'
    },
    C1: {
      code: 'C1',
      label: 'Hạng C1',
      group: 'car',
      bankGroup: 'CAR_600',
      vehicleDesc: 'Ô tô tải, chuyên dùng trên 3,5 đến 7,5 tấn',
      totalQuestions: 35,
      passScore: 32,
      durationMinutes: 22,
      durationSeconds: 22 * 60,
      chapterQuotas: [10, 1, 2, 1, 10, 10],
      bankHint: 'Bộ 600 câu ô tô · Xếp Chương I → VI chuẩn máy sát hạch CSGT'
    },
    C: {
      code: 'C',
      label: 'Hạng C',
      group: 'car',
      bankGroup: 'CAR_600',
      vehicleDesc: 'Ô tô tải, chuyên dùng trên 7,5 tấn',
      totalQuestions: 40,
      passScore: 36,
      durationMinutes: 24,
      durationSeconds: 24 * 60,
      chapterQuotas: [10, 1, 2, 1, 14, 11],
      bankHint: 'Bộ 600 câu ô tô · Xếp Chương I → VI chuẩn máy sát hạch CSGT'
    },
    D: {
      code: 'D',
      label: 'Hạng D1, D2, D',
      shortLabel: 'Hạng D1/D2/D',
      group: 'heavy',
      bankGroup: 'CAR_600',
      vehicleDesc: 'Ô tô chở người trên 8 chỗ (9–16, 17–29, >29 chỗ, giường nằm)',
      totalQuestions: 45,
      passScore: 41,
      durationMinutes: 26,
      durationSeconds: 26 * 60,
      chapterQuotas: [10, 1, 2, 1, 16, 14],
      bankHint: 'Bộ 600 câu ô tô · Xếp Chương I → VI chuẩn máy sát hạch CSGT'
    },
    E: {
      code: 'E',
      label: 'Hạng BE, C1E, CE, D1E, D2E, DE',
      shortLabel: 'Hạng BE–DE',
      group: 'heavy',
      bankGroup: 'CAR_600',
      vehicleDesc: 'Kéo rơ moóc > 750 kg, sơ mi rơ moóc, xe khách nối toa',
      totalQuestions: 45,
      passScore: 41,
      durationMinutes: 26,
      durationSeconds: 26 * 60,
      chapterQuotas: [10, 1, 2, 1, 16, 14],
      bankHint: 'Bộ 600 câu ô tô · Xếp Chương I → VI chuẩn máy sát hạch CSGT'
    }
  };

  const LICENSE_CLASS_ORDER = ['A1', 'A', 'B1', 'B', 'C1', 'C', 'D', 'E'];

  function getLicenseProfile(licenseCode) {
    const key = String(licenseCode || 'C1').toUpperCase();
    if (LICENSE_EXAM_PROFILES[key]) return LICENSE_EXAM_PROFILES[key];
    if (/^D[12]?$/.test(key)) return LICENSE_EXAM_PROFILES.D;
    if (/^(?:B|C1?|D[12]?)E$/.test(key)) return LICENSE_EXAM_PROFILES.E;
    return LICENSE_EXAM_PROFILES.C1;
  }

  /**
   * Identifies which official CSGT question bank group an uploaded driving file belongs to:
   *  - MOTO_250 (250-question bank -> A1, A only)
   *  - MOTO_300 (300-question bank -> B1 only)
   *  - CAR_600  (600-question bank -> B, C1, C, D1/D2/D, BE–DE only)
   */
  function detectDrivingBankGroup(questions, filename) {
    const list = Array.isArray(questions) ? questions : [];
    const len = list.length;
    let maxNum = 0;
    for (let i = 0; i < len; i++) {
      const n = list[i] && typeof list[i].originalNum === 'number' ? list[i].originalNum : 0;
      if (n > maxNum) maxNum = n;
    }
    const name = String(filename || '');

    // 1. Definite 600-question car bank (by question count or question numbering > 360)
    if (len >= 380 || maxNum > 360) {
      return DRIVING_BANK_GROUPS.CAR_600;
    }

    // 2. Definite 300-question B1 bank (271..379 questions, unless filename explicitly marks 600/car)
    if (len >= 271 && len <= 379) {
      if (/\b600\b|\bC1\b|h[ạa]ng[\s_-]*[CD]\b|\b(?:BE|C1E|CE|DE)\b/i.test(name)) {
        return DRIVING_BANK_GROUPS.CAR_600;
      }
      return DRIVING_BANK_GROUPS.MOTO_300;
    }

    // 3. Definite 250-question A1/A bank (160..270 questions — includes legacy 200-question A1 files)
    if (len >= 160 && len <= 270) {
      if (/\b300\b|\bB1\b/i.test(name)) {
        return DRIVING_BANK_GROUPS.MOTO_300;
      }
      if (/\b600\b|\bC1\b|h[ạa]ng[\s_-]*[CD]\b|\b(?:BE|C1E|CE|DE)\b/i.test(name)) {
        return DRIVING_BANK_GROUPS.CAR_600;
      }
      return DRIVING_BANK_GROUPS.MOTO_250;
    }

    // 4. Small / partial driving extract (< 160 questions and maxNum <= 360): infer from filename
    if (/\b(?:250|200|A1|A2)\b|h[ạa]ng[\s_-]*A\b|m[oô][\s_-]*t[oô]|xe[\s_-]*m[aá]y/i.test(name)) {
      return DRIVING_BANK_GROUPS.MOTO_250;
    }
    if (/\b(?:300|B1)\b/i.test(name)) {
      return DRIVING_BANK_GROUPS.MOTO_300;
    }
    return DRIVING_BANK_GROUPS.CAR_600;
  }

  function getEligibleLicenseClasses(questions, filename) {
    const group = detectDrivingBankGroup(questions, filename);
    return group ? [...group.eligibleClasses] : [...DRIVING_BANK_GROUPS.CAR_600.eligibleClasses];
  }

  function detectDefaultLicenseClass(questions, filename) {
    const group = detectDrivingBankGroup(questions, filename);
    const eligible = group.eligibleClasses;
    const name = String(filename || '');

    let hinted = null;
    if (/\b(?:BE|C1E|CE|D1E|D2E|DE)\b/i.test(name)) hinted = 'E';
    else if (/\bD[12]\b|h[ạa]ng[\s_-]*D\b/i.test(name)) hinted = 'D';
    else if (/\bC1\b/i.test(name)) hinted = 'C1';
    else if (/h[ạa]ng[\s_-]*C\b|[\s_-]C[\s_.-]/i.test(name)) hinted = 'C';
    else if (/\bB1\b/i.test(name)) hinted = 'B1';
    else if (/\bB2\b|h[ạa]ng[\s_-]*B\b|[\s_-]B[\s_.-]/i.test(name)) hinted = 'B';
    else if (/\bA1\b/i.test(name)) hinted = 'A1';
    else if (/\bA2\b|h[ạa]ng[\s_-]*A\b/i.test(name)) hinted = 'A';

    if (hinted && eligible.includes(hinted)) return hinted;
    return group.defaultClass;
  }

  const VALID_HEADER_TITLES = new Set([
    'CHƯƠNG MỞ ĐẦU VÀ CHƯƠNG 1',
    'CHƯƠNG 2 VÀ CHƯƠNG 3',
    'SAU 1954',
    'CHIẾN TRANH CỤC BỘ VÀ VIỆT NAM HÓA CHIẾN TRANH',
    'CHƯƠNG 3',
    'ĐƯỜNG LỐI ĐỔI MỚI (TỪ ĐẠI HỘI VI)',
    'PHẦN 1: NHỮNG CÂU HỎI VỀ NHÂN VẬT LỊCH SỬ',
    'PHẦN 2: THỜI KỲ CHỐNG PHÁP (1858 – 1954)',
    'PHẦN 3: THỜI KỲ CHỐNG MỸ (1954 – 1975)',
    'PHẦN 4: THỜI KỲ SAU KHÁNG CHIẾN (1975 – 1985)',
    'PHẦN 5: THỜI KỲ ĐỔI MỚI – ĐẠI HỘI VI ĐẾN NAY (1986 – NAY)'
  ]);

  // =========================================================================
  // TEXT & PATTERN HELPERS
  // =========================================================================

  function normalizeText(str) {
    if (!str) return '';
    let s = String(str);
    if (typeof s.normalize === 'function') {
      s = s.normalize('NFC');
    }
    return s
      .replace(/\u00A0/g, ' ')   // NBSP -> space
      .replace(/\u037E/g, ';')   // Greek question mark -> semicolon (found in 600q PDF bold overlay)
      .replace(/\u00AD/g, '-')   // Soft hyphen -> hyphen
      .replace(/[\u200B-\u200D\uFEFF]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  /**
   * Cleans broken PDF/DOCX line-wrap artifacts for comfortable reading:
   * - Rejoins hyphenated word wraps ("experi- ence" -> "experience")
   * - Rejoins split Vietnamese initial consonants ("đường b ộ" -> "đường bộ")
   * - Fixes stray spaces before punctuation (" , " -> ", ")
   */
  function cleanDisplayText(str) {
    if (!str) return '';
    let out = normalizeText(str);
    // Rejoin English/Latin PDF line-wrap hyphens (e.g., "experi- ence", "peo- ple")
    out = out.replace(/([a-z]{2,})-\s+([a-z]{2,})/g, '$1$2');
    // Rejoin split Vietnamese single consonant + accented vowel (e.g., "đường b ộ" -> "đường bộ")
    out = out.replace(/(^|\s)([bcdfghklmnpqrstvwxzđ])\s+([àáảãạăắằẳẵặâấầẩẫậèéẻẽẹêếềểễệìíỉĩịòóỏõọôốồổỗộơớờởỡợùúủũụưứừửữựỳýỷỹỵ][a-zà-ỹ]*)/gi, '$1$2$3');
    // Remove accidental space before punctuation
    out = out.replace(/\s+([,\.\?\!\;\:])/g, '$1');
    // Collapse repeated spaces
    out = out.replace(/\s+/g, ' ').trim();
    return out;
  }

  /**
   * Detects front-matter / cover / editorial noise lines that should never appear inside flashcards
   */
  function isFrontMatterNoise(text) {
    const t = normalizeText(text);
    if (!t) return true;
    return (
      /^(?:BIÊN\s*SOẠN|BAN\s*BIÊN\s*SOẠN|LỜI\s*NÓI\s*ĐẦU|MỤC\s*LỤC|BỘ\s*CÔNG\s*AN|CỤC\s*CẢNH\s*SÁT\s*GIAO\s*THÔNG)$/i.test(t) ||
      /^(?:Hà\s*Nội\s*[-–]\s*20\d{2}|Trang\s*\d+(?:\s*\/\s*\d+)?)$/i.test(t) ||
      /^(?:600\s*CÂU\s*HỎI|DÙNG\s*CHO\s*SÁT\s*HẠCH\s*LÁI\s*XE|CƠ\s*GIỚI\s*ĐƯỜNG\s*BỘ)$/i.test(t)
    );
  }

  function isCategoryHeader(text) {
    if (!text) return false;
    const trimmed = normalizeText(text);
    const upper = trimmed.toUpperCase();
    if (VALID_HEADER_TITLES.has(upper)) return true;
    const headerRegex = /^(PH[ẦA]N\s*(?:\d+|[IVX]+)|CH[ƯU][ƠO]NG\s*(?:\d+|[IVX]+)|THỜI KỲ|SAU 1954|CHIẾN TRANH CỤC BỘ)\b/i;
    return headerRegex.test(trimmed) && trimmed.length < 130 && !/^C[âa]u\s*\d+/i.test(trimmed);
  }

  function isImageCaptionLine(text) {
    const t = normalizeText(text);
    if (!t) return false;
    // Matches "Biển 1  Biển 2  Biển 3", "Vạch 1  Vạch 2", "1  2", "1  2  3", "Hình 1"
    if (/^(?:(?:Bi[ểe]n|V[ạa]ch|H[ìi]nh)\s*\d+|\d+)(?:\s+(?:(?:Bi[ểe]n|V[ạa]ch|H[ìi]nh)\s*\d+|\d+))*$/i.test(t)) {
      return true;
    }
    if (/^Đơn\s*vị\s*:\s*\S+/i.test(t)) {
      return true;
    }
    return false;
  }

  function isStandalonePageNumber(text, y, pageHeight) {
    const t = normalizeText(text);
    if (!/^\d{1,3}$/.test(t)) return false;
    if (typeof y === 'number' && typeof pageHeight === 'number' && pageHeight > 0) {
      return y > pageHeight * 0.87 || y < pageHeight * 0.11;
    }
    return false;
  }

  function isFontNameBold(fontName, fontObj, styleObj) {
    if (fontObj) {
      if (fontObj.bold === true || fontObj.black === true) return true;
      const name = String(fontObj.name || '');
      if (/(?:bold|black|heavy|demi|semibold|extrabold|[-,\s]b(?:mt|ps)?$|[-,]bd$)/i.test(name)) {
        return true;
      }
    }
    if (styleObj && styleObj.fontFamily) {
      if (/(?:bold|black|heavy)/i.test(String(styleObj.fontFamily))) {
        return true;
      }
    }
    if (fontName && /(?:bold|black|heavy)/i.test(String(fontName))) {
      return true;
    }
    return false;
  }

  // =========================================================================
  // PDF GEOMETRY & OPERATOR LIST EXTRACTION (IMAGES + UNDERLINES)
  // =========================================================================

  function multiplyMatrix(m1, m2) {
    return [
      m1[0] * m2[0] + m1[2] * m2[1],
      m1[1] * m2[0] + m1[3] * m2[1],
      m1[0] * m2[2] + m1[2] * m2[3],
      m1[1] * m2[2] + m1[3] * m2[3],
      m1[0] * m2[4] + m1[2] * m2[5] + m1[4],
      m1[1] * m2[4] + m1[3] * m2[5] + m1[5]
    ];
  }

  function applyPoint(m, x, y) {
    return {
      x: m[0] * x + m[2] * y + m[4],
      y: m[1] * x + m[3] * y + m[5]
    };
  }

  function transformRect(m, x, y, w, h) {
    const p1 = applyPoint(m, x, y);
    const p2 = applyPoint(m, x + w, y);
    const p3 = applyPoint(m, x, y + h);
    const p4 = applyPoint(m, x + w, y + h);
    return {
      xMin: Math.min(p1.x, p2.x, p3.x, p4.x),
      yMin: Math.min(p1.y, p2.y, p3.y, p4.y),
      xMax: Math.max(p1.x, p2.x, p3.x, p4.x),
      yMax: Math.max(p1.y, p2.y, p3.y, p4.y)
    };
  }

  function extractPageOperators(opList, OPS, viewport) {
    const rawImageBoxes = [];
    const underlines = [];
    if (!opList || !opList.fnArray || !OPS) {
      return { rawImageBoxes, underlines };
    }

    const pageW = viewport ? viewport.width : 595;
    const pageH = viewport ? viewport.height : 842;

    const stack = [];
    let ctm = [1, 0, 0, 1, 0, 0];
    let curX = 0;
    let curY = 0;

    function maybeAddUnderlineSeg(p1, p2) {
      const dx = Math.abs(p2.x - p1.x);
      const dy = Math.abs(p2.y - p1.y);
      if (dy <= 2.5 && dx >= 12 && dx < pageW * 0.92) {
        underlines.push({
          xMin: Math.min(p1.x, p2.x),
          xMax: Math.max(p1.x, p2.x),
          y: (p1.y + p2.y) / 2
        });
      }
    }

    function maybeAddUnderlineRect(r) {
      const w = r.xMax - r.xMin;
      const h = r.yMax - r.yMin;
      if (h <= 3.5 && w >= 12 && w < pageW * 0.92) {
        underlines.push({
          xMin: r.xMin,
          xMax: r.xMax,
          y: (r.yMin + r.yMax) / 2
        });
      }
    }

    function maybeAddImageBox(m) {
      const r = transformRect(m, 0, 0, 1, 1);
      const w = r.xMax - r.xMin;
      const h = r.yMax - r.yMin;
      // Ignore tiny decorations (< 18pt) or full-page borders/backgrounds
      if (w < 18 || h < 18) return;
      if (w > pageW * 0.95 && h > pageH * 0.90) return;
      // Clamp to page bounds
      const xMin = Math.max(0, Math.min(pageW, r.xMin));
      const yMin = Math.max(0, Math.min(pageH, r.yMin));
      const xMax = Math.max(0, Math.min(pageW, r.xMax));
      const yMax = Math.max(0, Math.min(pageH, r.yMax));
      if (xMax - xMin >= 18 && yMax - yMin >= 18) {
        rawImageBoxes.push({ xMin, yMin, xMax, yMax });
      }
    }

    const fnArray = opList.fnArray;
    const argsArray = opList.argsArray;

    for (let i = 0; i < fnArray.length; i++) {
      const fn = fnArray[i];
      const args = argsArray[i];

      if (fn === OPS.save) {
        stack.push([...ctm]);
      } else if (fn === OPS.restore) {
        if (stack.length > 0) ctm = stack.pop();
      } else if (fn === OPS.transform && Array.isArray(args) && args.length >= 6) {
        ctm = multiplyMatrix(ctm, args);
      } else if (fn === OPS.paintFormXObjectBegin) {
        stack.push([...ctm]);
        if (args && Array.isArray(args[0]) && args[0].length >= 6) {
          ctm = multiplyMatrix(ctm, args[0]);
        }
      } else if (fn === OPS.paintFormXObjectEnd) {
        if (stack.length > 0) ctm = stack.pop();
      } else if (
        fn === OPS.paintImageXObject ||
        fn === OPS.paintInlineImageXObject ||
        fn === OPS.paintImageMaskXObject ||
        (OPS.paintJpegXObject !== undefined && fn === OPS.paintJpegXObject)
      ) {
        maybeAddImageBox(ctm);
      } else if (fn === OPS.constructPath && Array.isArray(args) && args.length >= 2) {
        const subOps = args[0] || [];
        const coords = args[1] || [];
        let ci = 0;
        for (let si = 0; si < subOps.length; si++) {
          const sop = subOps[si];
          if (sop === OPS.moveTo) {
            curX = coords[ci++];
            curY = coords[ci++];
          } else if (sop === OPS.lineTo) {
            const nx = coords[ci++];
            const ny = coords[ci++];
            maybeAddUnderlineSeg(applyPoint(ctm, curX, curY), applyPoint(ctm, nx, ny));
            curX = nx;
            curY = ny;
          } else if (sop === OPS.rectangle) {
            const rx = coords[ci++];
            const ry = coords[ci++];
            const rw = coords[ci++];
            const rh = coords[ci++];
            maybeAddUnderlineRect(transformRect(ctm, rx, ry, rw, rh));
            curX = rx;
            curY = ry;
          } else if (sop === OPS.curveTo) {
            ci += 4;
            curX = coords[ci++];
            curY = coords[ci++];
          } else if (sop === OPS.curveTo2 || sop === OPS.curveTo3) {
            ci += 2;
            curX = coords[ci++];
            curY = coords[ci++];
          }
        }
      } else if (fn === OPS.moveTo && args) {
        curX = args[0];
        curY = args[1];
      } else if (fn === OPS.lineTo && args) {
        maybeAddUnderlineSeg(applyPoint(ctm, curX, curY), applyPoint(ctm, args[0], args[1]));
        curX = args[0];
        curY = args[1];
      } else if (fn === OPS.rectangle && args) {
        maybeAddUnderlineRect(transformRect(ctm, args[0], args[1], args[2], args[3]));
      }
    }

    return { rawImageBoxes, underlines };
  }

  // =========================================================================
  // PDF VISUAL LINE BUILDER WITH OVERLAY DEDUPLICATION + BOLD & UNDERLINE
  // =========================================================================

  function buildVisualLinesFromPdfPage(textContent, commonObjs, underlines, viewport) {
    const items = (textContent && textContent.items) ? textContent.items : [];
    const styles = (textContent && textContent.styles) ? textContent.styles : {};
    const pageH = viewport ? viewport.height : 842;

    // Cache bold lookup per fontName
    const fontBoldCache = {};
    function checkBold(fontName) {
      if (!fontName) return false;
      if (fontBoldCache[fontName] !== undefined) return fontBoldCache[fontName];
      let fontObj = null;
      try {
        if (commonObjs && typeof commonObjs.has === 'function' && commonObjs.has(fontName)) {
          fontObj = commonObjs.get(fontName);
        }
      } catch (e) {}
      const result = isFontNameBold(fontName, fontObj, styles[fontName]);
      fontBoldCache[fontName] = result;
      return result;
    }

    // Build raw positioned spans
    const spans = [];
    for (let idx = 0; idx < items.length; idx++) {
      const it = items[idx];
      if (!it || typeof it.str !== 'string') continue;
      const rawStr = it.str.replace(/\u00A0/g, ' ').replace(/\u037E/g, ';').replace(/\u00AD/g, '-');
      if (!rawStr.trim()) continue;

      const t = it.transform || [12, 0, 0, 12, 0, 0];
      const x = t[4];
      const y = t[5];
      const fontSize = Math.hypot(t[2], t[3]) || Math.abs(t[0]) || 12;
      const height = it.height || fontSize;
      const width = it.width || (rawStr.length * fontSize * 0.45);
      const isBold = checkBold(it.fontName);

      // Check underline intersection
      let isUnderlined = false;
      if (underlines && underlines.length > 0) {
        const yLow = y - Math.max(5.5, height * 0.48);
        const yHigh = y + Math.max(2.0, height * 0.16);
        const minOverlap = Math.min(Math.max(8, width * 0.35), 18);
        for (let ui = 0; ui < underlines.length; ui++) {
          const u = underlines[ui];
          if (u.y >= yLow && u.y <= yHigh) {
            const overlap = Math.min(x + width, u.xMax) - Math.max(x, u.xMin);
            if (overlap >= minOverlap) {
              isUnderlined = true;
              break;
            }
          }
        }
      }

      spans.push({
        orderIdx: idx,
        str: rawStr,
        x,
        xMax: x + width,
        y,
        width,
        height,
        fontSize,
        fontName: it.fontName || '',
        isBold,
        isUnderlined
      });
    }

    // Group spans into visual lines by Y coordinate (within vertical tolerance)
    const visualGroups = [];
    for (let i = 0; i < spans.length; i++) {
      const s = spans[i];
      let matched = null;
      let bestDist = Infinity;
      for (let g = 0; g < visualGroups.length; g++) {
        const grp = visualGroups[g];
        const tol = Math.max(4.5, Math.min(grp.fontSize, s.fontSize) * 0.45);
        const dist = Math.abs(grp.y - s.y);
        if (dist <= tol && dist < bestDist) {
          matched = grp;
          bestDist = dist;
        }
      }
      if (matched) {
        matched.spans.push(s);
        // Keep running average y anchored to first layer
        if (matched.spans.length <= 5) {
          matched.y = (matched.y * (matched.spans.length - 1) + s.y) / matched.spans.length;
        }
      } else {
        visualGroups.push({
          y: s.y,
          fontSize: s.fontSize,
          spans: [s]
        });
      }
    }

    // Sort visual lines top-to-bottom (PDF y descending)
    visualGroups.sort((a, b) => b.y - a.y);

    const visualLines = [];
    for (let g = 0; g < visualGroups.length; g++) {
      const grp = visualGroups[g];
      // Preserve stream order to detect overlaid duplicate layers (e.g., bold overlay at bottom of page stream)
      const inStreamOrder = [...grp.spans].sort((a, b) => a.orderIdx - b.orderIdx);

      // Partition into horizontal stream layers: a big backward X jump starts a new layer
      const layers = [];
      for (let i = 0; i < inStreamOrder.length; i++) {
        const sp = inStreamOrder[i];
        const curLayer = layers.length > 0 ? layers[layers.length - 1] : null;
        if (!curLayer || sp.x < curLayer.lastXMax - 15) {
          layers.push({
            spans: [sp],
            xMin: sp.x,
            xMax: sp.xMax,
            lastXMax: sp.xMax
          });
        } else {
          curLayer.spans.push(sp);
          curLayer.xMin = Math.min(curLayer.xMin, sp.x);
          curLayer.xMax = Math.max(curLayer.xMax, sp.xMax);
          curLayer.lastXMax = Math.max(curLayer.lastXMax, sp.xMax);
        }
      }

      // Deduplicate overlapping layers: if layer B overlaps layer A horizontally,
      // absorb layer B's bold/underline flags into layer A and drop duplicate text!
      const keptLayers = [];
      for (let li = 0; li < layers.length; li++) {
        const layer = layers[li];
        let absorbed = false;

        for (let ki = 0; ki < keptLayers.length; ki++) {
          const base = keptLayers[ki];
          const overlapW = Math.min(base.xMax, layer.xMax) - Math.max(base.xMin, layer.xMin);
          const layerW = Math.max(1, layer.xMax - layer.xMin);
          const baseW = Math.max(1, base.xMax - base.xMin);

          if (overlapW >= Math.min(layerW, baseW) * 0.28) {
            // Check whether this is truly an overlay (bold overlay or text overlap)
            const layerHasBold = layer.spans.some(s => s.isBold);
            const layerHasUnderline = layer.spans.some(s => s.isUnderlined);

            // Propagate bold/underline to overlapping spans in base layer
            for (let bs = 0; bs < base.spans.length; bs++) {
              const bSpan = base.spans[bs];
              const spOverlap = Math.min(bSpan.xMax, layer.xMax) - Math.max(bSpan.x, layer.xMin);
              if (spOverlap > 0 || overlapW >= baseW * 0.5) {
                // Any double-rendered/overlaid text in PDF is bold emphasis!
                bSpan.isBold = bSpan.isBold || layerHasBold || true;
                bSpan.isUnderlined = bSpan.isUnderlined || layerHasUnderline;
              }
            }
            absorbed = true;
            break;
          }
        }

        if (!absorbed) {
          keptLayers.push(layer);
        }
      }

      // Flatten remaining non-overlapping spans sorted left-to-right
      const finalSpans = [];
      keptLayers.forEach(l => l.spans.forEach(s => finalSpans.push(s)));
      finalSpans.sort((a, b) => a.x - b.x);

      if (finalSpans.length === 0) continue;

      // Build clean line text & segments with smart spacing
      let lineText = '';
      let boldChars = 0;
      let underlinedChars = 0;
      let totalChars = 0;
      const segments = [];

      for (let si = 0; si < finalSpans.length; si++) {
        const sp = finalSpans[si];
        let gap = 0;
        if (si > 0) {
          const prev = finalSpans[si - 1];
          gap = sp.x - prev.xMax;
          if (gap > Math.max(1.8, sp.fontSize * 0.16) && !lineText.endsWith(' ') && !sp.str.startsWith(' ')) {
            lineText += (gap >= 18) ? '   ' : ' ';
          }
        }
        lineText += sp.str;
        const cleanLen = sp.str.replace(/\s+/g, '').length;
        totalChars += cleanLen;
        if (sp.isBold) boldChars += cleanLen;
        if (sp.isUnderlined) underlinedChars += cleanLen;

        segments.push({
          text: sp.str,
          xMin: sp.x,
          xMax: sp.xMax,
          gapBefore: gap,
          isBold: sp.isBold,
          isUnderlined: sp.isUnderlined
        });
      }

      const trimmedText = normalizeText(lineText);
      if (!trimmedText) continue;

      const xMin = Math.min(...finalSpans.map(s => s.x));
      const xMax = Math.max(...finalSpans.map(s => s.xMax));
      const maxH = Math.max(...finalSpans.map(s => s.height));

      visualLines.push({
        type: 'text',
        text: trimmedText,
        rawJoinedText: lineText.trim(),
        segments,
        y: grp.y,
        yTop: grp.y + maxH * 0.85,
        yBottom: grp.y - maxH * 0.25,
        xMin,
        xMax,
        fontSize: grp.fontSize,
        boldChars,
        underlinedChars,
        totalChars,
        isBold: totalChars > 0 && (boldChars / totalChars) >= 0.45,
        isUnderlined: totalChars > 0 && (underlinedChars / totalChars) >= 0.35,
        isPageNumber: isStandalonePageNumber(trimmedText, grp.y, pageH),
        isImageCaption: false
      });
    }

    return visualLines;
  }

  // =========================================================================
  // PDF IMAGE GROUPING & CAPTION INCLUSION
  // =========================================================================

  function mergePageImageBoxes(rawImageBoxes, visualLines, viewport) {
    if (!rawImageBoxes || rawImageBoxes.length === 0) return [];
    const pageW = viewport ? viewport.width : 595;
    const pageH = viewport ? viewport.height : 842;

    // Sort top-to-bottom by yMax descending, then xMin ascending
    const boxes = rawImageBoxes.map(b => ({ ...b })).sort((a, b) => (b.yMax - a.yMax) || (a.xMin - b.xMin));

    // Check if there is any non-caption, non-page-number text line vertically separating two boxes
    function hasSeparatingText(boxA, boxB) {
      const upperBottom = Math.min(boxA.yMin, boxB.yMin);
      const lowerTop = Math.max(boxA.yMax, boxB.yMax);
      // Only separate if they don't vertically overlap
      const topBox = boxA.yMax >= boxB.yMax ? boxA : boxB;
      const botBox = topBox === boxA ? boxB : boxA;
      if (botBox.yMax >= topBox.yMin - 4) return false; // vertically overlapping or touching

      for (let i = 0; i < visualLines.length; i++) {
        const line = visualLines[i];
        if (line.isPageNumber || isImageCaptionLine(line.text)) continue;
        // Text line lies between topBox.yMin and botBox.yMax
        if (line.y < topBox.yMin + 2 && line.y > botBox.yMax - 2) {
          return true;
        }
      }
      return false;
    }

    const merged = [];
    for (let i = 0; i < boxes.length; i++) {
      const b = boxes[i];
      let didMerge = false;
      for (let j = 0; j < merged.length; j++) {
        const m = merged[j];
        const vOverlap = Math.min(m.yMax, b.yMax) - Math.max(m.yMin, b.yMin);
        const hGap = Math.max(0, Math.max(m.xMin - b.xMax, b.xMin - m.xMax));
        const vGap = Math.max(0, Math.max(m.yMin - b.yMax, b.yMin - m.yMax));

        // Merge side-by-side signs/images or stacked sub-parts with no text in between
        const sameRow = vOverlap >= -14 && hGap <= 190;
        const closeStack = vGap <= 14 && hGap <= 40;

        if ((sameRow || closeStack) && !hasSeparatingText(m, b)) {
          m.xMin = Math.min(m.xMin, b.xMin);
          m.yMin = Math.min(m.yMin, b.yMin);
          m.xMax = Math.max(m.xMax, b.xMax);
          m.yMax = Math.max(m.yMax, b.yMax);
          didMerge = true;
          break;
        }
      }
      if (!didMerge) {
        merged.push({ ...b });
      }
    }

    // Second pass: absorb any captions directly below each merged image box
    // (e.g. "Biển 1  Biển 2  Biển 3", "1  2", "Vạch 1  Vạch 2", "Đơn vị: m")
    for (let i = 0; i < merged.length; i++) {
      const img = merged[i];
      for (let li = 0; li < visualLines.length; li++) {
        const line = visualLines[li];
        if (line.isPageNumber) continue;
        if (!isImageCaptionLine(line.text)) continue;

        // Caption sits directly below image (within 30pt below img.yMin) and overlaps horizontally
        const belowDist = img.yMin - line.y;
        const hOverlap = Math.min(img.xMax + 25, line.xMax) - Math.max(img.xMin - 25, line.xMin);
        if (belowDist >= -6 && belowDist <= 32 && hOverlap > 0) {
          img.yMin = Math.max(0, Math.min(img.yMin, line.yBottom - 3));
          img.xMin = Math.max(0, Math.min(img.xMin, line.xMin - 4));
          img.xMax = Math.min(pageW, Math.max(img.xMax, line.xMax + 4));
          line.isImageCaption = true;
        }
      }
      // Small breathing padding for crisp crop
      img.xMin = Math.max(0, img.xMin - 4);
      img.yMin = Math.max(0, img.yMin - 4);
      img.xMax = Math.min(pageW, img.xMax + 4);
      img.yMax = Math.min(pageH, img.yMax + 4);
    }

    // Sort final merged images top-to-bottom
    merged.sort((a, b) => b.yMax - a.yMax);
    return merged;
  }

  // =========================================================================
  // NUMBERED-OPTION STREAM DETECTION & MULTI-OPTION LINE SPLITTING
  // =========================================================================

  function isNumberedQuestionStream(streamItems) {
    let cauCount = 0;
    let numOpt1Count = 0;
    let letterOptACount = 0;
    let seenCau = false;

    for (let i = 0; i < streamItems.length; i++) {
      const item = streamItems[i];
      if (!item || item.type !== 'text' || item.isPageNumber || item.isImageCaption) continue;
      const t = normalizeText(item.text);
      if (/^C[âa]u\s+\d+\s*\*?\s*[\.\:\)]/i.test(t)) {
        cauCount++;
        seenCau = true;
      } else if (seenCau) {
        if (/^1\s*[\.\)]\s*\S/.test(t)) numOpt1Count++;
        if (/^A\s*[\.\)\/\:]\s*\S/.test(t)) letterOptACount++;
      }
    }

    return cauCount >= 2 && numOpt1Count >= 2 && numOpt1Count > letterOptACount;
  }

  /**
   * Splits a horizontal line that contains multiple numbered options side-by-side,
   * e.g.:
   *   "1. Biển 1.      3. Biển 1 và biển 3."
   *   "1. Biển 1.   2. Biển 2.   3. Cả hai biển."
   * Preserves per-option bold and underline status from PDF segments when available!
   */
  function splitMultiNumberedLine(item) {
    const rawStr = item.rawJoinedText || item.text || '';
    const trimmed = normalizeText(item.text);
    const startMatch = /^([1-4])\s*[\.\)]\s*(.+)$/.exec(trimmed);
    if (!startMatch) return null;

    // Strategy 1: If PDF segments are available, use segment boundaries to keep exact bold/underline per option!
    if (Array.isArray(item.segments) && item.segments.length > 0) {
      // Reconstruct tokens while tracking each character's segment style
      const charStyles = [];
      let built = '';
      for (let si = 0; si < item.segments.length; si++) {
        const seg = item.segments[si];
        if (si > 0 && seg.gapBefore > 1.8 && !built.endsWith(' ') && !seg.text.startsWith(' ')) {
          const spacer = seg.gapBefore >= 18 ? '   ' : ' ';
          for (let k = 0; k < spacer.length; k++) {
            charStyles.push({ isBold: false, isUnderlined: false, gap: k === 0 ? seg.gapBefore : 0 });
          }
          built += spacer;
        }
        for (let ci = 0; ci < seg.text.length; ci++) {
          charStyles.push({
            isBold: seg.isBold,
            isUnderlined: seg.isUnderlined,
            gap: ci === 0 ? seg.gapBefore : 0
          });
        }
        built += seg.text;
      }

      // Find option markers: starts at index 0, plus any subsequent [2-4]. preceded by wide gap (>=14pt) or sentence period + space
      const markers = [];
      const firstM = /^\s*([1-4])\s*[\.\)]\s*/.exec(built);
      if (firstM) {
        markers.push({
          num: parseInt(firstM[1], 10),
          matchStart: 0,
          contentStart: firstM[0].length
        });

        const midRegex = /(?:(\s{2,})|([\.\!\?]\s+))([2-4])\s*[\.\)]\s+(?=[A-ZÀ-Ỹ0-9])/g;
        let m;
        while ((m = midRegex.exec(built)) !== null) {
          const optNum = parseInt(m[3], 10);
          const prevNum = markers[markers.length - 1].num;
          const markerPos = m.index + (m[1] ? m[1].length : m[2].length);
          const styleAt = charStyles[markerPos] || {};
          const hasWideGap = Boolean(m[1]) || (styleAt.gap && styleAt.gap >= 14);

          if (optNum > prevNum && (hasWideGap || Boolean(m[2]))) {
            markers.push({
              num: optNum,
              matchStart: markerPos,
              contentStart: m.index + m[0].length
            });
          }
        }
      }

      if (markers.length > 0) {
        const results = [];
        for (let mi = 0; mi < markers.length; mi++) {
          const cur = markers[mi];
          const endPos = (mi + 1 < markers.length) ? markers[mi + 1].matchStart : built.length;
          const optText = normalizeText(built.slice(cur.contentStart, endPos));
          if (!optText) continue;

          let bChars = 0;
          let uChars = 0;
          let tChars = 0;
          for (let p = cur.matchStart; p < endPos; p++) {
            const ch = built[p];
            if (ch && !/\s/.test(ch)) {
              tChars++;
              const st = charStyles[p];
              if (st && st.isBold) bChars++;
              if (st && st.isUnderlined) uChars++;
            }
          }

          results.push({
            num: cur.num,
            label: String(cur.num),
            text: optText,
            boldChars: bChars,
            underlinedChars: uChars,
            totalChars: tChars,
            isBold: tChars > 0 ? (bChars / tChars) >= 0.45 : Boolean(item.isBold),
            isUnderlined: tChars > 0 ? (uChars / tChars) >= 0.35 : Boolean(item.isUnderlined)
          });
        }
        return results;
      }
    }

    // Strategy 2: Plain text / DOCX fallback (split by wide spaces or ".  3. " pattern)
    const markers = [];
    const firstM = /^([1-4])\s*[\.\)]\s*/.exec(rawStr.trim());
    if (!firstM) return null;

    const workStr = rawStr.trim();
    markers.push({ num: parseInt(firstM[1], 10), matchStart: 0, contentStart: firstM[0].length });

    const midRegex = /(?:(\s{2,})|([\.\!\?]\s+))([2-4])\s*[\.\)]\s+(?=[A-ZÀ-Ỹ0-9])/g;
    let m;
    while ((m = midRegex.exec(workStr)) !== null) {
      const optNum = parseInt(m[3], 10);
      const prevNum = markers[markers.length - 1].num;
      if (optNum > prevNum) {
        const markerPos = m.index + (m[1] ? m[1].length : m[2].length);
        markers.push({
          num: optNum,
          matchStart: markerPos,
          contentStart: m.index + m[0].length
        });
      }
    }

    return markers.map((cur, mi) => {
      const endPos = (mi + 1 < markers.length) ? markers[mi + 1].matchStart : workStr.length;
      const optText = normalizeText(workStr.slice(cur.contentStart, endPos));
      const tChars = optText.replace(/\s+/g, '').length;
      return {
        num: cur.num,
        label: String(cur.num),
        text: optText,
        boldChars: item.isBold ? tChars : 0,
        underlinedChars: item.isUnderlined ? tChars : 0,
        totalChars: tChars,
        isBold: Boolean(item.isBold),
        isUnderlined: Boolean(item.isUnderlined)
      };
    }).filter(o => o.text.length > 0);
  }

  // =========================================================================
  // UNIFIED NUMBERED-OPTION QUESTION PARSER (PDF, DOCX, TXT)
  // =========================================================================

  function parseNumberedStream(streamItems, filename) {
    const questions = [];
    let currentCategory = filename ? filename.replace(/\.[^/.]+$/, '').toUpperCase() : 'TỔNG HỢP';
    let currentQ = null;
    let expectingChapterContinuation = false;

    const cauHeaderRegex = /^C[âa]u\s+(\d+)\s*(\*|\(\s*\*\s*\)|\(\s*điểm\s*liệt\s*\))?\s*[\.\:\)]\s*(.*)$/i;
    const explicitAnsRegex = /^(?:Đáp\s*án(?:\s*đúng)?|Answer|Key)\s*[:\-]?\s*(?:ý\s*)?([1-4])\b/i;

    function finalizeCurrentQuestion() {
      if (!currentQ) return;
      if (currentQ.options.length < 2) {
        currentQ = null;
        return;
      }

      // Sort options by numeric label (1, 2, 3, 4) to handle 2-column layouts like Câu 301/302
      currentQ.options.sort((a, b) => a.num - b.num);

      // Determine correct option
      let corrIdx = -1;
      let answerDetected = false;

      // 1. Explicit answer tag (e.g., "Đáp án: 2")
      if (currentQ.explicitAnswerNum !== null) {
        const idx = currentQ.options.findIndex(o => o.num === currentQ.explicitAnswerNum);
        if (idx !== -1) {
          corrIdx = idx;
          answerDetected = true;
        }
      }

      // 2. Inline marker inside option text (*, (Đáp án đúng), [Đúng])
      if (corrIdx === -1) {
        for (let i = 0; i < currentQ.options.length; i++) {
          const opt = currentQ.options[i];
          if (/(?:\(Đáp\s*án\s*đúng\)|\[Đúng\]|\(Đúng\)|\(True\))|\s\*$|^\*/i.test(opt.text)) {
            corrIdx = i;
            answerDetected = true;
            opt.text = opt.text
              .replace(/(?:\(Đáp\s*án\s*đúng\)|\[Đúng\]|\(Đúng\)|\(True\))/gi, '')
              .replace(/^\*\s*|\s*\*$/g, '')
              .trim();
            break;
          }
        }
      }

      // 3. Evaluate bold & underline ratios per option
      if (corrIdx === -1) {
        const scored = currentQ.options.map((opt, idx) => {
          const t = Math.max(1, opt.totalChars);
          const boldRatio = opt.boldChars / t;
          const underRatio = opt.underlinedChars / t;
          const isB = opt.isBold || boldRatio >= 0.45;
          const isU = opt.isUnderlined || underRatio >= 0.30;
          return { idx, isB, isU, boldRatio, underRatio };
        });

        const underlinedOpts = scored.filter(s => s.isU);
        const boldOpts = scored.filter(s => s.isB);

        if (underlinedOpts.length === 1) {
          // Single underlined option -> highest confidence (even breaks multi-bold ties on same line like Câu 301/302/352!)
          corrIdx = underlinedOpts[0].idx;
          answerDetected = true;
        } else if (boldOpts.length === 1) {
          // Single bold option -> high confidence
          corrIdx = boldOpts[0].idx;
          answerDetected = true;
        } else if (boldOpts.length > 1) {
          // Multiple options bolded on same line: prefer underlined among them, else highest score
          const bothBU = boldOpts.filter(s => s.isU);
          if (bothBU.length === 1) {
            corrIdx = bothBU[0].idx;
            answerDetected = true;
          } else {
            boldOpts.sort((a, b) => (b.underRatio * 2 + b.boldRatio) - (a.underRatio * 2 + a.boldRatio));
            corrIdx = boldOpts[0].idx;
            answerDetected = true;
          }
        } else if (underlinedOpts.length > 1) {
          underlinedOpts.sort((a, b) => b.underRatio - a.underRatio);
          corrIdx = underlinedOpts[0].idx;
          answerDetected = true;
        }
      }

      if (corrIdx === -1) {
        corrIdx = 0;
      }

      const rawQText = currentQ.questionLines.join(' ');
      let cleanQ = cleanDisplayText(rawQText)
        .replace(/^C[âa]u\s*\d+\s*\*?\s*[\.\:\)]?\s*/i, '')
        .replace(/^\(\s*điểm\s*liệt\s*\)\s*/i, '')
        .trim();

      const qObj = {
        id: 'q_num_' + currentQ.originalNum + '_' + questions.length + '_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
        originalNum: currentQ.originalNum,
        questionText: cleanQ,
        rawQText: `Câu ${currentQ.originalNum}. ${rawQText}`,
        category: currentQ.category,
        optionStyle: 'number',
        isCritical: currentQ.explicitCritical,
        answerDetected,
        images: currentQ.images || [],
        pendingImages: currentQ.pendingImages || [],
        options: currentQ.options.map((o, idx) => ({
          label: String(o.num),
          origLabel: String(o.num),
          text: cleanDisplayText(o.text),
          isCorrect: idx === corrIdx
        })),
        correctIndex: corrIdx
      };

      questions.push(qObj);
      currentQ = null;
    }

    for (let i = 0; i < streamItems.length; i++) {
      const item = streamItems[i];
      if (!item) continue;

      // Image item: attach to currently open question (skip cover images before Câu 1)
      if (item.type === 'image') {
        if (currentQ) {
          if (item.dataUrl) {
            currentQ.images.push(item.dataUrl);
          } else {
            currentQ.pendingImages.push(item);
          }
        }
        continue;
      }

      if (item.type !== 'text' || item.isPageNumber || item.isImageCaption) continue;

      const t = normalizeText(item.text);
      if (!t || isImageCaptionLine(t)) continue;

      // Check for chapter / section header (e.g. "CHƯƠNG I. QUY ĐỊNH CHUNG...")
      if (isCategoryHeader(t)) {
        finalizeCurrentQuestion();
        currentCategory = t;
        expectingChapterContinuation = true;
        continue;
      }

      // Wrapped 2nd line of an ALL-CAPS chapter header (e.g., "GIAO THÔNG ĐƯỜNG BỘ")
      if (expectingChapterContinuation && !cauHeaderRegex.test(t)) {
        const isAllCapsLine = t.length < 100 && t === t.toUpperCase() && /[A-ZÀ-Ỹ]/.test(t);
        if (isAllCapsLine) {
          currentCategory = normalizeText(currentCategory + ' ' + t);
          continue;
        }
      }
      expectingChapterContinuation = false;

      // Check for new question header ("Câu 1. ...", "Câu 507: ...", "Câu 512.Theo...")
      const mCau = cauHeaderRegex.exec(t);
      if (mCau) {
        finalizeCurrentQuestion();
        const qNum = parseInt(mCau[1], 10);
        const starMarker = mCau[2] || '';
        const stemRest = (mCau[3] || '').trim();
        currentQ = {
          originalNum: qNum,
          category: currentCategory,
          questionLines: stemRest ? [stemRest] : [],
          options: [],
          images: [],
          pendingImages: [],
          explicitAnswerNum: null,
          explicitCritical: Boolean(starMarker) || /điểm\s*liệt/i.test(stemRest)
        };
        continue;
      }

      // Skip front matter (pages 1–3: Title, BIÊN SOẠN, LỜI NÓI ĐẦU) until first Câu
      if (!currentQ) continue;

      // Check for explicit answer line (e.g. "Đáp án: 2")
      const mExp = explicitAnsRegex.exec(t);
      if (mExp) {
        currentQ.explicitAnswerNum = parseInt(mExp[1], 10);
        continue;
      }

      // Check for numbered option line ("1. ...", "2. ...", "1. Biển 1.  3. Biển 1 và biển 3.")
      const splitOpts = splitMultiNumberedLine(item);
      if (splitOpts && splitOpts.length > 0) {
        // Sanity check: make sure option number isn't a duplicate of an already-added option
        // (unless we haven't seen that option number yet)
        const firstOptNum = splitOpts[0].num;
        const alreadyHasFirst = currentQ.options.some(o => o.num === firstOptNum);
        const expectedNext = currentQ.options.length === 0 ? 1 : currentQ.options[currentQ.options.length - 1].num + 1;

        if (!alreadyHasFirst && (firstOptNum === expectedNext || firstOptNum <= 4)) {
          for (let oi = 0; oi < splitOpts.length; oi++) {
            const opt = splitOpts[oi];
            if (!currentQ.options.some(o => o.num === opt.num)) {
              currentQ.options.push(opt);
            }
          }
          continue;
        }
      }

      // Continuation line of question stem or last option
      if (currentQ.options.length === 0) {
        currentQ.questionLines.push(t);
      } else {
        const lastOpt = currentQ.options[currentQ.options.length - 1];
        // Handle mid-word break like "đường b" + "ộ"
        const joiner = (/[a-zà-ỹ]$/i.test(lastOpt.text) && /^[à-ỹộốồổỗớờởỡợáàảãạéèẻẽẹíìỉĩịóòỏõọúùủũụýỳỷỹỵđ]/i.test(t) && /\s[a-zà-ỹ]$/i.test(lastOpt.text))
          ? ''
          : ' ';
        lastOpt.text = lastOpt.text + joiner + t;
        const addChars = t.replace(/\s+/g, '').length;
        lastOpt.totalChars += addChars;
        lastOpt.boldChars += (typeof item.boldChars === 'number') ? item.boldChars : (item.isBold ? addChars : 0);
        lastOpt.underlinedChars += (typeof item.underlinedChars === 'number') ? item.underlinedChars : (item.isUnderlined ? addChars : 0);
        if (item.isBold && (lastOpt.boldChars / Math.max(1, lastOpt.totalChars)) >= 0.45) {
          lastOpt.isBold = true;
        }
        if (item.isUnderlined && (lastOpt.underlinedChars / Math.max(1, lastOpt.totalChars)) >= 0.30) {
          lastOpt.isUnderlined = true;
        }
      }
    }

    finalizeCurrentQuestion();

    return enrichDrivingMetadata(questions, filename);
  }

  // =========================================================================
  // DRIVING LICENSE METADATA ENRICHMENT (60 CÂU ĐIỂM LIỆT + CHAPTERS)
  // =========================================================================

  function isDrivingLicenseBank(questions, filename) {
    if (!Array.isArray(questions) || questions.length === 0) return false;
    const fname = String(filename || '');
    if (/600|sát\s*hạch|sat\s*hach|lái\s*xe|lai\s*xe|gplx|bằng\s*lái|bang\s*lai|hạng\s*[bc]|_c1_/i.test(fname) && questions.length >= 20) {
      return true;
    }
    let hits = 0;
    const sample = questions.slice(0, Math.min(80, questions.length));
    for (let i = 0; i < sample.length; i++) {
      const q = sample[i];
      const hay = `${q.questionText || ''} ${q.category || ''}`;
      if (/giao thông đường bộ|giao thong duong bo|xe cơ giới|xe co gioi|người lái xe|biển báo|bien bao|sa hình|sa hinh|nồng độ cồn|đường cao tốc|làn đường/i.test(hay)) {
        hits++;
      }
    }
    return hits >= Math.min(10, Math.ceil(sample.length * 0.35));
  }

  function getDrivingChapterForNum(num, chapterRanges = DRIVING_CHAPTER_RANGES) {
    if (!Array.isArray(chapterRanges)) return null;
    for (let i = 0; i < chapterRanges.length; i++) {
      const r = chapterRanges[i];
      if (r && num >= r.min && num <= r.max) return r.name;
    }
    return null;
  }

  function getQuestionChapterIndex(question, chapterRanges = DRIVING_CHAPTER_RANGES) {
    if (!question) return 0;
    // 1. Prefer category header classification when explicitly labeled with chapter / topic
    const cat = normalizeText(question.category || '');
    if (/chương\s+(?:vi|6)\b|giải\s+thế\s+sa\s+hình|sa\s+hình/i.test(cat)) return 5;
    if (/chương\s+(?:v|5)\b|báo\s+hiệu\s+đường\s+bộ|biển\s+báo/i.test(cat)) return 4;
    if (/chương\s+(?:iv|4)\b|cấu\s+tạo/i.test(cat)) return 3;
    if (/chương\s+(?:iii|3)\b|kỹ\s+thuật\s+lái/i.test(cat)) return 2;
    if (/chương\s+(?:ii|2)\b|văn\s+hóa|đạo\s+đức/i.test(cat)) return 1;
    if (/chương\s+(?:i|1)\b|quy\s+định\s+chung|quy\s+tắc\s+giao\s+thông/i.test(cat)) return 0;

    // 2. Fallback to question number range for the active bank group
    if (typeof question.originalNum === 'number' && Array.isArray(chapterRanges)) {
      for (let i = 0; i < chapterRanges.length; i++) {
        const r = chapterRanges[i];
        if (r && question.originalNum >= r.min && question.originalNum <= r.max) return i;
      }
    }
    return 0;
  }

  function enrichDrivingMetadata(questions, filename) {
    if (!Array.isArray(questions) || questions.length === 0) return questions;
    const isDriving = isDrivingLicenseBank(questions, filename);
    const bankGroup = isDriving ? detectDrivingBankGroup(questions, filename) : null;
    const chapterRanges = bankGroup ? bankGroup.chapterRanges : DRIVING_CHAPTER_RANGES;
    const use600CriticalTable = isDriving && bankGroup && bankGroup.code === 'CAR_600';

    return questions.map(q => {
      const explicitCrit = Boolean(q.isCritical) || /(?:điểm\s*liệt|\(\s*\*\s*\))/i.test(q.rawQText || '');
      const officialCrit = use600CriticalTable && OFFICIAL_60_CRITICAL_NUMS.has(q.originalNum);
      let category = q.category;
      if (isDriving && (!category || !/^CHƯƠNG\s+[IVX\d]/i.test(category))) {
        const autoCat = getDrivingChapterForNum(q.originalNum, chapterRanges);
        if (autoCat) category = autoCat;
      }

      let fixedOptions = q.options;
      let fixedCorrectIndex = q.correctIndex;
      // Known upstream PDF formatting defect in 600-cau-hoi-C1-dap-an-in-dam.pdf (Page 69, Câu 302):
      // Both "2. Biển 2 và biển 3." and "4. Biển 1 và biển 2." are bolded in one overlay text run.
      // Per QCVN 41:2024, Biển 1 (P.103a) + Biển 2 (P.107) prohibit trucks; Biển 3 (P.108) only prohibits trailers.
      if (
        (isDriving || q.optionStyle === 'number') &&
        Array.isArray(q.options) &&
        /^biển\s+nào\s+cấm\s+xe\s+ô\s+tô\s+tải\??$/i.test(normalizeText(q.questionText || ''))
      ) {
        const b12Idx = q.options.findIndex(o => o && /^biển\s+1\s+và\s+biển\s+2\.?$/i.test(normalizeText(o.text || '')));
        const b23Idx = q.options.findIndex(o => o && /^biển\s+2\s+và\s+biển\s+3\.?$/i.test(normalizeText(o.text || '')));
        if (b12Idx !== -1 && b23Idx !== -1 && q.correctIndex !== b12Idx) {
          fixedCorrectIndex = b12Idx;
          fixedOptions = q.options.map((o, idx) => ({ ...o, isCorrect: idx === b12Idx }));
        }
      }

      return {
        ...q,
        category,
        options: fixedOptions,
        correctIndex: fixedCorrectIndex,
        isCritical: explicitCrit || officialCrit
      };
    });
  }

  // =========================================================================
  // OPTION SHUFFLING SAFETY & C1 EXAM BUILDER / GRADER
  // =========================================================================

  function shouldShuffleOptions(question) {
    if (!question || !Array.isArray(question.options)) return false;
    // Numbered driving options (1, 2, 3, 4) often say "Ý 1 và ý 2", "Cả hai ý trên", "Cả ba ý trên"
    if (question.optionStyle === 'number') return false;
    const positionalRef = /(?:ý\s*[1-4]|cả\s*(?:hai|ba|bốn|2|3|4)\s*ý|tất\s*cả\s*(?:các\s*)?(?:ý|nhận\s*định|phương\s*án)\s*trên)/i;
    if (question.options.some(o => o && positionalRef.test(o.text || ''))) {
      return false;
    }
    return true;
  }

  function shuffleArray(array) {
    const clone = [...array];
    for (let i = clone.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [clone[i], clone[j]] = [clone[j], clone[i]];
    }
    return clone;
  }

  /**
   * Builds a driving license mock exam strictly matching official Cục CSGT (Thông tư 12/2025/TT-BCA)
   * computer exam software, with Smart Anti-Repeat coverage:
   *  - Enforces official bank group compatibility (250 -> A1/A; 300 -> B1; 600 -> B/C1/C/D/BE-DE)
   *  - Prioritizes unseen / least-seen questions in EVERY chapter and in the critical pool
   *    (via options.seenCounts) so consecutive mock exams cover 100% of the bank without skipping edge questions
   *  - Picks 1 random critical question + exact per-chapter non-critical quotas
   *  - Arranges final exam questions strictly in CSGT chapter order (Ch.I -> Ch.II -> Ch.III -> Ch.IV -> Ch.V -> Ch.VI)
   *    while shuffling randomly WITHIN each chapter so the critical question slot stays unpredictable.
   */
  function buildDrivingExamQuestions(bank, filename, licenseCode = 'C1', options = {}) {
    if (!Array.isArray(bank) || bank.length === 0) return [];

    const seenCounts = (options && options.seenCounts && typeof options.seenCounts === 'object')
      ? options.seenCounts
      : {};
    const wrongIdSet = new Set(
      options && Array.isArray(options.wrongIds)
        ? options.wrongIds
        : (options && options.wrongIds instanceof Set ? [...options.wrongIds] : [])
    );

    const enriched = enrichDrivingMetadata(bank, filename);
    const isDriving = isDrivingLicenseBank(enriched, filename);
    const bankGroup = isDriving ? detectDrivingBankGroup(enriched, filename) : DRIVING_BANK_GROUPS.CAR_600;
    const eligibleCodes = bankGroup.eligibleClasses;
    const requestedProfile = getLicenseProfile(licenseCode);
    const effectiveCode = (isDriving && !eligibleCodes.includes(requestedProfile.code))
      ? detectDefaultLicenseClass(enriched, filename)
      : requestedProfile.code;
    const profile = getLicenseProfile(effectiveCode);
    const chapterRanges = bankGroup.chapterRanges || DRIVING_CHAPTER_RANGES;

    const targetCount = Math.min(profile.totalQuestions, enriched.length);
    const criticalPool = enriched.filter(q => q.isCritical);
    const normalPool = enriched.filter(q => !q.isCritical);

    const selected = [];
    const usedIds = new Set();

    function pickFrom(pool, count) {
      if (count <= 0) return 0;
      const candidates = pool.filter(q => !usedIds.has(q.id));
      if (candidates.length === 0) return 0;

      // Group candidates by how many times they have appeared in prior mock exams (0, 1, 2, ...)
      const tiers = new Map();
      for (let i = 0; i < candidates.length; i++) {
        const q = candidates[i];
        const cnt = Math.max(0, Number(seenCounts[q.id]) || 0);
        if (!tiers.has(cnt)) tiers.set(cnt, []);
        tiers.get(cnt).push(q);
      }

      const sortedKeys = Array.from(tiers.keys()).sort((a, b) => a - b);
      const orderedCandidates = [];
      for (let kIdx = 0; kIdx < sortedKeys.length; kIdx++) {
        const tierCount = sortedKeys[kIdx];
        const bucket = tiers.get(tierCount);
        if (tierCount > 0 && wrongIdSet.size > 0) {
          // On repeat rounds (tier >= 1), slightly prioritize previously-missed questions first
          const wrongPart = shuffleArray(bucket.filter(q => wrongIdSet.has(q.id)));
          const otherPart = shuffleArray(bucket.filter(q => !wrongIdSet.has(q.id)));
          wrongPart.forEach(q => orderedCandidates.push(q));
          otherPart.forEach(q => orderedCandidates.push(q));
        } else {
          shuffleArray(bucket).forEach(q => orderedCandidates.push(q));
        }
      }

      const take = orderedCandidates.slice(0, count);
      take.forEach(q => {
        usedIds.add(q.id);
        selected.push(q);
      });
      return take.length;
    }

    // 1. Always include 1 random critical question (câu điểm liệt) if available in bank
    if (criticalPool.length > 0) {
      pickFrom(criticalPool, 1);
    }

    // 2. Follow official chapter quotas when full driving bank structure is present
    if (isDriving && enriched.length >= 160) {
      for (let ci = 0; ci < 6; ci++) {
        const quota = (profile.chapterQuotas && typeof profile.chapterQuotas[ci] === 'number')
          ? profile.chapterQuotas[ci]
          : 0;
        if (quota <= 0) continue;
        const bucket = normalPool.filter(q => getQuestionChapterIndex(q, chapterRanges) === ci);
        pickFrom(bucket, quota);
      }
    }

    // 3. Top up any remaining slots randomly from non-critical questions, then any unused
    if (selected.length < targetCount) {
      pickFrom(normalPool, targetCount - selected.length);
    }
    if (selected.length < targetCount) {
      pickFrom(enriched, targetCount - selected.length);
    }

    // 4. Official CSGT computer exam order: sort by Chapter I -> VI,
    //    shuffling randomly WITHIN each chapter so the critical question position is unpredictable.
    if (isDriving) {
      const chapterBuckets = [[], [], [], [], [], []];
      selected.forEach(q => {
        const ci = Math.max(0, Math.min(5, getQuestionChapterIndex(q, chapterRanges)));
        chapterBuckets[ci].push(q);
      });
      const ordered = [];
      for (let ci = 0; ci < chapterBuckets.length; ci++) {
        if (chapterBuckets[ci].length > 0) {
          shuffleArray(chapterBuckets[ci]).forEach(q => ordered.push(q));
        }
      }
      return ordered;
    }

    return shuffleArray(selected);
  }

  function buildC1ExamQuestions(bank, filename) {
    return buildDrivingExamQuestions(bank, filename, 'C1');
  }

  /**
   * Grades a Vietnam driving license mock exam for any license class.
   * Passing condition (Thông tư 12/2025/TT-BCA):
   *   - correct >= profile.passScore (capped to total)
   *   - AND 0 wrong/unanswered critical questions (câu điểm liệt)
   */
  function gradeDrivingExam(questions, examAnswers, elapsedSec, licenseCode = 'C1') {
    const profile = getLicenseProfile(licenseCode);
    const total = questions.length;
    const passScore = Math.min(profile.passScore, total);
    let correct = 0;
    let unanswered = 0;
    const criticalResults = [];
    const userAnswers = [];

    for (let i = 0; i < total; i++) {
      const q = questions[i];
      const selectedIndex = (examAnswers && typeof examAnswers[i] === 'number') ? examAnswers[i] : -1;
      let targetCorrectIdx = q.correctIndex;
      if (typeof targetCorrectIdx !== 'number' || targetCorrectIdx < 0 || targetCorrectIdx >= q.options.length) {
        targetCorrectIdx = q.options.findIndex(o => o && o.isCorrect === true);
        if (targetCorrectIdx === -1) targetCorrectIdx = 0;
      }

      if (selectedIndex === -1) unanswered++;
      const isCorrect = selectedIndex === targetCorrectIdx;
      if (isCorrect) correct++;

      if (q.isCritical) {
        criticalResults.push({
          examIndex: i + 1,
          originalNum: q.originalNum,
          questionId: q.id,
          isCorrect,
          unanswered: selectedIndex === -1
        });
      }

      userAnswers.push({
        questionId: q.id,
        selectedIndex,
        isCorrect,
        correctIndex: targetCorrectIdx
      });
    }

    const wrong = total - correct;
    const criticalWrong = criticalResults.filter(c => !c.isCorrect);
    const passed = (correct >= passScore) && (criticalWrong.length === 0);

    let failReason = '';
    if (!passed) {
      const critLabels = criticalWrong.map(c => `Câu ${c.examIndex}`).join(', ');
      if (criticalWrong.length > 0 && correct >= passScore) {
        failReason = `Đủ số câu đúng (${correct}/${total}) nhưng RỚT TRỰC TIẾP vì sai câu điểm liệt (${critLabels})!`;
      } else if (criticalWrong.length > 0 && correct < passScore) {
        failReason = `Chưa đủ điểm (${correct}/${total}, cần tối thiểu ${passScore}/${total}) và sai câu điểm liệt (${critLabels})!`;
      } else {
        failReason = `Chưa đủ số câu đúng (${correct}/${total}, cần tối thiểu ${passScore}/${total} câu để đạt ${profile.shortLabel || profile.label}).`;
      }
    }

    return {
      licenseCode: profile.code,
      licenseLabel: profile.shortLabel || profile.label,
      total,
      correct,
      wrong,
      unanswered,
      passScore,
      passed,
      failReason,
      criticalResults,
      criticalWrong,
      elapsedSec: typeof elapsedSec === 'number' ? elapsedSec : 0,
      userAnswers
    };
  }

  function gradeC1Exam(questions, examAnswers, elapsedSec) {
    return gradeDrivingExam(questions, examAnswers, elapsedSec, 'C1');
  }

  // =========================================================================
  // VERIFIED DRIVING SPEED MNEMONIC & EXPLANATION ENGINE (Câu 144 – 157)
  // Verified 100% against the official 2025 600-question driving bank
  // =========================================================================

  function getSpeedTipExplanation(question) {
    if (!question || !question.questionText) return null;
    const qText = normalizeText(question.questionText);
    const opts = Array.isArray(question.options) ? question.options : [];
    if (opts.length === 0) return null;

    let corrIdx = typeof question.correctIndex === 'number'
      ? question.correctIndex
      : opts.findIndex(o => o && o.isCorrect === true);
    if (corrIdx < 0 || corrIdx >= opts.length) {
      corrIdx = opts.findIndex(o => o && o.isCorrect === true);
    }
    if (corrIdx < 0) return null;

    const correctOpt = opts[corrIdx];
    const correctLabel = String(correctOpt.origLabel || correctOpt.label || (corrIdx + 1));
    const correctText = normalizeText(correctOpt.text || '');

    // 1. Xe gắn máy / xe máy chuyên dùng => 40 km/h (Câu 144)
    if (/xe\s+gắn\s+máy/i.test(qText) && /tốc\s+độ.*tối\s+đa/i.test(qText) && /\b40\s*km\/h/i.test(correctText)) {
      return {
        tag: 'Mẹo tốc độ · Xe gắn máy',
        formula: 'Gặp câu hỏi tốc độ tối đa của xe gắn máy / xe máy chuyên dùng → Chọn ngay 40 km/h.',
        rule: 'Bản chất: Xe máy chuyên dùng, xe gắn máy và các loại xe tương tự có tốc độ khai thác tối đa 40 km/h trên đường bộ (trừ đường cao tốc).'
      };
    }

    // 2. Trong khu vực đông dân cư + Đường đôi => Luôn chọn đáp án 1 (Câu 145, 148)
    if (/trong\s+khu\s+vực\s+đông\s+dân\s+cư/i.test(qText) && /đường\s+đôi/i.test(qText) && /tốc\s+độ/i.test(qText) && correctLabel === '1') {
      return {
        tag: 'Mẹo tốc độ · Trong khu đông dân cư',
        formula: 'Trong khu vực đông dân cư gặp "Đường đôi" → Luôn chọn đáp án 1.',
        rule: 'Bản chất: Trong khu đông dân cư, đường đôi (hoặc đường một chiều từ 2 làn xe cơ giới trở lên) cho phép tốc độ tối đa 60 km/h đối với ô tô, mô tô (trừ xe gắn máy/xe máy chuyên dùng tối đa 40 km/h).'
      };
    }

    // 3. Trong khu vực đông dân cư + Đường hai chiều => Có số 28 chọn 2, không có số 28 chọn 1 (Câu 146, 147)
    if (/trong\s+khu\s+vực\s+đông\s+dân\s+cư/i.test(qText) && /đường\s+(?:hai|2)\s+chiều/i.test(qText) && /tốc\s+độ/i.test(qText)) {
      const has28 = /\b28\b/.test(qText);
      if (has28 && correctLabel === '2') {
        return {
          tag: 'Mẹo tốc độ · Trong khu đông dân cư',
          formula: 'Trong khu đông dân cư + Đường hai chiều + đề bài CÓ số 28 → Chọn đáp án 2 (50 km/h).',
          rule: 'Bản chất: Đường hai chiều (hoặc đường một chiều có 1 làn xe cơ giới) trong khu đông dân cư cho phép tốc độ tối đa 50 km/h.'
        };
      }
      if (!has28 && correctLabel === '1') {
        return {
          tag: 'Mẹo tốc độ · Trong khu đông dân cư',
          formula: 'Trong khu đông dân cư + Đường hai chiều + đề bài KHÔNG có số 28 → Chọn đáp án 1.',
          rule: 'Bản chất: Đường hai chiều trong khu đông dân cư cho phép ô tô tải và ô tô chở người trên 28 chỗ chạy tối đa 50 km/h (xe gắn máy, xe máy chuyên dùng chỉ tối đa 40 km/h).'
        };
      }
    }

    // 4. Ngoài khu vực đông dân cư + Đường đôi => Số chủ đạo 10 (Câu 149–152)
    if (/ngoài\s+khu\s+vực\s+đông\s+dân\s+cư/i.test(qText) && /đường\s+đôi/i.test(qText)) {
      const mSpeed = /\b(90|80|70|60)\s*km\/h/i.exec(qText);
      if (mSpeed) {
        const speed = parseInt(mSpeed[1], 10);
        const firstDigit = Math.floor(speed / 10);
        const computed = 10 - firstDigit;
        if (String(computed) === correctLabel) {
          return {
            tag: 'Mẹo tốc độ · Khẩu quyết "10 đôi – 9 chiều"',
            formula: `Ngoài khu đông dân cư + Đường đôi lấy số chủ đạo 10, bỏ số 0 của ${speed} km/h còn ${firstDigit} → 10 − ${firstDigit} = ${computed} → Chọn đáp án ${computed}.`,
            rule: 'Bản chất: Trên đường đôi ngoài khu đông dân cư, 4 nhóm phương tiện xếp cố định từ nhanh đến chậm theo thứ tự 1 → 4 tương ứng 90 – 80 – 70 – 60 km/h.'
          };
        }
      }
    }

    // 5. Ngoài khu vực đông dân cư + Đường hai chiều => Số chủ đạo 9 (Câu 153–156)
    if (/ngoài\s+khu\s+vực\s+đông\s+dân\s+cư/i.test(qText) && /đường\s+(?:hai|2)\s+chiều/i.test(qText)) {
      const mSpeed = /\b(80|70|60|50)\s*km\/h/i.exec(qText);
      if (mSpeed) {
        const speed = parseInt(mSpeed[1], 10);
        const firstDigit = Math.floor(speed / 10);
        const computed = 9 - firstDigit;
        if (String(computed) === correctLabel) {
          return {
            tag: 'Mẹo tốc độ · Khẩu quyết "10 đôi – 9 chiều"',
            formula: `Ngoài khu đông dân cư + Đường hai chiều lấy số chủ đạo 9, bỏ số 0 của ${speed} km/h còn ${firstDigit} → 9 − ${firstDigit} = ${computed} → Chọn đáp án ${computed}.`,
            rule: 'Bản chất: Trên đường hai chiều ngoài khu đông dân cư, 4 nhóm phương tiện xếp cố định theo thứ tự 1 → 4 tương ứng 80 – 70 – 60 – 50 km/h (thấp hơn đường đôi 10 km/h).'
          };
        }
      }
    }

    // 6. Xe chở hàng 4 bánh có gắn động cơ => 50 km/h (Câu 157)
    if (!/khu\s+vực\s+đông\s+dân\s+cư/i.test(qText) && /\b50\s*km\/h/i.test(qText) && /loại\s+xe\s+nào/i.test(qText) && /chở\s+hàng\s+(?:bốn|4)\s+bánh/i.test(correctText)) {
      return {
        tag: 'Mẹo tốc độ · Xe 4 bánh có gắn động cơ',
        formula: 'Hỏi loại xe chạy tối đa 50 km/h (không nêu khu dân cư) → Chọn "Xe chở hàng bốn bánh có gắn động cơ".',
        rule: 'Bản chất: Xe gắn máy / xe máy chuyên dùng tối đa 40 km/h; xe chở người 4 bánh có gắn động cơ tối đa 30 km/h; xe chở hàng 4 bánh có gắn động cơ tối đa 50 km/h.'
      };
    }

    return null;
  }

  // =========================================================================
  // THEORY COMPARISON EXPLANATIONS (Luật TTATGTĐB 2024 · Text-only pairs)
  // Explains concise differences between easily-confused theory questions.
  // =========================================================================

  function getTheoryComparisonExplanation(question) {
    if (!question || !question.questionText) return null;

    const qText = normalizeText(question.questionText);
    // Skip visual sign / traffic diagram questions (biển báo / sa hình)
    const hasImages = Array.isArray(question.images) && question.images.length > 0;
    if (hasImages && /(?:biển\s+nào|gặp\s+biển|các\s+biển|sa\s+hình|hướng\s+mũi\s+tên|thứ\s+tự\s+các\s+xe|xe\s+nào\s+(?:được\s+quyền\s+đi\s+trước|vi\s+phạm|phải\s+nhường|đỗ\s+vi\s+phạm)|hình\s+dưới\s+đây|trong\s+hình)/i.test(qText)) {
      return null;
    }
    if (hasImages && typeof question.originalNum === 'number' && question.originalNum > 300) {
      return null;
    }
    const opts = Array.isArray(question.options) ? question.options : [];
    if (opts.length === 0) return null;

    let corrIdx = typeof question.correctIndex === 'number'
      ? question.correctIndex
      : opts.findIndex(o => o && o.isCorrect === true);
    if (corrIdx < 0 || corrIdx >= opts.length) {
      corrIdx = opts.findIndex(o => o && o.isCorrect === true);
    }
    if (corrIdx < 0) return null;

    const correctOpt = opts[corrIdx];
    const correctText = normalizeText(correctOpt.text || '');

    // --- 1. Phần đường xe chạy vs Làn đường (Câu 1, 2) ---
    if (/phần\s+của\s+đường\s+bộ\s+được\s+sử\s+dụng\s+cho\s+phương\s+tiện/i.test(qText) && /phần\s+đường\s+xe\s+chạy/i.test(correctText)) {
      return {
        tag: 'Phân biệt nhanh · Phần đường vs Làn đường',
        formula: 'Hỏi chung "phần của đường bộ cho xe đi lại" → Phần đường xe chạy. Khác với "Làn đường" là phần chia nhỏ theo chiều dọc của phần đường xe chạy.',
        rule: 'Luật TTATGTĐB 2024: Phần đường xe chạy (lớn) gồm một hoặc nhiều làn đường (nhỏ) chia theo chiều dọc.'
      };
    }
    if (/^làn\s+đường\s+là\s+gì/i.test(qText)) {
      return {
        tag: 'Phân biệt nhanh · Làn đường vs Phần đường',
        formula: '"Làn đường" luôn gắn với cụm từ "chia theo chiều dọc" và "đủ chiều rộng cho xe chạy an toàn". Khác với "Phần đường xe chạy" là toàn bộ bề mặt cho xe lưu thông.',
        rule: 'Luật TTATGTĐB 2024: Làn đường là một phần của phần đường xe chạy chia theo chiều dọc.'
      };
    }

    // --- 2. Dải phân cách vs Vạch kẻ đường (Câu 4, 5) ---
    if (/^dải\s+phân\s+cách\s+được\s+lắp\s+đặt/i.test(qText)) {
      return {
        tag: 'Phân biệt nhanh · Dải phân cách vs Vạch kẻ đường',
        formula: 'Dải phân cách dùng để tách 2 chiều xe chạy hoặc tách riêng xe cơ giới với xe thô sơ. Khác với "Vạch kẻ đường" chỉ vạch phân chia làn, hướng đi và vị trí dừng.',
        rule: 'Mẹo nhớ: Dải phân cách = phân chia CHIỀU hoặc LOẠI XE; Vạch kẻ đường = phân chia LÀN và VỊ TRÍ.'
      };
    }
    if (/^vạch\s+kẻ\s+đường\s+là\s+gì/i.test(qText)) {
      return {
        tag: 'Phân biệt nhanh · Vạch kẻ đường vs Dải phân cách',
        formula: 'Vạch kẻ đường chỉ sự phân chia LÀN đường, hướng đi, vị trí dừng lại. Khác với "Dải phân cách" là bộ phận tách 2 chiều chạy hoặc tách xe cơ giới với xe thô sơ.',
        rule: 'Luật TTATGTĐB 2024: Vạch kẻ đường là báo hiệu ở mặt đường để phân làn và hướng dẫn vị trí dừng.'
      };
    }

    // --- 3. Người lái xe vs Người ĐK phương tiện vs Người tham gia GT vs Người ĐK giao thông (Câu 6, 7, 11, 12, 13) ---
    if (/^người\s+lái\s+xe\s+được\s+hiểu/i.test(qText)) {
      return {
        tag: 'Phân biệt nhanh · Người lái xe vs Người ĐK phương tiện',
        formula: '"Người lái xe" hẹp nhất: CHỈ là người điều khiển xe cơ giới. Khác với "Người điều khiển phương tiện" (gồm cả xe thô sơ, xe máy chuyên dùng) và "Người điều khiển giao thông" (CSGT).',
        rule: 'Luật TTATGTĐB 2024: Người lái xe = người điều khiển xe cơ giới.'
      };
    }
    if (/^người\s+điều\s+khiển\s+phương\s+tiện\s+tham\s+gia\s+giao\s+thông\s+đường\s+bộ\s+(?:được\s+hiểu|gồm\s+những\s+đối\s+tượng)/i.test(qText)) {
      return {
        tag: 'Phân biệt nhanh · Người ĐK phương tiện vs Người lái xe',
        formula: '"Người điều khiển phương tiện" gồm đủ 3 nhóm: xe cơ giới + xe thô sơ + xe máy chuyên dùng. Rộng hơn "Người lái xe" (chỉ xe cơ giới) và khác "Người điều khiển giao thông" (CSGT).',
        rule: 'Luật TTATGTĐB 2024: Khác với "Người tham gia giao thông" (có thêm người đi bộ, người dẫn dắt vật nuôi).'
      };
    }
    if (/^người\s+tham\s+gia\s+giao\s+thông\s+đường\s+bộ\s+gồm/i.test(qText)) {
      return {
        tag: 'Phân biệt nhanh · Người tham gia GT vs Người ĐK phương tiện',
        formula: '"Người tham gia giao thông" là khái niệm rộng nhất: gồm cả người điều khiển, người ngồi trên xe, người đi bộ và người dẫn dắt vật nuôi (chọn Cả hai ý trên).',
        rule: 'Luật TTATGTĐB 2024: Rộng hơn "Người điều khiển phương tiện" (chỉ gồm người trực tiếp cầm lái).'
      };
    }
    if (/^người\s+điều\s+khiển\s+giao\s+thông\s+đường\s+bộ\s+được\s+hiểu/i.test(qText)) {
      return {
        tag: 'Phân biệt nhanh · Người ĐK giao thông vs Người ĐK phương tiện',
        formula: '"Người điều khiển giao thông" KHÔNG phải tài xế — mà là Cảnh sát giao thông và người được giao nhiệm vụ hướng dẫn giao thông.',
        rule: 'Đừng nhầm với "Người điều khiển phương tiện" (người lái xe cơ giới, xe thô sơ, xe máy chuyên dùng).'
      };
    }

    // --- 4. Xe cơ giới vs Xe thô sơ vs Phương tiện GTĐB (Câu 8, 9, 10) ---
    if (/nhóm\s+phương\s+tiện\s+nào\s+là\s+xe\s+cơ\s+giới/i.test(qText)) {
      return {
        tag: 'Phân biệt nhanh · Xe cơ giới vs Xe thô sơ (Luật 2024)',
        formula: 'Theo Luật 2024, XE GẮN MÁY (và xe 4 bánh có gắn động cơ) thuộc Xe cơ giới. Khác với xe đạp máy, xe đạp điện thuộc Xe thô sơ.',
        rule: 'Lưu ý: Xe máy chuyên dùng tách thành nhóm riêng, không xếp vào xe cơ giới.'
      };
    }
    if (/nhóm\s+phương\s+tiện\s+nào\s+là\s+xe\s+thô\s+sơ/i.test(qText)) {
      return {
        tag: 'Phân biệt nhanh · Xe thô sơ vs Xe cơ giới (Luật 2024)',
        formula: 'Xe thô sơ gồm xe đạp, XE ĐẠP MÁY, XE ĐẠP ĐIỆN, xích lô, xe lăn, xe vật nuôi kéo. Đừng nhầm với "xe gắn máy" (đã xếp vào Xe cơ giới theo Luật 2024).',
        rule: 'Luật TTATGTĐB 2024: Xe đạp điện = xe thô sơ; Xe gắn máy = xe cơ giới.'
      };
    }
    if (/^phương\s+tiện\s+giao\s+thông\s+đường\s+bộ\s+gồm\s+những\s+loại\s+nào/i.test(qText)) {
      return {
        tag: 'Phân biệt nhanh · Phương tiện giao thông đường bộ',
        formula: 'Khái niệm tổng hợp lớn nhất: bao gồm cả Xe cơ giới + Xe thô sơ + Xe máy chuyên dùng (chọn Cả hai ý trên).',
        rule: 'Khác với câu hỏi riêng từng nhóm "xe cơ giới" hay "xe thô sơ".'
      };
    }

    // --- 5. Dừng xe vs Đỗ xe (Câu 14, 15) ---
    if (/^dừng\s+xe\s+được\s+hiểu/i.test(qText)) {
      return {
        tag: 'Phân biệt nhanh · Dừng xe vs Đỗ xe',
        formula: 'DỪNG XE là đứng yên TẠM THỜI, không tắt máy và không rời vị trí lái (trừ lúc mở cửa/xếp dỡ nhưng phải kéo phanh đỗ). Khác với "Đỗ xe" là đứng yên KHÔNG giới hạn thời gian.',
        rule: 'Mẹo nhớ: Dừng = tạm thời, không rời lái; Đỗ = không giới hạn thời gian, được rời xe sau khi kéo phanh đỗ.'
      };
    }
    if (/^đỗ\s+xe\s+được\s+hiểu/i.test(qText)) {
      return {
        tag: 'Phân biệt nhanh · Đỗ xe vs Dừng xe',
        formula: 'ĐỖ XE là đứng yên KHÔNG GIỚI HẠN THỜI GIAN, được rời khỏi xe sau khi dùng phanh đỗ (đỗ trên dốc phải đánh lái về lề và chèn bánh). Khác với "Dừng xe" chỉ đứng tạm thời.',
        rule: 'Mẹo nhớ: Đỗ = không giới hạn thời gian; Dừng = tạm thời.'
      };
    }

    // --- 6. Đua xe: Khi nào được phép vs Xử lý đua xe trái phép (Câu 21, 22) ---
    if (/tổ\s+chức\s+đua\s+xe\s+được\s+phép\s+thực\s+hiện/i.test(qText)) {
      return {
        tag: 'Phân biệt nhanh · Đua xe được phép vs Đua xe trái phép',
        formula: 'Câu này hỏi KHI NÀO ĐƯỢC PHÉP tổ chức đua xe → chỉ khi có cơ quan có thẩm quyền cấp phép. Khác với câu hỏi xử lý hành vi đua xe trái phép (hành chính hoặc hình sự).',
        rule: 'Luật TTATGTĐB 2024: Nghiêm cấm đua xe trái phép; chỉ tổ chức khi được cấp phép hợp pháp.'
      };
    }
    if (/hành\s+vi\s+đua\s+xe\s+trái\s+phép\s+bị\s+xử\s+lý/i.test(qText)) {
      return {
        tag: 'Phân biệt nhanh · Xử lý đua xe trái phép',
        formula: 'Đua xe trái phép tùy mức độ có thể bị xử lý HÀNH CHÍNH HOẶC HÌNH SỰ (không chỉ phạt hành chính).',
        rule: 'Khác với câu hỏi điều kiện tổ chức đua xe hợp pháp (phải được cơ quan có thẩm quyền cấp phép).'
      };
    }

    // --- 7. Nồng độ cồn & Ma túy (Câu 23, 24, 25, 26) ---
    if (/trong\s+máu\s+hoặc\s+hơi\s+thở\s+có\s+nồng\s+độ\s+cồn\s+có\s+bị\s+nghiêm\s+cấm/i.test(qText)) {
      return {
        tag: 'Phân biệt nhanh · Quy định nồng độ cồn',
        formula: 'Luật 2024 cấm tuyệt đối người điều khiển phương tiện có nồng độ cồn (> 0) trong máu hoặc hơi thở. Khác với câu hỏi hình thức xử phạt (phạt tiền + tước/trừ điểm GPLX).',
        rule: 'Câu điểm liệt: Đã uống rượu bia thì tuyệt đối không lái xe.'
      };
    }
    if (/luật\s+phòng\s+chống\s+tác\s+hại\s+của\s+rượu,\s*bia.*đối\s+tượng\s+nào/i.test(qText)) {
      return {
        tag: 'Phân biệt nhanh · Đối tượng cấm rượu bia khi tham gia GT',
        formula: 'Chỉ cấm NGƯỜI ĐIỀU KHIỂN phương tiện (ô tô, mô tô, xe đạp, xe gắn máy) — KHÔNG cấm người ngồi sau hay người đi bộ.',
        rule: 'Câu điểm liệt: Chú ý xe đạp cũng thuộc nhóm phương tiện bị cấm khi có cồn.'
      };
    }
    if (/trong\s+(?:cơ\s+thể\s+có\s+chất\s+ma\s+túy|máu\s+hoặc\s+hơi\s+thở\s+có\s+nồng\s+độ\s+cồn)\s+thì\s+bị\s+áp\s+dụng\s+hình\s+thức\s+xử\s+phạt/i.test(qText)) {
      return {
        tag: 'Phân biệt nhanh · Xử phạt cồn & ma túy',
        formula: 'Hỏi về HÌNH THỨC XỬ PHẠT đối với cồn/ma túy → áp dụng đồng thời cả phạt tiền và tước/trừ điểm GPLX (chọn Cả hai ý trên).',
        rule: 'Cả 2 câu xử phạt ma túy (Câu 23) và nồng độ cồn (Câu 25) đều là câu điểm liệt.'
      };
    }

    // --- 8. Hiệu lực báo hiệu: Người ĐKGT vs Biển tạm thời (Câu 38, 39) ---
    if (/hiệu\s+lệnh\s+của\s+người\s+điều\s+khiển\s+giao\s+thông\s+trái\s+với/i.test(qText)) {
      return {
        tag: 'Phân biệt nhanh · Thứ tự hiệu lực báo hiệu',
        formula: 'Người điều khiển giao thông (CSGT) có hiệu lực CAO NHẤT, vượt trên đèn tín hiệu và biển báo. Khác với câu so sánh biển cố định và biển tạm thời (ưu tiên biển tạm thời).',
        rule: 'Thứ tự ưu tiên Luật 2024: 1. Người ĐKGT → 2. Đèn tín hiệu → 3. Biển báo (tạm thời > cố định) → 4. Vạch kẻ đường.'
      };
    }
    if (/vừa\s+có\s+biển\s+báo\s+hiệu\s+đặt\s+cố\s+định\s+vừa\s+có\s+biển\s+báo\s+hiệu\s+tạm\s+thời/i.test(qText)) {
      return {
        tag: 'Phân biệt nhanh · Biển tạm thời vs Biển cố định',
        formula: 'Khi biển cố định và biển tạm thời khác nhau → luôn chấp hành BIỂN TẠM THỜI (dùng khi thi công, phân luồng đột xuất).',
        rule: 'Thứ tự ưu tiên Luật 2024: Người ĐKGT > Đèn > Biển tạm thời > Biển cố định > Vạch kẻ đường.'
      };
    }

    // --- 9. Đi làn đường: Tốc độ thấp hơn vs Phân làn cơ giới/thô sơ (Câu 43, 44, 79) ---
    if (/di\s+chuyển\s+với\s+tốc\s+độ\s+thấp\s+hơn\s+phải\s+đi/i.test(qText)) {
      return {
        tag: 'Phân biệt nhanh · Xe chạy chậm vs Làn xe cơ giới',
        formula: 'Xe chạy TỐC ĐỘ THẤP HƠN phải đi về BÊN PHẢI. Đừng nhầm với câu hỏi làn xe cơ giới so với xe thô sơ (xe cơ giới đi làn bên TRÁI).',
        rule: 'Luật TTATGTĐB 2024: Tốc độ thấp đi bên phải; trên đường phân làn thì thô sơ bên phải trong cùng, cơ giới bên trái.'
      };
    }
    if (/vạch\s+kẻ\s+phân\s+làn\s+đường.*(?:xe\s+cơ\s+giới.*đi\s+trên\s+làn|xe\s+thô\s+sơ\s+và\s+xe\s+cơ\s+giới)/i.test(qText)) {
      return {
        tag: 'Phân biệt nhanh · Làn xe cơ giới vs Xe thô sơ',
        formula: 'Khi phân làn theo loại xe: Xe cơ giới, xe máy chuyên dùng đi làn BÊN TRÁI; xe thô sơ đi làn BÊN PHẢI TRONG CÙNG. Khác với câu hỏi xe chạy tốc độ thấp hơn (đi bên phải).',
        rule: 'Luật TTATGTĐB 2024: Làn trái cho xe cơ giới, làn phải trong cùng cho xe thô sơ.'
      };
    }

    // --- 10. Còi & Đèn xin vượt trong khu đông dân cư (Câu 48, 49, 51, 80) ---
    if (/trong\s+khu\s+đông\s+dân\s+cư.*được\s+sử\s+dụng\s+còi\s+trong\s+thời\s+gian\s+nào/i.test(qText)) {
      return {
        tag: 'Phân biệt nhanh · Khung giờ còi 05h–22h vs 22h–05h',
        formula: 'Câu này hỏi khung giờ ĐƯỢC dùng còi → từ 05 giờ đến 22 giờ. Ngược lại, từ 22 giờ hôm trước đến 05 giờ sáng hôm sau cấm còi (khi xin vượt chỉ được dùng đèn).',
        rule: 'Luật TTATGTĐB 2024: Cấm dùng còi từ 22h đến 05h tại khu đông dân cư, cơ sở khám chữa bệnh.'
      };
    }
    if (/22\s+giờ\s+ngày\s+hôm\s+trước\s+đến\s+05\s+giờ.*nếu\s+cần\s+vượt/i.test(qText)) {
      return {
        tag: 'Phân biệt nhanh · Xin vượt ban đêm vs Ban ngày',
        formula: 'Từ 22h đến 05h trong đô thị/khu đông dân cư bị cấm còi → xin vượt CHỈ ĐƯỢC báo hiệu bằng ĐÈN. Khác với xin vượt thông thường (được dùng đèn hoặc còi).',
        rule: 'Luật TTATGTĐB 2024: Khung giờ 05h–22h mới được dùng còi trong khu đông dân cư.'
      };
    }
    if (/muốn\s+vượt\s+xe\s+phía\s+trước.*xe\s+mô\s+tô\s+phải\s+có\s+tín\s+hiệu/i.test(qText)) {
      return {
        tag: 'Phân biệt nhanh · Tín hiệu xin vượt chung vs Ban đêm',
        formula: 'Hỏi xin vượt NÓI CHUNG (không nêu khung giờ đêm 22h–05h) → báo hiệu nhấp nháy đèn phía trước HOẶC còi. Nếu nêu khung 22h–05h trong khu dân cư thì CHỈ dùng đèn.',
        rule: 'Luật TTATGTĐB 2024: Xin vượt ban ngày dùng đèn hoặc còi; ban đêm trong đô thị chỉ dùng đèn.'
      };
    }
    if (/sử\s+dụng\s+đèn\s+như\s+thế\s+nào.*khu\s+đông\s+dân\s+cư\s+có\s+hệ\s+thống\s+chiếu\s+sáng/i.test(qText)) {
      return {
        tag: 'Phân biệt nhanh · Đèn chiếu gần (cốt) vs Đèn pha',
        formula: 'Qua khu đông dân cư có đèn đường (hoặc khi gặp xe ngược chiều, đi trong hầm đường bộ) → CHỈ bật đèn chiếu gần (đèn cốt), không bật đèn chiếu xa gây chói mắt.',
        rule: 'Luật TTATGTĐB 2024: Cấm bật đèn chiếu xa trong khu đông dân cư có hệ thống chiếu sáng đang hoạt động.'
      };
    }

    // --- 11. Xe sau xin vượt: Đủ điều kiện vs KHÔNG đủ điều kiện (Câu 45, 81, 110 vs Câu 82) ---
    if (/xe\s+sau\s+xin\s+vượt.*nếu\s+không\s+đủ\s+điều\s+kiện\s+an\s+toàn/i.test(qText)) {
      return {
        tag: 'Phân biệt nhanh · Nhường vượt: Xi-nhan TRÁI vs PHẢI',
        formula: 'KHÔNG đủ điều kiện an toàn để xe sau vượt → bật tín hiệu RẼ TRÁI báo chưa được vượt. Ngược lại, khi ĐỦ điều kiện an toàn thì giảm tốc độ, bật tín hiệu RẼ PHẢI và đi sát lề phải.',
        rule: 'Quy định mới Luật TTATGTĐB 2024: Rẽ trái = chưa được vượt; Rẽ phải = mời vượt.'
      };
    }
    if (/(?:xe\s+sau\s+xin\s+vượt.*nếu\s+đủ\s+điều\s+kiện\s+an\s+toàn|có\s+xe\s+xin\s+vượt.*nếu\s+đủ\s+điều\s+kiện\s+an\s+toàn|giảm\s+tốc\s+độ,\s*có\s+tín\s+hiệu\s+rẽ\s+phải\s+và\s+đi\s+sát)/i.test(qText)) {
      return {
        tag: 'Phân biệt nhanh · Nhường vượt: Xi-nhan PHẢI vs TRÁI',
        formula: 'Khi ĐỦ điều kiện an toàn cho xe sau vượt → giảm tốc độ, bật tín hiệu RẼ PHẢI và đi sát lề phải. Ngược lại, nếu KHÔNG an toàn thì bật tín hiệu RẼ TRÁI báo chưa được vượt.',
        rule: 'Quy định mới Luật TTATGTĐB 2024: Rẽ phải = cho vượt; Rẽ trái = báo chưa được vượt.'
      };
    }

    // --- 12. Vượt xe bên phải ngoại lệ (Câu 109) ---
    if (/được\s+phép\s+vượt\s+xe\s+khác\s+về\s+bên\s+phải/i.test(qText)) {
      return {
        tag: 'Phân biệt nhanh · Ngoại lệ vượt bên phải',
        formula: 'Nguyên tắc chung luôn vượt bên trái (Câu 46). CHỈ được vượt bên phải khi xe trước bật tín hiệu/đang rẽ trái, hoặc xe chuyên dùng đang làm việc trên đường không thể vượt bên trái.',
        rule: 'Luật TTATGTĐB 2024: Không được vượt phải trong các tình huống thông thường.'
      };
    }

    // --- 13. Khoảng cách dừng, đỗ xe trên phố: 0,25m vs 20m (Câu 60, 61) ---
    if (/bánh\s+xe\s+gần\s+nhất\s+không\s+được\s+cách\s+xa\s+lề\s+đường/i.test(qText)) {
      return {
        tag: 'Phân biệt nhanh · Mốc 0,25 m vs 20 m khi dừng đỗ',
        formula: 'Khoảng cách từ bánh xe đến LỀ ĐƯỜNG / VỈA HÈ tối đa là 0,25 mét. Đừng nhầm với khoảng cách tối thiểu 20 mét đối với ô tô đang đỗ ngược chiều trên đường phố hẹp.',
        rule: 'Luật TTATGTĐB 2024: Cách lề ≤ 0,25 m; cách xe đỗ ngược chiều trên phố hẹp ≥ 20 m.'
      };
    }
    if (/dừng,\s*đỗ\s+xe\s+trên\s+đường\s+phố\s+hẹp.*ngược\s+chiều/i.test(qText)) {
      return {
        tag: 'Phân biệt nhanh · Mốc 20 m vs 0,25 m khi dừng đỗ',
        formula: 'Đỗ trên đường phố hẹp phải cách ô tô đang đỗ NGƯỢC CHIỀU tối thiểu 20 mét. Khác với khoảng cách sát lề đường/vỉa hè (không quá 0,25 mét).',
        rule: 'Luật TTATGTĐB 2024: Cách xe đỗ ngược chiều ≥ 20 m để tránh gây tắc nghẽn.'
      };
    }

    // --- 14. Chở 2 người (dưới 12 tuổi) vs Miễn mũ bảo hiểm (dưới 06 tuổi) (Câu 69, 75) ---
    if (/được\s+phép\s+chở\s+tối\s+đa\s+hai\s+người\s+trong\s+những\s+trường\s+hợp\s+nào/i.test(qText)) {
      return {
        tag: 'Phân biệt nhanh · Mốc tuổi trẻ em 12 tuổi vs 06 tuổi',
        formula: 'Được chở tối đa 2 người (kẹp 3) với trẻ em DƯỚI 12 TUỔI (Luật 2024 giảm từ 14 xuống 12 tuổi), người bệnh cấp cứu, áp giải, người già yếu/khuyết tật. Khác với mốc miễn mũ bảo hiểm là DƯỚI 06 TUỔI.',
        rule: 'Luật TTATGTĐB 2024: Chở thêm người = trẻ dưới 12 tuổi; miễn mũ bảo hiểm = trẻ dưới 06 tuổi.'
      };
    }
    if (/trẻ\s+em\s+dưới\s+06\s+tuổi.*xử\s+phạt\s+vi\s+phạm\s+hành\s+chính/i.test(qText)) {
      return {
        tag: 'Phân biệt nhanh · Xử phạt không đội mũ bảo hiểm',
        formula: 'Người ngồi sau không đội mũ bảo hiểm (trừ trẻ dưới 06 tuổi, cấp cứu, áp giải) → xử phạt CẢ NGƯỜI LÁI LẪN NGƯỜI ĐƯỢC CHỞ.',
        rule: 'Lưu ý: Miễn mũ bảo hiểm áp dụng cho trẻ dưới 06 tuổi (khác mốc chở 2 người là dưới 12 tuổi).'
      };
    }

    // --- 15. Lùi xe: Nơi tầm nhìn che khuất vs Thao tác lùi chung (Câu 85, 86, 246) ---
    if (/muốn\s+lùi\s+xe\s+ở\s+nơi\s+có\s+tầm\s+nhìn\s+bị\s+che\s+khuất/i.test(qText)) {
      return {
        tag: 'Phân biệt nhanh · Lùi nơi khuất tầm nhìn vs Lùi thông thường',
        formula: 'Đề bài có cụm "tầm nhìn bị che khuất" → KHÔNG ĐƯỢC LÙI XE. Khác với câu hỏi thao tác lùi xe nói chung (quan sát hai bên, phía sau, bật tín hiệu lùi).',
        rule: 'Câu điểm liệt · Luật TTATGTĐB 2024: Cấm lùi xe ở nơi tầm nhìn bị che khuất.'
      };
    }
    if (/^khi\s+lùi\s+xe,\s*người\s+(?:điều\s+khiển|lái\s+xe)/i.test(qText)) {
      return {
        tag: 'Phân biệt nhanh · Thao tác lùi xe vs Nơi cấm lùi',
        formula: 'Câu này hỏi thao tác lùi xe BÌNH THƯỜNG → quan sát 2 bên, phía sau, có tín hiệu lùi và chỉ lùi khi an toàn. Nếu đề thêm "tầm nhìn bị che khuất" thì chọn Không được lùi xe.',
        rule: 'Câu điểm liệt · Luật TTATGTĐB 2024: Luôn có tín hiệu lùi và quan sát đủ 3 hướng.'
      };
    }

    // --- 16. Nhường đường giao nhau: Không vòng xuyến vs Có vòng xuyến vs Đường nhánh (Câu 91, 92, 93, 253) ---
    if (/không\s+có\s+báo\s+hiệu\s+đi\s+theo\s+vòng\s+xuyến.*nhường\s+đường/i.test(qText)) {
      return {
        tag: 'Phân biệt nhanh · Không vòng xuyến vs Có vòng xuyến',
        formula: 'KHÔNG có báo hiệu đi theo vòng xuyến → nhường xe đến từ BÊN PHẢI. Ngược lại, CÓ báo hiệu vòng xuyến → nhường xe đến từ BÊN TRÁI.',
        rule: 'Câu điểm liệt · Mẹo nhớ: "Không xuyến nhường PHẢI – Có xuyến nhường TRÁI".'
      };
    }
    if (/có\s+báo\s+hiệu\s+đi\s+theo\s+vòng\s+xuyến.*nhường\s+đường/i.test(qText)) {
      return {
        tag: 'Phân biệt nhanh · Có vòng xuyến vs Không vòng xuyến',
        formula: 'CÓ báo hiệu đi theo vòng xuyến → nhường xe đến từ BÊN TRÁI. Ngược lại, KHÔNG có vòng xuyến → nhường xe đến từ BÊN PHẢI.',
        rule: 'Câu điểm liệt · Mẹo nhớ: "Có xuyến nhường TRÁI – Không xuyến nhường PHẢI".'
      };
    }
    if (/(?:đường\s+không\s+ưu\s+tiên,\s*đường\s+nhánh\s+phải\s+nhường|đi\s+từ\s+đường\s+nhánh\s+ra\s+đường\s+chính)/i.test(qText)) {
      return {
        tag: 'Phân biệt nhanh · Đường nhánh vs Giao nhau đồng cấp',
        formula: 'Từ đường không ưu tiên / đường nhánh ra đường chính → phải nhường xe trên đường ưu tiên từ BẤT KỲ HƯỚNG NÀO TỚI (không áp dụng quy tắc trái/phải của giao nhau đồng cấp).',
        rule: 'Câu điểm liệt · Luật TTATGTĐB 2024: Xe trên đường chính/đường ưu tiên luôn được đi trước.'
      };
    }

    // --- 17. Xe ưu tiên: KHÔNG phát tín hiệu vs ĐANG phát tín hiệu (Câu 97, 98) ---
    if (/cảnh\s+sát\s+giao\s+thông\s+không\s+phát\s+tín\s+hiệu\s+ưu\s+tiên/i.test(qText)) {
      return {
        tag: 'Phân biệt nhanh · Xe ưu tiên KHÔNG phát vs ĐANG phát tín hiệu',
        formula: 'Xe CSGT KHÔNG phát tín hiệu ưu tiên → ĐƯỢC VƯỢT khi bảo đảm an toàn. Trái ngược với câu xe cứu thương ĐANG phát tín hiệu ưu tiên (KHÔNG được vượt).',
        rule: 'Câu điểm liệt · Luật TTATGTĐB 2024: Chỉ cấm vượt khi xe ưu tiên đang phát tín hiệu đi làm nhiệm vụ.'
      };
    }
    if (/cứu\s+thương\s+đang\s+phát\s+tín\s+hiệu\s+ưu\s+tiên/i.test(qText)) {
      return {
        tag: 'Phân biệt nhanh · Xe ưu tiên ĐANG phát vs KHÔNG phát tín hiệu',
        formula: 'Xe cứu thương ĐANG phát tín hiệu ưu tiên → KHÔNG ĐƯỢC VƯỢT (phải giảm tốc, nép phải hoặc dừng nhường đường). Khác với câu xe CSGT không phát tín hiệu (được vượt khi an toàn).',
        rule: 'Câu điểm liệt · Luật TTATGTĐB 2024: Phải nhường đường ngay khi xe ưu tiên phát tín hiệu.'
      };
    }

    // --- 18. Đường ngang đường sắt (Câu 99, 100, 101) ---
    if (/đường\s+ngang\s+không\s+có\s+người\s+gác,\s*chắn\s+đường\s+bộ/i.test(qText)) {
      return {
        tag: 'Phân biệt nhanh · Đường sắt không rào chắn vs Có rào chắn',
        formula: 'Không có người gác/chắn/chuông/đèn → dừng bên phải trước vạch dừng, QUAN SÁT HAI PHÍA, không có tàu mới đi qua. Khác với khi có đèn đỏ/chuông/chắn đóng thì bắt buộc dừng chờ.',
        rule: 'Luật TTATGTĐB 2024: Phương tiện đường sắt luôn có quyền ưu tiên tuyệt đối tại đường ngang.'
      };
    }
    if (/hư\s+hỏng,\s*bị\s+tai\s+nạn\s+trên\s+đường\s+ngang/i.test(qText)) {
      return {
        tag: 'Phân biệt nhanh · Sự cố trên đường sắt',
        formula: 'Xe bị hỏng/mắc kẹt không di chuyển được trên đường sắt → ưu tiên hàng đầu là NGAY LẬP TỨC BÁO HIỆU ĐỂ DỪNG TÀU và bảo đảm an toàn.',
        rule: 'Luật TTATGTĐB 2024: Báo hiệu dừng tàu kịp thời để tránh tai nạn đường sắt.'
      };
    }

    // --- 19. Đường cao tốc: Nhập làn vs Ra khỏi vs Làn dừng khẩn cấp vs Sự cố 150m (Câu 112, 114, 116, 117, 248, 249, 250) ---
    if (/xe\s+ưu\s+tiên\s+đi\s+làm\s+nhiệm\s+vụ\s+khẩn\s+cấp\s+được\s+đi\s+ngược\s+chiều/i.test(qText)) {
      return {
        tag: 'Phân biệt nhanh · Làn dừng khẩn cấp trên cao tốc',
        formula: 'Xe ưu tiên làm nhiệm vụ khẩn cấp CHỈ được đi ngược chiều trên LÀN DỪNG XE KHẨN CẤP. Khác với xe thường: không được chạy vào làn này khi ùn tắc (Câu 116) và chỉ dừng khi gặp sự cố (Câu 250).',
        rule: 'Luật TTATGTĐB 2024: Quy định chặt chẽ việc sử dụng làn dừng khẩn cấp trên cao tốc.'
      };
    }
    if (/gặp\s+sự\s+cố\s+kỹ\s+thuật\s+trên\s+đường\s+cao\s+tốc/i.test(qText)) {
      return {
        tag: 'Phân biệt nhanh · Mốc 150 m khi gặp sự cố trên cao tốc',
        formula: 'Xe hỏng trên cao tốc không vào được làn khẩn cấp → bật đèn khẩn cấp và đặt biển/đèn cảnh báo phía sau tối thiểu 150 MÉT (mốc mới của Luật 2024).',
        rule: 'Khác với trong hầm đường bộ (đưa vào vị trí dừng khẩn cấp, đặt cảnh báo khoảng cách an toàn).'
      };
    }
    if (/ùn\s+tắc\s+trên\s+đường\s+cao\s+tốc\s+có\s+làn\s+dừng\s+xe\s+khẩn\s+cấp/i.test(qText)) {
      return {
        tag: 'Phân biệt nhanh · Chạy vs Dừng ở làn khẩn cấp cao tốc',
        formula: 'Khi ùn tắc trên cao tốc, xe thường KHÔNG được chạy vào làn dừng khẩn cấp. Làn này chỉ dành cho xe gặp sự cố/khẩn cấp (Câu 250) hoặc xe ưu tiên làm nhiệm vụ (Câu 112).',
        rule: 'Luật TTATGTĐB 2024: Giữ thông thoáng làn dừng khẩn cấp cho lực lượng cứu hộ, cứu nạn.'
      };
    }
    if (/nhập\s+vào\s+(?:làn\s+đường\s+của\s+)?đường\s+cao\s+tốc/i.test(qText)) {
      return {
        tag: 'Phân biệt nhanh · Nhập vào vs Ra khỏi đường cao tốc',
        formula: 'NHẬP VÀO cao tốc: nhường đường xe trên cao tốc, đi trên LÀN TĂNG TỐC rồi mới nhập làn. Ngược lại, RA KHỎI cao tốc: chuyển dần sang phải vào LÀN GIẢM TỐC rồi mới ra.',
        rule: 'Luật TTATGTĐB 2024: Vào dùng làn tăng tốc; Ra dùng làn giảm tốc.'
      };
    }
    if (/ra\s+khỏi\s+đường\s+cao\s+tốc/i.test(qText)) {
      return {
        tag: 'Phân biệt nhanh · Ra khỏi vs Nhập vào đường cao tốc',
        formula: 'RA KHỎI cao tốc: tìm biển "lối ra", chuyển dần sang làn bên phải, đi vào LÀN GIẢM TỐC trước khi rời cao tốc. Ngược lại, NHẬP VÀO phải dùng LÀN TĂNG TỐC.',
        rule: 'Nếu đã lỡ vượt quá lối ra, tuyệt đối không lùi mà đi tiếp đến lối ra kế tiếp (Câu 115).'
      };
    }

    // --- 20. Độ tuổi lái xe theo Luật 2024 (Câu 118–123) ---
    if (/tuổi\s+tối\s+đa\s+của\s+người\s+lái\s+xe\s+ô\s+tô\s+chở\s+người.*trên\s+29\s+chỗ/i.test(qText)) {
      return {
        tag: 'Phân biệt nhanh · Tuổi TỐI ĐA vs TỐI THIỂU lái xe > 29 chỗ',
        formula: 'Câu này hỏi tuổi TỐI ĐA → Nam đủ 57 tuổi, Nữ đủ 55 tuổi (Luật 2024 tăng từ 55/50 lên 57/55). Đừng nhầm với Câu 120 hỏi tuổi TỐI THIỂU hạng D là 27 tuổi.',
        rule: 'Luật TTATGTĐB 2024: Hạng D (>29 chỗ, giường nằm) tối thiểu 27 tuổi, tối đa Nam 57 / Nữ 55.'
      };
    }
    if (/theo\s+quy\s+định\s+về\s+độ\s+tuổi.*(?:hạng\s+C1|3\.500\s*kg|125\s*cm3|hạng\s+D2|hạng\s+D\b)/i.test(qText)) {
      return {
        tag: 'Phân biệt nhanh · Bảng độ tuổi cấp GPLX (Luật 2024)',
        formula: 'Bậc thang độ tuổi tối thiểu: 16 tuổi (xe gắn máy) → 18 tuổi (A1, A, B, C1) → 21 tuổi (C, BE) → 24 tuổi (D1, D2) → 27 tuổi (D: >29 chỗ, giường nằm).',
        rule: 'Lưu ý: C1 là 18 tuổi, D2 (16–29 chỗ) là 24 tuổi, D (>29 chỗ) là 27 tuổi (khác tuổi tối đa 57/55).'
      };
    }
    if (/người\s+đủ\s+16\s+tuổi\s+đến\s+dưới\s+18\s+tuổi/i.test(qText)) {
      return {
        tag: 'Phân biệt nhanh · Độ tuổi 16–18 vs Đủ 18 tuổi',
        formula: 'Đủ 16 đến dưới 18 tuổi CHỈ được lái XE GẮN MÁY (dung tích < 50 cm³ hoặc công suất điện ≤ 4 kW). Từ đủ 18 tuổi mới được thi hạng A1 (đến 125 cm³), A, B, C1.',
        rule: 'Luật TTATGTĐB 2024: 16 tuổi = xe gắn máy; 18 tuổi = A1, A, B, C1.'
      };
    }

    // --- 21. Phân hạng GPLX theo Luật 2024 & Mẹo nhớ nhanh (Câu 124–135) ---
    const LIC_QUICK_TIP = 'Lưu ý nhớ nhanh tất cả các hạng GPLX: Hạng A, B, C, D, D2 → Chọn ĐÁP ÁN CUỐI | Hạng C1, D1 → Chọn ĐÁP ÁN 2 | Hạng BE, CE, DE → Chọn đáp án có chữ cái trước chữ E (B / C / D).';

    if (/hạng\s+A1\s+không\s+được\s+phép\s+điều\s+khiển/i.test(qText)) {
      return {
        tag: 'Mẹo GPLX · Hạng A1 (không được điều khiển)',
        formula: 'Hạng A1 chỉ lái mô tô 2 bánh ≤ 125 cm³ (điện ≤ 11 kW) → KHÔNG được lái Xe mô tô ba bánh → Chọn đáp án 2 (mô tô 3 bánh thuộc hạng B1 mới).',
        rule: LIC_QUICK_TIP
      };
    }
    if (/hạng\s+A1\s+được\s+cấp\s+sau\s+ngày\s+01\/01\/2025/i.test(qText)) {
      return {
        tag: 'Mẹo GPLX · Hạng A1 (cấp sau 01/01/2025)',
        formula: 'Từ 01/01/2025, hạng A1 giới hạn mô tô 2 bánh ĐẾN 125 cm³ (hoặc công suất điện ĐẾN 11 kW) → Chọn đáp án 1. Trên 125 cm³ cần hạng A.',
        rule: LIC_QUICK_TIP
      };
    }
    if (/hạng\s+A\s+được\s+phép\s+điều\s+khiển/i.test(qText)) {
      return {
        tag: 'Mẹo GPLX · Hạng A (Chọn đáp án cuối)',
        formula: 'Mẹo nhớ nhanh: Hạng A, B, C, D, D2 → Chọn ngay ĐÁP ÁN CUỐI (Cả hai ý trên). Bản chất: Hạng A lái mô tô 2 bánh trên 125 cm³ (> 11 kW) và bao gồm cả các loại xe của hạng A1.',
        rule: LIC_QUICK_TIP
      };
    }
    if (/hạng\s+B\s+được\s+(?:phép\s+)?điều\s+khiển/i.test(qText)) {
      return {
        tag: 'Mẹo GPLX · Hạng B (Chọn đáp án cuối)',
        formula: 'Mẹo nhớ nhanh: Hạng A, B, C, D, D2 → Chọn ngay ĐÁP ÁN CUỐI (Cả hai ý trên). Bản chất: Hạng B lái ô tô chở người đến 08 chỗ và ô tô tải/chuyên dùng có khối lượng toàn bộ đến 3.500 kg.',
        rule: LIC_QUICK_TIP
      };
    }
    if (/hạng\s+C1\s+được\s+(?:phép\s+)?điều\s+khiển/i.test(qText)) {
      return {
        tag: 'Mẹo GPLX · Hạng C1 (Chọn đáp án 2)',
        formula: 'Mẹo nhớ nhanh: Hạng C1, D1 → Chọn luôn ĐÁP ÁN 2. Bản chất: Hạng C1 lái ô tô tải và ô tô chuyên dùng có khối lượng toàn bộ trên 3.500 kg đến 7.500 kg (kéo rơ moóc ≤ 750 kg).',
        rule: LIC_QUICK_TIP
      };
    }
    if (/hạng\s+C\s+được\s+(?:phép\s+)?điều\s+khiển/i.test(qText)) {
      return {
        tag: 'Mẹo GPLX · Hạng C (Chọn đáp án cuối)',
        formula: 'Mẹo nhớ nhanh: Hạng A, B, C, D, D2 → Chọn ngay ĐÁP ÁN CUỐI (Cả hai ý trên). Bản chất: Hạng C lái ô tô tải/chuyên dùng trên 7.500 kg và lái được cả các loại xe của hạng C1, B.',
        rule: LIC_QUICK_TIP
      };
    }
    if (/hạng\s+D1\s+được\s+(?:phép\s+)?điều\s+khiển/i.test(qText)) {
      return {
        tag: 'Mẹo GPLX · Hạng D1 (Chọn đáp án 2)',
        formula: 'Mẹo nhớ nhanh: Hạng C1, D1 → Chọn luôn ĐÁP ÁN 2. Bản chất: Hạng D1 lái ô tô chở người trên 08 chỗ đến 16 chỗ (không kể chỗ của người lái xe).',
        rule: LIC_QUICK_TIP
      };
    }
    if (/hạng\s+D2\s+được\s+(?:phép\s+)?điều\s+khiển/i.test(qText)) {
      return {
        tag: 'Mẹo GPLX · Hạng D2 (Chọn đáp án cuối)',
        formula: 'Mẹo nhớ nhanh: Hạng A, B, C, D, D2 → Chọn ngay ĐÁP ÁN CUỐI (Cả hai ý trên). Bản chất: Hạng D2 lái ô tô chở người trên 16 chỗ đến 29 chỗ và lái được cả xe hạng D1.',
        rule: LIC_QUICK_TIP
      };
    }
    if (/hạng\s+D\s+được\s+(?:phép\s+)?điều\s+khiển/i.test(qText)) {
      return {
        tag: 'Mẹo GPLX · Hạng D (Chọn đáp án cuối)',
        formula: 'Mẹo nhớ nhanh: Hạng A, B, C, D, D2 → Chọn ngay ĐÁP ÁN CUỐI (Ý 1 và ý 2). Bản chất: Hạng D lái ô tô chở người trên 29 chỗ, xe giường nằm và lái được cả xe hạng D2, D1.',
        rule: LIC_QUICK_TIP
      };
    }
    const mClassE = /hạng\s+(BE|CE|DE)\s+được\s+(?:phép\s+)?điều\s+khiển/i.exec(qText);
    if (mClassE) {
      const cls = mClassE[1].toUpperCase();
      const baseLetter = cls.charAt(0);
      const extraMap = {
        BE: '',
        CE: ' và xe đầu kéo kéo sơ mi rơ moóc',
        DE: ' và xe ô tô chở khách nối toa'
      };
      return {
        tag: `Mẹo GPLX · Hạng ${cls} (Chọn đáp án có chữ "${baseLetter}")`,
        formula: `Mẹo nhớ nhanh: Hạng BE, CE, DE → Chọn đáp án có chữ cái đứng trước chữ E (hỏi hạng ${cls} → chọn đáp án có "hạng ${baseLetter}"). Bản chất: Hạng ${cls} lái xe hạng ${baseLetter} kéo rơ moóc > 750 kg${extraMap[cls] || ''}.`,
        rule: LIC_QUICK_TIP
      };
    }

    // --- 22. Phục hồi 12 điểm GPLX: Chưa trừ hết vs Đã trừ hết (Câu 140, 141) ---
    if (/chưa\s+bị\s+trừ\s+hết\s+12\s+điểm.*phục\s+hồi/i.test(qText)) {
      return {
        tag: 'Phân biệt nhanh · Phục hồi điểm: Chưa hết vs Đã hết điểm',
        formula: 'CHƯA bị trừ hết 12 điểm → tự động phục hồi sau 12 THÁNG không bị trừ thêm điểm nào. Khác với trường hợp ĐÃ TRỪ HẾT ĐIỂM (chờ ít nhất 06 tháng + phải thi kiểm tra kiến thức pháp luật).',
        rule: 'Luật TTATGTĐB 2024: Chưa hết = 12 tháng tự phục hồi; Hết điểm = chờ 06 tháng + kiểm tra đạt.'
      };
    }
    if (/đã\s+bị\s+trừ\s+hết\s+điểm.*phục\s+hồi/i.test(qText)) {
      return {
        tag: 'Phân biệt nhanh · Phục hồi điểm: Đã hết vs Chưa hết điểm',
        formula: 'ĐÃ bị trừ hết điểm → phải chờ ít nhất 06 THÁNG và tham gia KIỂM TRA KIẾN THỨC PHÁP LUẬT đạt yêu cầu mới được phục hồi 12 điểm. Khác với chưa trừ hết (12 tháng tự phục hồi).',
        rule: 'Luật TTATGTĐB 2024: Đừng chọn đáp án 12 tháng cho trường hợp đã bị trừ hết điểm.'
      };
    }

    // --- 23. Khoảng cách an toàn tối thiểu giữa 2 xe (Câu 158–162) ---
    if (
      /cự\s+l[yi]\s+tối\s+thiểu\s+giữa\s+hai\s+xe/i.test(qText) ||
      /tốc\s+độ\s+dưới\s+60\s*km\/h.*khoảng\s+cách\s+an\s+toàn/i.test(qText) ||
      (/khoảng\s+cách\s+an\s+toàn\s+với\s+xe\s+đang\s+chạy\s+liền\s+trước/i.test(qText) && /\b(?:60|80|100|120)\s*km\/h/i.test(qText))
    ) {
      if (/trên\s+100\s*km\/h\s+đến\s+120\s*km\/h/i.test(qText)) {
        return {
          tag: 'Mẹo khoảng cách an toàn · 100 – 120 km/h',
          formula: 'Mẹo trừ 30: Lấy mốc tốc độ lớn 120 − 30 = 90 → gần nhất là 100 m → Chọn 100 m.',
          rule: 'Phân biệt đủ 4 mốc (TT 38/2024): 60 km/h → 35 m | (60–80] → 55 m | (80–100] → 70 m | (100–120] → 100 m.'
        };
      }
      if (/trên\s+80\s*km\/h\s+đến\s+100\s*km\/h/i.test(qText)) {
        return {
          tag: 'Mẹo khoảng cách an toàn · 80 – 100 km/h',
          formula: 'Mẹo trừ 30: Lấy mốc tốc độ lớn 100 − 30 = 70 m → Chọn đúng 70 m.',
          rule: 'Phân biệt đủ 4 mốc (TT 38/2024): 60 km/h → 35 m | (60–80] → 55 m | (80–100] → 70 m | (100–120] → 100 m.'
        };
      }
      if (/trên\s+60\s*km\/h\s+đến\s+80\s*km\/h/i.test(qText)) {
        return {
          tag: 'Mẹo khoảng cách an toàn · 60 – 80 km/h',
          formula: 'Mẹo trừ 30: Lấy mốc tốc độ lớn 80 − 30 = 50 → gần nhất là 55 m → Chọn 55 m.',
          rule: 'Phân biệt đủ 4 mốc (TT 38/2024): 60 km/h → 35 m | (60–80] → 55 m | (80–100] → 70 m | (100–120] → 100 m.'
        };
      }
      if (/với\s+tốc\s+độ\s+60\s*km\/h/i.test(qText)) {
        return {
          tag: 'Mẹo khoảng cách an toàn · 60 km/h',
          formula: 'Mẹo trừ 30: Lấy 60 − 30 = 30 → gần nhất là 35 m → Chọn 35 m (đừng nhầm với "dưới 60 km/h" thì chủ động giữ khoảng cách phù hợp).',
          rule: 'Phân biệt đủ 4 mốc (TT 38/2024): 60 km/h → 35 m | (60–80] → 55 m | (80–100] → 70 m | (100–120] → 100 m.'
        };
      }
      return {
        tag: 'Phân biệt nhanh · Bảng khoảng cách an toàn (dưới 60 – 120 km/h)',
        formula: 'Dưới 60 km/h: chủ động giữ khoảng cách phù hợp mật độ thực tế (chọn Cả hai ý trên). Khác với các mốc từ 60 km/h trở lên có số mét cố định.',
        rule: '4 mốc cố định (TT 38/2024): 60 km/h → 35 m | (60–80] → 55 m | (80–100] → 70 m | (100–120] → 100 m.'
      };
    }

    // --- 24. Thời gian lái xe kinh doanh vận tải: Liên tục vs 1 ngày (Câu 171, 172) ---
    if (/thời\s+gian\s+lái\s+xe\s+liên\s+tục/i.test(qText)) {
      return {
        tag: 'Phân biệt nhanh · Lái liên tục vs Làm việc trong 1 ngày',
        formula: 'Thời gian lái xe LIÊN TỤC tối đa là 04 GIỜ. Khác với tổng thời gian lái xe trong 1 NGÀY là không quá 10 GIỜ (và không quá 48 giờ/tuần theo Luật 2024).',
        rule: 'Mẹo nhớ: Liên tục = 4 giờ; Trong 1 ngày = 10 giờ.'
      };
    }
    if (/thời\s+gian\s+làm\s+việc\s+của\s+người\s+lái\s+xe.*trong\s+một\s+ngày/i.test(qText)) {
      return {
        tag: 'Phân biệt nhanh · Trong 1 ngày vs Lái liên tục',
        formula: 'Tổng thời gian lái xe trong MỘT NGÀY tối đa là 10 GIỜ. Khác với thời gian lái LIÊN TỤC không quá 04 GIỜ.',
        rule: 'Luật TTATGTĐB 2024: Liên tục ≤ 4 giờ; Trong 1 ngày ≤ 10 giờ; Trong 1 tuần ≤ 48 giờ.'
      };
    }

    // --- 25. Tai nạn: Người gây tai nạn vs Người có mặt (Câu 194, 195) ---
    if (/gây\s+ra\s+tai\s+nạn\s+giao\s+thông.*trách\s+nhiệm\s+gì/i.test(qText)) {
      return {
        tag: 'Phân biệt nhanh · Người gây tai nạn vs Người có mặt',
        formula: 'Người GÂY tai nạn / liên quan phải dừng ngay xe, giữ nguyên hiện trường, cấp cứu, ở lại hiện trường và trình báo (chọn Cả ba ý trên). Khác với người có mặt chỉ hỗ trợ cứu chữa, báo tin và bảo vệ hiện trường.',
        rule: 'Luật TTATGTĐB 2024: Bỏ trốn sau khi gây tai nạn bị nghiêm cấm tuyệt đối.'
      };
    }
    if (/người\s+có\s+mặt\s+tại\s+nơi\s+xảy\s+ra\s+vụ\s+tai/i.test(qText)) {
      return {
        tag: 'Phân biệt nhanh · Người có mặt vs Người gây tai nạn',
        formula: 'Người CÓ MẶT tại hiện trường có trách nhiệm giúp đỡ cứu chữa, báo tin Công an/Y tế/UBND, tham gia bảo vệ hiện trường & tài sản và cung cấp thông tin khi được yêu cầu.',
        rule: 'Khác với người gây tai nạn (phải dừng xe, ở lại hiện trường và chịu trách nhiệm pháp lý).'
      };
    }

    // --- 26. Kỹ thuật lái xe: Số tự động vs Số sàn; Lên dốc vs Xuống dốc vs Dừng dốc; Rẽ trái/phải; Tăng/Giảm số ---
    if (/vào\s+số\s+để\s+khởi\s+hành\s+xe\s+ô\s+tô\s+có\s+số\s+tự\s+động/i.test(qText)) {
      return {
        tag: 'Phân biệt nhanh · Khởi hành Số tự động vs Số cơ khí',
        formula: 'Khởi hành SỐ TỰ ĐỘNG: đạp hết PHANH CHÂN → vào số → nhả phanh đỗ. Khác với SỐ CƠ KHÍ (Câu 209): đạp hết ly hợp (côn) → vào số 1 → nhả phanh tay → giữ 1/2 côn ~3 giây.',
        rule: 'Xe số tự động chỉ dùng chân phải điều khiển phanh và ga, không dùng chân trái.'
      };
    }
    if (/khởi\s+hành\s+ô\s+tô\s+sử\s+dụng\s+hộp\s+số\s+cơ\s+khí/i.test(qText)) {
      return {
        tag: 'Phân biệt nhanh · Khởi hành Số cơ khí vs Số tự động',
        formula: 'Khởi hành SỐ CƠ KHÍ: đạp hết côn → vào số 1 → nhả phanh tay → tăng ga nhẹ và nhả từ từ 1/2 côn giữ ~3 giây. Khác với số tự động chỉ cần đạp hết phanh chân rồi vào số.',
        rule: 'Nhớ trình tự côn – số 1 – nhả phanh tay – giữ 1/2 côn để xe không tắt máy.'
      };
    }
    if (/điều\s+khiển\s+ô\s+tô\s+lên\s+dốc\s+cao/i.test(qText)) {
      return {
        tag: 'Phân biệt nhanh · Lên dốc vs Xuống dốc vs Dừng xe trên dốc',
        formula: 'LÊN DỐC CAO: về số thấp từ CHÂN DỐC, gần đỉnh dốc đi chậm sát phải và báo còi/đèn. Khác với XUỐNG DỐC (về số thấp + nhả ga + phanh chân) và DỪNG KHI XUỐNG DỐC (đạp phanh sớm và mạnh hơn).',
        rule: 'Cả lên dốc lẫn xuống dốc đều phải dùng số thấp, không cắt côn thả trôi.'
      };
    }
    if (/khi\s+xuống\s+dốc,\s*muốn\s+dừng\s+xe/i.test(qText)) {
      return {
        tag: 'Phân biệt nhanh · Dừng xe khi xuống dốc vs Xuống dốc thường',
        formula: 'Muốn DỪNG XE khi đang xuống dốc: đạp phanh SỚM VÀ MẠNH HƠN đường bằng, về số 1 + 1/2 côn đến chỗ dừng, dừng hẳn mới về N và kéo phanh đỗ.',
        rule: 'Khác với xuống dốc chạy bình thường (chỉ về số thấp, nhả ga kết hợp phanh chân để hãm tốc).'
      };
    }
    if (/(?:điều\s+khiển\s+(?:xe\s+)?ô\s+tô\s+xuống\s+(?:đường\s+)?dốc\s+dài|giảm\s+tốc\s+độ\s+khi\s+ô\s+tô\s+đi\s+xuống\s+đường\s+dốc\s+dài)/i.test(qText)) {
      return {
        tag: 'Phân biệt nhanh · Ô tô xuống dốc vs Xe tay ga xuống dốc',
        formula: 'Ô tô (kể cả số sàn lẫn số tự động) khi xuống dốc dài: VỀ SỐ THẤP, nhả ga, kết hợp phanh chân để tận dụng phanh động cơ (tuyệt đối không về N hay đạp hết côn thả trôi).',
        rule: 'Khác với xe mô tô tay ga xuống dốc (Câu 206): giữ tay ga phù hợp và phanh đồng thời cả 2 phanh.'
      };
    }
    if (/xe\s+mô\s+tô\s+tay\s+ga\s+xuống\s+đường\s+dốc\s+dài/i.test(qText)) {
      return {
        tag: 'Phân biệt nhanh · Xe tay ga xuống dốc vs Ô tô xuống dốc',
        formula: 'Xe mô tô TAY GA xuống dốc: GIỮ TAY GA Ở MỨC PHÙ HỢP (để không ngắt ly hợp ly tâm) và dùng cả phanh trước lẫn phanh sau; tuyệt đối không tắt máy hay nhả hết ga thả trôi.',
        rule: 'Câu điểm liệt · Khác với ô tô là về số thấp và nhả ga.'
      };
    }
    if (/điều\s+khiển\s+xe\s+ô\s+tô\s+rẽ\s+phải/i.test(qText)) {
      return {
        tag: 'Phân biệt nhanh · Rẽ phải vs Rẽ trái',
        formula: 'RẼ PHẢI: báo tín hiệu rẽ phải từ khoảng cách an toàn, giảm tốc độ, quan sát trước–sau–BÊN PHẢI rồi rẽ từ từ. Khác với RẼ TRÁI cần đổi sang làn đường bên trái trước.',
        rule: 'Luôn chuyển dần sang làn gần nhất với hướng rẽ trước khi chuyển hướng.'
      };
    }
    if (/điều\s+khiển\s+xe\s+ô\s+tô\s+rẽ\s+trái/i.test(qText)) {
      return {
        tag: 'Phân biệt nhanh · Rẽ trái vs Rẽ phải',
        formula: 'RẼ TRÁI: báo tín hiệu rẽ trái, giảm tốc độ, quan sát kỹ đặc biệt BÊN TRÁI và ĐỔI SANG LÀN ĐƯỜNG BÊN TRÁI trước khi rẽ. Khác với rẽ phải không cần đổi sang làn trái.',
        rule: 'Khi chuyển hướng luôn nhường đường cho người đi bộ, xe thô sơ và xe đi ngược chiều.'
      };
    }
    if (/điều\s+khiển\s+xe\s+tăng\s+số/i.test(qText)) {
      return {
        tag: 'Phân biệt nhanh · Tăng số vs Giảm số',
        formula: 'TĂNG SỐ: tăng theo thứ tự từ thấp đến cao, KHÔNG nhìn xuống buồng lái (không vù ga). Khác với GIẢM SỐ (Câu 222) cần thêm thao tác "vù ga phù hợp với tốc độ".',
        rule: 'Cả tăng số và giảm số đều tuyệt đối không nhìn xuống cần số.'
      };
    }
    if (/điều\s+khiển\s+xe\s+giảm\s+số/i.test(qText)) {
      return {
        tag: 'Phân biệt nhanh · Giảm số vs Tăng số',
        formula: 'GIẢM SỐ: giảm từ cao xuống thấp, không nhìn xuống buồng lái và có thêm thao tác VÙ GA PHÙ HỢP VỚI TỐC ĐỘ. Khác với TĂNG SỐ (Câu 221) không vù ga.',
        rule: 'Nhớ cụm phân biệt: Giảm số = có "vù ga phù hợp với tốc độ".'
      };
    }

    // --- 27. Niên hạn sử dụng ô tô: 25 năm vs 20 năm (Câu 277, 278) ---
    if (/niên\s+hạn\s+sử\s+dụng\s+của\s+xe\s+ô\s+tô\s+tải/i.test(qText)) {
      return {
        tag: 'Phân biệt nhanh · Niên hạn Ô tô tải vs Ô tô chở người',
        formula: 'Ô tô TẢI có niên hạn sử dụng không quá 25 NĂM. Khác với ô tô CHỞ NGƯỜI TRÊN 8 CHỖ là không quá 20 NĂM (ô tô chở người ≤ 8 chỗ không quy định niên hạn).',
        rule: 'Mẹo nhớ: Tải = 25 năm; Chở người (> 8 chỗ) = 20 năm.'
      };
    }
    if (/niên\s+hạn\s+sử\s+dụng\s+của\s+xe\s+ô\s+tô\s+chở\s+người/i.test(qText)) {
      return {
        tag: 'Phân biệt nhanh · Niên hạn Ô tô chở người vs Ô tô tải',
        formula: 'Ô tô CHỞ NGƯỜI TRÊN 8 CHỖ (không kể lái) có niên hạn không quá 20 NĂM. Khác với ô tô TẢI là không quá 25 NĂM.',
        rule: 'Mẹo nhớ: Chở người = 20 năm (ngắn hơn để an toàn); Tải = 25 năm.'
      };
    }

    // --- 28. Cấu tạo & Công dụng các bộ phận ô tô (Câu 279–284, 291–294) ---
    if (/công\s+dụng\s+của\s+động\s+cơ\s+xe\s+ô\s+tô/i.test(qText)) {
      return {
        tag: 'Phân biệt nhanh · Động cơ vs Truyền lực vs Ly hợp vs Hộp số',
        formula: 'ĐỘNG CƠ: biến NHIỆT NĂNG → CƠ NĂNG làm trục khuỷu quay. Khác với Truyền lực (truyền mô-men tới bánh chủ động), Ly hợp (nối/ngắt động cơ–hộp số), Hộp số (đổi mô-men & lùi xe).',
        rule: 'Từ khóa nhận diện: Động cơ = "nhiệt năng thành cơ năng".'
      };
    }
    if (/công\s+dụng\s+hệ\s+thống\s+truyền\s+lực/i.test(qText)) {
      return {
        tag: 'Phân biệt nhanh · Truyền lực vs Ly hợp vs Hộp số',
        formula: 'HỆ THỐNG TRUYỀN LỰC: truyền mô-men quay từ động cơ tới BÁNH XE CHỦ ĐỘNG. Khác với Ly hợp (chỉ truyền/ngắt từ động cơ đến HỘP SỐ) và Hộp số (thay đổi mô-men + chuyển động lùi).',
        rule: 'Từ khóa nhận diện: Truyền lực = "truyền mô-men tới bánh xe chủ động".'
      };
    }
    if (/công\s+dụng\s+ly\s+hợp\s*\(côn\)/i.test(qText)) {
      return {
        tag: 'Phân biệt nhanh · Ly hợp (côn) vs Hộp số vs Truyền lực',
        formula: 'LY HỢP (CÔN): truyền hoặc NGẮT truyền động từ động cơ đến HỘP SỐ. Khác với Hộp số (thay đổi mô-men và giúp xe chuyển động lùi).',
        rule: 'Từ khóa nhận diện: Ly hợp = "truyền hoặc ngắt... đến hộp số".'
      };
    }
    if (/công\s+dụng\s+hộp\s+số\s+của\s+xe\s+ô\s+tô/i.test(qText)) {
      return {
        tag: 'Phân biệt nhanh · Hộp số vs Ly hợp vs Truyền lực',
        formula: 'HỘP SỐ: truyền và thay đổi mô-men, cắt truyền động và bảo đảm xe CHUYỂN ĐỘNG LÙI. Chỉ có hộp số mới có chức năng đi lùi.',
        rule: 'Từ khóa nhận diện: Hộp số = "chuyển động lùi".'
      };
    }
    if (/công\s+dụng\s+hệ\s+thống\s+lái/i.test(qText)) {
      return {
        tag: 'Phân biệt nhanh · Hệ thống lái vs Hệ thống phanh',
        formula: 'HỆ THỐNG LÁI: thay đổi HƯỚNG hoặc giữ xe chuyển động ổn định theo hướng xác định. Khác với Hệ thống phanh (giảm tốc, dừng và giữ xe đứng yên trên dốc).',
        rule: 'Từ khóa nhận diện: Lái = "thay đổi hướng".'
      };
    }
    if (/công\s+dụng\s+hệ\s+thống\s+phanh/i.test(qText)) {
      return {
        tag: 'Phân biệt nhanh · Hệ thống phanh vs Hệ thống lái',
        formula: 'HỆ THỐNG PHANH: giảm tốc độ, dừng xe và giữ xe đứng yên trên dốc. Khác với Hệ thống lái (thay đổi hướng chuyển động).',
        rule: 'Từ khóa nhận diện: Phanh = "giảm tốc độ, dừng và giữ đứng yên trên dốc".'
      };
    }
    if (/ắc\s+quy\s+được\s+trang\s+bị\s+trên\s+xe\s+ô\s+tô/i.test(qText)) {
      return {
        tag: 'Phân biệt nhanh · Ắc quy vs Máy phát điện',
        formula: 'ẮC QUY dùng để TÍCH TRỮ ĐIỆN NĂNG, cấp điện khi máy phát chưa làm việc. Ngược lại, MÁY PHÁT ĐIỆN dùng để PHÁT ĐIỆN cấp phụ tải và nạp ngược lại cho ắc quy.',
        rule: 'Từ khóa nhận diện: Ắc quy = "tích trữ điện năng"; Máy phát = "phát điện và nạp cho ắc quy".'
      };
    }
    if (/máy\s+phát\s+điện\s+được\s+trang\s+bị\s+trên\s+xe\s+ô\s+tô/i.test(qText)) {
      return {
        tag: 'Phân biệt nhanh · Máy phát điện vs Ắc quy',
        formula: 'MÁY PHÁT ĐIỆN dùng để PHÁT ĐIỆN NĂNG cấp cho phụ tải và nạp điện cho ắc quy. Khác với ẮC QUY chỉ tích trữ điện khi máy phát chưa chạy.',
        rule: 'Từ khóa nhận diện: Máy phát = "phát điện... và nạp cho ắc quy".'
      };
    }
    if (/dây\s+đai\s+an\s+toàn\s+được\s+trang\s+bị\s+trên\s+xe\s+ô\s+tô/i.test(qText)) {
      return {
        tag: 'Phân biệt nhanh · Dây đai an toàn vs Túi khí',
        formula: 'DÂY ĐAI AN TOÀN dùng để GIỮ CHẶT người lái và hành khách trên ghế khi xe dừng đột ngột. Khác với TÚI KHÍ dùng để giảm va đập và hấp thụ lực va chạm.',
        rule: 'Nhớ tách rõ: Dây đai = giữ chặt trên ghế; Túi khí = giảm va đập & hấp thụ lực (Ý 2 và ý 3).'
      };
    }
    if (/túi\s+khí\s+được\s+trang\s+bị\s+trên\s+xe\s+ô\s+tô/i.test(qText)) {
      return {
        tag: 'Phân biệt nhanh · Túi khí vs Dây đai an toàn',
        formula: 'TÚI KHÍ giúp giảm khả năng va đập của cơ thể vào vật cứng trong xe và hấp thụ một phần lực va đập (Ý 2 và ý 3) — KHÔNG có chức năng giữ chặt trên ghế (đó là dây đai an toàn).',
        rule: 'Nhớ tách rõ: Túi khí = giảm va đập & hấp thụ lực; Dây đai = giữ chặt trên ghế.'
      };
    }

    return null;
  }

  // =========================================================================
  // VISUAL QUESTIONS: CSGT SIGNALS, DASHBOARD ICONS, SIGNS (Q301-485)
  // & TRAFFIC DIAGRAMS / SA HÌNH (Q486-600) — QCVN 41:2024 & LUẬT 2024
  // =========================================================================

  function getCorrectOptionMeta(question) {
    const opts = Array.isArray(question && question.options) ? question.options : [];
    if (opts.length === 0) return { idx: -1, opt: null, label: '', text: '' };
    let idx = typeof question.correctIndex === 'number'
      ? question.correctIndex
      : opts.findIndex(o => o && o.isCorrect === true);
    if (idx < 0 || idx >= opts.length) idx = opts.findIndex(o => o && o.isCorrect === true);
    if (idx < 0) idx = 0;
    const opt = opts[idx];
    const label = String((opt && (opt.origLabel || opt.label)) || (idx + 1));
    const text = normalizeText((opt && opt.text) || '');
    return { idx, opt, label, text, opts };
  }

  function isDrivingContextQuestion(question) {
    if (!question) return false;
    if (question.optionStyle === 'number') return true;
    const cat = normalizeText(question.category || '');
    if (/giao\s+thông|đường\s+bộ|biển\s+báo|báo\s+hiệu|sa\s+hình|lái\s+xe|vận\s+tải\s+đường\s+bộ|cấu\s+tạo\s+và\s+sửa\s+chữa/i.test(cat)) {
      return true;
    }
    const qText = normalizeText(question.questionText || '');
    return /đường\s+bộ|giao\s+thông|người\s+lái\s+xe|lái\s+xe|ô\s+tô|mô\s+tô|xe\s+gắn\s+máy|xe\s+cơ\s+giới|xe\s+thô\s+sơ|xe\s+tải|xe\s+khách|biển\s+(?:nào|báo|phụ|số)|vạch\s+kẻ|vạch\s+dưới|sa\s+hình|cao\s+tốc|tốc\s+độ\s+tối\s+đa|đỗ\s+xe|dừng\s+xe|ngã\s+tư|đường\s+sắt|bảng\s+đồng\s+hồ|cảnh\s+sát\s+giao\s+thông|rơ\s+moóc|làn\s+đường|phanh\s+đỗ|vô\s+lăng|giấy\s+phép\s+lái\s+xe/i.test(qText);
  }

  function getVisualAndSpecialDrivingExplanation(question) {
    if (!question || !question.questionText) return null;
    if (!isDrivingContextQuestion(question)) return null;
    const qText = normalizeText(question.questionText);
    const { label: corrLabel, text: corrText } = getCorrectOptionMeta(question);
    const cleanCorr = corrText.replace(/[\s.]+$/, '');
    const ansSummary = cleanCorr ? `Đáp án đúng: ${corrLabel}. ${cleanCorr}` : '';

    // --- A. Hiệu lệnh Cảnh sát giao thông (Câu 36, 37) ---
    if (/hiệu\s+lệnh\s+điều\s+khiển\s+của\s+cảnh\s+sát\s+giao\s+thông/i.test(qText)) {
      if (/tất\s+cả\s+các\s+hướng\s+phải\s+dừng\s+lại/i.test(corrText)) {
        return {
          tag: 'Mẹo hình CSGT · Tay giơ thẳng đứng',
          formula: 'CSGT giơ tay thẳng đứng → TẤT CẢ các hướng dừng lại (trừ xe đã vào trong khu vực giao nhau được đi tiếp).',
          rule: 'Mẹo nhớ nhanh 2 hình CSGT: "Giơ tay đứng = tất cả dừng (chọn ý 3); Giang tay ngang = trái & phải đi (chọn ý 4)".'
        };
      }
      return {
        tag: 'Mẹo hình CSGT · Tay giang ngang',
        formula: 'CSGT giang ngang 1 hoặc 2 tay → Trước mặt & sau lưng CSGT DỪNG LẠI; bên trái & bên phải được đi tất cả các hướng.',
        rule: 'Mẹo nhớ nhanh 2 hình CSGT: "Giang tay ngang = trái & phải đi (chọn ý 4); Giơ tay đứng = tất cả dừng (chọn ý 3)".'
      };
    }

    // --- B. Ký hiệu bảng đồng hồ táp-lô & thiết bị trên ô tô (Q227–231, Q286–290, Q295–300) ---
    if (/bảng\s+đồng\s+hồ\s+xuất\s+hiện\s+(?:ký\s+hiệu|biểu\s+tượng)|trang\s+bị\s+thiết\s+bị\s+như\s+hình|nút\s+bấm\s+biểu\s+tượng|chìa\s+khóa\s+thông\s+minh/i.test(qText)) {
      if (/phanh\s+đỗ/i.test(corrText)) {
        return {
          tag: 'Biểu tượng táp-lô · Phanh đỗ',
          formula: 'Ký hiệu vòng tròn có chữ (P) hoặc (!) màu đỏ → Đang kéo phanh đỗ (hoặc dầu phanh thấp). Cần nhả hết phanh tay trước khi chạy.',
          rule: 'Phân biệt nhanh: (P)/(!) = phanh đỗ; bình dầu nhỏ giọt = áp suất dầu thấp; chữ ABS = lỗi chống bó cứng phanh.'
        };
      }
      if (/áp\s+suất\s+dầu/i.test(corrText)) {
        return {
          tag: 'Biểu tượng táp-lô · Áp suất dầu động cơ',
          formula: 'Biểu tượng bình dầu nhỏ giọt màu đỏ → Áp suất dầu bôi trơn ở mức thấp, cần dừng xe tắt máy kiểm tra ngay để tránh bó kẹt động cơ.',
          rule: 'Đèn đỏ trên táp-lô luôn là cảnh báo nguy hiểm cần dừng kiểm tra ngay.'
        };
      }
      if (/cửa\s+xe\s+đóng\s+chưa\s+chặt/i.test(corrText)) {
        return {
          tag: 'Biểu tượng táp-lô · Cửa xe chưa đóng kín',
          formula: 'Hình ô tô có cánh cửa mở ra hai bên → Cửa xe đóng chưa chặt hoặc có cửa chưa đóng.',
          rule: 'Cần kiểm tra đóng chặt tất cả các cửa (kể cả cốp sau) trước khi lăn bánh.'
        };
      }
      if (/dây\s+đai\s+an\s+toàn/i.test(corrText)) {
        return {
          tag: 'Biểu tượng táp-lô · Chưa thắt dây đai',
          formula: 'Hình người ngồi có dây chéo trước ngực → Lái xe hoặc người ngồi ghế trước chưa cài dây đai an toàn.',
          rule: 'Luật TTATGTĐB 2024: Mọi vị trí có trang bị dây đai trên ô tô đều bắt buộc phải thắt dây.'
        };
      }
      if (/hết\s+nhiên\s+liệu/i.test(corrText)) {
        return {
          tag: 'Biểu tượng táp-lô · Sắp hết nhiên liệu',
          formula: 'Biểu tượng cây bơm xăng sáng vàng → Nhiên liệu đang ở mức dự trữ, cần đổ thêm sớm.',
          rule: 'Mũi tên nhỏ bên cạnh biểu tượng trụ bơm chỉ phía nắp bình xăng của xe.'
        };
      }
      if (/nhiệt\s+độ\s+nước\s+làm\s+mát/i.test(corrText)) {
        return {
          tag: 'Biểu tượng táp-lô · Nước làm mát quá nhiệt',
          formula: 'Biểu tượng nhiệt kế nhúng trên sóng nước → Nhiệt độ nước làm mát động cơ vượt ngưỡng cho phép.',
          rule: 'Cần dừng xe nơi an toàn, chờ máy nguội mới kiểm tra nước làm mát (không mở nắp két khi đang nóng).'
        };
      }
      if (/kiểm\s+tra\s+động\s+cơ/i.test(corrText)) {
        return {
          tag: 'Biểu tượng táp-lô · Check Engine',
          formula: 'Biểu tượng khối động cơ màu vàng → Cần kiểm tra động cơ (hệ thống điều khiển động cơ/khí thải đang báo lỗi).',
          rule: 'Nên đưa xe tới xưởng kiểm tra bằng máy chẩn đoán sớm.'
        };
      }
      if (/áp\s+suất\s+lốp/i.test(corrText)) {
        return {
          tag: 'Biểu tượng táp-lô · Áp suất lốp (TPMS)',
          formula: 'Biểu tượng mặt cắt lốp xe có dấu chấm than (!) ở giữa → Áp suất lốp không đủ (lốp non hơi hoặc bị thủng).',
          rule: 'Kiểm tra và bơm đúng áp suất tiêu chuẩn để tránh nổ lốp, mòn lệch.'
        };
      }
      if (/chống\s+bó\s+cứng\s+phanh/i.test(corrText)) {
        return {
          tag: 'Biểu tượng táp-lô · Lỗi hệ thống ABS',
          formula: 'Ký hiệu chữ (ABS) sáng đèn → Hệ thống chống bó cứng phanh đang gặp lỗi, bánh xe dễ bị trượt khi phanh gấp.',
          rule: 'Phanh thường vẫn hoạt động nhưng cần đi chậm và kiểm tra sớm.'
        };
      }
      if (/hệ\s+thống\s+lái\s+gặp\s+sự\s+cố/i.test(corrText)) {
        return {
          tag: 'Biểu tượng táp-lô · Lỗi hệ thống lái',
          formula: 'Biểu tượng vô lăng kèm dấu chấm than (!) không tắt → Hệ thống trợ lực lái gặp sự cố (vô lăng sẽ nặng hơn bình thường).',
          rule: 'Giảm tốc, đưa xe vào nơi an toàn để kiểm tra hệ thống lái.'
        };
      }
      if (/bàn\s+đạp\s+chân\s+phanh/i.test(corrText)) {
        return {
          tag: 'Kỹ thuật khởi động · Smart Key số tự động',
          formula: 'Khởi động ô tô số tự động có nút bấm Smart Key → Bắt buộc đạp hết hành trình bàn đạp phanh chân trước khi bấm nút nổ máy.',
          rule: 'Cơ chế khóa an toàn tránh xe tự vọt khi khởi động.'
        };
      }
      if (/kích.*nâng|phá\s+cửa\s+kính|chữa\s+cháy|nguy\s+hiểm|tiết\s+kiệm\s+nhiên\s+liệu/i.test(corrText)) {
        return {
          tag: 'Thiết bị & nút bấm trên ô tô',
          formula: `${ansSummary}. Quan sát trực tiếp hình dạng công cụ / nút bấm: kích nâng lốp, búa phá kính thoát hiểm, bình chữa cháy, nút tam giác đỏ đèn Hazard (nguy hiểm), hoặc chữ ECO (tiết kiệm nhiên liệu).`,
          rule: 'Nhận diện đúng biểu tượng chuẩn quốc tế giúp xử lý nhanh khi xảy ra sự cố.'
        };
      }
    }

    // --- C. CHƯƠNG V: BÁO HIỆU ĐƯỜNG BỘ (BIỂN BÁO & VẠCH KẺ ĐƯỜNG — Q301–485) ---
    // C1. Vạch kẻ đường (Q476–485)
    if (/\bvạch\b/i.test(qText) && /vạch\s+kẻ\s+đường|các\s+vạch|vạch\s+dưới\s+đây|vạch\s+mũi\s+tên/i.test(qText)) {
      if (/đi\s+thẳng\s+và\s+rẽ\s+phải/i.test(qText)) {
        return {
          tag: 'Mẹo vạch kẻ đường · Mũi tên chỉ hướng',
          formula: `${ansSummary}. Quan sát trực tiếp đầu mũi tên vẽ trên mặt đường: vừa có nhánh thẳng lên vừa có nhánh rẽ sang phải.`,
          rule: 'QCVN 41:2024: Xe đi vào làn nào phải tuân thủ đúng hướng mũi tên kẻ trên làn đó.'
        };
      }
      if (/đè\s+vạch|không\s+được\s+lấn\s+làn|hai\s+chiều|cùng\s+chiều/i.test(qText) || /hai\s+chiều|cùng\s+chiều/i.test(corrText)) {
        return {
          tag: 'Mẹo vạch kẻ đường · Vàng tim – Trắng cùng – Đứt đè',
          formula: `${ansSummary}. Khẩu quyết QCVN 41:2024: Màu VÀNG phân chia 2 chiều xe chạy (tim đường); màu TRẮNG phân chia làn cùng chiều; nét ĐỨT được đè vạch; nét LIỀN không được đè vạch.`,
          rule: 'Vạch đôi 1 liền + 1 đứt: phía bên nét đứt được phép đè qua, phía bên nét liền không được đè.'
        };
      }
      return {
        tag: 'Báo hiệu mặt đường · Vạch kẻ đường QCVN 41',
        formula: `${ansSummary}. Ghi nhớ 3 vạch đặc biệt: vạch chữ V/ngang = xác định khoảng cách; vạch hình thoi = báo sắp đến chỗ người đi bộ qua đường; vạch mắt võng/zíc-zắc ven lề = vị trí dừng xe buýt.`,
        rule: 'Luật TTATGTĐB 2024: Vạch kẻ đường thuộc hệ thống báo hiệu đường bộ bắt buộc chấp hành.'
      };
    }

    // C2. Biển báo hiệu đường bộ (Q301–475)
    if (/(?:biển\s+nào|gặp\s+biển|biển\s+(?:báo|số|phụ|này)|ba\s+biển|hai\s+biển|các\s+biển|số\s+50\s+ghi\s+trên\s+biển|ý\s+nghĩa\s+các\s+biểu\s+tượng|hướng\s+bên\s+phải\s+có\s+được\s+phép\s+đỗ|chiều\s+dài\s+đoạn\s+đường\s+500|chở\s+hàng\s+vượt\s+quá\s+phía\s+trước)/i.test(qText)) {
      // C2.0 Nhóm đặc thù KHÔNG dùng chung mẹo ô tô/tải: Xích lô, Xe lam, Xích lô máy, Súc vật kéo (Q332, Q333, Q334)
      if (/xe\s+lam|xích\s+lô\s+máy/i.test(qText)) {
        return {
          tag: 'Mẹo biển báo · Xe lam & Xích lô máy (KHÔNG dùng mẹo ô tô)',
          formula: `${ansSummary}. Nhóm xích lô/xe lam vẽ hình xe nào chỉ cấm đúng loại đó: Biển 1 = Cấm xe lam, Biển 2 = Cấm xích lô máy, Biển 3 = Cấm xích lô đạp → Biển 3 KHÔNG cấm xe lam & xích lô máy nên được đi vào Biển 3.`,
          rule: 'Mẹo phân biệt nhanh cặp Q332–Q333: Hỏi "Xe xích lô" (đạp, không có chữ máy) → chọn Biển 1 và biển 2; hỏi "Xe lam, xe xích lô máy" → chọn Biển 3.'
        };
      }
      if (/xích\s+lô/i.test(qText)) {
        return {
          tag: 'Mẹo biển báo · Xe xích lô đạp (KHÔNG dùng mẹo ô tô)',
          formula: `${ansSummary}. Nhóm xích lô/xe lam vẽ hình xe nào chỉ cấm đúng loại đó: Biển 1 (cấm xe lam) và Biển 2 (cấm xích lô máy) chỉ cấm loại có động cơ, KHÔNG cấm xích lô đạp (chỉ Biển 3 cấm xích lô đạp) → Xe xích lô được vào Biển 1 và biển 2.`,
          rule: 'Mẹo phân biệt nhanh cặp Q332–Q333: Hỏi "Xe xích lô" (đạp) → chọn Biển 1 và biển 2; hỏi "Xe lam, xe xích lô máy" → chọn Biển 3.'
        };
      }
      if (/súc\s+vật/i.test(corrText) || /súc\s+vật/i.test(qText)) {
        return {
          tag: 'Mẹo biển báo · Súc vật kéo xe & vận tải (Biển P.112)',
          formula: `${ansSummary}. Biển tròn viền đỏ vẽ hình ngựa kéo xe (P.112) áp dụng chung cho TẤT CẢ súc vật vận tải hàng hóa hoặc hành khách, dù kéo xe hay chở trên lưng (không tách riêng hàng hóa hay hành khách).`,
          rule: 'Gặp biển cấm súc vật vận tải → luôn chọn đáp án đầy đủ gồm cả hàng hóa lẫn hành khách, kéo xe hay chở trên lưng.'
        };
      }
      // C2.1 Nhóm Mô tô ba bánh, Mô tô hai bánh & Xe gắn máy (Q304–307, Q344–345, Q349–350)
      if (/ba\s+bánh|bánhchởhàng/i.test(qText)) {
        if (/rẽ\s+trái\s+hoặc\s+rẽ\s+phải|có\s+hiệu\s+lực\s+đối\s+với/i.test(qText)) {
          return {
            tag: 'Mẹo biển báo · Mô tô 2 bánh & 3 bánh với biển phụ hướng cấm',
            formula: `${ansSummary}. Biển cấm ô tô/mô tô kèm biển phụ mũi tên ngang 2 hướng đặt trước ngã tư CÓ hiệu lực cấm rẽ trái và rẽ phải đối với cả xe mô tô 2 bánh và xe mô tô 3 bánh chở hàng.`,
            rule: 'QCVN 41:2024: Xe mô tô ba bánh chịu hiệu lực của cả biển Cấm ô tô (P.103a) lẫn biển Cấm mô tô (P.104).'
          };
        }
        return {
          tag: 'Mẹo biển báo · Xe mô tô ba bánh (Chịu cả Cấm ô tô & Cấm mô tô)',
          formula: `${ansSummary}. Quy tắc riêng QCVN 41 cho xe mô tô ba bánh: bị cấm bởi CẢ biển "Cấm ô tô" (P.103a) lẫn biển "Cấm mô tô" (P.104), chỉ KHÔNG bị cấm bởi biển "Cấm ô tô tải" (P.106a).`,
          rule: 'Đừng nhầm với mô tô 2 bánh: Mô tô 2 bánh KHÔNG bị biển Cấm ô tô cấm, nhưng mô tô 3 bánh THÌ BỊ CẤM bởi cả hai biển!'
        };
      }
      if (/xe\s+gắn\s+máy/i.test(qText) && !/trừ\s+/i.test(qText)) {
        return {
          tag: 'Mẹo biển báo · Xe gắn máy (KHÔNG bị Cấm ô tô / Cấm mô tô)',
          formula: `${ansSummary}. Quy tắc QCVN 41:2024: Xe gắn máy (< 50 cm³, điện ≤ 4 kW) KHÔNG bị cấm bởi biển "Cấm ô tô" (P.103a) và cũng KHÔNG bị cấm bởi biển "Cấm mô tô" (P.104) → được phép đi vào cả hai biển.`,
          rule: 'Phân biệt nhanh: Biển Cấm mô tô (vẽ xe máy có người ngồi) chỉ cấm mô tô ≥ 50 cm³, không cấm xe gắn máy < 50 cm³.'
        };
      }
      if ((/mô\s+tô\s+hai\s+bánh|cấm\s+xe\s+mô\s+tô/i.test(qText)) && !/trừ\s+/i.test(qText)) {
        return {
          tag: 'Mẹo biển báo · Xe mô tô hai bánh (Chỉ cấm khi vẽ đúng mô tô)',
          formula: `${ansSummary}. Quy tắc QCVN 41: Xe mô tô hai bánh KHÔNG bị cấm bởi biển Cấm ô tô (P.103a) hay Cấm ô tô tải (P.106a) — chỉ bị cấm khi gặp biển Cấm mô tô (P.104) hoặc biển cấm có biển phụ vẽ hình mô tô.`,
          rule: 'Mẹo nhanh Q349–Q350 (có biển phụ): Biển phụ vẽ xe nào thì chỉ cấm đúng loại xe đó (biển phụ hình mô tô cấm mô tô 2 bánh).'
        };
      }
      if (/đường\s+dành\s+cho\s+xe\s+thô\s+sơ/i.test(qText)) {
        return {
          tag: 'Mẹo biển báo · Đường dành cho xe thô sơ (Tròn xanh vs Tròn đỏ)',
          formula: `${ansSummary}. Biển tròn NỀN XANH vẽ xe đạp (R.304) là biển hiệu lệnh "Đường dành cho xe thô sơ"; khác hoàn toàn biển tròn VIỀN ĐỎ (cấm xe đạp / cấm xe thô sơ).`,
          rule: 'Ghi nhớ màu biển: Tròn xanh = Hiệu lệnh bắt buộc / dành riêng cho loại xe vẽ trên biển.'
        };
      }
      if (/trừ\s+xe\s+ô\s+tô\s+và\s+xe\s+mô\s+tô/i.test(qText)) {
        return {
          tag: 'Mẹo biển báo · Đường dành cho ô tô và mô tô (Cấm xe thô sơ)',
          formula: `${ansSummary}. Biển chữ nhật nền xanh vẽ hình ô tô và mô tô (không gạch chéo) báo hiệu đường chỉ dành cho ô tô và mô tô — mọi phương tiện khác (xe đạp, xích lô, xe thô sơ...) không được đi vào.`,
          rule: 'Biển có thêm gạch chéo đỏ là biển HẾT đoạn đường dành cho ô tô và mô tô.'
        };
      }
      // Cấm rẽ trái vs Cấm quay đầu
      if (/quay\s+đầu|rẽ\s+trái|rẽ\s+phải/i.test(qText) && /biển/i.test(qText)) {
        return {
          tag: 'Mẹo biển báo · Cấm rẽ KHÔNG cấm quay đầu',
          formula: `${ansSummary}. Quy tắc QCVN 41:2024: Biển "Cấm rẽ trái" KHÔNG cấm quay đầu xe; biển "Cấm quay đầu" KHÔNG cấm rẽ trái; chỉ khi có biển kết hợp mới cấm cả hai.`,
          rule: 'Với biển hiệu lệnh tròn xanh đặt trước ngã tư: bắt buộc đi đúng hướng mũi tên (biển "Đi thẳng phải theo" không cho rẽ).'
        };
      }
      // Biển Cấm vượt / Hết cấm vượt / Hết tốc độ / Hết mọi lệnh cấm
      if (/vượt|hết\s+tốc\s+độ|hết\s+mọi\s+lệnh\s+cấm|hết\s+cấm/i.test(qText) && !/cầu\s+vượt/i.test(qText)) {
        return {
          tag: 'Mẹo biển báo · Cấm vượt & Biển hết lệnh cấm',
          formula: `${ansSummary}. QCVN 41:2024: Biển "Cấm vượt" (2 ô tô con) cấm cả xe con lẫn xe tải; biển "Cấm ô tô tải vượt" CHỈ cấm xe tải (ô tô con vẫn được vượt). Biển "Hết mọi lệnh cấm" (trắng 5 gạch đen) xóa luôn cả cấm vượt và hạn chế tốc độ.`,
          rule: 'Biển hết tốc độ tối đa = nền trắng gạch đen; hết tốc độ tối thiểu = nền xanh gạch đỏ.'
        };
      }
      // Biển đỗ ngày chẵn / lẻ / cấm dừng đỗ / biển STOP / xe ưu tiên
      if (/ngày\s+chẵn|ngày\s+lẻ|xe\s+ưu\s+tiên.*dừng\s+lại|biển\s+"cấm\s+đi\s+ngược\s+chiều"|cấm\s+dừng|đỗ\s+xe/i.test(qText)) {
        return {
          tag: 'Mẹo biển báo · Cấm đỗ chẵn/lẻ & Biển STOP',
          formula: `${ansSummary}. Mẹo nhớ nhanh: Cấm đỗ 1 gạch dọc = ngày LẺ, 2 gạch dọc = ngày CHẴN, biển Cấm đỗ (1 gạch chéo) = cấm cả chẵn lẫn lẻ. Gặp biển STOP (bát giác đỏ) hoặc cầu vượt quá tải trọng/chiều cao, xe ưu tiên vẫn không được qua.`,
          rule: 'Biển cấm dừng & đỗ có 2 gạch chéo (dấu X); biển phụ mũi tên ngang chỉ phạm vi cấm bên trái hoặc bên phải.'
        };
      }
      // Biển phụ chiều dài (có 2 mũi tên) vs khoảng cách (không mũi tên) & hạn chế kích thước/tải trọng
      if (/chiều\s+dài|khoảng\s+cách|tải\s+trọng|chiều\s+cao|chiều\s+ngang|cự\s+ly\s+tối\s+thiểu|biển\s+phụ|cấm\s+bóp\s+còi|10%/i.test(qText)) {
        return {
          tag: 'Mẹo biển báo · Biển phụ & Hạn chế kích thước, tải trọng',
          formula: `${ansSummary}. Quy tắc QCVN 41: Biển phụ có 2 mũi tên hai bên (↑ số m ↑) = CHIỀU DÀI đoạn đường hiệu lực; không mũi tên = KHOẢNG CÁCH từ nơi đặt biển đến điểm áp dụng. Hình trục bánh xe = tải trọng trên trục; không có hình trục = tải trọng toàn bộ xe.`,
          rule: 'Riêng chở hàng vượt quá 10% chiều dài thân xe vẫn bị cấm dù tổng chiều dài nhỏ hơn trị số trên biển.'
        };
      }
      // Biển cấm nhỏ cấm lớn: ô tô con -> ô tô tải -> máy kéo -> rơ moóc; mô tô vs gắn máy
      if (/cấm\s+(?:các\s+loại\s+xe|xe\s+ô\s+tô|máy\s+kéo|xe\s+mô\s+tô|xe\s+chở|tất\s+cả)|xe\s+gắn\s+máy|mô\s+tô\s+hai\s+bánh|mô\s+tô\s+ba\s+bánh|xích\s+lô|rơ\s+moóc|xe\s+tải\s+và\s+xe\s+khách/i.test(qText)) {
        return {
          tag: 'Mẹo biển báo · Quy tắc "Cấm nhỏ cấm luôn lớn"',
          formula: `${ansSummary}. Thứ tự cỡ xe QCVN 41: Ô tô con → Ô tô tải → Máy kéo → Kéo rơ moóc (cấm xe nhỏ thì cấm luôn xe lớn hơn; cấm xe lớn KHÔNG cấm xe nhỏ). Biển cấm ô tô KHÔNG cấm mô tô 2 bánh; biển cấm mô tô KHÔNG cấm xe gắn máy.`,
          rule: 'Biển cấm vẽ hình loại xe nào đặt ở biển phụ thì chỉ áp dụng cấm đúng loại xe đó.'
        };
      }
      // Biển tốc độ / khu dân cư / đường cao tốc / làn đường
      if (/tốc\s+độ|khu\s+dân\s+cư|cao\s+tốc|làn\s+đường|đường\s+dành\s+cho|đường\s+một\s+chiều|hướng\s+đi\s+thẳng/i.test(qText)) {
        return {
          tag: 'Mẹo biển báo · Tốc độ, Làn đường & Cao tốc',
          formula: `${ansSummary}. Phân biệt màu biển QCVN 41: Tròn viền đỏ nền trắng = tốc độ TỐI ĐA; Tròn nền xanh = tốc độ TỐI THIỂU hoặc HIỆU LỆNH bắt buộc; Nền đen = tốc độ tối đa BAN ĐÊM; Vuông/chữ nhật xanh = CHỈ DẪN (đường một chiều, làn đường).`,
          rule: 'Biển có gạch chéo đỏ/đen luôn báo hiệu KẾT THÚC hiệu lực của đoạn đường/quy định trước đó.'
        };
      }
      // Biển giao nhau đường sắt, đường ưu tiên, đường hẹp, đường đôi, dốc, cầu, kè vực
      if (/đường\s+sắt|ưu\s+tiên|đường\s+hẹp|thu\s+hẹp|đường\s+đôi|hai\s+chiều|dốc|vực|cầu|trẻ\s+em|người\s+đi\s+bộ|nguy\s+hiểm|tai\s+nạn|ùn\s+tắc|thi\s+công|gió\s+ngang|chướng\s+ngại\s+vật|hầm|cứu\s+nạn|đường\s+cụt/i.test(qText)) {
        return {
          tag: 'Mẹo biển báo · Nhận diện nhóm Nguy hiểm & Chỉ dẫn',
          formula: `${ansSummary}. Hình tam giác viền đỏ nền vàng = CẢNH BÁO NGUY HIỂM (đọc hướng dốc/lệch từ trái sang phải; đường sắt có hàng rào = có rào chắn, đầu tàu/chữ X = không rào chắn; hình thoi vàng = đường ưu tiên, tam giác ngược ▼ = giao đường ưu tiên).`,
          rule: 'Hình vuông/chữ nhật nền xanh = CHỈ DẪN (được ưu tiên qua đường hẹp, làn cứu nạn, cầu vượt/hầm chui người đi bộ).'
        };
      }
      // Các biển báo còn lại trong Chương V
      return {
        tag: 'Báo hiệu đường bộ · Quy chuẩn QCVN 41:2024',
        formula: `${ansSummary}. Ghi nhớ 5 nhóm biển chuẩn Việt Nam: Tròn viền đỏ = Cấm; Tam giác vàng viền đỏ = Nguy hiểm; Tròn xanh = Hiệu lệnh bắt buộc; Vuông/chữ nhật xanh = Chỉ dẫn; Chữ nhật trắng đen = Biển phụ.`,
        rule: 'Đối chiếu trực tiếp biểu tượng và hình dạng biển để chọn chính xác đáp án theo QCVN 41:2024.'
      };
    }

    // --- D. CHƯƠNG VI: SA HÌNH & XỬ LÝ TÌNH HUỐNG GIAO THÔNG (Q486–600) ---
    if (
      (typeof question.originalNum === 'number' && question.originalNum >= 486 && question.originalNum <= 600) ||
      /thứ\s+tự\s+(?:các\s+)?xe\s+đi|theo\s+hướng\s+mũi\s+tên|theo\s+tín\s+hiệu\s+đèn|xe\s+nào\s+(?:được\s+(?:quyền\s+)?đi\s+trước|phải\s+nhường|vi\s+phạm|chấp\s+hành|đỗ\s+vi\s+phạm|vượt\s+đúng|phải\s+dừng|dừng\s+đúng)|xe\s+kéo\s+nhau|bạn\s+xử\s+lý\s+như\s+thế\s+nào|xe\s+của\s+bạn/i.test(qText)
    ) {
      // D1. Có xe ưu tiên (Chữa cháy > Quân sự > Công an > Cứu thương)
      if (/chữa\s+cháy|quân\s+sự|công\s+an|cứu\s+thương/i.test(corrText)) {
        return {
          tag: 'Mẹo sa hình · Thứ tự Xe ưu tiên (Hỏa – Quân – Công – Thương)',
          formula: `${ansSummary}. Áp dụng 5 bước vàng: Xe đã chớm vào giao lộ đi trước (Nhất chớm), sau đó đến xe ưu tiên theo thứ tự: Chữa cháy (Hỏa) → Quân sự (Quân) → Công an (Công) → Cứu thương (Thương).`,
          rule: 'Luật TTATGTĐB 2024: Sau xe ưu tiên xét tiếp Đường ưu tiên → Bên phải trống → Rẽ phải, Đi thẳng, Rẽ trái.'
        };
      }
      // D2. Xe kéo nhau / kéo rơ moóc trong sa hình (Q510, 515, 518)
      if (/xe\s+kéo\s+nhau|xe\s+tải\s+kéo\s+xe/i.test(qText)) {
        return {
          tag: 'Luật sa hình · Quy định kéo xe & rơ moóc',
          formula: `${ansSummary}. Luật TTATGTĐB 2024 cấm dùng ô tô kéo mô tô/xe ba bánh và cấm kéo nối tiếp từ 2 xe/rơ moóc trở lên (xe đang kéo rơ moóc không được kéo thêm xe khác).`,
          rule: 'Các tình huống xe kéo xe có thêm rơ moóc hoặc kéo mô tô trong sa hình đều là VI PHẠM / KHÔNG ĐÚNG.'
        };
      }
      // D3. Đỗ xe / dừng xe vi phạm trong sa hình (Q505, 508, 509, 557, 558, 592)
      if (/đỗ\s+vi\s+phạm|dừng\s+tại\s+vị\s+trí|được\s+dừng\s+xe\s+ở\s+vị\s+trí|dừng\s+đúng/i.test(qText)) {
        return {
          tag: 'Luật sa hình · Dừng, đỗ xe đúng quy định',
          formula: `${ansSummary}. Kiểm tra 3 yếu tố trên hình: biển cấm dừng/đỗ (và biển phụ chỉ loại xe), chiều đường (không đỗ ngược chiều/bên trái đường 1 chiều) và khoảng cách an toàn (không dừng trên vạch người đi bộ, không sát đường sắt < 5 m).`,
          rule: 'Luật TTATGTĐB 2024: Phải dừng, đỗ sát lề phải theo chiều đi và tuân thủ biển cấm.'
        };
      }
      // D4. Tín hiệu đèn & Xe vi phạm / chấp hành đúng quy tắc (Q486, 499–503, 526–529, 532, 538, 543, 548, 553–554, 559–563, 565–566, 569–571)
      if (/tín\s+hiệu\s+đèn|vi\s+phạm\s+quy\s+tắc|chấp\s+hành\s+(?:đúng\s+)?quy\s+tắc|cảnh\s+sát|các\s+xe\s+đi\s+như\s+thế\s+nào/i.test(qText)) {
        return {
          tag: 'Mẹo sa hình · Đối chiếu Đèn tín hiệu & Làn mũi tên',
          formula: `${ansSummary}. Xét từng xe theo 2 bước: (1) Đèn xanh được đi, đèn đỏ phải dừng; (2) Hướng mũi tên của xe có trùng với biển phân làn / mũi tên xanh trên đèn hay không.`,
          rule: 'Nếu có CSGT giơ tay thẳng đứng giữa ngã tư thì tất cả xe dừng trước vạch (trừ xe đã vào trong giao lộ).'
        };
      }
      // D5. Hướng xe được phép / không được phép đi (Q507, 511–512, 514, 519, 521–524, 535, 537, 539, 545, 594)
      if (/hướng\s+nào/i.test(qText)) {
        if (/xe\s+gắn\s+máy/i.test(qText)) {
          return {
            tag: 'Mẹo sa hình · Hướng đi của xe gắn máy',
            formula: `${ansSummary}. Biển "Cấm ô tô" và "Cấm mô tô" đều KHÔNG có hiệu lực với xe gắn máy (< 50 cm³, điện ≤ 4 kW) nên xe gắn máy được phép đi cả ba hướng.`,
            rule: 'Đừng nhầm xe gắn máy với xe mô tô: Biển Cấm mô tô chỉ cấm mô tô ≥ 50 cm³.'
          };
        }
        return {
          tag: 'Mẹo sa hình · Xác định hướng đi theo biển báo',
          formula: `${ansSummary}. Đối chiếu biển trước ngã tư: "Cấm rẽ trái" KHÔNG cấm quay đầu; "Cấm ô tô con" cấm luôn cả xe tải; biển tròn xanh hiệu lệnh đặt trước ngã tư bắt buộc đi đúng hướng mũi tên.`,
          rule: 'Chú ý biển "Cấm đi ngược chiều" (tròn đỏ gạch ngang trắng) cấm mọi loại xe đi vào hướng đó.'
        };
      }
      // D6. Vượt xe, quay đầu, nhập làn, đường sắt & xử lý tình huống an toàn (Q513, 530–531, 542, 550, 552, 555–556, 564, 572–600)
      if (/vượt|quay\s+đầu|xử\s+lý|nhập\s+làn|rào\s+chắn|đèn\s+pha|container|lùi|hỏng/i.test(qText)) {
        return {
          tag: 'Luật sa hình · Xử lý tình huống an toàn (Luật 2024)',
          formula: `${ansSummary}. Nguyên tắc xử lý an toàn: luôn giảm tốc và nhường người đi bộ, xe đạp, xe đang lùi, xe container rẽ phải (điểm mù lớn); cấm vượt qua vạch liền, nơi giao nhau, khi xe khác đang vượt hoặc vượt đoàn xe đạp có tổ chức.`,
          rule: 'Trên cao tốc nhập làn phải đi làn tăng tốc; gặp rào chắn đường sắt đang đóng phải dừng trước rào chắn.'
        };
      }
      // D7. Thứ tự các xe đi & nhường đường (5 bước vàng sa hình)
      return {
        tag: 'Mẹo sa hình · 5 bước vàng "Nhất chớm – Nhì ưu – Tam đường – Tứ hướng"',
        formula: `${ansSummary}. Thứ tự xét chuẩn Luật 2024: (1) Xe đã chớm vào giao lộ → (2) Xe ưu tiên → (3) Xe trên đường ưu tiên (theo biển báo) → (4) Xe không vướng bên phải (hoặc vòng xuyến nhường trái) → (5) Rẽ phải → Đi thẳng → Rẽ trái.`,
        rule: 'Xe đi trên đường không ưu tiên (biển tam giác ngược ▼) hoặc rẽ trái cắt đầu xe đi thẳng luôn phải nhường.'
      };
    }

    return null;
  }

  // =========================================================================
  // REMAINING CHAPTER I–IV TEXT LAW EXPLANATIONS (Ensures 600/600 Coverage)
  // =========================================================================

  function getRemainingDrivingLawExplanation(question) {
    if (!question || !question.questionText) return null;
    if (!isDrivingContextQuestion(question)) return null;
    const qText = normalizeText(question.questionText);
    const { label: corrLabel, text: corrText } = getCorrectOptionMeta(question);
    const cleanCorr = corrText.replace(/[\s.]+$/, '');
    const ansSummary = cleanCorr ? `Đáp án đúng: ${corrLabel}. ${cleanCorr}` : '';
    const critPrefix = question.isCritical ? 'Câu điểm liệt · ' : '';

    // 1. Trẻ em trên ô tô (Q17, Q42)
    if (/trẻ\s+em\s+dưới\s+10\s+tuổi|thiết\s+bị\s+an\s+toàn\s+cho\s+trẻ\s+em/i.test(qText)) {
      return {
        tag: 'Luật TTATGTĐB 2024 · An toàn trẻ em trên ô tô',
        formula: 'Trẻ em dưới 10 tuổi và chiều cao dưới 1,35 m KHÔNG được ngồi cùng hàng ghế lái (trừ xe chỉ có 1 hàng ghế) và phải dùng thiết bị an toàn phù hợp.',
        rule: 'Quy định mới bắt buộc theo Luật Trật tự, an toàn giao thông đường bộ 2024.'
      };
    }

    // 2. Đèn vàng & 5 nhóm biển báo (Q33, Q40)
    if (/tín\s+hiệu\s+màu\s+vàng/i.test(qText)) {
      return {
        tag: 'Luật TTATGTĐB 2024 · Tín hiệu đèn vàng',
        formula: 'Đèn vàng phải DỪNG trước vạch dừng (chỉ đi tiếp khi đã trên vạch hoặc qua vạch). Đèn vàng nhấp nháy được đi nhưng phải giảm tốc, nhường người đi bộ.',
        rule: 'Phân biệt rõ: Đèn vàng sáng liên tục = dừng trước vạch; Đèn vàng nhấp nháy = đi chậm chú ý nhường.'
      };
    }
    if (/có\s+bao\s+nhiêu\s+nhóm\s+biển\s+báo/i.test(qText)) {
      return {
        tag: 'QCVN 41:2024 · 5 nhóm biển báo đường bộ',
        formula: 'Gồm đủ 5 nhóm: Biển báo cấm, Biển báo nguy hiểm, Biển hiệu lệnh, Biển chỉ dẫn và Biển phụ.',
        rule: 'Mẹo nhớ 5 chữ cái đầu: Cấm – Nguy – Hiệu – Chỉ – Phụ.'
      };
    }

    // 3. Hành vi bị nghiêm cấm & Mô tô/Xe gắn máy (Q19-32, Q52, Q63-76, Q197, Q254)
    if (/bị\s+(?:nghiêm\s+)?cấm|không\s+được\s+phép|không\s+được\s+(?:thực\s+hiện|sử\s+dụng)|mũ\s+bảo\s+hiểm|điện\s+thoại/i.test(qText)) {
      return {
        tag: `${critPrefix}Luật TTATGTĐB 2024 · Quy định cấm & An toàn`,
        formula: `${ansSummary}. Luật 2024 nghiêm cấm tuyệt đối các hành vi gây mất an toàn (buông tay, kéo/đẩy xe khác, dùng tay cầm điện thoại, dùng ô khi đi mô tô, lạng lách, bỏ trốn sau tai nạn...).`,
        rule: question.isCritical
          ? 'Đây là câu điểm liệt — luôn chọn phương án tuân thủ an toàn tuyệt đối ("Không được phép / Bị nghiêm cấm / Cả ý trên").'
          : 'Mẹo nhớ: Các hành vi tiềm ẩn nguy cơ tai nạn hoặc gian lận giấy tờ/biển số/đồng hồ đều bị nghiêm cấm.'
      };
    }

    // 4. Quy tắc vượt, chuyển làn, chuyển hướng, dừng đỗ, tránh xe, xuống dốc, đường sắt, hầm, cao tốc, kéo xe
    if (/vượt\s+xe|chuyển\s+làn|chuyển\s+hướng|quay\s+đầu|lùi\s+xe|dừng\s+xe,\s*đỗ\s+xe|tránh\s+xe|xuống\s+dốc|nhường\s+đường|xe\s+ưu\s+tiên|đường\s+ngang|hầm\s+đường\s+bộ|thanh\s+nối\s+cứng|kéo\s+rơ\s+moóc|đường\s+cao\s+tốc|xuống\s+phà|giảm\s+tốc\s+độ|tốc\s+độ\s+tối\s+đa|người\s+đi\s+bộ|xe\s+buýt/i.test(qText)) {
      return {
        tag: `${critPrefix}Quy tắc giao thông · Luật TTATGTĐB 2024`,
        formula: `${ansSummary}. Nguyên tắc cốt lõi: luôn quan sát, bật tín hiệu trước khi đổi làn/chuyển hướng, giảm tốc hoặc dừng nhường người đi bộ, xe lên dốc và xe ưu tiên; không dừng/đỗ/lùi/quay đầu ở nơi khuất tầm nhìn, đường sắt, hầm, cao tốc.`,
        rule: 'Mẹo nhớ nhanh: Xuống phà = cơ giới trước, thô sơ/đi bộ sau; xe hỏng phanh kéo bằng thanh nối cứng; quá lối ra cao tốc = đi tiếp lối ra sau.'
      };
    }

    // 5. Điều kiện người lái, giấy tờ, thu hồi GPLX, đăng ký xe, giám sát hành trình (Q136-143)
    if (/tập\s+lái|giấy\s+tờ\s+gì|thu\s+hồi|đăng\s+ký\s+xe|giám\s+sát\s+hành\s+trình|điều\s+kiện\s+nào/i.test(qText)) {
      return {
        tag: 'Luật TTATGTĐB 2024 · Điều kiện người lái & Phương tiện',
        formula: `${ansSummary}. Khi lái xe phải đủ tuổi, sức khỏe, có GPLX còn điểm/hiệu lực và mang đủ giấy tờ theo quy định; chủ xe cũ vẫn chịu trách nhiệm nếu chưa làm thủ tục thu hồi đăng ký, biển số.`,
        rule: 'Xe kinh doanh vận tải, xe chở người ≥ 08 chỗ KDVT, xe đầu kéo và xe cứu thương phải lắp thiết bị giám sát hành trình.'
      };
    }

    // 6. Hoạt động vận tải đường bộ (Q164, Q168-180)
    if (/vận\s+tải|vận\s+chuyển|hành\s+khách|hàng\s+hóa\s+nguy\s+hiểm|siêu\s+trường|động\s+vật\s+sống|cứu\s+hộ|trẻ\s+em\s+mầm\s+non|tay\s+lái\s+ở\s+bên\s+phải/i.test(qText)) {
      return {
        tag: 'Nghiệp vụ vận tải · Luật TTATGTĐB 2024',
        formula: `${ansSummary}. Hoạt động vận tải phải đón trả đúng nơi quy định, không tranh giành/quá tải; hàng nguy hiểm và hàng siêu trường, siêu trọng bắt buộc có giấy phép vận chuyển và biện pháp cảnh báo/áp tải.`,
        rule: 'Mẹo làm bài Chương Vận tải: Chọn phương án đầy đủ quy trình an toàn, bảo vệ hành khách và tuân thủ giấy phép.'
      };
    }

    // 7. Văn hóa giao thông, đạo đức nghề nghiệp, PCCC & Sơ cứu (Q181-205)
    if (/văn\s+hóa\s+giao\s+thông|đạo\s+đức\s+nghề\s+nghiệp|sơ\s+cứu|tai\s+nạn|phòng\s+cháy|chữa\s+cháy|bị\s+bỏng|chảy\s+máu|hô\s+hấp|ngọn\s+lửa|vũng\s+nước|ùn\s+tắc/i.test(qText)) {
      return {
        tag: 'Văn hóa giao thông · Sơ cứu & PCCC',
        formula: `${ansSummary}. Nguyên tắc ứng xử văn minh: chấp hành luật, nhường nhịn, giảm tốc qua vũng nước, không bấm còi liên tục. Khi sơ cứu: máu phun thành tia = chặn động mạch; ngạt thở = hô hấp nhân tạo; cháy xe = đưa sát lề, tắt khóa điện.`,
        rule: 'Luôn ưu tiên bảo vệ tính mạng con người và giữ thái độ bình tĩnh, hợp tác với cơ quan chức năng.'
      };
    }

    // 8. Kỹ thuật lái xe & Cấu tạo sửa chữa (Q208-285)
    if (/kỹ\s+thuật|thao\s+tác|phanh|vô\s+lăng|tay\s+ga|gương\s+chiếu\s+hậu|hộp\s+số|rãnh|ổ\s+gà|ngập\s+nước|đường\s+trơn|mưa|sương\s+mù|đèn\s+pha|mở\s+cửa|nhiên\s+liệu|động\s+cơ|lốp|kính\s+chắn\s+gió|ống\s+xả|bảo\s+dưỡng|que\s+thăm\s+dầu|giảm\s+thanh|bôi\s+trơn|ô\s+tô\s+điện|tự\s+đổ|đường\s+vòng|ghế\s+của\s+người\s+lái/i.test(qText)) {
      return {
        tag: `${critPrefix}Kỹ thuật lái xe & Cấu tạo ô tô`,
        formula: `${ansSummary}. Quy tắc kỹ thuật chuẩn: qua đường xấu/ngập/trơn/dốc dùng số thấp giữ đều ga; mở cửa quan sát trước–sau rồi mở hé; gặp đèn pha nhìn chếch lề phải; số tự động chỉ dùng chân phải; mức dầu nằm giữa vạch Min–Max.`,
        rule: 'Mẹo nhớ: Động cơ 4 kỳ = 4 hành trình, 1 lần sinh công; động cơ diesel không nổ do hết/lẫn khí/tắc lọc nhiên liệu.'
      };
    }

    // 9. Catch-all for any remaining driving-bank question (e.g. Q3, Q16, Q18...)
    if (question.optionStyle === 'number' || (typeof question.originalNum === 'number' && question.originalNum >= 1 && question.originalNum <= 600 && /đường\s+bộ|giao\s+thông|ô\s+tô|mô\s+tô|lái\s+xe/i.test(qText))) {
      return {
        tag: `${critPrefix}Luật TTATGTĐB 2024 · Kiến thức cốt lõi`,
        formula: `${ansSummary}.`,
        rule: question.isCritical
          ? 'Đây là câu điểm liệt — sai câu này sẽ bị trượt trực tiếp khi thi sát hạch.'
          : (question.category ? `Thuộc ${question.category} — nắm đúng từ khóa trọng tâm theo Luật TTATGTĐB 2024.` : 'Nắm đúng khái niệm và quy định trọng tâm theo Luật TTATGTĐB 2024.')
      };
    }

    return null;
  }

  function getDrivingQuestionExplanation(question) {
    if (!question) return null;
    return (
      getSpeedTipExplanation(question) ||
      getTheoryComparisonExplanation(question) ||
      getVisualAndSpecialDrivingExplanation(question) ||
      getRemainingDrivingLawExplanation(question)
    );
  }

  function getQuestionExplanation(question, options = {}) {
    if (!question) return null;
    const drivingExp = getDrivingQuestionExplanation(question);
    if (drivingExp) return drivingExp;

    if (options && options.allowGenericFallback) {
      const { label, text } = getCorrectOptionMeta(question);
      if (!text) return null;
      return {
        tag: question.isCritical ? 'Ghi nhớ câu điểm liệt' : 'Giải thích & Ghi nhớ đáp án đúng',
        formula: `Đáp án đúng: ${label}. ${text}`,
        rule: question.category
          ? `Thuộc ${question.category} — ghi nhớ ý cốt lõi của đáp án đúng để tránh nhầm lẫn.`
          : 'Ghi nhớ nội dung đáp án đúng trên cho các lượt ôn tiếp theo.'
      };
    }

    return null;
  }

  return {
    OFFICIAL_60_CRITICAL_NUMS,
    DRIVING_CHAPTER_RANGES,
    DRIVING_BANK_GROUPS,
    C1_EXAM_CONFIG,
    LICENSE_EXAM_PROFILES,
    LICENSE_CLASS_ORDER,
    getLicenseProfile,
    detectDrivingBankGroup,
    getEligibleLicenseClasses,
    detectDefaultLicenseClass,
    getQuestionChapterIndex,
    normalizeText,
    cleanDisplayText,
    isFrontMatterNoise,
    isCategoryHeader,
    isImageCaptionLine,
    isStandalonePageNumber,
    isFontNameBold,
    multiplyMatrix,
    applyPoint,
    transformRect,
    extractPageOperators,
    buildVisualLinesFromPdfPage,
    mergePageImageBoxes,
    isNumberedQuestionStream,
    splitMultiNumberedLine,
    parseNumberedStream,
    isDrivingLicenseBank,
    enrichDrivingMetadata,
    shouldShuffleOptions,
    buildC1ExamQuestions,
    buildDrivingExamQuestions,
    gradeC1Exam,
    gradeDrivingExam,
    getSpeedTipExplanation,
    getTheoryComparisonExplanation,
    getVisualAndSpecialDrivingExplanation,
    getRemainingDrivingLawExplanation,
    getDrivingQuestionExplanation,
    getQuestionExplanation
  };
});
