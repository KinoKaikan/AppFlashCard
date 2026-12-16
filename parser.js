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

  const C1_EXAM_CONFIG = {
    TOTAL_QUESTIONS: 35,
    PASS_SCORE: 32,
    DURATION_SECONDS: 22 * 60
  };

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
    return String(str)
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

  function getDrivingChapterForNum(num) {
    for (let i = 0; i < DRIVING_CHAPTER_RANGES.length; i++) {
      const r = DRIVING_CHAPTER_RANGES[i];
      if (num >= r.min && num <= r.max) return r.name;
    }
    return null;
  }

  function enrichDrivingMetadata(questions, filename) {
    if (!Array.isArray(questions) || questions.length === 0) return questions;
    const isDriving = isDrivingLicenseBank(questions, filename);

    return questions.map(q => {
      const explicitCrit = Boolean(q.isCritical) || /(?:điểm\s*liệt|\(\s*\*\s*\))/i.test(q.rawQText || '');
      const officialCrit = isDriving && OFFICIAL_60_CRITICAL_NUMS.has(q.originalNum);
      let category = q.category;
      if (isDriving && (!category || !/^CHƯƠNG\s+[IVX\d]/i.test(category))) {
        const autoCat = getDrivingChapterForNum(q.originalNum);
        if (autoCat) category = autoCat;
      }
      return {
        ...q,
        category,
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
   * Builds a randomized 35-question C1 Driving License Exam.
   * Follows official Bộ Công An C1 distribution (10 Ch.I + 1 Critical + 1 Ch.II + 2 Ch.III
   * + 1 Ch.IV + 10 Ch.V + 10 Ch.VI = 35 questions) when the bank is the 600-question set,
   * and gracefully adapts to smaller or custom banks while ensuring critical question inclusion.
   */
  function buildC1ExamQuestions(bank, filename) {
    if (!Array.isArray(bank) || bank.length === 0) return [];

    const enriched = enrichDrivingMetadata(bank, filename);
    const targetCount = Math.min(C1_EXAM_CONFIG.TOTAL_QUESTIONS, enriched.length);
    const criticalPool = enriched.filter(q => q.isCritical);
    const normalPool = enriched.filter(q => !q.isCritical);

    const selected = [];
    const usedIds = new Set();

    function pickFrom(pool, count) {
      const available = shuffleArray(pool.filter(q => !usedIds.has(q.id)));
      const take = available.slice(0, count);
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

    // 2. If 600-question driving bank structure is present, follow official C1 chapter quotas
    const isDriving = isDrivingLicenseBank(enriched, filename);
    if (isDriving && enriched.length >= 200) {
      for (let ci = 0; ci < DRIVING_CHAPTER_RANGES.length; ci++) {
        const range = DRIVING_CHAPTER_RANGES[ci];
        const bucket = normalPool.filter(q => q.originalNum >= range.min && q.originalNum <= range.max);
        pickFrom(bucket, range.c1Quota);
      }
    }

    // 3. Top up any remaining slots randomly from non-critical questions, then any unused
    if (selected.length < targetCount) {
      pickFrom(normalPool, targetCount - selected.length);
    }
    if (selected.length < targetCount) {
      pickFrom(enriched, targetCount - selected.length);
    }

    // Randomize order of the 35 questions so the critical question isn't in a predictable slot
    return shuffleArray(selected);
  }

  /**
   * Grades a C1 exam submission.
   * Passing condition:
   *   - correct >= 32 (or proportional min(32, total))
   *   - AND 0 wrong/unanswered critical questions (câu điểm liệt)
   */
  function gradeC1Exam(questions, examAnswers, elapsedSec) {
    const total = questions.length;
    const passScore = Math.min(C1_EXAM_CONFIG.PASS_SCORE, total);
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
        failReason = `Chưa đủ số câu đúng (${correct}/${total}, cần tối thiểu ${passScore}/${total} câu để đạt).`;
      }
    }

    return {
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

  return {
    OFFICIAL_60_CRITICAL_NUMS,
    DRIVING_CHAPTER_RANGES,
    C1_EXAM_CONFIG,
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
    gradeC1Exam,
    getSpeedTipExplanation
  };
});
