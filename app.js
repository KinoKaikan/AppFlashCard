/**
 * QuizMaster - Quizlet-Style Offline Flashcard & Quiz Web App (v5.0)
 *
 * Features:
 * - DOCX, PDF & TXT parsing (A/B/C/D lettered AND 1/2/3/4 numbered options like 600-question driving bank)
 * - Automatic Bold, Overlaid-Bold & Underline formatting detection for correct answers
 * - Automatic Question Image extraction from both PDF (CTM-based smart crop) and DOCX
 * - IndexedDB persistence (supports large image-rich decks without 5MB localStorage limits) + localStorage migration
 * - Official 60 critical questions (Câu điểm liệt) detection & C1 Driving License Mock Exam (35 questions, 32/35 pass, 0 critical errors, 22:00 countdown)
 * - Progressive Elimination / Mastery Tracking, 3D Flashcards, Category Study, Detail Search/Filter & Lightbox Zoom
 */

(function () {
  'use strict';

  const QP = window.QuizParser || {};

  const STORAGE_KEYS = {
    DECKS: 'qm_decks_v5',
    ACTIVE_DECK_ID: 'qm_active_deck_id_v5',
    THEME: 'qm_theme'
  };

  const DB_NAME = 'QuizMasterDB';
  const DB_VERSION = 1;
  const DB_STORE = 'decks';
  let dbInstance = null;

  const DETAIL_PAGE_SIZE = 50;

  const APP_STATE = {
    decks: [],               // Array of all deck objects
    activeDeckId: null,      // Active deck ID
    questionBank: [],        // References active deck questions
    bankFilename: '',        // References active deck name
    wrongQuestions: [],      // References active deck wrong questions
    masteredQuestionIds: [], // References active deck mastered question IDs
    flashcardIndex: 0,       // References active deck flashcard index
    studyOrderedIndex: 0,    // References last viewed index in 1..600 ordered study mode
    activeLicenseClass: 'C1',// Selected Vietnam driving license class (A1, A, B1, B, C1, C, D, E)
    pendingLicenseClass: 'C1',
    examSeenCounts: {},      // Per-deck map { [questionId]: timesAppearedInMockExam } for smart anti-repeat coverage
    activeFlashcardBank: [],

    // Detail view pagination state
    detailLimit: DETAIL_PAGE_SIZE,
    detailLastQuery: '',
    detailLastFilter: 'all',

    // Active quiz/exam session state
    currentSession: {
      mode: 'UNLEARNED_ONLY',
      questions: [],
      currentIndex: 0,
      userAnswers: [],
      examAnswers: {},       // index -> selectedOptionIndex (used in EXAM_C1 mode)
      studyResponses: {},    // index -> { selectedIndex, isCorrect, correctIndex } (used in STUDY_ORDERED mode)
      studyRangeStart: 0,    // range chunk start (0, 100, 200, ...) for 1..600 palette
      score: 0,
      isAnswered: false,
      timerInterval: null,
      remainingSec: 0,
      totalDurationSec: 0,
      c1Result: null
    }
  };

  let DOM = {};

  function initDOMElements() {
    DOM = {
      mainEl: document.querySelector('main'),

      // Views
      viewUpload: document.getElementById('view-upload'),
      viewQuiz: document.getElementById('view-quiz'),
      viewSummary: document.getElementById('view-summary'),
      viewWrong: document.getElementById('view-wrong'),
      viewDetail: document.getElementById('view-detail'),
      viewFlashcard: document.getElementById('view-flashcard'),
      viewCategories: document.getElementById('view-categories'),

      // Theme Toggle
      themeToggleBtn: document.getElementById('theme-toggle-btn'),
      themeIcon: document.getElementById('theme-icon'),

      // Nav & Badges
      navLogoBtn: document.getElementById('nav-logo-btn'),
      btnNavWrong: document.getElementById('btn-nav-wrong'),
      navWrongCount: document.getElementById('nav-wrong-count'),

      // Upload View & Progress
      dropZone: document.getElementById('drop-zone'),
      fileInput: document.getElementById('file-input'),
      btnLoadSample: document.getElementById('btn-load-sample'),
      uploadProgressBox: document.getElementById('upload-progress-box'),
      uploadProgressLabel: document.getElementById('upload-progress-label'),
      uploadProgressPercent: document.getElementById('upload-progress-percent'),
      uploadProgressFill: document.getElementById('upload-progress-fill'),
      bankInfoCard: document.getElementById('bank-info-card'),
      bankFilename: document.getElementById('bank-filename'),
      bankCountBadge: document.getElementById('bank-count-badge'),
      totalBankBtnCount: document.getElementById('total-bank-btn-count'),

      // Mastery Progress DOM
      masteredCountText: document.getElementById('mastered-count-text'),
      totalBankText: document.getElementById('total-bank-text'),
      masteredPercentText: document.getElementById('mastered-percent-text'),
      masteryProgressFill: document.getElementById('mastery-progress-fill'),

      // Bank Action Buttons
      btnStartExamC1: document.getElementById('btn-start-exam-c1'),
      btnStartExamLabel: document.getElementById('btn-start-exam-label'),
      licenseClassBar: document.getElementById('license-class-bar'),
      activeLicenseTag: document.getElementById('active-license-tag'),
      activeLicenseMeta: document.getElementById('active-license-meta'),
      licenseCoverageMeta: document.getElementById('license-coverage-meta'),
      btnResetExamCoverage: document.getElementById('btn-reset-exam-coverage'),
      btnChangeLicenseClass: document.getElementById('btn-change-license-class'),
      licensePickerModal: document.getElementById('license-picker-modal'),
      licenseModalSub: document.getElementById('license-modal-sub'),
      licenseOptionsGrid: document.getElementById('license-options-grid'),
      licenseBankNote: document.getElementById('license-bank-note'),
      licenseSelectedSummary: document.getElementById('license-selected-summary'),
      btnCloseLicenseModal: document.getElementById('btn-close-license-modal'),
      btnCancelLicenseModal: document.getElementById('btn-cancel-license-modal'),
      btnConfirmLicenseClass: document.getElementById('btn-confirm-license-class'),
      btnStartStudyOrdered: document.getElementById('btn-start-study-ordered'),
      orderedBankBtnCount: document.getElementById('ordered-bank-btn-count'),
      btnStartExam60: document.getElementById('btn-start-exam60'),
      btnOpenCategories: document.getElementById('btn-open-categories'),
      categoriesCountBtn: document.getElementById('categories-count-btn'),
      btnCategoriesQuit: document.getElementById('btn-categories-quit'),
      categoriesGrid: document.getElementById('categories-grid'),
      btnStartFlashcard: document.getElementById('btn-start-flashcard'),
      btnStartUnlearned: document.getElementById('btn-start-unlearned'),
      unlearnedCountBtn: document.getElementById('unlearned-count-btn'),
      btnStartQuiz: document.getElementById('btn-start-quiz'),
      btnViewAllQ: document.getElementById('btn-view-all-q'),
      btnStartWrong: document.getElementById('btn-start-wrong'),
      wrongCountBtn: document.getElementById('wrong-count-btn'),
      btnResetMastery: document.getElementById('btn-reset-mastery'),
      btnClearBank: document.getElementById('btn-clear-bank'),

      // Critical Questions Study Strip DOM
      criticalStudyStrip: document.getElementById('critical-study-strip'),
      criticalTotalCount: document.getElementById('critical-total-count'),
      criticalTotalCountSub: document.getElementById('critical-total-count-sub'),
      criticalMasteredCount: document.getElementById('critical-mastered-count'),
      btnStartCriticalQuiz: document.getElementById('btn-start-critical-quiz'),
      btnStartCriticalFc: document.getElementById('btn-start-critical-fc'),
      btnViewCriticalList: document.getElementById('btn-view-critical-list'),

      // Flashcard View DOM
      btnFcQuit: document.getElementById('btn-fc-quit'),
      fcModeTag: document.getElementById('fc-mode-tag'),
      fcProgressFill: document.getElementById('fc-progress-fill'),
      fcProgressText: document.getElementById('fc-progress-text'),
      flashcardCard: document.getElementById('flashcard-card'),
      fcCriticalBadge: document.getElementById('fc-critical-badge'),
      fcCardNum: document.getElementById('fc-card-num'),
      fcCardNumBack: document.getElementById('fc-card-num-back'),
      fcFrontText: document.getElementById('fc-front-text'),
      fcFrontImages: document.getElementById('fc-front-images'),
      fcBackText: document.getElementById('fc-back-text'),
      btnFcPrev: document.getElementById('btn-fc-prev'),
      btnFcFlip: document.getElementById('btn-fc-flip'),
      btnFcNext: document.getElementById('btn-fc-next'),
      btnFcReset: document.getElementById('btn-fc-reset'),
      fcJumpInput: document.getElementById('fc-jump-input'),
      btnFcJump: document.getElementById('btn-fc-jump'),

      // Detail View DOM
      btnDetailBack: document.getElementById('btn-detail-back'),
      detailSearchInput: document.getElementById('detail-search-input'),
      filterCountAll: document.getElementById('filter-count-all'),
      filterCountUnlearned: document.getElementById('filter-count-unlearned'),
      filterCountMastered: document.getElementById('filter-count-mastered'),
      filterPillCritical: document.getElementById('filter-pill-critical'),
      filterCountCritical: document.getElementById('filter-count-critical'),
      detailQuestionsContainer: document.getElementById('detail-questions-container'),

      // Quiz & C1 Exam View
      btnQuizQuit: document.getElementById('btn-quiz-quit'),
      examTimerBadge: document.getElementById('exam-timer-badge'),
      examTimerText: document.getElementById('exam-timer-text'),
      quizModeLabel: document.getElementById('quiz-mode-label'),
      quizProgressFill: document.getElementById('quiz-progress-fill'),
      quizProgressText: document.getElementById('quiz-progress-text'),
      quizBodyWrapper: document.getElementById('quiz-body-wrapper'),
      currentQIndex: document.getElementById('current-q-index'),
      qCriticalBadge: document.getElementById('q-critical-badge'),
      qTextContent: document.getElementById('q-text-content'),
      qImagesContainer: document.getElementById('q-images-container'),
      optionsContainer: document.getElementById('options-container'),
      feedbackMsg: document.getElementById('feedback-msg'),
      explanationBox: document.getElementById('explanation-box'),
      c1InlineNav: document.getElementById('c1-inline-nav'),
      btnC1Prev: document.getElementById('btn-c1-prev'),
      btnC1Next: document.getElementById('btn-c1-next'),
      quizSidePanel: document.getElementById('quiz-side-panel'),
      btnNextQ: document.getElementById('btn-next-q'),
      c1ExamSidebar: document.getElementById('c1-exam-sidebar'),
      c1SidebarTitleText: document.getElementById('c1-sidebar-title-text'),
      c1RulePassText: document.getElementById('c1-rule-pass-text'),
      c1AnsweredCount: document.getElementById('c1-answered-count'),
      c1TotalCount: document.getElementById('c1-total-count'),
      c1PaletteGrid: document.getElementById('c1-palette-grid'),
      btnSubmitC1: document.getElementById('btn-submit-c1'),
      studyOrderedSidebar: document.getElementById('study-ordered-sidebar'),
      studyMasteredCount: document.getElementById('study-mastered-count'),
      studyTotalCount: document.getElementById('study-total-count'),
      studyJumpInput: document.getElementById('study-jump-input'),
      btnStudyJump: document.getElementById('btn-study-jump'),
      studyRangeTabs: document.getElementById('study-range-tabs'),
      studyPaletteGrid: document.getElementById('study-palette-grid'),
      btnFlagQ: document.getElementById('btn-flag-q'),
      flagIcon: document.getElementById('flag-icon'),

      // Summary View
      summaryTitle: document.getElementById('summary-title'),
      summarySub: document.getElementById('summary-sub'),
      c1VerdictBanner: document.getElementById('c1-verdict-banner'),
      summaryDial: document.getElementById('summary-dial'),
      summaryPercent: document.getElementById('summary-percent'),
      summaryDialSubtext: document.getElementById('summary-dial-subtext'),
      statTotal: document.getElementById('stat-total'),
      statCorrect: document.getElementById('stat-correct'),
      statWrong: document.getElementById('stat-wrong'),
      c1ExtraStats: document.getElementById('c1-extra-stats'),
      btnSummaryNewC1: document.getElementById('btn-summary-new-c1'),
      summaryNewExamText: document.getElementById('summary-new-exam-text'),
      btnSummaryRepeatSame: document.getElementById('btn-summary-repeat-same'),
      btnSummaryReviewSession: document.getElementById('btn-summary-review-session'),
      summaryRepeatText: document.getElementById('summary-repeat-text'),
      summaryReviewText: document.getElementById('summary-review-text'),
      sessionReviewContainer: document.getElementById('session-review-container'),
      sessionReviewList: document.getElementById('session-review-list'),
      btnSummaryRestart: document.getElementById('btn-summary-restart'),
      btnSummaryWrong: document.getElementById('btn-summary-wrong'),
      summaryWrongCount: document.getElementById('summary-wrong-count'),
      btnSummaryHome: document.getElementById('btn-summary-home'),

      // Wrong Answers View
      btnWrongPracticeNow: document.getElementById('btn-wrong-practice-now'),
      btnClearAllWrong: document.getElementById('btn-clear-all-wrong'),
      wrongListContainer: document.getElementById('wrong-list-container'),

      // Image Lightbox
      imageLightbox: document.getElementById('image-lightbox'),
      lightboxClose: document.getElementById('lightbox-close'),
      lightboxImg: document.getElementById('lightbox-img'),

      // Toast Container
      toastContainer: document.getElementById('toast-container')
    };
  }

  // =========================================================================
  // INDEXEDDB PERSISTENCE LAYER (Supports large image-rich decks cleanly)
  // =========================================================================

  function openDeckDB() {
    return new Promise((resolve) => {
      if (dbInstance) {
        resolve(dbInstance);
        return;
      }
      if (!window.indexedDB) {
        resolve(null);
        return;
      }
      try {
        const req = window.indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = (e) => {
          const db = e.target.result;
          if (!db.objectStoreNames.contains(DB_STORE)) {
            db.createObjectStore(DB_STORE, { keyPath: 'id' });
          }
        };
        req.onsuccess = (e) => {
          dbInstance = e.target.result;
          resolve(dbInstance);
        };
        req.onerror = () => resolve(null);
      } catch (e) {
        resolve(null);
      }
    });
  }

  async function dbGetAllDecks() {
    const db = await openDeckDB();
    if (!db) return null;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(DB_STORE, 'readonly');
        const req = tx.objectStore(DB_STORE).getAll();
        req.onsuccess = () => {
          const list = Array.isArray(req.result) ? req.result : [];
          // Sort newest updated first
          list.sort((a, b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0));
          resolve(list);
        };
        req.onerror = () => resolve(null);
      } catch (e) {
        resolve(null);
      }
    });
  }

  async function dbPutDeck(deck) {
    if (!deck || !deck.id) return false;
    const db = await openDeckDB();
    if (!db) return false;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(DB_STORE, 'readwrite');
        tx.objectStore(DB_STORE).put(deck);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
      } catch (e) {
        resolve(false);
      }
    });
  }

  async function dbDeleteDeck(deckId) {
    const db = await openDeckDB();
    if (!db) return false;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(DB_STORE, 'readwrite');
        tx.objectStore(DB_STORE).delete(deckId);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
      } catch (e) {
        resolve(false);
      }
    });
  }

  function trySaveDecksToLocalStorage(decks) {
    try {
      const json = JSON.stringify(decks);
      // Only mirror to localStorage if well under the ~5MB quota (no large image decks)
      if (json.length < 2500000) {
        localStorage.setItem(STORAGE_KEYS.DECKS, json);
      }
    } catch (e) {
      // Ignore quota exceeded; IndexedDB holds full data safely
    }
  }

  // =========================================================================
  // UTILITY FUNCTIONS
  // =========================================================================

  function showToast(message, icon = 'info') {
    if (!DOM.toastContainer) return;
    const toast = document.createElement('div');
    toast.className = 'toast';
    toast.innerHTML = `<i data-lucide="${icon}"></i> <span>${escapeHTML(String(message))}</span>`;
    DOM.toastContainer.appendChild(toast);
    if (window.lucide) lucide.createIcons();

    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transform = 'translateX(100%)';
      toast.style.transition = 'all 0.3s ease';
      setTimeout(() => toast.remove(), 300);
    }, 3400);
  }

  function setUploadProgress(visible, label = '', percent = 0) {
    if (!DOM.uploadProgressBox) return;
    if (!visible) {
      DOM.uploadProgressBox.style.display = 'none';
      return;
    }
    DOM.uploadProgressBox.style.display = 'block';
    const clamped = Math.max(0, Math.min(100, Math.round(percent)));
    if (DOM.uploadProgressLabel) DOM.uploadProgressLabel.textContent = label;
    if (DOM.uploadProgressPercent) DOM.uploadProgressPercent.textContent = `${clamped}%`;
    if (DOM.uploadProgressFill) DOM.uploadProgressFill.style.width = `${clamped}%`;
  }

  function shuffleArray(array) {
    const clone = [...array];
    for (let i = clone.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [clone[i], clone[j]] = [clone[j], clone[i]];
    }
    return clone;
  }

  function formatDuration(totalSec) {
    const safe = Math.max(0, Math.floor(totalSec));
    const mins = Math.floor(safe / 60);
    const secs = safe % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }

  function escapeHTML(str) {
    if (str === null || str === undefined) return '';
    return String(str).replace(/[&<>'"]/g,
      tag => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[tag] || tag)
    );
  }

  function cleanText(str) {
    if (QP.cleanDisplayText) return QP.cleanDisplayText(str);
    return String(str || '').replace(/\s+/g, ' ').trim();
  }

  function getQuestionTip(questionObj, allowGeneric = false) {
    if (!questionObj) return null;
    const parser = window.QuizParser || QP;
    if (parser.getQuestionExplanation) {
      return parser.getQuestionExplanation(questionObj, { allowGenericFallback: allowGeneric });
    }
    if (parser.getSpeedTipExplanation) return parser.getSpeedTipExplanation(questionObj);
    return null;
  }

  function buildExplanationHTML(questionObj, compact = false, allowGeneric = false) {
    const tip = getQuestionTip(questionObj, allowGeneric);
    if (!tip) return '';
    return `
      <div class="explanation-box${compact ? ' compact' : ''}">
        <div class="explanation-header">
          <i data-lucide="lightbulb"></i>
          <span>${escapeHTML(tip.tag)}</span>
        </div>
        <div class="explanation-formula">${escapeHTML(tip.formula)}</div>
        ${tip.rule ? `<div class="explanation-rule">${escapeHTML(tip.rule)}</div>` : ''}
      </div>
    `;
  }

  function renderExplanationInto(containerEl, questionObj, opts = {}) {
    if (!containerEl) return;
    if (!questionObj) {
      containerEl.style.display = 'none';
      containerEl.innerHTML = '';
      return;
    }

    const isCorrect = opts.isCorrect !== false;
    const tip = getQuestionTip(questionObj, false);

    if (tip) {
      const critExtra = questionObj.isCritical
        ? '<div class="explanation-rule" style="color: var(--danger); margin-top: 6px; font-weight: 600;">Lưu ý: Đây là câu điểm liệt — sai câu này khi thi sát hạch sẽ bị trượt trực tiếp.</div>'
        : '';
      containerEl.className = `explanation-box${questionObj.isCritical && !isCorrect ? ' is-critical-note' : ''}`;
      containerEl.innerHTML = `
        <div class="explanation-header">
          <i data-lucide="${questionObj.isCritical && !isCorrect ? 'shield-alert' : 'lightbulb'}"></i>
          <span>${escapeHTML(tip.tag)}</span>
        </div>
        <div class="explanation-formula">${escapeHTML(tip.formula)}</div>
        ${tip.rule ? `<div class="explanation-rule">${escapeHTML(tip.rule)}</div>` : ''}
        ${critExtra}
      `;
      containerEl.style.display = 'block';
      return;
    }

    // Universal takeaway box for non-driving / custom decks so 100% of answered questions have an explanation
    if (Array.isArray(questionObj.options) && questionObj.options.length > 0) {
      let corrIdx = typeof opts.targetCorrectIdx === 'number' && opts.targetCorrectIdx >= 0
        ? opts.targetCorrectIdx
        : questionObj.options.findIndex(o => o && o.isCorrect === true);
      if (corrIdx < 0 || corrIdx >= questionObj.options.length) corrIdx = 0;
      const correctOpt = questionObj.options[corrIdx];
      const corrLabel = getOptionLabel(questionObj, correctOpt, corrIdx);
      const corrText = cleanText(correctOpt ? correctOpt.text : '');

      const allAbovePattern = /(ba nhận định|cả hai ý|cả 2 ý|cả ba ý|cả 3 ý|tất cả|ba phương án|ý 1 và ý|ý 2 và ý)/i;
      let extraListHTML = '';
      if (allAbovePattern.test(corrText) && questionObj.options.length > 1) {
        const items = questionObj.options
          .map((o, i) => (i !== corrIdx ? `<li class="fc-all-above-item"><strong>${escapeHTML(getOptionLabel(questionObj, o, i))}.</strong> ${escapeHTML(cleanText(o.text))}</li>` : ''))
          .filter(Boolean)
          .join('');
        if (items) {
          extraListHTML = `<ul class="fc-all-above-list" style="margin-top: 8px;">${items}</ul>`;
        }
      }

      const noteText = questionObj.isCritical
        ? 'Đây là câu điểm liệt: sai câu này khi thi sát hạch sẽ bị trượt trực tiếp.'
        : (!isCorrect
            ? `${questionObj.category ? `${questionObj.category} · ` : ''}Ghi nhớ đáp án đúng trên; câu đã được lưu vào mục "Cần ôn lại".`
            : `${questionObj.category ? `${questionObj.category} · ` : ''}Bạn đã chọn đúng đáp án này.`);

      containerEl.className = `explanation-box ${questionObj.isCritical ? 'is-critical-note' : 'is-fallback'}`;
      containerEl.innerHTML = `
        <div class="explanation-header">
          <i data-lucide="${questionObj.isCritical ? 'shield-alert' : 'book-open'}"></i>
          <span>${questionObj.isCritical ? 'Ghi nhớ câu điểm liệt' : 'Giải thích & Ghi nhớ đáp án đúng'}</span>
        </div>
        <div class="explanation-formula">Đáp án đúng: ${escapeHTML(corrLabel)}. ${escapeHTML(corrText)}</div>
        ${extraListHTML}
        <div class="explanation-rule" style="margin-top: 6px;">${escapeHTML(noteText)}</div>
      `;
      containerEl.style.display = 'block';
      return;
    }

    containerEl.style.display = 'none';
    containerEl.innerHTML = '';
  }

  function renderAnswerBreakdown(targetEl, questionObj, fallbackText = 'N/A') {
    if (!targetEl) return;
    if (!questionObj || !Array.isArray(questionObj.options) || questionObj.options.length === 0) {
      targetEl.textContent = cleanText(fallbackText);
      return;
    }

    const correctOpt = questionObj.options.find(o => o && o.isCorrect) || questionObj.options[0];
    const correctText = cleanText(correctOpt ? correctOpt.text : fallbackText);
    const allAbovePattern = /(ba nhận định|cả hai ý|cả 2 ý|cả ba ý|cả 3 ý|tất cả|ba phương án|ý 1 và ý|ý 2 và ý)/i;
    const isAllAbove = allAbovePattern.test(correctText);
    const tipHTML = buildExplanationHTML(questionObj, true, true);

    if (isAllAbove && questionObj.options.length > 1) {
      let choicesListHTML = '';
      questionObj.options.forEach((opt, oIdx) => {
        if (opt !== correctOpt) {
          const label = getOptionLabel(questionObj, opt, oIdx);
          choicesListHTML += `<li class="fc-all-above-item"><strong>${escapeHTML(label)}.</strong> ${escapeHTML(cleanText(opt.text))}</li>`;
        }
      });

      const prefix = (correctOpt && correctOpt.label) ? `${correctOpt.label}. ` : '';
      targetEl.innerHTML = `
        <div style="font-size: 0.98rem; font-weight: 700; color: var(--primary); margin-bottom: 6px;">
          ✓ ${escapeHTML(prefix + correctText)}
        </div>
        <ul class="fc-all-above-list">
          ${choicesListHTML}
        </ul>
        ${tipHTML}
      `;
    } else {
      const prefix = (questionObj.optionStyle === 'number' && correctOpt && correctOpt.label)
        ? `${correctOpt.label}. `
        : '';
      if (tipHTML) {
        targetEl.innerHTML = `<div>${escapeHTML(prefix + correctText)}</div>${tipHTML}`;
      } else {
        targetEl.textContent = prefix + correctText;
      }
    }
    if (tipHTML && window.lucide) lucide.createIcons();
  }

  function attachHorizontalSwipe(el, onSwipeLeft, onSwipeRight) {
    if (!el) return;
    let startX = 0;
    let startY = 0;
    let tracking = false;

    el.addEventListener('touchstart', (e) => {
      if (!e.touches || e.touches.length !== 1) return;
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
      tracking = true;
    }, { passive: true });

    el.addEventListener('touchend', (e) => {
      if (!tracking || !e.changedTouches || e.changedTouches.length !== 1) return;
      tracking = false;
      const dx = e.changedTouches[0].clientX - startX;
      const dy = e.changedTouches[0].clientY - startY;
      if (Math.abs(dx) >= 55 && Math.abs(dy) < 42 && Math.abs(dx) > Math.abs(dy) * 1.35) {
        el.dataset.swipedAt = String(Date.now());
        if (dx < 0 && typeof onSwipeLeft === 'function') onSwipeLeft();
        else if (dx > 0 && typeof onSwipeRight === 'function') onSwipeRight();
      }
    }, { passive: true });
  }

  function getOptionLabel(question, opt, idx) {
    if (question && question.optionStyle === 'number') {
      return (opt && (opt.label || opt.origLabel)) ? String(opt.label || opt.origLabel) : String(idx + 1);
    }
    const labels = ['A', 'B', 'C', 'D', 'E', 'F'];
    return labels[idx] || String(idx + 1);
  }

  function openImageLightbox(src) {
    if (!DOM.imageLightbox || !DOM.lightboxImg || !src) return;
    DOM.lightboxImg.src = src;
    DOM.imageLightbox.style.display = 'flex';
    if (window.lucide) lucide.createIcons();
  }

  function closeImageLightbox() {
    if (!DOM.imageLightbox) return;
    DOM.imageLightbox.style.display = 'none';
    if (DOM.lightboxImg) DOM.lightboxImg.src = '';
  }

  function renderImagesInto(containerEl, images) {
    if (!containerEl) return;
    containerEl.innerHTML = '';
    if (!Array.isArray(images) || images.length === 0) {
      containerEl.style.display = 'none';
      return;
    }
    containerEl.style.display = 'flex';
    images.forEach((src, i) => {
      if (!src) return;
      const img = document.createElement('img');
      img.className = 'question-image-item';
      img.src = src;
      img.alt = `Hình ảnh minh họa câu hỏi ${i + 1}`;
      img.loading = 'lazy';
      img.decoding = 'async';
      img.title = 'Nhấp để phóng to hình ảnh';
      img.addEventListener('click', (e) => {
        e.stopPropagation();
        openImageLightbox(src);
      });
      containerEl.appendChild(img);
    });
  }

  function buildImagesHTML(images, extraClass = '') {
    if (!Array.isArray(images) || images.length === 0) return '';
    const imgs = images.filter(Boolean).map((src, i) =>
      `<img class="question-image-item" src="${src}" loading="lazy" decoding="async" alt="Hình ảnh câu hỏi ${i + 1}" title="Nhấp để phóng to">`
    ).join('');
    if (!imgs) return '';
    return `<div class="question-images-container ${extraClass}">${imgs}</div>`;
  }

  function compressImageDataUrl(dataUrl, maxWidth = 960, quality = 0.80) {
    return new Promise((resolve) => {
      if (!dataUrl || typeof Image === 'undefined') {
        resolve(dataUrl);
        return;
      }
      const img = new Image();
      img.onload = () => {
        try {
          if (img.width <= maxWidth && dataUrl.length < 180000) {
            resolve(dataUrl);
            return;
          }
          const scale = img.width > maxWidth ? (maxWidth / img.width) : 1;
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(img.width * scale));
          canvas.height = Math.max(1, Math.round(img.height * scale));
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL('image/jpeg', quality));
        } catch (e) {
          resolve(dataUrl);
        }
      };
      img.onerror = () => resolve(dataUrl);
      img.src = dataUrl;
    });
  }

  function stopExamTimer() {
    if (APP_STATE.currentSession && APP_STATE.currentSession.timerInterval) {
      clearInterval(APP_STATE.currentSession.timerInterval);
      APP_STATE.currentSession.timerInterval = null;
    }
  }

  function showView(viewElement) {
    if (viewElement !== DOM.viewQuiz) {
      stopExamTimer();
      if (DOM.mainEl) DOM.mainEl.classList.remove('wide-mode');
    }

    const allViews = [
      DOM.viewUpload,
      DOM.viewQuiz,
      DOM.viewSummary,
      DOM.viewWrong,
      DOM.viewDetail,
      DOM.viewFlashcard,
      DOM.viewCategories
    ];

    allViews.forEach(v => {
      if (v) v.classList.remove('active');
    });

    if (viewElement) {
      viewElement.classList.add('active');
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
    if (window.lucide) lucide.createIcons();
  }

  function initTheme() {
    const savedTheme = localStorage.getItem(STORAGE_KEYS.THEME) || 'light';
    document.documentElement.setAttribute('data-theme', savedTheme);
    updateThemeIcon(savedTheme);
  }

  function toggleTheme() {
    const currentTheme = document.documentElement.getAttribute('data-theme');
    const newTheme = currentTheme === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', newTheme);
    localStorage.setItem(STORAGE_KEYS.THEME, newTheme);
    updateThemeIcon(newTheme);
  }

  function updateThemeIcon(theme) {
    const icon = document.getElementById('theme-icon');
    if (icon) {
      icon.setAttribute('data-lucide', theme === 'dark' ? 'sun' : 'moon');
      if (window.lucide) lucide.createIcons();
    }
  }

  // =========================================================================
  // MULTI-DECK DATA PERSISTENCE & DECK MANAGEMENT
  // =========================================================================

  function extractAnswerLetterHelper(text) {
    if (!text) return null;
    let cleanText = text.trim();

    let m = cleanText.match(/(?:Đáp\s*án|Answer|Key|Đáp\s*án\s*đúng)[:\s]*([A-F])/i);
    if (m) return m[1].toUpperCase();

    m = cleanText.match(/\([A-Z]*([A-F])[A-Z]*\s+HOÀNG\)/i);
    if (m) return m[1].toUpperCase();
    m = cleanText.match(/\(NHUNG\s+HOÀNG\)\s*([A-F])/i);
    if (m) return m[1].toUpperCase();

    m = cleanText.match(/^([A-D])\s+[A-Z]/);
    if (m) return m[1].toUpperCase();

    m = cleanText.match(/(?:[a-z0-9\-\:\?\)\,\'\"][\s\-]*)([A-D])(?:[\s\-]+[A-Za-z0-9\"\'\(]+|[\,\.\?\)]|$)/);
    if (m) {
      const ans = m[1].toUpperCase();
      const startPos = m.index;
      const beforeChar = startPos > 0 ? cleanText[startPos - 1] : ' ';
      const afterStr = cleanText.substring(startPos + 1, startPos + 6);
      if (!(ans === 'A' && beforeChar === ' ' && /^\s+[a-z]/.test(afterStr))) {
        return ans;
      }
    }

    m = cleanText.match(/[\?\.]\s*([A-D])\s*$/i);
    if (m) return m[1].toUpperCase();

    m = cleanText.match(/[a-z]([A-D])(?:\s+|$|[A-Z])/);
    if (m) {
      const ans = m[1].toUpperCase();
      if (!(ans === 'A' && /\ba\s+[a-z]/.test(cleanText))) {
        return ans;
      }
    }

    return null;
  }

  function sanitizeQuestionBank(questions, filename = '') {
    if (!Array.isArray(questions)) return [];

    const sanitized = questions.map(q => {
      if (!q || !Array.isArray(q.options) || q.options.length === 0) return q;

      let cleanQText = q.questionText || '';
      const isNumbered = q.optionStyle === 'number' || q.options.every(o => /^[1-4]$/.test(String(o.origLabel || o.label || '')));

      if (isNumbered) {
        // Safe cleanup for numbered-option questions (NEVER strip letters like "hạng B", "C1", "Biển 1")
        cleanQText = cleanText(
          cleanQText.replace(/^Câu\s*\d+\s*\*?\s*[\.\:\)]?\s*/i, '')
        );

        let corrIdx = (typeof q.correctIndex === 'number' && q.correctIndex >= 0 && q.correctIndex < q.options.length)
          ? q.correctIndex
          : q.options.findIndex(o => o && o.isCorrect === true);
        if (corrIdx === -1) corrIdx = 0;

        return {
          ...q,
          optionStyle: 'number',
          questionText: cleanQText,
          images: Array.isArray(q.images) ? q.images : [],
          options: q.options.map((opt, oIdx) => ({
            ...opt,
            text: cleanText(opt.text),
            label: opt.label || String(oIdx + 1),
            origLabel: opt.origLabel || String(oIdx + 1),
            isCorrect: oIdx === corrIdx
          })),
          correctIndex: corrIdx
        };
      }

      // Lettered-option legacy sanitizer (preserves AET102c & VNR202 behavior)
      if (cleanQText.includes('?')) {
        const qMarkIdx = cleanQText.indexOf('?');
        const afterQMark = cleanQText.substring(qMarkIdx + 1).trim();
        if (afterQMark.length > 0 && (q.options.some(opt => opt.text && afterQMark.includes(opt.text.substring(0, 15))) || afterQMark.length > 50)) {
          cleanQText = cleanQText.substring(0, qMarkIdx + 1).trim();
        }
      }

      cleanQText = cleanQText.replace(/\([0-9\-\s]+\)/g, '');
      cleanQText = cleanQText.replace(/\(NHUNG\s*HOÀNG\)/gi, '');
      cleanQText = cleanQText.replace(/\(NHUNGC\s*HOÀNG\)/gi, '');
      cleanQText = cleanQText.replace(/Fill in the blank with the correct words\s*[:\.]?/gi, '');
      cleanQText = cleanQText.replace(/Fill in the blank\s*[:\.]?/gi, '');
      cleanQText = cleanQText.replace(/^(Câu\s*\d+[:\.]?|\d+[:\.\)])\s*/i, '');

      let corrIdx = (typeof q.correctIndex === 'number') ? q.correctIndex : -1;
      const hasCorrectOption = q.options.some(o => o && o.isCorrect === true);
      let usedEmbeddedWatermark = false;

      if (corrIdx === -1 || !hasCorrectOption || corrIdx >= q.options.length) {
        const ansLetter = extractAnswerLetterHelper(q.rawQText || cleanQText);
        if (ansLetter) {
          const matchIdx = q.options.findIndex(o => o.label === ansLetter || o.origLabel === ansLetter);
          if (matchIdx !== -1) {
            corrIdx = matchIdx;
            usedEmbeddedWatermark = true;
          }
        }
        if (corrIdx === -1 || corrIdx >= q.options.length) {
          const idxCorrect = q.options.findIndex(o => o && o.isCorrect === true);
          corrIdx = idxCorrect !== -1 ? idxCorrect : 0;
        }
      }

      // Only strip embedded AET102c watermark letters when watermark pattern is present
      if (usedEmbeddedWatermark || /NHUNG\s*HOÀNG/i.test(q.rawQText || '')) {
        const targetAns = q.options[corrIdx] ? (q.options[corrIdx].origLabel || q.options[corrIdx].label) : null;
        if (targetAns && /^[A-F]$/.test(targetAns)) {
          const ansRegex1 = new RegExp('(\\w+)\\s*-\\s*' + targetAns + '\\s*(\\w+)', 'gi');
          cleanQText = cleanQText.replace(ansRegex1, '$1$2');

          const ansRegex2 = new RegExp('(?:^|\\s|\\:|\\?|\\))\\s*' + targetAns + '\\s*(?:\\s+|$|\\.|\\?)', 'g');
          cleanQText = cleanQText.replace(ansRegex2, ' ');

          const ansRegex3 = new RegExp('([\\w\\)])\\s*' + targetAns + '\\s+([\\w\\"])', 'g');
          cleanQText = cleanQText.replace(ansRegex3, '$1 $2');
        }
      }

      cleanQText = cleanQText.replace(/(?:Đáp\s*án|Answer|Key|Đáp\s*án\s*đúng)[:\s]*[A-F]/gi, '');
      cleanQText = cleanText(cleanQText);

      const sanitizedOptions = q.options.map((opt, oIdx) => ({
        ...opt,
        text: cleanText(opt.text),
        isCorrect: oIdx === corrIdx
      }));

      return {
        ...q,
        questionText: cleanQText,
        images: Array.isArray(q.images) ? q.images : [],
        options: sanitizedOptions,
        correctIndex: corrIdx
      };
    });

    return QP.enrichDrivingMetadata ? QP.enrichDrivingMetadata(sanitized, filename) : sanitized;
  }

  function syncActiveDeck(persistToDb = false) {
    if (!Array.isArray(APP_STATE.decks) || APP_STATE.decks.length === 0) {
      APP_STATE.activeDeckId = null;
      APP_STATE.questionBank = [];
      APP_STATE.bankFilename = '';
      APP_STATE.wrongQuestions = [];
      APP_STATE.masteredQuestionIds = [];
      APP_STATE.flashcardIndex = 0;
      APP_STATE.activeFlashcardBank = [];
      try {
        localStorage.removeItem(STORAGE_KEYS.ACTIVE_DECK_ID);
      } catch (e) {}
      return;
    }

    let activeDeck = APP_STATE.decks.find(d => d.id === APP_STATE.activeDeckId);
    if (!activeDeck) {
      activeDeck = APP_STATE.decks[0];
      APP_STATE.activeDeckId = activeDeck.id;
    }

    activeDeck.questions = sanitizeQuestionBank(activeDeck.questions || [], activeDeck.name || '');

    APP_STATE.questionBank = activeDeck.questions;
    APP_STATE.bankFilename = activeDeck.name || 'Bộ đề';
    APP_STATE.wrongQuestions = activeDeck.wrongQuestions || [];
    APP_STATE.masteredQuestionIds = activeDeck.masteredQuestionIds || [];
    APP_STATE.flashcardIndex = activeDeck.flashcardIndex || 0;
    APP_STATE.studyOrderedIndex = activeDeck.studyOrderedIndex || 0;
    APP_STATE.examSeenCounts = (activeDeck.examSeenCounts && typeof activeDeck.examSeenCounts === 'object')
      ? activeDeck.examSeenCounts
      : {};
    const detectedDefaultLic = QP.detectDefaultLicenseClass
      ? QP.detectDefaultLicenseClass(activeDeck.questions, activeDeck.name)
      : 'C1';
    const eligibleLicList = (QP.isDrivingLicenseBank && QP.isDrivingLicenseBank(activeDeck.questions, activeDeck.name) && QP.getEligibleLicenseClasses)
      ? QP.getEligibleLicenseClasses(activeDeck.questions, activeDeck.name)
      : null;
    if (activeDeck.licenseClass && (!eligibleLicList || eligibleLicList.includes(activeDeck.licenseClass))) {
      APP_STATE.activeLicenseClass = activeDeck.licenseClass;
    } else {
      APP_STATE.activeLicenseClass = detectedDefaultLic;
      if (eligibleLicList) activeDeck.licenseClass = detectedDefaultLic;
    }
    APP_STATE.activeFlashcardBank = APP_STATE.questionBank;

    try {
      localStorage.setItem(STORAGE_KEYS.ACTIVE_DECK_ID, APP_STATE.activeDeckId);
    } catch (e) {}

    if (persistToDb) {
      dbPutDeck(activeDeck);
      trySaveDecksToLocalStorage(APP_STATE.decks);
    }
  }

  function saveCurrentDeckState() {
    if (!APP_STATE.activeDeckId) return;
    const activeDeck = APP_STATE.decks.find(d => d.id === APP_STATE.activeDeckId);
    if (activeDeck) {
      activeDeck.masteredQuestionIds = APP_STATE.masteredQuestionIds;
      activeDeck.wrongQuestions = APP_STATE.wrongQuestions;
      if (APP_STATE.activeFlashcardBank === APP_STATE.questionBank) {
        activeDeck.flashcardIndex = APP_STATE.flashcardIndex;
      }
      activeDeck.studyOrderedIndex = APP_STATE.studyOrderedIndex || 0;
      activeDeck.examSeenCounts = APP_STATE.examSeenCounts || {};
      if (APP_STATE.activeLicenseClass) {
        activeDeck.licenseClass = APP_STATE.activeLicenseClass;
      }
      activeDeck.updatedAt = Date.now();
      dbPutDeck(activeDeck);
    }
    trySaveDecksToLocalStorage(APP_STATE.decks);
    updateUIState();
  }

  async function loadStoredData() {
    try {
      const savedActiveId = localStorage.getItem(STORAGE_KEYS.ACTIVE_DECK_ID);
      const idbDecks = await dbGetAllDecks();

      if (Array.isArray(idbDecks) && idbDecks.length > 0) {
        APP_STATE.decks = idbDecks;
        APP_STATE.activeDeckId = savedActiveId || idbDecks[0].id;
      } else {
        // Migrate from localStorage if present
        const savedDecks = localStorage.getItem(STORAGE_KEYS.DECKS);
        if (savedDecks) {
          APP_STATE.decks = JSON.parse(savedDecks);
          APP_STATE.activeDeckId = savedActiveId || (APP_STATE.decks[0] ? APP_STATE.decks[0].id : null);
          for (const d of APP_STATE.decks) {
            await dbPutDeck(d);
          }
        } else {
          const legacyBank = localStorage.getItem('qm_question_bank');
          const legacyFilename = localStorage.getItem('qm_bank_filename');
          const legacyMastered = localStorage.getItem('qm_mastered_questions');
          const legacyWrong = localStorage.getItem('qm_wrong_questions');

          APP_STATE.decks = [];

          if (legacyBank) {
            const bank = JSON.parse(legacyBank);
            const deck = {
              id: 'deck_legacy_' + Date.now(),
              name: legacyFilename || 'Bộ đề cương đã nạp',
              questions: bank,
              masteredQuestionIds: legacyMastered ? JSON.parse(legacyMastered) : [],
              wrongQuestions: legacyWrong ? JSON.parse(legacyWrong) : [],
              flashcardIndex: 0,
              createdAt: Date.now(),
              updatedAt: Date.now()
            };
            APP_STATE.decks.push(deck);
            APP_STATE.activeDeckId = deck.id;
            await dbPutDeck(deck);
          } else if (window.SAMPLE_QUESTIONS && window.SAMPLE_QUESTIONS.length > 0) {
            const sampleDeck = {
              id: 'deck_sample_vnr202',
              name: '[VNR202] ĐỀ CƯƠNG THẦY NHỰTVH.docx',
              questions: window.SAMPLE_QUESTIONS,
              masteredQuestionIds: [],
              wrongQuestions: [],
              flashcardIndex: 0,
              createdAt: Date.now(),
              updatedAt: Date.now()
            };
            APP_STATE.decks.push(sampleDeck);
            APP_STATE.activeDeckId = sampleDeck.id;
            await dbPutDeck(sampleDeck);
          }
        }
      }

      syncActiveDeck(false);
      updateUIState();
    } catch (err) {
      console.error('Error loading stored data:', err);
    }
  }

  function isCurrentDeckDriving() {
    return Boolean(QP.isDrivingLicenseBank && QP.isDrivingLicenseBank(APP_STATE.questionBank, APP_STATE.bankFilename));
  }

  function getActiveLicenseProfile() {
    const parser = window.QuizParser || QP;
    if (parser.getLicenseProfile) {
      return parser.getLicenseProfile(APP_STATE.activeLicenseClass || 'C1');
    }
    return {
      code: 'C1',
      label: 'Hạng C1',
      shortLabel: 'Hạng C1',
      totalQuestions: 35,
      passScore: 32,
      durationMinutes: 22,
      durationSeconds: 22 * 60
    };
  }

  function getCurrentDrivingBankGroup() {
    const parser = window.QuizParser || QP;
    if (parser.detectDrivingBankGroup) {
      return parser.detectDrivingBankGroup(APP_STATE.questionBank, APP_STATE.bankFilename);
    }
    return null;
  }

  function getEligibleLicenseClassesForCurrentDeck() {
    const parser = window.QuizParser || QP;
    if (parser.getEligibleLicenseClasses) {
      return parser.getEligibleLicenseClasses(APP_STATE.questionBank, APP_STATE.bankFilename);
    }
    return ['B', 'C1', 'C', 'D', 'E'];
  }

  function renderLicensePickerOptions() {
    if (!DOM.licenseOptionsGrid) return;
    const parser = window.QuizParser || QP;
    const bankGroup = getCurrentDrivingBankGroup();
    const eligible = getEligibleLicenseClassesForCurrentDeck();
    const profiles = parser.LICENSE_EXAM_PROFILES || {};
    let selectedCode = APP_STATE.pendingLicenseClass || APP_STATE.activeLicenseClass || eligible[0] || 'C1';
    if (!eligible.includes(selectedCode)) {
      selectedCode = eligible[0] || 'C1';
      APP_STATE.pendingLicenseClass = selectedCode;
    }

    if (DOM.licenseModalSub && bankGroup) {
      DOM.licenseModalSub.textContent =
        `Đã nhận diện: ${bankGroup.label}. Chỉ hiển thị các hạng dùng chung bộ câu hỏi này theo chuẩn máy sát hạch Cục CSGT.`;
    }

    DOM.licenseOptionsGrid.innerHTML = '';
    eligible.forEach(code => {
      const p = profiles[code];
      if (!p) return;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `license-option-card${code === selectedCode ? ' selected' : ''}`;
      btn.setAttribute('data-license', code);
      btn.innerHTML = `
        <div class="license-card-top">
          <span class="license-card-code">${escapeHTML(p.label)}</span>
          <span class="license-card-spec">${p.totalQuestions} câu · ${p.durationMinutes}p</span>
        </div>
        <div class="license-card-desc">${escapeHTML(p.vehicleDesc)}</div>
        <div class="license-card-pass">Đạt ≥ ${p.passScore}/${p.totalQuestions} · 1 câu điểm liệt · Xếp Chương I → VI</div>
      `;
      btn.addEventListener('click', () => {
        APP_STATE.pendingLicenseClass = code;
        renderLicensePickerOptions();
      });
      btn.addEventListener('dblclick', () => {
        APP_STATE.pendingLicenseClass = code;
        confirmLicenseClassSelection();
      });
      DOM.licenseOptionsGrid.appendChild(btn);
    });

    if (DOM.licenseBankNote) {
      if (bankGroup && bankGroup.note) {
        DOM.licenseBankNote.style.display = 'flex';
        DOM.licenseBankNote.innerHTML = `<i data-lucide="info"></i><span>${escapeHTML(bankGroup.note)}</span>`;
        if (window.lucide) lucide.createIcons();
      } else {
        DOM.licenseBankNote.style.display = 'none';
      }
    }

    const cur = parser.getLicenseProfile ? parser.getLicenseProfile(selectedCode) : null;
    if (DOM.licenseSelectedSummary && cur) {
      DOM.licenseSelectedSummary.textContent =
        `Đề chuẩn ${cur.shortLabel || cur.label}: ${cur.totalQuestions} câu · ${cur.durationMinutes} phút · Đạt ≥ ${cur.passScore}/${cur.totalQuestions} · ${cur.bankHint}.`;
    }
  }

  function openLicensePickerModal() {
    if (!DOM.licensePickerModal) return;
    const eligible = getEligibleLicenseClassesForCurrentDeck();
    const current = APP_STATE.activeLicenseClass;
    APP_STATE.pendingLicenseClass = (current && eligible.includes(current)) ? current : (eligible[0] || 'C1');
    renderLicensePickerOptions();
    DOM.licensePickerModal.style.display = 'flex';
    if (window.lucide) lucide.createIcons();
  }

  function closeLicensePickerModal() {
    if (!DOM.licensePickerModal) return;
    DOM.licensePickerModal.style.display = 'none';
  }

  function confirmLicenseClassSelection(explicitCode) {
    const parser = window.QuizParser || QP;
    const eligible = getEligibleLicenseClassesForCurrentDeck();
    let chosenCode = explicitCode || APP_STATE.pendingLicenseClass || APP_STATE.activeLicenseClass || eligible[0] || 'C1';
    if (isCurrentDeckDriving() && eligible.length > 0 && !eligible.includes(chosenCode)) {
      chosenCode = eligible[0];
    }
    const profile = parser.getLicenseProfile ? parser.getLicenseProfile(chosenCode) : getActiveLicenseProfile();
    APP_STATE.activeLicenseClass = profile.code;
    APP_STATE.pendingLicenseClass = profile.code;
    saveCurrentDeckState();
    closeLicensePickerModal();
    showToast(
      `Đã chọn ${profile.shortLabel || profile.label} — Đề thi thử ${profile.totalQuestions} câu · ${profile.durationMinutes} phút · Đạt ≥ ${profile.passScore}/${profile.totalQuestions}!`,
      'car'
    );
  }

  async function saveQuestionBank(bank, filename, options = {}) {
    if (!Array.isArray(APP_STATE.decks)) APP_STATE.decks = [];

    const existingIndex = APP_STATE.decks.findIndex(d => d.name.toLowerCase() === filename.toLowerCase());
    let targetDeck;
    const isDriving = Boolean(QP.isDrivingLicenseBank && QP.isDrivingLicenseBank(bank, filename));
    const defaultLicense = isDriving && QP.detectDefaultLicenseClass
      ? QP.detectDefaultLicenseClass(bank, filename)
      : undefined;

    if (existingIndex !== -1) {
      targetDeck = APP_STATE.decks[existingIndex];
      targetDeck.questions = bank;
      const eligible = isDriving && QP.getEligibleLicenseClasses
        ? QP.getEligibleLicenseClasses(bank, filename)
        : null;
      if (isDriving && (!targetDeck.licenseClass || (eligible && !eligible.includes(targetDeck.licenseClass)))) {
        targetDeck.licenseClass = defaultLicense;
      }
      targetDeck.updatedAt = Date.now();
      APP_STATE.activeDeckId = targetDeck.id;
    } else {
      targetDeck = {
        id: 'deck_' + Date.now() + '_' + Math.random().toString(36).substr(2, 6),
        name: filename,
        questions: bank,
        masteredQuestionIds: [],
        wrongQuestions: [],
        flashcardIndex: 0,
        studyOrderedIndex: 0,
        examSeenCounts: {},
        licenseClass: defaultLicense,
        createdAt: Date.now(),
        updatedAt: Date.now()
      };
      APP_STATE.decks.unshift(targetDeck);
      APP_STATE.activeDeckId = targetDeck.id;
    }

    syncActiveDeck(false);
    await dbPutDeck(targetDeck);
    trySaveDecksToLocalStorage(APP_STATE.decks);
    updateUIState();

    if (options.promptLicenseSelection && isCurrentDeckDriving()) {
      openLicensePickerModal();
    }
  }

  function switchActiveDeck(deckId) {
    APP_STATE.activeDeckId = deckId;
    syncActiveDeck(false);
    updateUIState();
    showToast(`Đã chuyển sang bộ đề: ${APP_STATE.bankFilename}`, 'folder-open');
  }

  async function deleteDeck(deckId) {
    const target = APP_STATE.decks.find(d => d.id === deckId);
    const name = target ? target.name : 'bộ đề';
    if (confirm(`Bạn có chắc muốn xóa bộ đề "${name}" khỏi danh sách?`)) {
      APP_STATE.decks = APP_STATE.decks.filter(d => d.id !== deckId);
      if (APP_STATE.activeDeckId === deckId) {
        APP_STATE.activeDeckId = APP_STATE.decks.length > 0 ? APP_STATE.decks[0].id : null;
      }
      await dbDeleteDeck(deckId);
      trySaveDecksToLocalStorage(APP_STATE.decks);
      syncActiveDeck(false);
      updateUIState();
      showToast(`Đã xóa bộ đề "${name}".`, 'trash-2');
    }
  }

  function saveWrongQuestions() {
    saveCurrentDeckState();
  }

  function saveMasteredQuestions() {
    saveCurrentDeckState();
  }

  function resetMasteryProgress() {
    APP_STATE.masteredQuestionIds = [];
    saveCurrentDeckState();
    showToast('Đã đặt lại tiến độ! Tất cả câu hỏi trong bộ đề này được đưa về trạng thái "Chưa thuộc".', 'rotate-ccw');
  }

  function clearQuestionBank() {
    if (APP_STATE.activeDeckId) {
      deleteDeck(APP_STATE.activeDeckId);
    }
  }

  function renderDecksGrid() {
    const container = document.getElementById('decks-container');
    const grid = document.getElementById('decks-grid');
    const countText = document.getElementById('decks-count-text');

    if (!container || !grid) return;

    const decks = APP_STATE.decks || [];

    if (decks.length === 0) {
      container.style.display = 'none';
      return;
    }

    container.style.display = 'block';
    if (countText) countText.textContent = `${decks.length} bộ`;
    grid.innerHTML = '';

    decks.forEach((deck, idx) => {
      const isActive = deck.id === APP_STATE.activeDeckId;
      const totalQ = deck.questions ? deck.questions.length : 0;
      const imgCount = deck.questions ? deck.questions.filter(q => Array.isArray(q.images) && q.images.length > 0).length : 0;
      const critCount = deck.questions ? deck.questions.filter(q => q.isCritical).length : 0;
      const masteredCount = deck.masteredQuestionIds ? deck.masteredQuestionIds.length : 0;
      const percent = totalQ > 0 ? Math.round((masteredCount / totalQ) * 100) : 0;

      const row = document.createElement('div');
      row.className = `toc-deck-row ${isActive ? 'active' : ''}`;

      const metaBits = [`Đã thuộc ${masteredCount}/${totalQ} (${percent}%)`];
      if (deck.licenseClass && QP.getLicenseProfile && QP.isDrivingLicenseBank && QP.isDrivingLicenseBank(deck.questions || [], deck.name || '')) {
        const lp = QP.getLicenseProfile(deck.licenseClass);
        metaBits.unshift(lp.shortLabel || lp.label);
      }
      if (imgCount > 0) metaBits.push(`${imgCount} hình`);
      if (critCount > 0) metaBits.push(`${critCount} điểm liệt`);

      row.innerHTML = `
        <span class="toc-deck-num">${String(idx + 1).padStart(2, '0')}</span>
        <div class="toc-deck-main">
          <div class="toc-deck-name">${escapeHTML(deck.name)}</div>
          <div class="toc-deck-sub">${metaBits.join(' · ')}</div>
        </div>
        <div class="toc-deck-meta">${totalQ} thẻ</div>
        <div class="toc-deck-actions">
          ${isActive ? `
            <span class="toc-active-tag">Đang mở</span>
          ` : `
            <button class="btn btn-secondary btn-sm btn-switch-deck" data-id="${deck.id}">
              Mở bộ này
            </button>
          `}
          <button class="btn btn-outline btn-sm btn-delete-deck" data-id="${deck.id}" title="Xóa bộ đề này" style="color: var(--danger); border-color: var(--danger-border);">
            <i data-lucide="trash-2"></i>
          </button>
        </div>
      `;

      grid.appendChild(row);
    });

    grid.querySelectorAll('.btn-switch-deck').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const id = e.currentTarget.getAttribute('data-id');
        switchActiveDeck(id);
      });
    });

    grid.querySelectorAll('.btn-delete-deck').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const id = e.currentTarget.getAttribute('data-id');
        deleteDeck(id);
      });
    });

    if (window.lucide) lucide.createIcons();
  }

  function updateUIState() {
    renderDecksGrid();
    syncLandingDeckFromActive();

    const bankSize = APP_STATE.questionBank.length;
    const wrongSize = APP_STATE.wrongQuestions.length;
    const masteredSize = APP_STATE.masteredQuestionIds.length;
    const unlearnedSize = Math.max(0, bankSize - masteredSize);
    const criticalSize = APP_STATE.questionBank.filter(q => q.isCritical).length;

    const uniqueCats = new Set(APP_STATE.questionBank.map(q => q.category || 'Chưa phân loại'));
    if (DOM.categoriesCountBtn) DOM.categoriesCountBtn.textContent = `${uniqueCats.size} Phần`;

    // Nav Wrong button
    if (DOM.btnNavWrong) {
      if (wrongSize > 0) {
        DOM.btnNavWrong.style.display = 'inline-flex';
        if (DOM.navWrongCount) DOM.navWrongCount.textContent = wrongSize;
      } else {
        DOM.btnNavWrong.style.display = 'none';
      }
    }

    // Upload View Card & Mastery Bar
    if (DOM.bankInfoCard) {
      if (bankSize > 0) {
        DOM.bankInfoCard.style.display = 'block';
        if (DOM.bankFilename) DOM.bankFilename.textContent = APP_STATE.bankFilename;
        if (DOM.bankCountBadge) {
          const imgCount = APP_STATE.questionBank.filter(q => Array.isArray(q.images) && q.images.length > 0).length;
          DOM.bankCountBadge.textContent = `${bankSize} câu${imgCount > 0 ? ` • ${imgCount} hình` : ''}${criticalSize > 0 ? ` • ${criticalSize} điểm liệt` : ''}`;
        }
        if (DOM.totalBankBtnCount) DOM.totalBankBtnCount.textContent = bankSize;
        if (DOM.orderedBankBtnCount) DOM.orderedBankBtnCount.textContent = bankSize;
        const fcBtnCount = document.getElementById('fc-bank-btn-count');
        if (fcBtnCount) fcBtnCount.textContent = bankSize;

        if (DOM.masteredCountText) DOM.masteredCountText.textContent = masteredSize;
        if (DOM.totalBankText) DOM.totalBankText.textContent = bankSize;
        const percent = Math.round((masteredSize / bankSize) * 100);
        if (DOM.masteredPercentText) DOM.masteredPercentText.textContent = `${percent}%`;
        if (DOM.masteryProgressFill) DOM.masteryProgressFill.style.width = `${percent}%`;

        if (DOM.unlearnedCountBtn) DOM.unlearnedCountBtn.textContent = unlearnedSize;

        if (DOM.filterCountAll) DOM.filterCountAll.textContent = bankSize;
        if (DOM.filterCountUnlearned) DOM.filterCountUnlearned.textContent = unlearnedSize;
        if (DOM.filterCountMastered) DOM.filterCountMastered.textContent = masteredSize;
        if (DOM.filterPillCritical) {
          if (criticalSize > 0) {
            DOM.filterPillCritical.style.display = 'inline-flex';
            if (DOM.filterCountCritical) DOM.filterCountCritical.textContent = criticalSize;
          } else {
            DOM.filterPillCritical.style.display = 'none';
          }
        }

        if (DOM.btnStartWrong) {
          if (wrongSize > 0) {
            DOM.btnStartWrong.style.display = 'inline-flex';
            if (DOM.wrongCountBtn) DOM.wrongCountBtn.textContent = wrongSize;
          } else {
            DOM.btnStartWrong.style.display = 'none';
          }
        }

        // Update Driving License Class Bar & Dynamic Exam CTA
        const isDriving = isCurrentDeckDriving();
        const licProfile = getActiveLicenseProfile();
        const licShort = licProfile.shortLabel || licProfile.label;
        if (DOM.licenseClassBar) {
          if (isDriving) {
            const eligible = getEligibleLicenseClassesForCurrentDeck();
            const seenMap = APP_STATE.examSeenCounts || {};
            const seenTotal = APP_STATE.questionBank.filter(q => (Number(seenMap[q.id]) || 0) > 0).length;
            const seenCrit = APP_STATE.questionBank.filter(q => q.isCritical && (Number(seenMap[q.id]) || 0) > 0).length;
            const covPct = bankSize > 0 ? Math.round((seenTotal / bankSize) * 100) : 0;

            DOM.licenseClassBar.style.display = 'flex';
            if (DOM.activeLicenseTag) DOM.activeLicenseTag.textContent = licShort;
            if (DOM.activeLicenseMeta) {
              DOM.activeLicenseMeta.textContent =
                `Chuẩn CSGT: ${licProfile.totalQuestions} câu (Ch.I → VI) · ${licProfile.durationMinutes} phút · Đạt ≥ ${licProfile.passScore}/${licProfile.totalQuestions} · Không sai điểm liệt`;
            }
            if (DOM.licenseCoverageMeta) {
              if (seenTotal > 0) {
                DOM.licenseCoverageMeta.textContent =
                  `Chống trùng lặp: Đã phủ ${seenTotal}/${bankSize} câu (${covPct}%)${criticalSize > 0 ? ` · Điểm liệt: ${seenCrit}/${criticalSize}` : ''}`;
              } else {
                DOM.licenseCoverageMeta.textContent =
                  `Chống trùng lặp: Bật · Ưu tiên bốc câu chưa gặp để phủ đều 100% bộ đề`;
              }
            }
            if (DOM.btnResetExamCoverage) {
              DOM.btnResetExamCoverage.style.display = seenTotal > 0 ? 'inline-flex' : 'none';
            }
            if (DOM.btnChangeLicenseClass) {
              const span = DOM.btnChangeLicenseClass.querySelector('span');
              if (span) span.textContent = eligible.length > 1 ? 'Đổi hạng bằng' : 'Xem chuẩn bộ đề';
            }
          } else {
            DOM.licenseClassBar.style.display = 'none';
          }
        }
        if (DOM.btnStartExamC1) {
          DOM.btnStartExamC1.style.display = isDriving ? 'inline-flex' : 'none';
          if (DOM.btnStartExamLabel) {
            DOM.btnStartExamLabel.textContent = `Thi Thử ${licShort} (${licProfile.totalQuestions} câu · ${licProfile.durationMinutes} phút)`;
          }
        }

        // Update Dedicated Critical Questions Study Strip
        if (DOM.criticalStudyStrip) {
          if (criticalSize > 0) {
            const criticalMastered = APP_STATE.questionBank.filter(
              q => q.isCritical && APP_STATE.masteredQuestionIds.includes(q.id)
            ).length;
            DOM.criticalStudyStrip.style.display = 'flex';
            if (DOM.criticalTotalCount) DOM.criticalTotalCount.textContent = criticalSize;
            if (DOM.criticalTotalCountSub) DOM.criticalTotalCountSub.textContent = criticalSize;
            if (DOM.criticalMasteredCount) DOM.criticalMasteredCount.textContent = criticalMastered;
          } else {
            DOM.criticalStudyStrip.style.display = 'none';
          }
        }
      } else {
        DOM.bankInfoCard.style.display = 'none';
      }
    }
  }

  // =========================================================================
  // DETAIL QUESTIONS & ANSWERS VIEW ENGINE (With Images, Critical Filter & Pagination)
  // =========================================================================

  function renderDetailQuestions(searchText = '', filterStatus = 'all', resetPagination = true) {
    const container = document.getElementById('detail-questions-container');
    if (!container) return;

    if (resetPagination || searchText !== APP_STATE.detailLastQuery || filterStatus !== APP_STATE.detailLastFilter) {
      APP_STATE.detailLimit = DETAIL_PAGE_SIZE;
      APP_STATE.detailLastQuery = searchText;
      APP_STATE.detailLastFilter = filterStatus;
    }

    container.innerHTML = '';

    const query = searchText.toLowerCase().trim();

    const filtered = APP_STATE.questionBank.filter(q => {
      const isMastered = APP_STATE.masteredQuestionIds.includes(q.id);

      if (filterStatus === 'unlearned' && isMastered) return false;
      if (filterStatus === 'mastered' && !isMastered) return false;
      if (filterStatus === 'critical' && !q.isCritical) return false;

      if (!query) return true;

      const numMatch = String(q.originalNum || '').includes(query) || (`câu ${q.originalNum}`).includes(query);
      const qMatches = (q.questionText || '').toLowerCase().includes(query);
      const optMatches = q.options.some(o => (o.text || '').toLowerCase().includes(query));
      return numMatch || qMatches || optMatches;
    });

    if (filtered.length === 0) {
      container.innerHTML = `
        <div class="empty-state">
          <div class="empty-icon"><i data-lucide="search-x"></i></div>
          <h3>Không tìm thấy câu hỏi phù hợp!</h3>
          <p style="color: var(--text-muted); margin-top: 8px;">Thử nhập từ khóa khác hoặc chuyển bộ lọc.</p>
        </div>
      `;
      if (window.lucide) lucide.createIcons();
      return;
    }

    const visibleItems = filtered.slice(0, APP_STATE.detailLimit);

    visibleItems.forEach((q, idx) => {
      const card = document.createElement('div');
      card.className = 'wrong-item-card';

      const isMastered = APP_STATE.masteredQuestionIds.includes(q.id);
      const badgeStyle = isMastered
        ? 'background: var(--success-bg); color: var(--success);'
        : 'background: var(--primary-light); color: var(--primary);';
      const badgeText = isMastered ? '✓ Đã thuộc' : 'Chưa thuộc';

      let optionsHTML = '';
      q.options.forEach((opt, oIdx) => {
        const label = getOptionLabel(q, opt, oIdx);
        const isCorrect = opt.isCorrect;

        optionsHTML += `
          <div class="detail-option-row ${isCorrect ? 'is-correct' : ''}">
            <div class="detail-option-badge">${escapeHTML(label)}</div>
            <div style="flex: 1;">${escapeHTML(opt.text)} ${isCorrect ? '<strong style="color: var(--success); margin-left: 8px;">[ĐÁP ÁN ĐÚNG]</strong>' : ''}</div>
          </div>
        `;
      });

      const critBadgeHTML = q.isCritical
        ? '<span class="critical-badge" style="margin-left: 8px;">⚠️ ĐIỂM LIỆT</span>'
        : '';

      card.innerHTML = `
        <div class="wrong-item-header">
          <span style="display: flex; align-items: center; flex-wrap: wrap; gap: 4px;">
            <strong>Câu ${q.originalNum || idx + 1}</strong>
            ${critBadgeHTML}
            ${q.category ? `<small style="margin-left: 6px; color: var(--primary); font-size: 0.78rem; background: var(--primary-light); padding: 2px 8px; border-radius: 6px;">${escapeHTML(q.category)}</small>` : ''}
          </span>
          <span class="badge" style="${badgeStyle}">${badgeText}</span>
        </div>
        <div class="wrong-item-q">${escapeHTML(q.questionText)}</div>
        ${buildImagesHTML(q.images, 'detail-images-container')}
        <div style="margin-top: 12px;">
          ${optionsHTML}
        </div>
        ${buildExplanationHTML(q, true, true)}
      `;

      container.appendChild(card);
    });

    if (filtered.length > visibleItems.length) {
      const remaining = filtered.length - visibleItems.length;
      const loadMoreWrap = document.createElement('div');
      loadMoreWrap.className = 'load-more-detail-wrap';
      loadMoreWrap.innerHTML = `
        <button class="btn btn-secondary" id="btn-load-more-detail">
          <i data-lucide="chevrons-down"></i> Hiển thị thêm (${Math.min(DETAIL_PAGE_SIZE, remaining)} / còn ${remaining} câu)
        </button>
      `;
      container.appendChild(loadMoreWrap);

      const loadMoreBtn = loadMoreWrap.querySelector('#btn-load-more-detail');
      if (loadMoreBtn) {
        loadMoreBtn.addEventListener('click', () => {
          APP_STATE.detailLimit += DETAIL_PAGE_SIZE;
          renderDetailQuestions(searchText, filterStatus, false);
        });
      }
    }

    if (window.lucide) lucide.createIcons();
  }

  function addMasteredQuestion(qId) {
    if (!APP_STATE.masteredQuestionIds.includes(qId)) {
      APP_STATE.masteredQuestionIds.push(qId);
      saveMasteredQuestions();
    }
  }

  function removeMasteredQuestion(qId) {
    APP_STATE.masteredQuestionIds = APP_STATE.masteredQuestionIds.filter(id => id !== qId);
    saveMasteredQuestions();
  }

  function addWrongQuestion(qObj) {
    const exists = APP_STATE.wrongQuestions.some(w => w.id === qObj.id);
    if (!exists) {
      APP_STATE.wrongQuestions.push(qObj);
      saveWrongQuestions();
    }
  }

  function removeWrongQuestion(qId) {
    APP_STATE.wrongQuestions = APP_STATE.wrongQuestions.filter(w => w.id !== qId);
    saveWrongQuestions();
    renderWrongList();
  }

  // =========================================================================
  // CATEGORY / CHAPTER SELECTION ENGINE
  // =========================================================================

  function renderCategoryList() {
    const grid = document.getElementById('categories-grid');
    if (!grid) return;
    grid.innerHTML = '';

    if (APP_STATE.questionBank.length === 0) {
      grid.innerHTML = `
        <div class="empty-state" style="grid-column: 1 / -1;">
          <div class="empty-icon"><i data-lucide="book-x"></i></div>
          <h3>Chưa có dữ liệu câu hỏi!</h3>
          <p style="color: var(--text-muted); margin-top: 8px;">Vui lòng nạp file câu hỏi để học theo chương.</p>
        </div>
      `;
      if (window.lucide) lucide.createIcons();
      return;
    }

    const catMap = {};
    APP_STATE.questionBank.forEach(q => {
      const catName = q.category || 'Chưa phân loại';
      if (!catMap[catName]) catMap[catName] = [];
      catMap[catName].push(q);
    });

    const catNames = Object.keys(catMap);
    if (DOM.categoriesCountBtn) DOM.categoriesCountBtn.textContent = `${catNames.length} Phần`;

    // Pinned Special Card for All Critical Questions (Câu điểm liệt) when present
    const criticalQuestions = APP_STATE.questionBank.filter(q => q.isCritical);
    if (criticalQuestions.length > 0) {
      const critTotal = criticalQuestions.length;
      const critMastered = criticalQuestions.filter(q => APP_STATE.masteredQuestionIds.includes(q.id)).length;
      const critPct = Math.round((critMastered / critTotal) * 100);

      const critCard = document.createElement('div');
      critCard.className = 'category-card category-card-critical';
      critCard.innerHTML = `
        <div>
          <div class="category-meta">
            <span class="critical-badge">BẮT BUỘC ĐÚNG 100%</span>
            <span><strong style="color: var(--text-main);">${critMastered}</strong> / ${critTotal} câu</span>
          </div>
          <h3 class="category-title">Tất cả câu điểm liệt (${critTotal} câu)</h3>
          <div class="category-progress-bar">
            <div class="category-progress-fill" style="width: ${critPct}%;"></div>
          </div>
        </div>
        <div class="category-actions">
          <button class="btn btn-danger btn-start-critical-cat-quiz">
            <i data-lucide="shield-alert"></i> Trắc nghiệm (${critTotal})
          </button>
          <button class="btn btn-secondary btn-start-critical-cat-fc">
            <i data-lucide="layers"></i> Flashcard (${critTotal})
          </button>
        </div>
      `;
      grid.appendChild(critCard);

      const critQuizBtn = critCard.querySelector('.btn-start-critical-cat-quiz');
      const critFcBtn = critCard.querySelector('.btn-start-critical-cat-fc');
      if (critQuizBtn) critQuizBtn.addEventListener('click', () => startQuizSession('CRITICAL_ALL'));
      if (critFcBtn) critFcBtn.addEventListener('click', () => startFlashcardSession('__CRITICAL__'));
    }

    catNames.forEach((catName, idx) => {
      const questionsInCat = catMap[catName];
      const totalCount = questionsInCat.length;
      const masteredCount = questionsInCat.filter(q => APP_STATE.masteredQuestionIds.includes(q.id)).length;
      const percent = Math.round((masteredCount / totalCount) * 100);

      const card = document.createElement('div');
      card.className = 'category-card';

      card.innerHTML = `
        <div>
          <div class="category-meta">
            <span style="font-weight: 600; color: var(--primary);">Phần ${String(idx + 1).padStart(2, '0')}</span>
            <span><strong style="color: var(--text-main);">${masteredCount}</strong> / ${totalCount} câu</span>
          </div>
          <h3 class="category-title">${escapeHTML(catName)}</h3>

          <div class="category-progress-bar">
            <div class="category-progress-fill" style="width: ${percent}%;"></div>
          </div>
        </div>

        <div class="category-actions">
          <button class="btn btn-primary btn-start-cat-quiz" data-cat="${escapeHTML(catName)}">
            <i data-lucide="shuffle"></i> Trắc nghiệm (${totalCount})
          </button>
          <button class="btn btn-secondary btn-start-cat-fc" data-cat="${escapeHTML(catName)}">
            <i data-lucide="layers"></i> Flashcard (${totalCount})
          </button>
        </div>
      `;

      grid.appendChild(card);
    });

    grid.querySelectorAll('.btn-start-cat-quiz').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const cat = e.currentTarget.getAttribute('data-cat');
        startQuizSession('CATEGORY', cat);
      });
    });

    grid.querySelectorAll('.btn-start-cat-fc').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const cat = e.currentTarget.getAttribute('data-cat');
        startFlashcardSession(cat);
      });
    });

    if (window.lucide) lucide.createIcons();
  }

  function openCategoriesView() {
    renderCategoryList();
    showView(DOM.viewCategories);
  }

  // =========================================================================
  // DOCX PARSER ENGINE (Supports A/B/C/D, 1/2/3/4, Bold, Underline & Images)
  // =========================================================================

  async function parseDocxFile(arrayBuffer, filename) {
    try {
      setUploadProgress(true, 'Đang phân tích file Word (.docx)...', 15);
      showToast('Đang phân tích file .docx...', 'loader');

      if (!window.mammoth) {
        throw new Error('Thư viện Mammoth.js chưa được tải!');
      }

      const result = await window.mammoth.convertToHtml(
        { arrayBuffer: arrayBuffer },
        { styleMap: ['u => u'] }
      );
      const htmlText = result.value;

      setUploadProgress(true, 'Đang trích xuất câu hỏi và hình ảnh...', 45);

      const parser = new DOMParser();
      const doc = parser.parseFromString(htmlText, 'text/html');

      // Walk block elements in exact document order without duplicating nested parents
      const blockSelector = 'p, h1, h2, h3, h4, h5, h6, li, td';
      const rawBlocks = Array.from(doc.querySelectorAll(blockSelector));
      const leafBlocks = rawBlocks.filter(el => !el.querySelector(blockSelector));

      const streamItems = [];
      for (let bi = 0; bi < leafBlocks.length; bi++) {
        const el = leafBlocks[bi];
        // Collect embedded images inside this block
        const imgs = Array.from(el.querySelectorAll('img'));
        const text = el.textContent ? el.textContent.replace(/\u00A0/g, ' ').trim() : '';

        if (text) {
          const boldNodes = el.querySelectorAll('strong, b');
          const underNodes = el.querySelectorAll('u');
          let boldChars = 0;
          boldNodes.forEach(n => { boldChars += (n.textContent || '').replace(/\s+/g, '').length; });
          let underChars = 0;
          underNodes.forEach(n => { underChars += (n.textContent || '').replace(/\s+/g, '').length; });
          const totalChars = text.replace(/\s+/g, '').length;

          streamItems.push({
            type: 'text',
            text,
            rawJoinedText: text,
            boldChars,
            underlinedChars: underChars,
            totalChars,
            isBold: boldNodes.length > 0 && (boldChars / Math.max(1, totalChars)) >= 0.35,
            isUnderlined: underNodes.length > 0 && (underChars / Math.max(1, totalChars)) >= 0.30,
            bold: boldNodes.length > 0
          });
        }

        for (let ii = 0; ii < imgs.length; ii++) {
          const src = imgs[ii].getAttribute('src');
          if (src && src.startsWith('data:image')) {
            const compressed = await compressImageDataUrl(src, 960, 0.80);
            streamItems.push({ type: 'image', dataUrl: compressed });
          }
        }
      }

      // Check if numbered-option format (e.g. 600 câu hỏi lái xe)
      if (QP.isNumberedQuestionStream && QP.isNumberedQuestionStream(streamItems)) {
        setUploadProgress(true, 'Đang bóc tách định dạng câu trả lời số (1, 2, 3, 4)...', 80);
        const questions = QP.parseNumberedStream(streamItems, filename);
        if (questions.length === 0) {
          throw new Error('Không tìm thấy câu hỏi hợp lệ trong file!');
        }
        const validCount = questions.filter(q => q.answerDetected).length;
        const imgCount = questions.filter(q => q.images && q.images.length > 0).length;
        const critCount = questions.filter(q => q.isCritical).length;

        await saveQuestionBank(questions, filename, { promptLicenseSelection: true });
        setUploadProgress(false);
        showToast(
          `Đã nạp ${questions.length} câu hỏi! (${validCount} đáp án, ${imgCount} hình ảnh${critCount > 0 ? `, ${critCount} điểm liệt` : ''})`,
          'check-circle-2'
        );
        showView(DOM.viewUpload);
        return;
      }

      // Standard lettered / unlabeled DOCX parser (preserves VNR202 & AET102c 100%)
      const questions = [];
      let currentCategory = 'TỔNG HỢP';

      function isCategoryHeader(text) {
        return QP.isCategoryHeader ? QP.isCategoryHeader(text) : false;
      }

      const qNumPattern = /^(Câu\s*\d+[:\.]?|\d+[:\.\)])\s*/i;
      const optPattern = /^([A-F])[\.\/\:\)]\s*/i;

      let i = 0;
      while (i < streamItems.length) {
        if (streamItems[i].type === 'image') {
          if (questions.length > 0) {
            questions[questions.length - 1].images.push(streamItems[i].dataUrl);
          }
          i++;
          continue;
        }

        if (isCategoryHeader(streamItems[i].text)) {
          currentCategory = streamItems[i].text;
          i++;
          continue;
        }

        // Skip document front-matter / editorial author lists before real questions begin
        if (questions.length === 0 && QP.isFrontMatterNoise && QP.isFrontMatterNoise(streamItems[i].text)) {
          i++;
          continue;
        }

        const qParagraphs = [];
        const qImages = [];
        let targetAns = null;
        let j = i;

        while (j < streamItems.length) {
          if (streamItems[j].type === 'image') {
            qImages.push(streamItems[j].dataUrl);
            j++;
            continue;
          }
          const txt = streamItems[j].text;
          if (isCategoryHeader(txt)) break;

          const mOpt = optPattern.exec(txt);
          if (mOpt && mOpt[1].toUpperCase() === 'A' && qParagraphs.length > 0) {
            break;
          }

          if (qParagraphs.length >= 1 && j + 3 < streamItems.length) {
            let is4Opts = true;
            for (let checkK = j; checkK < j + 4; checkK++) {
              if (streamItems[checkK].type !== 'text') {
                is4Opts = false;
                break;
              }
              const kt = streamItems[checkK].text;
              if (qNumPattern.test(kt) || isCategoryHeader(kt)) {
                is4Opts = false;
                break;
              }
            }
            if (is4Opts) break;
          }

          const ans = extractAnswerLetterHelper(txt);
          if (ans && !targetAns) targetAns = ans;

          qParagraphs.push(streamItems[j]);
          j++;
        }

        const opts = [];
        let k = j;
        while (k < streamItems.length && opts.length < 4) {
          if (streamItems[k].type === 'image') {
            qImages.push(streamItems[k].dataUrl);
            k++;
            continue;
          }
          const kEl = streamItems[k];
          const kTxt = kEl.text;

          if (isCategoryHeader(kTxt)) break;

          const mOpt = optPattern.exec(kTxt);
          const mQ = qNumPattern.test(kTxt);
          if (mQ && opts.length >= 2) break;

          const expectedLabel = String.fromCharCode(65 + opts.length);
          let cleanOpt = kTxt;

          if (mOpt) {
            cleanOpt = kTxt.replace(/^([A-F])[\.\/\:\)]\s*/i, '').trim();
            opts.push({
              label: expectedLabel,
              origLabel: mOpt[1].toUpperCase(),
              text: cleanOpt,
              bold: Boolean(kEl.bold),
              underlined: Boolean(kEl.isUnderlined)
            });
          } else {
            opts.push({
              label: expectedLabel,
              origLabel: expectedLabel,
              text: cleanOpt.trim(),
              bold: Boolean(kEl.bold),
              underlined: Boolean(kEl.isUnderlined)
            });
          }
          k++;
        }

        if (qParagraphs.length > 0 && opts.length >= 2) {
          const fullQText = qParagraphs.map(p => p.text).join(' ');
          if (!targetAns) targetAns = extractAnswerLetterHelper(fullQText);

          let corrIdx = -1;
          for (let idx = 0; idx < opts.length; idx++) {
            if (opts[idx].bold) { corrIdx = idx; break; }
          }
          if (corrIdx === -1) {
            for (let idx = 0; idx < opts.length; idx++) {
              if (opts[idx].underlined) { corrIdx = idx; break; }
            }
          }
          if (corrIdx === -1) {
            for (let idx = 0; idx < opts.length; idx++) {
              if (/(?:\(Đáp\s*án\s*đúng\)|\[Đúng\]|\(True\)|\*)/i.test(opts[idx].text)) {
                corrIdx = idx;
                opts[idx].text = opts[idx].text.replace(/(?:\(Đáp\s*án\s*đúng\)|\[Đúng\]|\(True\)|\*)/gi, '').trim();
                break;
              }
            }
          }
          if (corrIdx === -1 && targetAns) {
            for (let idx = 0; idx < opts.length; idx++) {
              if (opts[idx].origLabel === targetAns || opts[idx].label === targetAns) {
                corrIdx = idx;
                break;
              }
            }
          }
          if (corrIdx === -1) corrIdx = 0;

          let cleanQ = fullQText;
          if (cleanQ.includes('?')) {
            const qMarkIdx = cleanQ.indexOf('?');
            const afterQMark = cleanQ.substring(qMarkIdx + 1).trim();
            if (afterQMark.length > 0 && (opts.some(opt => opt.text && afterQMark.includes(opt.text.substring(0, 15))) || afterQMark.length > 50)) {
              cleanQ = cleanQ.substring(0, qMarkIdx + 1).trim();
            }
          }

          cleanQ = cleanQ.replace(/\([0-9\-\s]+\)/g, '');
          cleanQ = cleanQ.replace(/\(NHUNG\s*HOÀNG\)/gi, '');
          cleanQ = cleanQ.replace(/\(NHUNGC\s*HOÀNG\)/gi, '');
          cleanQ = cleanQ.replace(/Fill in the blank with the correct words\s*[:\.]?/gi, '');
          cleanQ = cleanQ.replace(/Fill in the blank\s*[:\.]?/gi, '');
          cleanQ = cleanQ.replace(/^(Câu\s*\d+[:\.]?|\d+[:\.\)])\s*/i, '');

          if (targetAns && /NHUNG\s*HOÀNG/i.test(fullQText)) {
            const ansRegex1 = new RegExp('(\\w+)\\s*-\\s*' + targetAns + '\\s*(\\w+)', 'gi');
            cleanQ = cleanQ.replace(ansRegex1, '$1$2');
            const ansRegex2 = new RegExp('(?:^|\\s|\\:|\\?|\\))\\s*' + targetAns + '\\s*(?:\\s+|$|\\.|\\?)', 'g');
            cleanQ = cleanQ.replace(ansRegex2, ' ');
            const ansRegex3 = new RegExp('([\\w\\)])\\s*' + targetAns + '\\s+([\\w\\"])', 'g');
            cleanQ = cleanQ.replace(ansRegex3, '$1 $2');
          }
          cleanQ = cleanQ.replace(/(?:Đáp\s*án|Answer|Key|Đáp\s*án\s*đúng)[:\s]*[A-F]/gi, '');
          cleanQ = cleanText(cleanQ);

          questions.push({
            id: 'q_' + (questions.length + 1) + '_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5),
            originalNum: questions.length + 1,
            questionText: cleanQ,
            rawQText: fullQText,
            category: currentCategory,
            images: qImages,
            options: opts.map((o, idx) => ({
              label: o.label,
              origLabel: o.origLabel,
              text: cleanText(o.text),
              isCorrect: idx === corrIdx
            })),
            correctIndex: corrIdx
          });

          i = k;
          continue;
        }

        i++;
      }

      if (questions.length === 0) {
        throw new Error('Không tìm thấy định dạng câu hỏi hợp lệ trong file!');
      }

      const validCount = questions.filter(q => q.correctIndex !== -1 && q.options.some(o => o.isCorrect)).length;
      const imgCount = questions.filter(q => q.images && q.images.length > 0).length;
      await saveQuestionBank(questions, filename, { promptLicenseSelection: true });
      setUploadProgress(false);
      showToast(`Đã nạp thành công ${questions.length} câu hỏi! (${validCount} đáp án${imgCount > 0 ? `, ${imgCount} hình ảnh` : ''})`, 'check-circle-2');
      showView(DOM.viewUpload);
    } catch (err) {
      setUploadProgress(false);
      console.error('Parsing error:', err);
      alert('Lỗi khi bóc tách file Word: ' + err.message);
    }
  }

  // =========================================================================
  // PDF PARSER ENGINE (Numbered & Lettered, Bold/Overlay/Underline + Image Cropping)
  // =========================================================================

  async function cropPdfPageImages(page, imageJobs, renderScale = 1.45) {
    const viewport = page.getViewport({ scale: renderScale });
    const pageCanvas = document.createElement('canvas');
    pageCanvas.width = Math.max(1, Math.ceil(viewport.width));
    pageCanvas.height = Math.max(1, Math.ceil(viewport.height));
    const ctx = pageCanvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, pageCanvas.width, pageCanvas.height);

    await page.render({ canvasContext: ctx, viewport }).promise;

    const results = [];
    for (let i = 0; i < imageJobs.length; i++) {
      const { bbox } = imageJobs[i];
      // Convert PDF coordinates (bottom-left origin) to viewport canvas pixels (top-left origin)
      const [vx1, vy1] = viewport.convertToViewportPoint(bbox.xMin, bbox.yMax);
      const [vx2, vy2] = viewport.convertToViewportPoint(bbox.xMax, bbox.yMin);

      const sx = Math.max(0, Math.floor(Math.min(vx1, vx2)));
      const sy = Math.max(0, Math.floor(Math.min(vy1, vy2)));
      const ex = Math.min(pageCanvas.width, Math.ceil(Math.max(vx1, vx2)));
      const ey = Math.min(pageCanvas.height, Math.ceil(Math.max(vy1, vy2)));
      const sw = ex - sx;
      const sh = ey - sy;

      if (sw < 12 || sh < 12) {
        results.push(null);
        continue;
      }

      const maxOutW = 920;
      const outScale = sw > maxOutW ? (maxOutW / sw) : 1;
      const cropCanvas = document.createElement('canvas');
      cropCanvas.width = Math.max(1, Math.round(sw * outScale));
      cropCanvas.height = Math.max(1, Math.round(sh * outScale));
      const cropCtx = cropCanvas.getContext('2d');
      cropCtx.fillStyle = '#ffffff';
      cropCtx.fillRect(0, 0, cropCanvas.width, cropCanvas.height);
      cropCtx.drawImage(pageCanvas, sx, sy, sw, sh, 0, 0, cropCanvas.width, cropCanvas.height);

      results.push(cropCanvas.toDataURL('image/jpeg', 0.78));
    }

    // Release canvas memory promptly
    pageCanvas.width = 0;
    pageCanvas.height = 0;
    return results;
  }

  async function parsePdfFile(arrayBuffer, filename) {
    try {
      setUploadProgress(true, 'Đang mở file PDF...', 2);
      showToast('Đang bóc tách file PDF...', 'loader');

      if (!window.pdfjsLib) {
        throw new Error('Thư viện PDF.js chưa được tải! Vui lòng kiểm tra lại kết nối mạng hoặc tiện ích chặn quảng cáo.');
      }

      let pdf;
      try {
        pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
      } catch (workerErr) {
        console.warn('PDF Worker failed or blocked, attempting fallback without worker:', workerErr);
        pdf = await pdfjsLib.getDocument({ data: arrayBuffer, disableWorker: true, isEvalSupported: false }).promise;
      }

      const totalPages = pdf.numPages;
      const unifiedStream = [];
      const fallbackTextPages = [];

      // Pass 1: Extract text with bold/underline/coordinates AND image bounding boxes
      for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
        if (pageNum === 1 || pageNum % 5 === 0 || pageNum === totalPages) {
          const pct = 5 + (pageNum / totalPages) * 45;
          setUploadProgress(true, `Đang đọc văn bản & bố cục PDF: trang ${pageNum} / ${totalPages}...`, pct);
          // Yield to UI so progress bar stays smooth
          await new Promise(r => setTimeout(r, 0));
        }

        const page = await pdf.getPage(pageNum);
        const viewport = page.getViewport({ scale: 1.0 });
        const opList = await page.getOperatorList();
        const textContent = await page.getTextContent();

        const { rawImageBoxes, underlines } = QP.extractPageOperators(opList, pdfjsLib.OPS, viewport);
        const visualLines = QP.buildVisualLinesFromPdfPage(textContent, page.commonObjs, underlines, viewport);
        const mergedImages = QP.mergePageImageBoxes(rawImageBoxes, visualLines, viewport);

        // Combine text lines and image regions on this page in top-to-bottom reading order
        const pageItems = [];
        visualLines.forEach(line => {
          pageItems.push({ ...line, pageNum });
        });
        mergedImages.forEach((bbox, imgIdx) => {
          pageItems.push({
            type: 'image',
            pageNum,
            imgIdx,
            bbox,
            yTop: bbox.yMax,
            yBottom: bbox.yMin,
            y: bbox.yMax
          });
        });

        // Sort top-to-bottom by yTop descending (text slightly ahead of same-Y image)
        pageItems.sort((a, b) => {
          const dy = (b.yTop || b.y || 0) - (a.yTop || a.y || 0);
          if (Math.abs(dy) > 3) return dy;
          if (a.type !== b.type) return a.type === 'text' ? -1 : 1;
          return 0;
        });

        pageItems.forEach(it => unifiedStream.push(it));

        const rawPageText = textContent.items.map(item => item.str).join('\n');
        fallbackTextPages.push(rawPageText);
      }

      // Check if this PDF uses numbered options (e.g. 600 câu hỏi lái xe)
      if (QP.isNumberedQuestionStream && QP.isNumberedQuestionStream(unifiedStream)) {
        setUploadProgress(true, 'Đang nhận diện câu hỏi, đáp án đúng & câu điểm liệt...', 54);
        const questions = QP.parseNumberedStream(unifiedStream, filename);

        if (questions.length === 0) {
          throw new Error('Không bóc tách được câu hỏi từ file PDF!');
        }

        // Pass 2: Render & crop ONLY pages that have attached question images!
        const jobsByPage = new Map();
        questions.forEach(q => {
          if (Array.isArray(q.pendingImages) && q.pendingImages.length > 0) {
            q.pendingImages.forEach(pImg => {
              if (!jobsByPage.has(pImg.pageNum)) jobsByPage.set(pImg.pageNum, []);
              jobsByPage.get(pImg.pageNum).push({ question: q, bbox: pImg.bbox });
            });
          }
        });

        const pagesToRender = Array.from(jobsByPage.keys()).sort((a, b) => a - b);
        let extractedImgCount = 0;

        for (let pi = 0; pi < pagesToRender.length; pi++) {
          const pNum = pagesToRender[pi];
          const jobs = jobsByPage.get(pNum);

          const pct = 55 + ((pi + 1) / Math.max(1, pagesToRender.length)) * 42;
          setUploadProgress(
            true,
            `Đang trích xuất hình ảnh câu hỏi: trang ${pNum} (${pi + 1}/${pagesToRender.length} trang có ảnh • ${extractedImgCount} ảnh)...`,
            pct
          );
          await new Promise(r => setTimeout(r, 0));

          const page = await pdf.getPage(pNum);
          const croppedUrls = await cropPdfPageImages(page, jobs, 1.45);
          for (let ji = 0; ji < jobs.length; ji++) {
            if (croppedUrls[ji]) {
              jobs[ji].question.images.push(croppedUrls[ji]);
              extractedImgCount++;
            }
          }
        }

        // Remove temporary pendingImages metadata before saving
        questions.forEach(q => { delete q.pendingImages; });

        setUploadProgress(true, 'Đang lưu bộ đề vào bộ nhớ...', 98);
        const validCount = questions.filter(q => q.answerDetected).length;
        const critCount = questions.filter(q => q.isCritical).length;

        await saveQuestionBank(questions, filename, { promptLicenseSelection: true });
        setUploadProgress(false);
        showToast(
          `Đã nạp ${questions.length} câu hỏi! (${validCount} đáp án, ${extractedImgCount} hình ảnh${critCount > 0 ? `, ${critCount} điểm liệt` : ''})`,
          'check-circle-2'
        );
        showView(DOM.viewUpload);
        return;
      }

      // Otherwise fallback cleanly to existing lettered-option text parser (AET102c.pdf etc.)
      setUploadProgress(true, 'Đang phân tích câu hỏi trắc nghiệm A/B/C/D...', 75);
      await parseTextContent(fallbackTextPages.join('\n'), filename);
      setUploadProgress(false);
    } catch (err) {
      setUploadProgress(false);
      console.error('PDF Parsing error:', err);
      alert('Lỗi khi bóc tách file PDF: ' + err.message);
    }
  }

  // =========================================================================
  // TEXT PARSER ENGINE (Supports BOTH numbered 1/2/3/4 and lettered A/B/C/D)
  // =========================================================================

  async function parseTextContent(fullText, filename) {
    try {
      showToast('Đang phân tích dữ liệu câu hỏi...', 'loader');

      const lines = fullText.split(/\r?\n/).map(l => l.trim()).filter(l => l.length > 0);
      const filteredLines = lines.filter(l =>
        !/CHUẨN NHUNG HOÀNG/i.test(l) &&
        !/quizlet\.com/i.test(l) &&
        !/^\d+\s*\/\s*\d+$/.test(l) &&
        !(QP.isFrontMatterNoise && QP.isFrontMatterNoise(l))
      );

      // Check if numbered-option text format
      const textStream = filteredLines.map(l => ({
        type: 'text',
        text: l,
        rawJoinedText: l,
        isBold: false,
        isUnderlined: false
      }));

      if (QP.isNumberedQuestionStream && QP.isNumberedQuestionStream(textStream)) {
        const questions = QP.parseNumberedStream(textStream, filename);
        if (questions.length === 0) {
          throw new Error('Không bóc tách được câu hỏi từ dữ liệu văn bản!');
        }
        const validCount = questions.filter(q => q.answerDetected).length;
        const critCount = questions.filter(q => q.isCritical).length;
        await saveQuestionBank(questions, filename, { promptLicenseSelection: true });
        showToast(
          `Đã nạp ${questions.length} câu hỏi! (${validCount} đáp án${critCount > 0 ? `, ${critCount} điểm liệt` : ''})`,
          'check-circle-2'
        );
        showView(DOM.viewUpload);
        return;
      }

      // Existing lettered A/B/C/D parser
      function extractAnswerLetter(text) {
        if (!text) return null;
        let cleanText = text.trim();

        let m = cleanText.match(/(?:Đáp\s*án|Answer|Key|Đáp\s*án\s*đúng)[:\s]*([A-F])/i);
        if (m) return m[1].toUpperCase();

        m = cleanText.match(/\([A-Z]*([A-F])[A-Z]*\s+HOÀNG\)/i);
        if (m) return m[1].toUpperCase();
        m = cleanText.match(/\(NHUNG\s+HOÀNG\)\s*([A-F])/i);
        if (m) return m[1].toUpperCase();

        m = cleanText.match(/^([A-D]{1,3})\.?$/i);
        if (m) return m[1][0].toUpperCase();

        m = cleanText.match(/^([A-D])\s+[A-Z]/);
        if (m) return m[1].toUpperCase();

        m = cleanText.match(/(?:[a-z0-9\-\:\?\)\,\'\"][\s\-]*)([A-D])(?:[\s\-]+[A-Za-z0-9\"\'\(]+|[\,\.\?\)]|$)/);
        if (m) {
          const ans = m[1].toUpperCase();
          const startPos = m.index;
          const beforeChar = startPos > 0 ? cleanText[startPos - 1] : ' ';
          const afterStr = cleanText.substring(startPos + 1, startPos + 6);
          if (!(ans === 'A' && beforeChar === ' ' && /^\s+[a-z]/.test(afterStr))) {
            return ans;
          }
        }

        m = cleanText.match(/[\?\.]\s*([A-D])\s*$/i);
        if (m) return m[1].toUpperCase();

        m = cleanText.match(/[a-z]([A-D])(?:\s+|$|[A-Z])/);
        if (m) {
          const ans = m[1].toUpperCase();
          if (!(ans === 'A' && /\ba\s+[a-z]/.test(cleanText))) {
            return ans;
          }
        }

        return null;
      }

      const qNumPattern = /^(?:Câu\s*)?(\d+)[\.\:\)]?\s*(.*)/i;
      const optPattern = /^([A-D])[\.\/\:\)]\s*(.*)/i;

      const questions = [];
      let currentCategory = filename.replace(/\.[^/.]+$/, '').toUpperCase();
      let i = 0;

      while (i < filteredLines.length) {
        const l = filteredLines[i];
        const mQ = l.match(qNumPattern);

        if (mQ && (/^\d+[\.\:\)]?$/.test(l) || mQ[2].trim().length > 0)) {
          const qNum = parseInt(mQ[1], 10);
          const qStemFirst = mQ[2] ? mQ[2].trim() : '';
          const qLines = [];
          if (qStemFirst) qLines.push(qStemFirst);

          const opts = [];
          let targetAns = extractAnswerLetter(l);

          let j = i + 1;
          while (j < filteredLines.length) {
            const lTxt = filteredLines[j];
            const mOpt = lTxt.match(optPattern);
            const mNextQ = lTxt.match(qNumPattern);

            if (mNextQ && (/^\d+[\.\:\)]?$/.test(lTxt) || (mNextQ[2] && mNextQ[2].trim().length > 0)) && opts.length >= 2) {
              break;
            }

            const extractedKey = extractAnswerLetter(lTxt);
            if (extractedKey && !targetAns) {
              targetAns = extractedKey;
            }

            if (mOpt) {
              const label = mOpt[1].toUpperCase();
              const optT = mOpt[2].trim();
              opts.push({ label: label, text: optT });
              j++;
            } else if (opts.length === 0) {
              if (!extractAnswerLetter(lTxt)) {
                qLines.push(lTxt);
              }
              j++;
            } else if (opts.length >= 1 && opts.length < 4) {
              if (!extractAnswerLetter(lTxt)) {
                opts[opts.length - 1].text += ' ' + lTxt;
              }
              j++;
            } else if (opts.length === 4) {
              const ansKey = extractAnswerLetter(lTxt);
              if (ansKey) {
                targetAns = ansKey;
                j++;
                break;
              } else if (mNextQ) {
                break;
              } else {
                opts[3].text += ' ' + lTxt;
                j++;
              }
            } else {
              break;
            }
          }

          if (opts.length >= 2) {
            const fullQ = qLines.join(' ');
            let corrIdx = -1;

            if (targetAns) {
              for (let idx = 0; idx < opts.length; idx++) {
                if (opts[idx].label === targetAns) {
                  corrIdx = idx;
                  break;
                }
              }
            }

            let cleanQ = fullQ;
            cleanQ = cleanQ.replace(/\([0-9\-\s]+\)/g, '');
            cleanQ = cleanQ.replace(/\(NHUNG\s*HOÀNG\)/gi, '');
            cleanQ = cleanQ.replace(/\(NHUNGC\s*HOÀNG\)/gi, '');
            cleanQ = cleanQ.replace(/Fill in the blank with the correct words\s*[:\.]?/gi, '');
            cleanQ = cleanQ.replace(/Fill in the blank\s*[:\.]?/gi, '');
            cleanQ = cleanQ.replace(/^(Câu\s*\d+[:\.]?|\d+[:\.\)])\s*/i, '');

            if (targetAns) {
              const ansRegex1 = new RegExp('(\\w+)\\s*-\\s*' + targetAns + '\\s*(\\w+)', 'gi');
              cleanQ = cleanQ.replace(ansRegex1, '$1$2');
              const ansRegex2 = new RegExp('(?:^|\\s|\\:|\\?|\\))\\s*' + targetAns + '\\s*(?:\\s+|$|\\.|\\?)', 'g');
              cleanQ = cleanQ.replace(ansRegex2, ' ');
              const ansRegex3 = new RegExp('([\\w\\)])\\s*' + targetAns + '\\s+([\\w\\"])', 'g');
              cleanQ = cleanQ.replace(ansRegex3, '$1 $2');
            }
            cleanQ = cleanQ.replace(/(?:Đáp\s*án|Answer|Key|Đáp\s*án\s*đúng)[:\s]*[A-F]/gi, '');
            cleanQ = cleanText(cleanQ);

            if (corrIdx === -1) corrIdx = 0;

            questions.push({
              id: 'q_text_' + (questions.length + 1) + '_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5),
              originalNum: qNum || (questions.length + 1),
              questionText: cleanQ,
              rawQText: fullQ,
              category: currentCategory,
              images: [],
              options: opts.map((o, idx) => ({
                label: o.label,
                text: cleanText(o.text),
                isCorrect: (idx === corrIdx)
              })),
              correctIndex: corrIdx
            });

            i = j;
            continue;
          }
        }
        i++;
      }

      if (questions.length === 0) {
        throw new Error('Không bóc tách được câu hỏi từ dữ liệu văn bản!');
      }

      const validCount = questions.filter(q => q.correctIndex !== -1 && q.options.some(o => o.isCorrect)).length;
      await saveQuestionBank(questions, filename, { promptLicenseSelection: true });
      showToast(`Đã nạp thành công ${questions.length} câu hỏi! (${validCount} câu nhận diện đáp án)`, 'check-circle-2');
      showView(DOM.viewUpload);
    } catch (err) {
      console.error('Text Parsing error:', err);
      alert('Lỗi khi phân tích dữ liệu: ' + err.message);
    }
  }

  async function loadSampleFile() {
    try {
      if (window.SAMPLE_QUESTIONS && window.SAMPLE_QUESTIONS.length > 0) {
        await saveQuestionBank(window.SAMPLE_QUESTIONS, '[VNR202] ĐỀ CƯƠNG THẦY NHỰTVH.docx');
        const validCount = window.SAMPLE_QUESTIONS.filter(q => q.correctIndex !== -1).length;
        showToast(`Đã nạp thành công ${window.SAMPLE_QUESTIONS.length} câu hỏi mẫu! (${validCount} câu nhận diện đáp án bold)`, 'check-circle-2');
        showView(DOM.viewUpload);
        return;
      }

      const response = await fetch('./[VNR202] ĐỀ CƯƠNG THẦY NHỰTVH.docx');
      if (!response.ok) throw new Error('Không thể tải file mẫu qua fetch.');
      const buffer = await response.arrayBuffer();
      await parseDocxFile(buffer, '[VNR202] ĐỀ CƯƠNG THẦY NHỰTVH.docx');
    } catch (err) {
      console.warn('Fetch sample failed, requesting file selection:', err);
      if (DOM.fileInput) DOM.fileInput.click();
    }
  }

  // =========================================================================
  // QUIZ & C1 DRIVING LICENSE EXAM ENGINE
  // =========================================================================

  function prepareQuestionOptions(q) {
    const canShuffle = QP.shouldShuffleOptions ? QP.shouldShuffleOptions(q) : (q.optionStyle !== 'number');
    const finalOpts = canShuffle ? shuffleArray(q.options) : q.options.map(o => ({ ...o }));
    let newCorrectIndex = finalOpts.findIndex(o => o && o.isCorrect === true);
    if (newCorrectIndex === -1) {
      newCorrectIndex = 0;
      if (finalOpts[0]) finalOpts[0].isCorrect = true;
    }
    return {
      ...q,
      options: finalOpts,
      correctIndex: newCorrectIndex
    };
  }

  function updateExamTimerUI() {
    const session = APP_STATE.currentSession;
    if (!DOM.examTimerBadge || !DOM.examTimerText) return;
    DOM.examTimerText.textContent = formatDuration(session.remainingSec);
    DOM.examTimerBadge.classList.remove('warning', 'danger');
    if (session.remainingSec <= 120) {
      DOM.examTimerBadge.classList.add('danger');
    } else if (session.remainingSec <= 300) {
      DOM.examTimerBadge.classList.add('warning');
    }
  }

  function startC1ExamTimer() {
    stopExamTimer();
    const session = APP_STATE.currentSession;
    updateExamTimerUI();

    session.timerInterval = setInterval(() => {
      session.remainingSec--;
      updateExamTimerUI();

      if (session.remainingSec === 300) {
        const lp = getActiveLicenseProfile();
        showToast(`⏰ Còn 5 phút làm bài thi ${lp.shortLabel || lp.label}!`, 'clock');
      } else if (session.remainingSec === 60) {
        showToast('⚠️ Chỉ còn 1 phút! Hãy kiểm tra lại bài làm.', 'alert-triangle');
      }

      if (session.remainingSec <= 0) {
        const lp = getActiveLicenseProfile();
        stopExamTimer();
        showToast(`⏰ Đã hết ${lp.durationMinutes} phút làm bài! Hệ thống tự động nộp bài.`, 'clock');
        submitC1Exam(true);
      }
    }, 1000);
  }

  function renderC1Palette() {
    const session = APP_STATE.currentSession;
    if (!DOM.c1PaletteGrid || session.mode !== 'EXAM_C1') return;

    const total = session.questions.length;
    const answeredCount = Object.keys(session.examAnswers).length;
    if (DOM.c1AnsweredCount) DOM.c1AnsweredCount.textContent = answeredCount;
    if (DOM.c1TotalCount) DOM.c1TotalCount.textContent = total;

    DOM.c1PaletteGrid.innerHTML = '';
    for (let i = 0; i < total; i++) {
      const btn = document.createElement('button');
      btn.type = 'button';
      const isAnswered = typeof session.examAnswers[i] === 'number';
      const isCurrent = i === session.currentIndex;
      const isFlagged = APP_STATE.wrongQuestions.some(w => w.id === session.questions[i].id);

      let cls = 'c1-palette-btn';
      if (isAnswered) cls += ' answered';
      if (isCurrent) cls += ' current';
      if (isFlagged) cls += ' flagged';
      btn.className = cls;
      btn.textContent = String(i + 1);
      btn.title = `Câu ${i + 1}${isAnswered ? ' (Đã chọn)' : ' (Chưa làm)'}`;
      btn.addEventListener('click', () => {
        session.currentIndex = i;
        renderCurrentQuestion();
      });
      DOM.c1PaletteGrid.appendChild(btn);
    }
  }

  const STUDY_RANGE_SIZE = 100;

  function renderStudyOrderedPalette() {
    const session = APP_STATE.currentSession;
    if (!DOM.studyPaletteGrid || session.mode !== 'STUDY_ORDERED') return;

    const total = session.questions.length;
    if (DOM.studyTotalCount) DOM.studyTotalCount.textContent = total;
    if (DOM.studyMasteredCount) {
      const masteredInSession = session.questions.filter(q => APP_STATE.masteredQuestionIds.includes(q.id)).length;
      DOM.studyMasteredCount.textContent = masteredInSession;
    }
    if (DOM.studyJumpInput) {
      DOM.studyJumpInput.max = String(total);
      DOM.studyJumpInput.placeholder = `Nhập số câu (1–${total})...`;
    }

    // Ensure range chunk covers currentIndex unless user manually browsed another tab
    const curRangeStart = Math.floor(session.currentIndex / STUDY_RANGE_SIZE) * STUDY_RANGE_SIZE;
    if (typeof session.studyRangeStart !== 'number' || session.studyRangeStart < 0 || session.studyRangeStart >= total) {
      session.studyRangeStart = curRangeStart;
    }

    // Render range tabs (1-100, 101-200, ...)
    if (DOM.studyRangeTabs) {
      DOM.studyRangeTabs.innerHTML = '';
      if (total > STUDY_RANGE_SIZE) {
        DOM.studyRangeTabs.style.display = 'flex';
        for (let start = 0; start < total; start += STUDY_RANGE_SIZE) {
          const end = Math.min(total, start + STUDY_RANGE_SIZE);
          const firstNum = (session.questions[start] && session.questions[start].originalNum) || (start + 1);
          const lastNum = (session.questions[end - 1] && session.questions[end - 1].originalNum) || end;
          const tab = document.createElement('button');
          tab.type = 'button';
          tab.className = `study-range-tab${session.studyRangeStart === start ? ' active' : ''}`;
          tab.textContent = `${firstNum}–${lastNum}`;
          tab.addEventListener('click', () => {
            session.studyRangeStart = start;
            renderStudyOrderedPalette();
          });
          DOM.studyRangeTabs.appendChild(tab);
        }
      } else {
        DOM.studyRangeTabs.style.display = 'none';
      }
    }

    // Render numbered grid for active range
    DOM.studyPaletteGrid.innerHTML = '';
    const rangeEnd = Math.min(total, session.studyRangeStart + STUDY_RANGE_SIZE);
    for (let i = session.studyRangeStart; i < rangeEnd; i++) {
      const q = session.questions[i];
      const btn = document.createElement('button');
      btn.type = 'button';
      const resp = session.studyResponses[i];
      const isMastered = APP_STATE.masteredQuestionIds.includes(q.id);
      const isCurrent = i === session.currentIndex;

      let cls = 'c1-palette-btn';
      if (resp && !resp.isCorrect) cls += ' wrong-ans';
      else if (isMastered || (resp && resp.isCorrect)) cls += ' answered';
      if (isCurrent) cls += ' current';
      if (q.isCritical) cls += ' is-crit';

      btn.className = cls;
      const displayNum = q.originalNum || (i + 1);
      btn.textContent = String(displayNum);
      btn.title = `Câu ${displayNum}${q.isCritical ? ' (Điểm liệt)' : ''}`;
      btn.addEventListener('click', () => {
        jumpToStudyQuestionIndex(i);
      });
      DOM.studyPaletteGrid.appendChild(btn);
    }
  }

  function jumpToStudyQuestionIndex(targetIdx) {
    const session = APP_STATE.currentSession;
    if (session.mode !== 'STUDY_ORDERED' || !session.questions.length) return;
    const clamped = Math.max(0, Math.min(session.questions.length - 1, targetIdx));
    session.currentIndex = clamped;
    session.studyRangeStart = Math.floor(clamped / STUDY_RANGE_SIZE) * STUDY_RANGE_SIZE;
    APP_STATE.studyOrderedIndex = clamped;
    saveCurrentDeckState();
    renderCurrentQuestion();
  }

  function jumpToStudyQuestionByNumber(rawValue) {
    const session = APP_STATE.currentSession;
    if (session.mode !== 'STUDY_ORDERED' || !session.questions.length) return;
    const num = parseInt(String(rawValue || '').trim(), 10);
    if (isNaN(num) || num < 1) {
      showToast(`Vui lòng nhập số câu hợp lệ (1 – ${session.questions.length})!`, 'alert-circle');
      return;
    }
    let targetIdx = session.questions.findIndex(q => q.originalNum === num);
    if (targetIdx === -1 && num <= session.questions.length) {
      targetIdx = num - 1;
    }
    if (targetIdx === -1) {
      showToast(`Không tìm thấy Câu ${num} trong bộ đề hiện tại!`, 'alert-circle');
      return;
    }
    jumpToStudyQuestionIndex(targetIdx);
    if (DOM.studyJumpInput) DOM.studyJumpInput.value = '';
  }

  function configureQuizLayoutForMode(mode) {
    const isC1 = mode === 'EXAM_C1';
    const isOrdered = mode === 'STUDY_ORDERED';

    if (DOM.mainEl) {
      if (isC1 || isOrdered) DOM.mainEl.classList.add('wide-mode');
      else DOM.mainEl.classList.remove('wide-mode');
    }
    if (DOM.examTimerBadge) DOM.examTimerBadge.style.display = isC1 ? 'inline-flex' : 'none';
    if (DOM.quizSidePanel) DOM.quizSidePanel.style.display = (isC1 || isOrdered) ? 'none' : 'flex';
    if (DOM.c1ExamSidebar) DOM.c1ExamSidebar.style.display = isC1 ? 'flex' : 'none';
    if (DOM.studyOrderedSidebar) DOM.studyOrderedSidebar.style.display = isOrdered ? 'flex' : 'none';
    if (DOM.c1InlineNav) DOM.c1InlineNav.style.display = (isC1 || isOrdered) ? 'flex' : 'none';
  }

  function startQuizSession(mode = 'UNLEARNED_ONLY', targetCategory = '') {
    stopExamTimer();

    let sourcePool = [];
    let sessionQuestions = [];

    const activeProfile = getActiveLicenseProfile();
    const activeLicShort = activeProfile.shortLabel || activeProfile.label;

    let newInExamCount = 0;

    if (mode === 'EXAM_C1') {
      if (APP_STATE.questionBank.length === 0) {
        showToast('Vui lòng nạp bộ câu hỏi trước khi thi thử!', 'alert-circle');
        return;
      }
      const prevSeenMap = APP_STATE.examSeenCounts || {};
      const wrongIds = (APP_STATE.wrongQuestions || []).map(w => w && w.id).filter(Boolean);
      sessionQuestions = QP.buildDrivingExamQuestions
        ? QP.buildDrivingExamQuestions(
            APP_STATE.questionBank,
            APP_STATE.bankFilename,
            activeProfile.code,
            { seenCounts: prevSeenMap, wrongIds }
          )
        : (QP.buildC1ExamQuestions
            ? QP.buildC1ExamQuestions(APP_STATE.questionBank, APP_STATE.bankFilename)
            : shuffleArray(APP_STATE.questionBank).slice(0, Math.min(activeProfile.totalQuestions, APP_STATE.questionBank.length)));

      if (sessionQuestions.length === 0) {
        showToast(`Không đủ câu hỏi để tạo đề thi ${activeLicShort}!`, 'alert-circle');
        return;
      }

      // Count brand-new unseen questions and record seen counts for anti-repeat coverage
      newInExamCount = sessionQuestions.filter(q => (Number(prevSeenMap[q.id]) || 0) === 0).length;
      if (!APP_STATE.examSeenCounts || typeof APP_STATE.examSeenCounts !== 'object') {
        APP_STATE.examSeenCounts = {};
      }
      sessionQuestions.forEach(q => {
        if (q && q.id) {
          APP_STATE.examSeenCounts[q.id] = (Number(APP_STATE.examSeenCounts[q.id]) || 0) + 1;
        }
      });
      saveCurrentDeckState();
    } else if (mode === 'STUDY_ORDERED') {
      if (APP_STATE.questionBank.length === 0) {
        showToast('Vui lòng nạp bộ câu hỏi trước!', 'alert-circle');
        return;
      }
      sourcePool = [...APP_STATE.questionBank].sort((a, b) => (a.originalNum || 0) - (b.originalNum || 0));
      sessionQuestions = sourcePool;
    } else if (mode === 'CRITICAL_ALL') {
      if (APP_STATE.questionBank.length === 0) {
        showToast('Vui lòng nạp bộ câu hỏi trước!', 'alert-circle');
        return;
      }
      sourcePool = APP_STATE.questionBank
        .filter(q => q.isCritical)
        .sort((a, b) => (a.originalNum || 0) - (b.originalNum || 0));
      if (sourcePool.length === 0) {
        showToast('Bộ đề hiện tại không có câu điểm liệt nào!', 'alert-circle');
        return;
      }
      sessionQuestions = sourcePool;
    } else if (mode === 'EXAM_60') {
      if (APP_STATE.questionBank.length === 0) {
        showToast('Vui lòng nạp file câu hỏi trước!', 'alert-circle');
        return;
      }
      sourcePool = [...APP_STATE.questionBank];
      sessionQuestions = shuffleArray(sourcePool).slice(0, Math.min(60, sourcePool.length));
    } else if (mode === 'CATEGORY') {
      if (APP_STATE.questionBank.length === 0) {
        showToast('Vui lòng nạp file câu hỏi trước!', 'alert-circle');
        return;
      }
      sourcePool = APP_STATE.questionBank.filter(q => q.category === targetCategory);
      if (sourcePool.length === 0) {
        showToast('Không tìm thấy câu hỏi thuộc phần này!', 'alert-circle');
        return;
      }
      sessionQuestions = shuffleArray(sourcePool);
    } else if (mode === 'WRONG_ONLY') {
      if (APP_STATE.wrongQuestions.length === 0) {
        showToast('Danh sách "Cần học lại" đang trống!', 'alert-circle');
        return;
      }
      sourcePool = [...APP_STATE.wrongQuestions];
      sessionQuestions = shuffleArray(sourcePool);
    } else if (mode === 'UNLEARNED_ONLY') {
      if (APP_STATE.questionBank.length === 0) {
        showToast('Vui lòng nạp file câu hỏi trước!', 'alert-circle');
        return;
      }
      sourcePool = APP_STATE.questionBank.filter(q => !APP_STATE.masteredQuestionIds.includes(q.id));
      if (sourcePool.length === 0) {
        showToast('Chúc mừng! Bạn đã thuộc 100% tất cả các câu hỏi trong bộ đề! 🎉', 'award');
        alert('🎉 CHÚC MỪNG BẠN!\n\nBạn đã hoàn thành dứt điểm 100% tất cả các câu hỏi trong bộ đề này.\n\nNếu muốn học lại từ đầu, hãy bấm nút "Reset Tiến Độ".');
        return;
      }
      sessionQuestions = shuffleArray(sourcePool).slice(0, Math.min(20, sourcePool.length));
    } else {
      if (APP_STATE.questionBank.length === 0) {
        showToast('Vui lòng nạp file câu hỏi trước!', 'alert-circle');
        return;
      }
      sourcePool = [...APP_STATE.questionBank];
      sessionQuestions = shuffleArray(sourcePool);
    }

    const processedQuestions = sessionQuestions.map(prepareQuestionOptions);
    const examDuration = activeProfile.durationSeconds || (22 * 60);
    let initialIndex = 0;
    if (mode === 'STUDY_ORDERED') {
      const savedIdx = typeof APP_STATE.studyOrderedIndex === 'number' ? APP_STATE.studyOrderedIndex : 0;
      initialIndex = Math.max(0, Math.min(processedQuestions.length - 1, savedIdx));
    }

    APP_STATE.currentSession = {
      mode,
      licenseCode: activeProfile.code,
      questions: processedQuestions,
      currentIndex: initialIndex,
      userAnswers: [],
      examAnswers: {},
      studyResponses: {},
      studyRangeStart: Math.floor(initialIndex / STUDY_RANGE_SIZE) * STUDY_RANGE_SIZE,
      score: 0,
      isAnswered: false,
      timerInterval: null,
      remainingSec: mode === 'EXAM_C1' ? examDuration : 0,
      totalDurationSec: mode === 'EXAM_C1' ? examDuration : 0,
      c1Result: null
    };

    if (DOM.quizModeLabel) {
      if (mode === 'EXAM_C1') {
        const critCnt = processedQuestions.filter(q => q.isCritical).length;
        DOM.quizModeLabel.textContent = `🚗 Sát Hạch ${activeLicShort} (${processedQuestions.length} câu${critCnt > 0 ? ' • Có điểm liệt' : ''})`;
      } else if (mode === 'STUDY_ORDERED') {
        DOM.quizModeLabel.textContent = `Học toàn bộ theo thứ tự (1–${processedQuestions.length})`;
      } else if (mode === 'CRITICAL_ALL') {
        DOM.quizModeLabel.textContent = `⚠️ Tất cả câu điểm liệt (${sessionQuestions.length} câu)`;
      } else if (mode === 'EXAM_60') {
        DOM.quizModeLabel.textContent = `🏆 Đề Thi Thử Ngẫu Nhiên (${sessionQuestions.length} câu)`;
      } else if (mode === 'CATEGORY') {
        DOM.quizModeLabel.textContent = `${targetCategory} (${sessionQuestions.length} câu)`;
      } else if (mode === 'WRONG_ONLY') {
        DOM.quizModeLabel.textContent = `Luyện Tập Câu Sai (${sessionQuestions.length} câu)`;
      } else if (mode === 'UNLEARNED_ONLY') {
        DOM.quizModeLabel.textContent = `Học Câu Chưa Thuộc (Còn ${sourcePool.length} câu)`;
      } else {
        DOM.quizModeLabel.textContent = `Luyện Tập Tất Cả (${sessionQuestions.length} Câu)`;
      }
    }

    showView(DOM.viewQuiz);
    configureQuizLayoutForMode(mode);
    renderCurrentQuestion();

    if (mode === 'EXAM_C1') {
      if (DOM.c1SidebarTitleText) DOM.c1SidebarTitleText.textContent = `Bảng câu hỏi ${activeLicShort}`;
      const reqPass = Math.min(activeProfile.passScore, processedQuestions.length);
      if (DOM.c1RulePassText) DOM.c1RulePassText.textContent = `${reqPass}/${processedQuestions.length} câu`;
      startC1ExamTimer();
      const newNote = newInExamCount > 0 ? ` (${newInExamCount} câu mới chưa gặp)` : ' (đã xoay vòng mới)';
      showToast(`Bắt đầu thi thử ${activeLicShort}: ${processedQuestions.length} câu${newNote} • ${activeProfile.durationMinutes} phút • Đạt ≥ ${reqPass}/${processedQuestions.length}!`, 'car');
    } else if (mode === 'STUDY_ORDERED') {
      showToast(`Đang học toàn bộ ${processedQuestions.length} câu — nhập số câu hoặc bấm bảng bên cạnh để chọn bất kỳ câu nào!`, 'compass');
    } else if (mode === 'CRITICAL_ALL') {
      showToast(`Bắt đầu ôn toàn bộ ${processedQuestions.length} câu điểm liệt!`, 'shield-alert');
    }
  }

  function renderCurrentQuestion() {
    const session = APP_STATE.currentSession;
    const isC1 = session.mode === 'EXAM_C1';
    const isOrdered = session.mode === 'STUDY_ORDERED';
    session.isAnswered = false;

    const currentQ = session.questions[session.currentIndex];
    const totalQ = session.questions.length;
    if (!currentQ) return;

    const percent = isC1
      ? Math.round((Object.keys(session.examAnswers).length / Math.max(1, totalQ)) * 100)
      : Math.round(((session.currentIndex + 1) / totalQ) * 100);

    if (DOM.quizProgressFill) DOM.quizProgressFill.style.width = `${percent}%`;
    if (DOM.quizProgressText) {
      DOM.quizProgressText.textContent = (isC1 || isOrdered)
        ? `Câu ${currentQ.originalNum || (session.currentIndex + 1)} / ${totalQ}`
        : `${session.currentIndex + 1} / ${totalQ}`;
    }
    if (DOM.currentQIndex) {
      DOM.currentQIndex.textContent = isOrdered
        ? `${currentQ.originalNum || (session.currentIndex + 1)}`
        : `${session.currentIndex + 1}`;
    }

    // Show critical badge during study/practice modes; hide during live C1 exam so learner isn't spoiled!
    if (DOM.qCriticalBadge) {
      DOM.qCriticalBadge.style.display = (!isC1 && currentQ.isCritical) ? 'inline-flex' : 'none';
    }

    const isWrongSaved = APP_STATE.wrongQuestions.some(w => w.id === currentQ.id);
    if (DOM.flagIcon) DOM.flagIcon.style.color = isWrongSaved ? 'var(--warning)' : 'inherit';

    if (DOM.qTextContent) DOM.qTextContent.textContent = currentQ.questionText;

    // Render question images if any
    renderImagesInto(DOM.qImagesContainer, currentQ.images || []);

    const savedSelection = isC1 ? session.examAnswers[session.currentIndex] : undefined;
    const savedOrderedResp = isOrdered ? session.studyResponses[session.currentIndex] : null;

    if (DOM.optionsContainer) {
      DOM.optionsContainer.innerHTML = '';

      currentQ.options.forEach((opt, idx) => {
        const optEl = document.createElement('div');
        optEl.className = 'option-item';
        if (isC1 && savedSelection === idx) {
          optEl.classList.add('selected');
        }
        optEl.setAttribute('data-index', idx);

        const labelText = getOptionLabel(currentQ, opt, idx);

        optEl.innerHTML = `
          <div class="option-label">${escapeHTML(labelText)}</div>
          <div class="option-content">${escapeHTML(opt.text)}</div>
        `;

        optEl.addEventListener('click', () => handleOptionSelect(idx));
        DOM.optionsContainer.appendChild(optEl);
      });
    }

    if (DOM.feedbackMsg) {
      DOM.feedbackMsg.className = 'feedback-msg';
      DOM.feedbackMsg.innerHTML = '';
    }
    if (DOM.explanationBox) {
      DOM.explanationBox.style.display = 'none';
      DOM.explanationBox.innerHTML = '';
    }

    if (DOM.btnNextQ) DOM.btnNextQ.disabled = true;

    // Restore answered feedback + explanation if user revisits an already-answered question in STUDY_ORDERED
    if (isOrdered && savedOrderedResp) {
      session.isAnswered = true;
      const optionEls = DOM.optionsContainer ? DOM.optionsContainer.querySelectorAll('.option-item') : [];
      optionEls.forEach(el => {
        el.classList.add('disabled');
        el.style.pointerEvents = 'none';
      });
      if (savedOrderedResp.isCorrect) {
        if (optionEls[savedOrderedResp.selectedIndex]) optionEls[savedOrderedResp.selectedIndex].classList.add('correct');
        if (DOM.feedbackMsg) {
          DOM.feedbackMsg.className = 'feedback-msg show correct-msg';
          DOM.feedbackMsg.innerHTML = `<i data-lucide="check-circle"></i> <span>Chính xác! (Đã thuộc câu này)</span> <button type="button" class="btn btn-outline btn-sm feedback-retry-btn" id="btn-retry-current-q">Làm lại</button>`;
        }
      } else {
        if (optionEls[savedOrderedResp.selectedIndex]) optionEls[savedOrderedResp.selectedIndex].classList.add('incorrect');
        if (optionEls[savedOrderedResp.correctIndex]) optionEls[savedOrderedResp.correctIndex].classList.add('correct');
        if (DOM.feedbackMsg) {
          DOM.feedbackMsg.className = 'feedback-msg show incorrect-msg';
          const critWarn = currentQ.isCritical ? ' (⚠️ Lưu ý: Đây là CÂU ĐIỂM LIỆT!)' : '';
          DOM.feedbackMsg.innerHTML = `<i data-lucide="x-circle"></i> <span>Chưa đúng! Đáp án đúng đã được hiển thị.${critWarn}</span> <button type="button" class="btn btn-outline btn-sm feedback-retry-btn" id="btn-retry-current-q">Làm lại</button>`;
        }
      }
      renderExplanationInto(DOM.explanationBox, currentQ, {
        isCorrect: savedOrderedResp.isCorrect,
        targetCorrectIdx: savedOrderedResp.correctIndex
      });
      const retryBtn = document.getElementById('btn-retry-current-q');
      if (retryBtn) {
        retryBtn.addEventListener('click', () => {
          delete session.studyResponses[session.currentIndex];
          renderCurrentQuestion();
        });
      }
      if (window.lucide) lucide.createIcons();
    }

    if (isC1 || isOrdered) {
      if (DOM.btnC1Prev) DOM.btnC1Prev.disabled = session.currentIndex === 0;
      if (DOM.btnC1Next) DOM.btnC1Next.disabled = session.currentIndex === totalQ - 1;
      if (isC1) renderC1Palette();
      if (isOrdered) renderStudyOrderedPalette();
    }
  }

  function handleOptionSelect(selectedIndex) {
    const session = APP_STATE.currentSession;
    const currentQ = session.questions[session.currentIndex];
    if (!currentQ) return;

    // C1 EXAM MODE: Select/change answer freely without revealing result until submission!
    if (session.mode === 'EXAM_C1') {
      session.examAnswers[session.currentIndex] = selectedIndex;
      const optionEls = DOM.optionsContainer ? DOM.optionsContainer.querySelectorAll('.option-item') : [];
      optionEls.forEach((el, idx) => {
        if (idx === selectedIndex) el.classList.add('selected');
        else el.classList.remove('selected');
      });

      const pct = Math.round((Object.keys(session.examAnswers).length / Math.max(1, session.questions.length)) * 100);
      if (DOM.quizProgressFill) DOM.quizProgressFill.style.width = `${pct}%`;
      renderC1Palette();
      return;
    }

    // PRACTICE MODES: Immediate feedback + mastery/wrong tracking
    if (session.isAnswered) return;
    session.isAnswered = true;

    const optionEls = DOM.optionsContainer ? DOM.optionsContainer.querySelectorAll('.option-item') : [];
    optionEls.forEach(el => {
      el.classList.add('disabled');
      el.style.pointerEvents = 'none';
    });

    let targetCorrectIdx = currentQ.correctIndex;
    if (typeof targetCorrectIdx !== 'number' || targetCorrectIdx < 0 || targetCorrectIdx >= currentQ.options.length) {
      targetCorrectIdx = currentQ.options.findIndex(o => o.isCorrect === true);
      if (targetCorrectIdx === -1) targetCorrectIdx = 0;
    }

    const isCorrect = selectedIndex === targetCorrectIdx;

    const retryBtnHTML = session.mode === 'STUDY_ORDERED'
      ? ' <button type="button" class="btn btn-outline btn-sm feedback-retry-btn" id="btn-retry-current-q">Làm lại</button>'
      : '';

    if (isCorrect) {
      session.score++;
      if (optionEls[selectedIndex]) optionEls[selectedIndex].classList.add('correct');
      if (DOM.feedbackMsg) {
        DOM.feedbackMsg.className = 'feedback-msg show correct-msg';
        DOM.feedbackMsg.innerHTML = `<i data-lucide="check-circle"></i> <span>Chính xác! 🎉 (Đã thuộc câu này)</span>${retryBtnHTML}`;
      }

      addMasteredQuestion(currentQ.id);
      if (session.mode === 'WRONG_ONLY') {
        removeWrongQuestion(currentQ.id);
      }
    } else {
      if (optionEls[selectedIndex]) optionEls[selectedIndex].classList.add('incorrect');
      if (optionEls[targetCorrectIdx]) optionEls[targetCorrectIdx].classList.add('correct');

      if (DOM.feedbackMsg) {
        DOM.feedbackMsg.className = 'feedback-msg show incorrect-msg';
        const critWarn = currentQ.isCritical ? ' (⚠️ Lưu ý: Đây là CÂU ĐIỂM LIỆT!)' : '';
        DOM.feedbackMsg.innerHTML = `<i data-lucide="x-circle"></i> <span>Chưa đúng! Đáp án đúng đã được hiển thị.${critWarn}</span>${retryBtnHTML}`;
      }

      removeMasteredQuestion(currentQ.id);
      addWrongQuestion(currentQ);
    }

    if (session.mode === 'STUDY_ORDERED') {
      session.studyResponses[session.currentIndex] = {
        selectedIndex,
        isCorrect,
        correctIndex: targetCorrectIdx
      };
      const retryBtn = document.getElementById('btn-retry-current-q');
      if (retryBtn) {
        retryBtn.addEventListener('click', () => {
          delete session.studyResponses[session.currentIndex];
          renderCurrentQuestion();
        });
      }
      renderStudyOrderedPalette();
    }

    // Always show explanation / takeaway box immediately when wrong, and show tips when right!
    renderExplanationInto(DOM.explanationBox, currentQ, { isCorrect, targetCorrectIdx });

    if (window.lucide) lucide.createIcons();

    session.userAnswers.push({
      questionId: currentQ.id,
      selectedIndex,
      isCorrect,
      correctIndex: targetCorrectIdx
    });

    if (DOM.btnNextQ) DOM.btnNextQ.disabled = false;
  }

  function submitC1Exam(isAutoTimeout = false) {
    const session = APP_STATE.currentSession;
    if (session.mode !== 'EXAM_C1') return;

    const total = session.questions.length;
    const answeredCount = Object.keys(session.examAnswers).length;
    const unansweredCount = total - answeredCount;

    if (!isAutoTimeout && unansweredCount > 0) {
      const ok = confirm(`Bạn còn ${unansweredCount} câu chưa trả lời. Bạn có chắc chắn muốn nộp bài ngay bây giờ không?`);
      if (!ok) return;
    }

    stopExamTimer();

    const elapsedSec = Math.max(0, session.totalDurationSec - session.remainingSec);
    const licCode = session.licenseCode || APP_STATE.activeLicenseClass || 'C1';
    const result = QP.gradeDrivingExam
      ? QP.gradeDrivingExam(session.questions, session.examAnswers, elapsedSec, licCode)
      : (QP.gradeC1Exam
          ? QP.gradeC1Exam(session.questions, session.examAnswers, elapsedSec)
          : {
              licenseCode: licCode,
              licenseLabel: `Hạng ${licCode}`,
              total,
              correct: 0,
              wrong: total,
              unanswered: unansweredCount,
              passScore: Math.min(32, total),
              passed: false,
              failReason: '',
              criticalResults: [],
              criticalWrong: [],
              elapsedSec,
              userAnswers: []
            });

    session.score = result.correct;
    session.userAnswers = result.userAnswers;
    session.c1Result = result;

    // Sync wrong & mastered questions from this C1 attempt
    result.userAnswers.forEach((ans, idx) => {
      const q = session.questions[idx];
      if (!q) return;
      if (ans.isCorrect) {
        if (!APP_STATE.masteredQuestionIds.includes(q.id)) {
          APP_STATE.masteredQuestionIds.push(q.id);
        }
      } else {
        APP_STATE.masteredQuestionIds = APP_STATE.masteredQuestionIds.filter(id => id !== q.id);
        if (!APP_STATE.wrongQuestions.some(w => w.id === q.id)) {
          APP_STATE.wrongQuestions.push(q);
        }
      }
    });
    saveCurrentDeckState();

    showSummaryScreen();
  }

  function nextQuestion() {
    const session = APP_STATE.currentSession;
    if (session.mode === 'STUDY_ORDERED') {
      if (session.currentIndex < session.questions.length - 1) {
        jumpToStudyQuestionIndex(session.currentIndex + 1);
      }
      return;
    }
    if (session.currentIndex < session.questions.length - 1) {
      session.currentIndex++;
      renderCurrentQuestion();
    } else if (session.mode !== 'EXAM_C1') {
      showSummaryScreen();
    }
  }

  function prevC1Question() {
    const session = APP_STATE.currentSession;
    if (session.mode === 'STUDY_ORDERED') {
      if (session.currentIndex > 0) {
        jumpToStudyQuestionIndex(session.currentIndex - 1);
      }
      return;
    }
    if (session.mode === 'EXAM_C1' && session.currentIndex > 0) {
      session.currentIndex--;
      renderCurrentQuestion();
    }
  }

  // =========================================================================
  // SUMMARY SCREEN (Supports Standard Practice + C1 Driving Exam Verdict)
  // =========================================================================

  function showSummaryScreen() {
    stopExamTimer();

    const session = APP_STATE.currentSession;
    const isC1 = session.mode === 'EXAM_C1' && session.c1Result;
    const total = session.questions.length;
    const correct = session.score;
    const wrong = total - correct;
    const percentage = total > 0 ? Math.round((correct / total) * 100) : 0;

    if (DOM.summaryPercent) {
      DOM.summaryPercent.textContent = isC1 ? `${correct}/${total}` : `${percentage}%`;
    }
    if (DOM.summaryDialSubtext) {
      const licLbl = (isC1 && session.c1Result.licenseLabel) ? session.c1Result.licenseLabel.toUpperCase() : 'C1';
      DOM.summaryDialSubtext.textContent = isC1
        ? (session.c1Result.passed ? `ĐẠT ${licLbl}` : 'KHÔNG ĐẠT')
        : 'Chính xác';
    }
    if (DOM.summaryDial) DOM.summaryDial.style.setProperty('--percentage', percentage);

    if (DOM.statTotal) DOM.statTotal.textContent = total;
    if (DOM.statCorrect) DOM.statCorrect.textContent = correct;
    if (DOM.statWrong) DOM.statWrong.textContent = wrong;

    if (isC1) {
      const res = session.c1Result;
      const licLbl = res.licenseLabel || 'Hạng C1';
      const licUpper = licLbl.toUpperCase();
      if (DOM.summaryTitle) DOM.summaryTitle.textContent = `Kết Quả Thi Sát Hạch ${licLbl}`;
      if (DOM.summarySub) DOM.summarySub.textContent = `Chuẩn sát hạch Thông tư 12/2025/TT-BCA: tối thiểu ${res.passScore}/${res.total} câu đúng và không sai câu điểm liệt.`;

      if (DOM.c1VerdictBanner) {
        DOM.c1VerdictBanner.style.display = 'block';
        DOM.c1VerdictBanner.className = `c1-verdict-banner ${res.passed ? 'pass' : 'fail'}`;
        if (res.passed) {
          DOM.c1VerdictBanner.innerHTML = `
            <div class="c1-verdict-title">🏆 CHÚC MỪNG! BẠN ĐÃ ĐẠT BÀI THI ${escapeHTML(licUpper)}</div>
            <div class="c1-verdict-desc">Trả lời đúng ${res.correct}/${res.total} câu (yêu cầu ≥ ${res.passScore}/${res.total}) và KHÔNG sai câu điểm liệt!</div>
          `;
        } else {
          DOM.c1VerdictBanner.innerHTML = `
            <div class="c1-verdict-title">❌ KHÔNG ĐẠT BÀI THI ${escapeHTML(licUpper)}</div>
            <div class="c1-verdict-desc">${escapeHTML(res.failReason)}</div>
          `;
        }
      }

      if (DOM.c1ExtraStats) {
        DOM.c1ExtraStats.style.display = 'grid';
        const critStatusHTML = res.criticalResults.length === 0
          ? '<span>Không có trong bộ đề</span>'
          : (res.criticalWrong.length === 0
              ? `<span style="color: var(--success);">✓ Đúng (${res.criticalResults.length}/${res.criticalResults.length})</span>`
              : `<span style="color: var(--danger);">❌ SAI ${res.criticalWrong.length} câu</span>`);

        DOM.c1ExtraStats.innerHTML = `
          <div class="c1-extra-stat-item">
            Thời gian làm bài
            <strong>⏱️ ${formatDuration(res.elapsedSec)} / ${formatDuration(session.totalDurationSec)}</strong>
          </div>
          <div class="c1-extra-stat-item">
            Câu điểm liệt
            <strong>${critStatusHTML}</strong>
          </div>
          <div class="c1-extra-stat-item">
            Câu chưa trả lời
            <strong>${res.unanswered} câu</strong>
          </div>
        `;
      }

      if (DOM.btnSummaryNewC1) {
        DOM.btnSummaryNewC1.style.display = 'inline-flex';
        const lp = getActiveLicenseProfile();
        if (DOM.summaryNewExamText) {
          DOM.summaryNewExamText.textContent = `Làm đề ${lp.shortLabel || lp.label} ngẫu nhiên mới (${lp.totalQuestions} câu)`;
        }
      }
      if (DOM.btnSummaryRestart) DOM.btnSummaryRestart.style.display = 'none';
    } else if (session.mode === 'CRITICAL_ALL') {
      const allPassed = wrong === 0 && total > 0;
      if (DOM.summaryTitle) DOM.summaryTitle.textContent = 'Kết Quả Ôn Tập Câu Điểm Liệt';
      if (DOM.summarySub) DOM.summarySub.textContent = `Bạn đã hoàn thành toàn bộ ${total} câu điểm liệt trong bộ đề.`;
      if (DOM.c1VerdictBanner) {
        DOM.c1VerdictBanner.style.display = 'block';
        DOM.c1VerdictBanner.className = `c1-verdict-banner ${allPassed ? 'pass' : 'fail'}`;
        if (allPassed) {
          DOM.c1VerdictBanner.innerHTML = `
            <div class="c1-verdict-title">✓ XUẤT SẮC! ĐÚNG 100% CÂU ĐIỂM LIỆT</div>
            <div class="c1-verdict-desc">Bạn đã trả lời đúng toàn bộ ${correct}/${total} câu điểm liệt mà không sai câu nào.</div>
          `;
        } else {
          DOM.c1VerdictBanner.innerHTML = `
            <div class="c1-verdict-title">CÒN ${wrong} CÂU ĐIỂM LIỆT CẦN ÔN LẠI</div>
            <div class="c1-verdict-desc">Các câu trả lời sai đã được lưu vào mục "Cần ôn lại" — hãy bấm ôn kỹ để tránh mất điểm liệt khi thi thật.</div>
          `;
        }
      }
      if (DOM.c1ExtraStats) DOM.c1ExtraStats.style.display = 'none';
      if (DOM.btnSummaryNewC1) DOM.btnSummaryNewC1.style.display = 'none';
      if (DOM.btnSummaryRestart) DOM.btnSummaryRestart.style.display = 'inline-flex';
    } else {
      if (DOM.summaryTitle) DOM.summaryTitle.textContent = 'Kết Quả Phiên Học';
      if (DOM.summarySub) DOM.summarySub.textContent = 'Bạn đã hoàn thành phiên luyện tập trắc nghiệm!';
      if (DOM.c1VerdictBanner) DOM.c1VerdictBanner.style.display = 'none';
      if (DOM.c1ExtraStats) DOM.c1ExtraStats.style.display = 'none';
      if (DOM.btnSummaryNewC1) DOM.btnSummaryNewC1.style.display = 'none';
      if (DOM.btnSummaryRestart) DOM.btnSummaryRestart.style.display = 'inline-flex';
    }

    if (DOM.summaryRepeatText) DOM.summaryRepeatText.textContent = `Làm Lại Đề Này (${total} câu)`;
    if (DOM.summaryReviewText) DOM.summaryReviewText.textContent = `Xem Chi Tiết ${total} Câu Đã Làm & Đáp Án`;

    if (DOM.sessionReviewContainer) {
      DOM.sessionReviewContainer.style.display = 'none';
    }

    const wrongCount = APP_STATE.wrongQuestions.length;
    if (DOM.btnSummaryWrong) {
      if (wrongCount > 0) {
        DOM.btnSummaryWrong.style.display = 'inline-flex';
        if (DOM.summaryWrongCount) DOM.summaryWrongCount.textContent = wrongCount;
      } else {
        DOM.btnSummaryWrong.style.display = 'none';
      }
    }

    showView(DOM.viewSummary);

    const celebrate = isC1 ? session.c1Result.passed : (percentage >= 80);
    if (celebrate && window.confetti) {
      window.confetti({
        particleCount: 110,
        spread: 75,
        origin: { y: 0.6 }
      });
    }
  }

  function repeatCurrentSession() {
    const session = APP_STATE.currentSession;
    if (!session || !session.questions || session.questions.length === 0) return;

    stopExamTimer();

    session.currentIndex = 0;
    session.userAnswers = [];
    session.examAnswers = {};
    session.score = 0;
    session.c1Result = null;
    session.questions = session.questions.map(prepareQuestionOptions);

    if (session.mode === 'EXAM_C1') {
      const lp = (window.QuizParser && window.QuizParser.getLicenseProfile)
        ? window.QuizParser.getLicenseProfile(session.licenseCode || APP_STATE.activeLicenseClass || 'C1')
        : getActiveLicenseProfile();
      const examDuration = lp.durationSeconds || (22 * 60);
      session.remainingSec = examDuration;
      session.totalDurationSec = examDuration;
    }

    showView(DOM.viewQuiz);
    configureQuizLayoutForMode(session.mode);
    renderCurrentQuestion();

    if (session.mode === 'EXAM_C1') {
      startC1ExamTimer();
    }
    showToast(`Đã tải lại phiên làm đề (${session.questions.length} câu)!`, 'rotate-cw');
  }

  function renderSessionReview() {
    const listContainer = document.getElementById('session-review-list');
    const container = document.getElementById('session-review-container');
    const toolbar = document.getElementById('session-review-toolbar');
    if (!listContainer || !container) return;

    if (container.style.display === 'block') {
      container.style.display = 'none';
      return;
    }

    container.style.display = 'block';
    listContainer.innerHTML = '';

    const session = APP_STATE.currentSession;
    const questions = session.questions;
    const userAnswers = session.userAnswers;
    const wrongEntries = [];

    questions.forEach((q, qIdx) => {
      const userAnsObj = userAnswers[qIdx] || userAnswers.find(u => u.questionId === q.id);
      const selectedIndex = userAnsObj ? userAnsObj.selectedIndex : -1;
      const isUserCorrect = userAnsObj ? userAnsObj.isCorrect : false;

      if (!isUserCorrect) {
        wrongEntries.push({
          qIdx,
          examNum: qIdx + 1,
          originalNum: q.originalNum,
          isCritical: Boolean(q.isCritical),
          unanswered: selectedIndex === -1
        });
      }

      const card = document.createElement('div');
      card.id = `review-q-card-${qIdx}`;
      card.className = 'wrong-item-card';
      card.setAttribute('data-is-wrong', isUserCorrect ? '0' : '1');
      if (q.isCritical && !isUserCorrect) {
        card.style.borderColor = 'var(--danger)';
        card.style.boxShadow = '0 0 0 2px rgba(255, 71, 87, 0.2)';
      }

      let optionsHTML = '';
      q.options.forEach((opt, oIdx) => {
        const label = getOptionLabel(q, opt, oIdx);
        const isSelected = oIdx === selectedIndex;
        const isCorrectOpt = opt.isCorrect;

        let rowStyle = '';
        let badgeHTML = '';

        if (isSelected) {
          if (isCorrectOpt) {
            rowStyle = 'background: var(--success-bg); border-color: var(--success); color: var(--success); font-weight: 700;';
            badgeHTML = '<strong style="color: var(--success); margin-left: 8px;">[ĐÁP ÁN BẠN CHỌN - CHÍNH XÁC]</strong>';
          } else {
            rowStyle = 'background: var(--danger-bg); border-color: var(--danger); color: var(--danger); font-weight: 700;';
            badgeHTML = '<strong style="color: var(--danger); margin-left: 8px;">[ĐÁP ÁN BẠN CHỌN - SAI]</strong>';
          }
        } else if (isCorrectOpt) {
          rowStyle = 'background: var(--success-bg); border-color: var(--success-border); color: var(--success); font-weight: 700;';
          badgeHTML = '<strong style="color: var(--success); margin-left: 8px;">[ĐÁP ÁN ĐÚNG]</strong>';
        }

        optionsHTML += `
          <div class="detail-option-row" style="${rowStyle}">
            <div class="detail-option-badge">${escapeHTML(label)}</div>
            <div style="flex: 1;">${escapeHTML(opt.text)} ${badgeHTML}</div>
          </div>
        `;
      });

      const qStatusBadge = isUserCorrect
        ? '<span class="badge" style="background: var(--success-bg); color: var(--success); font-weight: 700;">✓ Trả lời ĐÚNG</span>'
        : (selectedIndex === -1
            ? '<span class="badge" style="background: var(--warning-bg); color: #d97706; font-weight: 700;">⚠️ Chưa trả lời</span>'
            : '<span class="badge" style="background: var(--danger-bg); color: var(--danger); font-weight: 700;">❌ Trả lời SAI</span>');

      const critBadge = q.isCritical
        ? '<span class="critical-badge" style="margin-left: 8px;">⚠️ CÂU ĐIỂM LIỆT</span>'
        : '';

      card.innerHTML = `
        <div class="wrong-item-header">
          <span style="display: flex; align-items: center; flex-wrap: wrap; gap: 4px;">
            <strong>Câu ${qIdx + 1} / ${questions.length}</strong>
            ${q.originalNum ? `<small style="color: var(--text-muted);">(Câu gốc #${q.originalNum})</small>` : ''}
            ${critBadge}
            ${q.category ? `<small style="margin-left: 4px; color: var(--primary); font-size: 0.78rem; background: var(--primary-light); padding: 2px 8px; border-radius: 6px;">${escapeHTML(q.category)}</small>` : ''}
          </span>
          ${qStatusBadge}
        </div>
        <div class="wrong-item-q">${escapeHTML(q.questionText)}</div>
        ${buildImagesHTML(q.images, 'detail-images-container')}
        <div style="margin-top: 12px; display: flex; flex-direction: column; gap: 6px;">
          ${optionsHTML}
        </div>
        ${buildExplanationHTML(q, true, true)}
      `;

      listContainer.appendChild(card);
    });

    // Render Quick-Jump & Filter Toolbar for Wrong Questions
    if (toolbar) {
      toolbar.style.display = 'flex';
      let currentWrongPointer = -1;

      function jumpToReviewCard(targetQIdx) {
        const targetEl = document.getElementById(`review-q-card-${targetQIdx}`);
        if (!targetEl) return;
        targetEl.style.display = '';
        if (typeof targetEl.scrollIntoView === 'function') {
          targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
        listContainer.querySelectorAll('.review-card-highlight').forEach(el => {
          el.classList.remove('review-card-highlight');
        });
        targetEl.classList.add('review-card-highlight');
        setTimeout(() => {
          targetEl.classList.remove('review-card-highlight');
        }, 1800);
      }

      function applyReviewFilter(filterMode) {
        listContainer.querySelectorAll('.wrong-item-card').forEach(cardEl => {
          if (filterMode === 'wrong') {
            cardEl.style.display = cardEl.getAttribute('data-is-wrong') === '1' ? '' : 'none';
          } else {
            cardEl.style.display = '';
          }
        });
        toolbar.querySelectorAll('.review-filter-btn').forEach(b => {
          b.classList.toggle('active', b.getAttribute('data-review-filter') === filterMode);
        });
      }

      if (wrongEntries.length === 0) {
        toolbar.innerHTML = `
          <div class="review-perfect-note">
            <i data-lucide="check-circle-2"></i>
            <span>Xuất sắc! Bạn trả lời đúng toàn bộ ${questions.length}/${questions.length} câu, không có câu sai nào.</span>
          </div>
        `;
      } else {
        const chipsHTML = wrongEntries.map((entry, idx) => {
          const titleNote = entry.isCritical
            ? `Câu ${entry.examNum} (Điểm liệt - sai)`
            : (entry.unanswered ? `Câu ${entry.examNum} (Chưa trả lời)` : `Câu ${entry.examNum} (Làm sai)`);
          return `
            <button type="button" class="review-wrong-chip${entry.isCritical ? ' is-crit' : ''}" data-qidx="${entry.qIdx}" data-widx="${idx}" title="${escapeHTML(titleNote)}">
              Câu ${entry.examNum}${entry.isCritical ? ' ⚠️' : ''}
            </button>
          `;
        }).join('');

        toolbar.innerHTML = `
          <div class="review-toolbar-top">
            <div class="review-filter-group">
              <button type="button" class="filter-pill review-filter-btn active" data-review-filter="all">
                Tất cả (${questions.length})
              </button>
              <button type="button" class="filter-pill filter-pill-critical review-filter-btn" data-review-filter="wrong">
                Chỉ câu sai (${wrongEntries.length})
              </button>
            </div>
            <button type="button" class="btn btn-danger btn-sm" id="btn-review-next-wrong">
              <i data-lucide="arrow-down"></i>
              <span>Đi tới câu sai tiếp theo (1/${wrongEntries.length})</span>
            </button>
          </div>
          <div class="review-wrong-chips-row">
            <span class="review-chips-label">Đi nhanh tới câu sai:</span>
            <div class="review-chips-list">${chipsHTML}</div>
          </div>
        `;

        toolbar.querySelectorAll('.review-filter-btn').forEach(btn => {
          btn.addEventListener('click', () => {
            applyReviewFilter(btn.getAttribute('data-review-filter'));
          });
        });

        const nextWrongBtn = toolbar.querySelector('#btn-review-next-wrong');
        const nextWrongSpan = nextWrongBtn ? nextWrongBtn.querySelector('span') : null;

        function updateNextBtnLabel() {
          if (!nextWrongSpan) return;
          const nextNum = ((currentWrongPointer + 1) % wrongEntries.length) + 1;
          nextWrongSpan.textContent = `Đi tới câu sai tiếp theo (${nextNum}/${wrongEntries.length})`;
        }

        if (nextWrongBtn) {
          nextWrongBtn.addEventListener('click', () => {
            currentWrongPointer = (currentWrongPointer + 1) % wrongEntries.length;
            const entry = wrongEntries[currentWrongPointer];
            jumpToReviewCard(entry.qIdx);
            updateNextBtnLabel();
          });
        }

        toolbar.querySelectorAll('.review-wrong-chip').forEach(chip => {
          chip.addEventListener('click', () => {
            const qIdxTarget = parseInt(chip.getAttribute('data-qidx'), 10);
            const wIdxTarget = parseInt(chip.getAttribute('data-widx'), 10);
            if (!isNaN(wIdxTarget)) {
              currentWrongPointer = wIdxTarget;
              updateNextBtnLabel();
            }
            jumpToReviewCard(qIdxTarget);
          });
        });
      }
    }

    if (window.lucide) lucide.createIcons();
    if (typeof container.scrollIntoView === 'function') {
      container.scrollIntoView({ behavior: 'smooth' });
    }
  }

  // =========================================================================
  // WRONG ANSWERS VIEW
  // =========================================================================

  function renderWrongList() {
    const wrongList = APP_STATE.wrongQuestions;
    if (!DOM.wrongListContainer) return;

    DOM.wrongListContainer.innerHTML = '';

    if (wrongList.length === 0) {
      DOM.wrongListContainer.innerHTML = `
        <div class="empty-state">
          <div class="empty-icon"><i data-lucide="sparkles"></i></div>
          <h3>Danh sách "Cần học lại" đang trống!</h3>
          <p style="color: var(--text-muted); margin-top: 8px;">Tuyệt vời! Bạn không có câu hỏi nào bị trả lời sai gần đây.</p>
        </div>
      `;
      if (DOM.btnWrongPracticeNow) DOM.btnWrongPracticeNow.disabled = true;
      if (window.lucide) lucide.createIcons();
      return;
    }

    if (DOM.btnWrongPracticeNow) DOM.btnWrongPracticeNow.disabled = false;

    wrongList.forEach((q, idx) => {
      const card = document.createElement('div');
      card.className = 'wrong-item-card';

      const correctOpt = q.options.find(o => o.isCorrect) || q.options[0];
      const critBadge = q.isCritical
        ? '<span class="critical-badge" style="margin-left: 8px;">⚠️ ĐIỂM LIỆT</span>'
        : '';

      card.innerHTML = `
        <div class="wrong-item-header">
          <span>Câu ${q.originalNum || idx + 1} ${critBadge}</span>
          <button class="btn-quit" style="color: var(--danger);" onclick="QuizApp.removeWrong('${q.id}')">
            <i data-lucide="trash-2"></i> Xóa khỏi danh sách
          </button>
        </div>
        <div class="wrong-item-q">${escapeHTML(q.questionText)}</div>
        ${buildImagesHTML(q.images, 'detail-images-container')}
        <div class="wrong-ans-box">
          <i data-lucide="check-circle-2"></i>
          <span>Đáp án đúng: <strong>${escapeHTML(correctOpt ? correctOpt.text : 'N/A')}</strong></span>
        </div>
        ${buildExplanationHTML(q, true, true)}
      `;

      DOM.wrongListContainer.appendChild(card);
    });

    if (window.lucide) lucide.createIcons();
  }

  function openWrongAnswersView() {
    renderWrongList();
    showView(DOM.viewWrong);
  }

  function openDetailAnswersView(initialFilter = 'all') {
    const safeFilter = ['all', 'unlearned', 'mastered', 'critical'].includes(initialFilter) ? initialFilter : 'all';
    if (DOM.detailSearchInput) DOM.detailSearchInput.value = '';
    document.querySelectorAll('.filter-pill').forEach(p => {
      p.classList.toggle('active', p.getAttribute('data-filter') === safeFilter);
    });
    renderDetailQuestions('', safeFilter, true);
    showView(DOM.viewDetail);
  }

  // =========================================================================
  // 3D FLASHCARD ENGINE (Card Flip + Question Images + Critical Badge)
  // =========================================================================

  function startFlashcardSession(targetCategory = '') {
    if (APP_STATE.questionBank.length === 0) {
      showToast('Vui lòng nạp file câu hỏi trước!', 'alert-circle');
      return;
    }

    if (targetCategory === '__CRITICAL__') {
      const critBank = APP_STATE.questionBank
        .filter(q => q.isCritical)
        .sort((a, b) => (a.originalNum || 0) - (b.originalNum || 0));
      if (critBank.length === 0) {
        showToast('Bộ đề hiện tại không có câu điểm liệt nào!', 'alert-circle');
        return;
      }
      APP_STATE.activeFlashcardBank = critBank;
      APP_STATE.flashcardIndex = 0;
      if (DOM.fcModeTag) DOM.fcModeTag.textContent = `Flashcard · Câu điểm liệt (${critBank.length} thẻ)`;
    } else if (typeof targetCategory === 'string' && targetCategory) {
      APP_STATE.activeFlashcardBank = APP_STATE.questionBank.filter(q => q.category === targetCategory);
      APP_STATE.flashcardIndex = 0;
      if (DOM.fcModeTag) DOM.fcModeTag.textContent = `Flashcard · ${targetCategory.slice(0, 32)}`;
    } else {
      APP_STATE.activeFlashcardBank = APP_STATE.questionBank;
      if (APP_STATE.flashcardIndex >= APP_STATE.activeFlashcardBank.length || APP_STATE.flashcardIndex < 0) {
        APP_STATE.flashcardIndex = 0;
      }
      if (DOM.fcModeTag) DOM.fcModeTag.textContent = 'Chế độ Flashcard';
    }

    showView(DOM.viewFlashcard);
    renderFlashcard();
  }

  function renderFlashcard() {
    const bank = APP_STATE.activeFlashcardBank || APP_STATE.questionBank;
    const total = bank.length;
    if (total === 0) return;

    if (APP_STATE.flashcardIndex < 0) APP_STATE.flashcardIndex = 0;
    if (APP_STATE.flashcardIndex >= total) APP_STATE.flashcardIndex = total - 1;

    const idx = APP_STATE.flashcardIndex;
    const currentQ = bank[idx];

    if (DOM.flashcardCard) DOM.flashcardCard.classList.remove('flipped');
    if (DOM.fcCriticalBadge) DOM.fcCriticalBadge.style.display = currentQ.isCritical ? 'inline-flex' : 'none';
    const cardLabel = currentQ.originalNum ? `Câu #${currentQ.originalNum}` : `#${String(idx + 1).padStart(2, '0')}`;
    if (DOM.fcCardNum) DOM.fcCardNum.textContent = cardLabel;
    if (DOM.fcCardNumBack) DOM.fcCardNumBack.textContent = cardLabel;
    if (DOM.fcFrontText) DOM.fcFrontText.textContent = currentQ.questionText;

    // Render images on front of flashcard!
    renderImagesInto(DOM.fcFrontImages, currentQ.images || []);

    if (DOM.fcBackText) {
      renderAnswerBreakdown(DOM.fcBackText, currentQ, 'N/A');
    }

    const percent = Math.round(((idx + 1) / total) * 100);
    if (DOM.fcProgressFill) DOM.fcProgressFill.style.width = `${percent}%`;
    if (DOM.fcProgressText) DOM.fcProgressText.textContent = `${idx + 1} / ${total}`;

    if (DOM.btnFcPrev) DOM.btnFcPrev.disabled = idx === 0;
    if (DOM.btnFcNext) DOM.btnFcNext.disabled = idx === total - 1;
  }

  function flipFlashcard() {
    if (DOM.flashcardCard) DOM.flashcardCard.classList.toggle('flipped');
  }

  function nextFlashcard() {
    const bank = APP_STATE.activeFlashcardBank || APP_STATE.questionBank;
    if (APP_STATE.flashcardIndex < bank.length - 1) {
      APP_STATE.flashcardIndex++;
      saveCurrentDeckState();
      renderFlashcard();
    }
  }

  function prevFlashcard() {
    if (APP_STATE.flashcardIndex > 0) {
      APP_STATE.flashcardIndex--;
      saveCurrentDeckState();
      renderFlashcard();
    }
  }

  function resetFlashcardProgress() {
    APP_STATE.flashcardIndex = 0;
    saveCurrentDeckState();
    renderFlashcard();
    showToast('Đã quay về Thẻ số 1!', 'rotate-ccw');
  }

  function jumpToFlashcardByNumber(rawValue) {
    const bank = APP_STATE.activeFlashcardBank || APP_STATE.questionBank;
    if (!bank.length) return;
    const num = parseInt(String(rawValue || '').trim(), 10);
    if (isNaN(num) || num < 1) {
      showToast(`Vui lòng nhập số thẻ hợp lệ (1 – ${bank.length})!`, 'alert-circle');
      return;
    }
    let idx = bank.findIndex(q => q.originalNum === num);
    if (idx === -1 && num <= bank.length) idx = num - 1;
    if (idx === -1) {
      showToast(`Không tìm thấy Câu ${num} trong bộ thẻ hiện tại!`, 'alert-circle');
      return;
    }
    APP_STATE.flashcardIndex = idx;
    saveCurrentDeckState();
    renderFlashcard();
    if (DOM.fcJumpInput) DOM.fcJumpInput.value = '';
  }

  // =========================================================================
  // FILE UPLOAD HANDLER
  // =========================================================================

  function handleFileSelect(file) {
    const ext = file.name.split('.').pop().toLowerCase();
    if (!['docx', 'pdf', 'txt', 'json'].includes(ext)) {
      alert('Vui lòng chọn file định dạng .docx, .pdf, .txt hoặc .json!');
      return;
    }

    // Reset input value so re-uploading the same file works cleanly
    if (DOM.fileInput) DOM.fileInput.value = '';

    if (ext === 'docx') {
      const reader = new FileReader();
      reader.onload = (e) => parseDocxFile(e.target.result, file.name);
      reader.readAsArrayBuffer(file);
    } else if (ext === 'pdf') {
      const reader = new FileReader();
      reader.onload = (e) => parsePdfFile(e.target.result, file.name);
      reader.readAsArrayBuffer(file);
    } else if (ext === 'txt') {
      const reader = new FileReader();
      reader.onload = (e) => parseTextContent(e.target.result, file.name);
      reader.readAsText(file, 'utf-8');
    } else if (ext === 'json') {
      const reader = new FileReader();
      reader.onload = async (e) => {
        try {
          const questions = JSON.parse(e.target.result);
          if (Array.isArray(questions) && questions.length > 0) {
            await saveQuestionBank(questions, file.name, { promptLicenseSelection: true });
            showToast(`Đã nạp thành công ${questions.length} câu hỏi!`, 'check-circle-2');
            showView(DOM.viewUpload);
          } else {
            alert('File JSON không đúng cấu trúc danh sách câu hỏi!');
          }
        } catch (err) {
          alert('Lỗi khi đọc file JSON: ' + err.message);
        }
      };
      reader.readAsText(file, 'utf-8');
    }
  }

  // =========================================================================
  // EVENT LISTENERS & INITIALIZATION
  // =========================================================================

  function setupEventListeners() {
    if (DOM.themeToggleBtn) DOM.themeToggleBtn.addEventListener('click', toggleTheme);

    if (DOM.navLogoBtn) {
      DOM.navLogoBtn.addEventListener('click', (e) => {
        e.preventDefault();
        if (DOM.viewQuiz && DOM.viewQuiz.classList.contains('active') && APP_STATE.currentSession.mode === 'EXAM_C1') {
          if (!confirm('Bạn đang làm bài thi hạng C1. Bạn có chắc muốn thoát và hủy bài thi hiện tại?')) return;
        }
        showView(DOM.viewUpload);
      });
    }

    if (DOM.btnSummaryHome) DOM.btnSummaryHome.addEventListener('click', () => showView(DOM.viewUpload));

    if (DOM.btnQuizQuit) {
      DOM.btnQuizQuit.addEventListener('click', () => {
        const msg = APP_STATE.currentSession.mode === 'EXAM_C1'
          ? 'Bạn có chắc muốn thoát bài thi hạng C1? Tiến độ bài thi hiện tại sẽ bị hủy.'
          : 'Bạn có chắc muốn thoát phiên học hiện tại?';
        if (confirm(msg)) {
          stopExamTimer();
          showView(DOM.viewUpload);
        }
      });
    }

    if (DOM.btnNavWrong) DOM.btnNavWrong.addEventListener('click', openWrongAnswersView);

    // Drag & Drop File Upload
    const dropZone = DOM.dropZone;
    if (dropZone) {
      ['dragenter', 'dragover'].forEach(eventName => {
        dropZone.addEventListener(eventName, (e) => {
          e.preventDefault();
          dropZone.classList.add('dragover');
        }, false);
      });

      ['dragleave', 'drop'].forEach(eventName => {
        dropZone.addEventListener(eventName, (e) => {
          e.preventDefault();
          dropZone.classList.remove('dragover');
        }, false);
      });

      dropZone.addEventListener('drop', (e) => {
        const files = e.dataTransfer.files;
        if (files.length > 0) handleFileSelect(files[0]);
      });
    }

    if (DOM.fileInput) {
      DOM.fileInput.addEventListener('change', (e) => {
        if (e.target.files.length > 0) handleFileSelect(e.target.files[0]);
      });
    }

    if (DOM.btnLoadSample) DOM.btnLoadSample.addEventListener('click', loadSampleFile);

    // License Class Picker Modal Controls
    if (DOM.btnChangeLicenseClass) DOM.btnChangeLicenseClass.addEventListener('click', openLicensePickerModal);
    if (DOM.btnResetExamCoverage) {
      DOM.btnResetExamCoverage.addEventListener('click', () => {
        if (confirm('Đặt lại lịch sử độ phủ đề thi để hệ thống xoay vòng lại từ đầu cho bộ đề này?')) {
          APP_STATE.examSeenCounts = {};
          saveCurrentDeckState();
          showToast('Đã đặt lại vòng phủ đề thi — lượt thi tới sẽ bắt đầu vòng mới!', 'rotate-ccw');
        }
      });
    }
    if (DOM.btnCloseLicenseModal) DOM.btnCloseLicenseModal.addEventListener('click', closeLicensePickerModal);
    if (DOM.btnCancelLicenseModal) DOM.btnCancelLicenseModal.addEventListener('click', closeLicensePickerModal);
    if (DOM.btnConfirmLicenseClass) DOM.btnConfirmLicenseClass.addEventListener('click', () => confirmLicenseClassSelection());
    if (DOM.licensePickerModal) {
      DOM.licensePickerModal.addEventListener('click', (e) => {
        if (e.target === DOM.licensePickerModal) closeLicensePickerModal();
      });
    }

    // Bank Action Buttons
    if (DOM.btnStartExamC1) DOM.btnStartExamC1.addEventListener('click', () => startQuizSession('EXAM_C1'));
    if (DOM.btnStartStudyOrdered) DOM.btnStartStudyOrdered.addEventListener('click', () => startQuizSession('STUDY_ORDERED'));
    if (DOM.btnStartCriticalQuiz) DOM.btnStartCriticalQuiz.addEventListener('click', () => startQuizSession('CRITICAL_ALL'));
    if (DOM.btnStartCriticalFc) DOM.btnStartCriticalFc.addEventListener('click', () => startFlashcardSession('__CRITICAL__'));
    if (DOM.btnViewCriticalList) DOM.btnViewCriticalList.addEventListener('click', () => openDetailAnswersView('critical'));
    if (DOM.btnStartExam60) DOM.btnStartExam60.addEventListener('click', () => startQuizSession('EXAM_60'));
    if (DOM.btnOpenCategories) DOM.btnOpenCategories.addEventListener('click', openCategoriesView);
    if (DOM.btnCategoriesQuit) DOM.btnCategoriesQuit.addEventListener('click', () => showView(DOM.viewUpload));
    if (DOM.btnStartFlashcard) DOM.btnStartFlashcard.addEventListener('click', () => startFlashcardSession());
    if (DOM.btnStartUnlearned) DOM.btnStartUnlearned.addEventListener('click', () => startQuizSession('UNLEARNED_ONLY'));
    if (DOM.btnStartQuiz) DOM.btnStartQuiz.addEventListener('click', () => startQuizSession('NORMAL'));
    if (DOM.btnViewAllQ) DOM.btnViewAllQ.addEventListener('click', openDetailAnswersView);
    if (DOM.btnStartWrong) DOM.btnStartWrong.addEventListener('click', () => startQuizSession('WRONG_ONLY'));
    if (DOM.btnResetMastery) {
      DOM.btnResetMastery.addEventListener('click', () => {
        if (confirm('Bạn có muốn đặt lại tiến độ? Tất cả câu hỏi sẽ được đưa về trạng thái "Chưa thuộc".')) {
          resetMasteryProgress();
        }
      });
    }
    if (DOM.btnClearBank) {
      DOM.btnClearBank.addEventListener('click', () => {
        clearQuestionBank();
      });
    }

    // Flashcard View Controls
    if (DOM.btnFcQuit) DOM.btnFcQuit.addEventListener('click', () => showView(DOM.viewUpload));
    if (DOM.flashcardCard) {
      DOM.flashcardCard.addEventListener('click', () => {
        const swipedAt = parseInt(DOM.flashcardCard.dataset.swipedAt || '0', 10);
        if (Date.now() - swipedAt < 320) return;
        flipFlashcard();
      });
      attachHorizontalSwipe(DOM.flashcardCard, nextFlashcard, prevFlashcard);
    }
    if (DOM.btnFcPrev) DOM.btnFcPrev.addEventListener('click', prevFlashcard);
    if (DOM.btnFcNext) DOM.btnFcNext.addEventListener('click', nextFlashcard);
    if (DOM.btnFcFlip) DOM.btnFcFlip.addEventListener('click', flipFlashcard);
    if (DOM.btnFcReset) DOM.btnFcReset.addEventListener('click', resetFlashcardProgress);
    if (DOM.btnFcJump) {
      DOM.btnFcJump.addEventListener('click', () => jumpToFlashcardByNumber(DOM.fcJumpInput ? DOM.fcJumpInput.value : ''));
    }
    if (DOM.fcJumpInput) {
      DOM.fcJumpInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          jumpToFlashcardByNumber(DOM.fcJumpInput.value);
        }
      });
    }
    if (DOM.btnStudyJump) {
      DOM.btnStudyJump.addEventListener('click', () => jumpToStudyQuestionByNumber(DOM.studyJumpInput ? DOM.studyJumpInput.value : ''));
    }
    if (DOM.studyJumpInput) {
      DOM.studyJumpInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          jumpToStudyQuestionByNumber(DOM.studyJumpInput.value);
        }
      });
    }

    // Lightbox Close & Delegated Image Click Zoom
    if (DOM.lightboxClose) DOM.lightboxClose.addEventListener('click', closeImageLightbox);
    const coffeeQrBtn = document.getElementById('coffee-qr-btn');
    if (coffeeQrBtn) {
      coffeeQrBtn.addEventListener('click', () => openImageLightbox('coffee-qr.png'));
    }
    if (DOM.imageLightbox) {
      DOM.imageLightbox.addEventListener('click', (e) => {
        if (e.target === DOM.imageLightbox) closeImageLightbox();
      });
    }
    document.addEventListener('click', (e) => {
      if (e.target && e.target.classList && e.target.classList.contains('question-image-item')) {
        e.stopPropagation();
        openImageLightbox(e.target.src);
      }
    });

    // Keyboard Navigation (Landing Card, Flashcards, C1 Exam, Modal & Lightbox)
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && DOM.licensePickerModal && DOM.licensePickerModal.style.display === 'flex') {
        closeLicensePickerModal();
        return;
      }
      if (e.key === 'Escape' && DOM.imageLightbox && DOM.imageLightbox.style.display === 'flex') {
        closeImageLightbox();
        return;
      }

      const tagName = document.activeElement ? document.activeElement.tagName : '';
      const isTyping = tagName === 'INPUT' || tagName === 'TEXTAREA' || tagName === 'SELECT';

      if (!isTyping && DOM.viewUpload && DOM.viewUpload.classList.contains('active')) {
        if (e.key === ' ') {
          e.preventDefault();
          flipLandingCard();
        } else if (e.key === 'ArrowLeft') {
          e.preventDefault();
          stepLandingCard(-1);
        } else if (e.key === 'ArrowRight') {
          e.preventDefault();
          stepLandingCard(1);
        } else if (e.key === '1') {
          rateLandingCard('forgot');
        } else if (e.key === '2') {
          rateLandingCard('vague');
        } else if (e.key === '3') {
          rateLandingCard('known');
        }
        return;
      }

      if (!isTyping && DOM.viewFlashcard && DOM.viewFlashcard.classList.contains('active')) {
        if (e.key === 'ArrowLeft') prevFlashcard();
        else if (e.key === 'ArrowRight') nextFlashcard();
        else if (e.key === ' ' || e.key === 'ArrowUp' || e.key === 'ArrowDown') {
          e.preventDefault();
          flipFlashcard();
        }
        return;
      }

      if (!isTyping && DOM.viewQuiz && DOM.viewQuiz.classList.contains('active') && (APP_STATE.currentSession.mode === 'EXAM_C1' || APP_STATE.currentSession.mode === 'STUDY_ORDERED')) {
        const currentQ = APP_STATE.currentSession.questions[APP_STATE.currentSession.currentIndex];
        if (e.key === 'ArrowLeft') {
          prevC1Question();
        } else if (e.key === 'ArrowRight') {
          nextQuestion();
        } else if (/^[1-4]$/.test(e.key) && currentQ) {
          const optIdx = parseInt(e.key, 10) - 1;
          if (optIdx >= 0 && optIdx < currentQ.options.length) {
            handleOptionSelect(optIdx);
          }
        }
      }
    });

    // Landing Interactive Index Card & Hero CTA Controls
    setupLandingInteractiveDeck();

    // Detail View Event Listeners
    if (DOM.btnDetailBack) DOM.btnDetailBack.addEventListener('click', () => showView(DOM.viewUpload));
    if (DOM.detailSearchInput) {
      DOM.detailSearchInput.addEventListener('input', (e) => {
        const activePill = document.querySelector('.filter-pill.active');
        const filterStatus = activePill ? activePill.getAttribute('data-filter') : 'all';
        renderDetailQuestions(e.target.value, filterStatus, true);
      });
    }

    const filterPills = document.querySelectorAll('.filter-pill');
    filterPills.forEach(pill => {
      pill.addEventListener('click', () => {
        filterPills.forEach(p => p.classList.remove('active'));
        pill.classList.add('active');
        const filterStatus = pill.getAttribute('data-filter');
        const query = DOM.detailSearchInput ? DOM.detailSearchInput.value : '';
        renderDetailQuestions(query, filterStatus, true);
      });
    });

    // Quiz & C1 Controls
    if (DOM.btnNextQ) DOM.btnNextQ.addEventListener('click', nextQuestion);
    if (DOM.btnC1Prev) DOM.btnC1Prev.addEventListener('click', prevC1Question);
    if (DOM.btnC1Next) DOM.btnC1Next.addEventListener('click', nextQuestion);
    if (DOM.btnSubmitC1) DOM.btnSubmitC1.addEventListener('click', () => submitC1Exam(false));

    if (DOM.btnFlagQ) {
      DOM.btnFlagQ.addEventListener('click', () => {
        const currentQ = APP_STATE.currentSession.questions[APP_STATE.currentSession.currentIndex];
        if (!currentQ) return;
        const isWrongSaved = APP_STATE.wrongQuestions.some(w => w.id === currentQ.id);
        if (isWrongSaved) {
          removeWrongQuestion(currentQ.id);
          if (DOM.flagIcon) DOM.flagIcon.style.color = 'inherit';
          showToast('Đã bỏ đánh dấu câu hỏi này.', 'bookmark');
        } else {
          addWrongQuestion(currentQ);
          if (DOM.flagIcon) DOM.flagIcon.style.color = 'var(--warning)';
          showToast('Đã đánh dấu câu hỏi vào "Cần học lại".', 'bookmark-check');
        }
        if (APP_STATE.currentSession.mode === 'EXAM_C1') {
          renderC1Palette();
        }
      });
    }

    // Summary View Controls
    if (DOM.btnSummaryNewC1) DOM.btnSummaryNewC1.addEventListener('click', () => startQuizSession('EXAM_C1'));
    if (DOM.btnSummaryRepeatSame) DOM.btnSummaryRepeatSame.addEventListener('click', repeatCurrentSession);
    if (DOM.btnSummaryReviewSession) DOM.btnSummaryReviewSession.addEventListener('click', renderSessionReview);
    if (DOM.btnSummaryRestart) {
      DOM.btnSummaryRestart.addEventListener('click', () => {
        const nextMode = APP_STATE.currentSession.mode === 'CRITICAL_ALL' ? 'CRITICAL_ALL' : 'UNLEARNED_ONLY';
        startQuizSession(nextMode);
      });
    }
    if (DOM.btnSummaryWrong) DOM.btnSummaryWrong.addEventListener('click', () => startQuizSession('WRONG_ONLY'));

    // Wrong Answers View Controls
    if (DOM.btnWrongPracticeNow) DOM.btnWrongPracticeNow.addEventListener('click', () => startQuizSession('WRONG_ONLY'));
    if (DOM.btnClearAllWrong) {
      DOM.btnClearAllWrong.addEventListener('click', () => {
        if (confirm('Bạn có chắc muốn xóa toàn bộ danh sách Cần học lại?')) {
          APP_STATE.wrongQuestions = [];
          saveWrongQuestions();
          renderWrongList();
          showToast('Đã xóa tất cả câu hỏi sai.', 'trash-2');
        }
      });
    }
  }

  // =========================================================================
  // LANDING PAGE INTERACTIVE INDEX CARD CONTROLLER
  // =========================================================================

  const LANDING_DEMO_CARDS = [
    {
      tag: 'KHOA HỌC NHẬN THỨC',
      front: 'Hiệu ứng kiểm tra (Testing Effect) trong học tập là gì?',
      back: 'Chủ động gợi nhớ kiến thức từ trí nhớ (qua flashcard hoặc tự kiểm tra) giúp củng cố trí nhớ dài hạn hiệu quả hơn nhiều so với đọc lại ghi chép thụ động.'
    },
    {
      tag: 'LẶP LẠI NGẮT QUÃNG',
      front: 'Tại sao ôn lại ngay trước thời điểm sắp quên lại hiệu quả nhất?',
      back: 'Nỗ lực gợi nhớ ở ngưỡng "vừa đủ khó" (Desirable Difficulty) gửi tín hiệu cho não bộ tăng cường độ lưu trữ và kéo dài chu kỳ quên lãng.'
    },
    {
      tag: 'KINH TẾ VI MÔ',
      front: 'Chi phí cơ hội (Opportunity Cost) được định nghĩa như thế nào?',
      back: 'Là giá trị của phương án thay thế tốt nhất bị bỏ qua khi bạn đưa ra một lựa chọn sử dụng nguồn lực hữu hạn.'
    },
    {
      tag: 'LUẬT GIAO THÔNG · C1',
      front: 'Người điều khiển phương tiện mà trong máu hoặc hơi thở có nồng độ cồn có bị nghiêm cấm không?',
      back: '1. Bị nghiêm cấm tuyệt đối. (Đây cũng là 1 trong 60 câu điểm liệt của bộ sát hạch lái xe 2025).'
    },
    {
      tag: 'PHƯƠNG PHÁP GHI CHÉP',
      front: 'Nguyên tắc cốt lõi khi viết một thẻ flashcard tốt (Minimum Information Principle) là gì?',
      back: 'Mỗi thẻ chỉ nên hỏi một khái niệm nguyên tử duy nhất, ngắn gọn và rõ ràng, thay vì nhồi cả một đoạn văn dài vào mặt sau.'
    }
  ];

  const LANDING_STATE = {
    cards: LANDING_DEMO_CARDS,
    sourceLabel: 'Thẻ mẫu · Phương pháp học & Ôn thi',
    index: 0,
    lastDeckId: null,
    ratings: {} // cardIndex -> 'forgot' | 'vague' | 'known'
  };

  function syncLandingDeckFromActive() {
    const bank = APP_STATE.questionBank || [];
    const deckChanged = LANDING_STATE.lastDeckId !== APP_STATE.activeDeckId;
    LANDING_STATE.lastDeckId = APP_STATE.activeDeckId;

    if (bank.length > 0) {
      const previewSlice = bank.slice(0, Math.min(8, bank.length)).map(q => {
        const correctOpt = q.options.find(o => o.isCorrect) || q.options[0];
        const prefix = (q.optionStyle === 'number' && correctOpt && correctOpt.label) ? `${correctOpt.label}. ` : '';
        return {
          tag: q.category ? q.category.slice(0, 32) : 'THẺ ÔN TẬP',
          front: q.questionText,
          back: correctOpt ? (prefix + correctOpt.text) : 'N/A',
          images: Array.isArray(q.images) ? q.images : [],
          isCritical: Boolean(q.isCritical),
          originalNum: q.originalNum || null,
          questionRef: q
        };
      });
      LANDING_STATE.cards = previewSlice;
      LANDING_STATE.sourceLabel = `Xem trước: ${APP_STATE.bankFilename}`;
    } else {
      LANDING_STATE.cards = LANDING_DEMO_CARDS;
      LANDING_STATE.sourceLabel = 'Thẻ mẫu · Phương pháp học & Ôn thi';
    }
    if (deckChanged || LANDING_STATE.index >= LANDING_STATE.cards.length) {
      LANDING_STATE.index = 0;
      LANDING_STATE.ratings = {};
    }
    renderLandingCard(false);
  }

  function renderLandingCard(animate = false) {
    const cardEl = document.getElementById('landing-fc-card');
    if (!cardEl) return;

    const total = LANDING_STATE.cards.length;
    if (total === 0) return;

    const idx = ((LANDING_STATE.index % total) + total) % total;
    LANDING_STATE.index = idx;
    const card = LANDING_STATE.cards[idx];

    cardEl.classList.remove('flipped');
    if (animate) {
      cardEl.classList.remove('switching');
      void cardEl.offsetWidth;
      cardEl.classList.add('switching');
    }

    const numStr = card.originalNum ? `Câu #${card.originalNum}` : `#${String(idx + 1).padStart(2, '0')}`;
    const counterStr = `${String(idx + 1).padStart(2, '0')} / ${String(total).padStart(2, '0')}`;

    const sourceEl = document.getElementById('landing-fc-source');
    const counterEl = document.getElementById('landing-fc-counter');
    const tagEl = document.getElementById('landing-fc-tag');
    const critEl = document.getElementById('landing-fc-critical');
    const numEl = document.getElementById('landing-fc-num');
    const numBackEl = document.getElementById('landing-fc-num-back');
    const frontEl = document.getElementById('landing-fc-front');
    const imagesEl = document.getElementById('landing-fc-images');
    const backEl = document.getElementById('landing-fc-back');
    const statusEl = document.getElementById('landing-fc-status');
    const progressFill = document.getElementById('landing-fc-progress-fill');

    if (sourceEl) sourceEl.textContent = LANDING_STATE.sourceLabel;
    if (counterEl) counterEl.textContent = counterStr;
    if (tagEl) tagEl.textContent = card.tag || 'MẶT TRƯỚC';
    if (critEl) critEl.style.display = card.isCritical ? 'inline-flex' : 'none';
    if (numEl) numEl.textContent = numStr;
    if (numBackEl) numBackEl.textContent = numStr;
    if (frontEl) frontEl.textContent = card.front;
    renderImagesInto(imagesEl, card.images || []);
    if (backEl) {
      if (card.questionRef) {
        renderAnswerBreakdown(backEl, card.questionRef, card.back);
      } else {
        backEl.textContent = card.back;
      }
    }

    const existingRating = LANDING_STATE.ratings[idx];
    const ratingMessages = {
      forgot: 'Đã đánh dấu: Quên · Hẹn ôn lại sau 10 phút',
      vague: 'Đã đánh dấu: Nhớ mang máng · Hẹn ôn lại sau 1 ngày',
      known: 'Đã đánh dấu: Thuộc lòng · Hẹn ôn lại sau 4 ngày'
    };
    if (statusEl) {
      statusEl.textContent = existingRating ? ratingMessages[existingRating] : 'Đánh giá mức độ nhớ bên dưới';
    }

    const ratedCount = Object.keys(LANDING_STATE.ratings).length;
    const pct = ratedCount > 0
      ? Math.round((ratedCount / total) * 100)
      : Math.round(((idx + 1) / total) * 100);
    if (progressFill) progressFill.style.width = `${pct}%`;
  }

  function flipLandingCard() {
    const cardEl = document.getElementById('landing-fc-card');
    if (cardEl) cardEl.classList.toggle('flipped');
  }

  function stepLandingCard(delta) {
    const total = LANDING_STATE.cards.length;
    if (total === 0) return;
    LANDING_STATE.index = (LANDING_STATE.index + delta + total) % total;
    renderLandingCard(true);
  }

  function rateLandingCard(level) {
    const idx = LANDING_STATE.index;
    LANDING_STATE.ratings[idx] = level;
    const statusEl = document.getElementById('landing-fc-status');
    const labels = {
      forgot: 'Quên — hẹn ôn sau 10 phút',
      vague: 'Nhớ mang máng — hẹn ôn sau 1 ngày',
      known: 'Thuộc lòng — hẹn ôn sau 4 ngày'
    };
    if (statusEl) statusEl.textContent = labels[level] || '';

    const ratedCount = Object.keys(LANDING_STATE.ratings).length;
    const progressFill = document.getElementById('landing-fc-progress-fill');
    if (progressFill) {
      progressFill.style.width = `${Math.round((ratedCount / Math.max(1, LANDING_STATE.cards.length)) * 100)}%`;
    }

    setTimeout(() => {
      stepLandingCard(1);
    }, 200);
  }

  function setupLandingInteractiveDeck() {
    const cardEl = document.getElementById('landing-fc-card');
    const prevBtn = document.getElementById('landing-fc-prev');
    const nextBtn = document.getElementById('landing-fc-next');
    const rateForgot = document.getElementById('landing-fc-rate-forgot');
    const rateVague = document.getElementById('landing-fc-rate-vague');
    const rateKnown = document.getElementById('landing-fc-rate-known');
    const heroStudyBtn = document.getElementById('btn-hero-study-now');
    const heroUploadBtn = document.getElementById('btn-hero-upload-jump');

    if (cardEl) {
      cardEl.addEventListener('click', () => {
        const swipedAt = parseInt(cardEl.dataset.swipedAt || '0', 10);
        if (Date.now() - swipedAt < 320) return;
        flipLandingCard();
      });
      attachHorizontalSwipe(cardEl, () => stepLandingCard(1), () => stepLandingCard(-1));
    }
    if (prevBtn) prevBtn.addEventListener('click', () => stepLandingCard(-1));
    if (nextBtn) nextBtn.addEventListener('click', () => stepLandingCard(1));
    if (rateForgot) rateForgot.addEventListener('click', () => rateLandingCard('forgot'));
    if (rateVague) rateVague.addEventListener('click', () => rateLandingCard('vague'));
    if (rateKnown) rateKnown.addEventListener('click', () => rateLandingCard('known'));

    if (heroStudyBtn) {
      heroStudyBtn.addEventListener('click', () => {
        if (APP_STATE.questionBank && APP_STATE.questionBank.length > 0) {
          startFlashcardSession();
        } else {
          const lib = document.getElementById('section-library');
          if (lib && typeof lib.scrollIntoView === 'function') {
            lib.scrollIntoView({ behavior: 'smooth' });
          }
        }
      });
    }

    if (heroUploadBtn) {
      heroUploadBtn.addEventListener('click', () => {
        const dropEl = document.getElementById('drop-zone');
        if (dropEl && typeof dropEl.scrollIntoView === 'function') {
          dropEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      });
    }

    ['nav-link-quickflip', 'nav-link-library'].forEach(linkId => {
      const linkEl = document.getElementById(linkId);
      if (!linkEl) return;
      linkEl.addEventListener('click', (e) => {
        if (DOM.viewUpload && !DOM.viewUpload.classList.contains('active')) {
          if (DOM.viewQuiz && DOM.viewQuiz.classList.contains('active') && APP_STATE.currentSession.mode === 'EXAM_C1') {
            if (!confirm('Bạn đang làm bài thi hạng C1. Bạn có chắc muốn thoát và hủy bài thi hiện tại?')) {
              e.preventDefault();
              return;
            }
          }
          showView(DOM.viewUpload);
        }
      });
    });

    renderLandingCard(false);
  }

  // Background visitor ping with local storage tracking
  function pingVisitorCount() {
    try {
      const currentLocal = parseInt(localStorage.getItem('qm_global_visits') || '0', 10) + 1;
      localStorage.setItem('qm_global_visits', currentLocal.toString());
    } catch (e) {}
  }

  // Realtime Active Online User Heartbeat Engine
  function initActiveOnlineTracking() {
    try {
      let sessionId = sessionStorage.getItem('qm_active_session_id');
      if (!sessionId) {
        sessionId = 'sess_' + Date.now() + '_' + Math.random().toString(36).substr(2, 6);
        sessionStorage.setItem('qm_active_session_id', sessionId);
      }

      function sendHeartbeat() {
        try {
          const activeMap = JSON.parse(localStorage.getItem('qm_active_online_users') || '{}');
          activeMap[sessionId] = Date.now();
          const now = Date.now();
          Object.keys(activeMap).forEach(sId => {
            if (now - activeMap[sId] > 40000) delete activeMap[sId];
          });
          localStorage.setItem('qm_active_online_users', JSON.stringify(activeMap));
        } catch (e) {}
      }

      function sendOfflineSignal() {
        try {
          const activeMap = JSON.parse(localStorage.getItem('qm_active_online_users') || '{}');
          delete activeMap[sessionId];
          localStorage.setItem('qm_active_online_users', JSON.stringify(activeMap));
        } catch (e) {}
      }

      sendHeartbeat();
      setInterval(sendHeartbeat, 15000);

      window.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') sendOfflineSignal();
        else sendHeartbeat();
      });

      window.addEventListener('pagehide', sendOfflineSignal);
    } catch (e) {}
  }

  // App Initialization
  let appInitialized = false;
  async function init() {
    if (appInitialized) return;
    appInitialized = true;
    initTheme();
    initDOMElements();
    setupEventListeners();
    await loadStoredData();
    pingVisitorCount();
    initActiveOnlineTracking();

    // Global exposure for inline onclick fallback & debug
    window.QuizApp = {
      removeWrong: removeWrongQuestion,
      openDetail: openDetailAnswersView,
      openCriticalDetail: () => openDetailAnswersView('critical'),
      startAll: () => startQuizSession('NORMAL'),
      startUnlearned: () => startQuizSession('UNLEARNED_ONLY'),
      startExamC1: () => startQuizSession('EXAM_C1'),
      openLicensePicker: openLicensePickerModal,
      setLicenseClass: confirmLicenseClassSelection,
      startStudyOrdered: () => startQuizSession('STUDY_ORDERED'),
      jumpToStudyQuestion: jumpToStudyQuestionByNumber,
      jumpToFlashcard: jumpToFlashcardByNumber,
      startCriticalQuiz: () => startQuizSession('CRITICAL_ALL'),
      startCriticalFlashcard: () => startFlashcardSession('__CRITICAL__'),
      startFlashcard: startFlashcardSession,
      flipFlashcard: flipFlashcard,
      nextFlashcard: nextFlashcard,
      prevFlashcard: prevFlashcard,
      resetFlashcardProgress: resetFlashcardProgress
    };

    if (window.lucide) {
      lucide.createIcons();
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();
