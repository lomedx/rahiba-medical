/**
 * mutarjim — القاموس الموحّد للكلمات المفتاحية (عربي ↔ إنجليزي).
 *
 * هذا الملف هو المصدر الوحيد للحقيقة (Single Source of Truth) للقاموس،
 * ويُستخدم في: المترجم (lexer)، المنسّق (formatter)، والواجهة (web).
 *
 * يعمل الملف في Node.js عبر require() وفي المتصفح عبر <script>
 * (نمط UMD) دون أي تبعيات خارجية.
 *
 * توحيد الهمزات: تُقبل الكلمات العربية بالهمزة وبغيرها (إذا/اذا، وإلا/والا،
 * إرجاع/ارجاع) — ويبقى التعرف حرفياً على هذه الصيغ فقط، فلا يُكسر أي اسم
 * متغير أو دالة عربي أو إنجليزي كتبه المستخدم.
 */
(function (global, factory) {
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = factory();
  } else {
    global.MutarjimKeywords = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  // canonical: الاسم الداخلي الموحّد (إنجليزي) المستخدم داخل المترجم.
  // english   : الصورة الإنجليزية الأساسية.
  // arabic    : الصورة العربية الأساسية.
  // aliases   : الصيغ العربية المقبولة (بما فيها اختلافات الهمزة).
  var ENTRIES = [
    { canonical: 'print',    english: 'print',    arabic: 'اطبع',   aliases: ['اطبع'] },
    { canonical: 'let',      english: 'let',      arabic: 'متغير',  aliases: ['متغير'] },
    { canonical: 'const',    english: 'const',    arabic: 'ثابت',   aliases: ['ثابت'] },
    { canonical: 'if',       english: 'if',       arabic: 'إذا',    aliases: ['إذا', 'اذا'] },
    { canonical: 'else',     english: 'else',     arabic: 'وإلا',   aliases: ['وإلا', 'والا'] },
    { canonical: 'while',    english: 'while',    arabic: 'طالما',  aliases: ['طالما'] },
    { canonical: 'function', english: 'function', arabic: 'دالة',   aliases: ['دالة'] },
    { canonical: 'return',   english: 'return',   arabic: 'إرجاع',  aliases: ['إرجاع', 'ارجاع'] },
    { canonical: 'true',     english: 'true',     arabic: 'صحيح',   aliases: ['صحيح'] },
    { canonical: 'false',    english: 'false',    arabic: 'خطأ',   aliases: ['خطأ'] }
  ];

  // الصيغ الإنجليزية المرادفة المقبولة إضافياً (var مرادف let).
  var ENGLISH_SYNONYMS = { 'let': 'var', 'var': 'let' };

  // جدول البحث: كل صيغة مقبولة → المدخل الكامل.
  var BY_ALIAS = {};
  function register(word, entry) {
    if (!Object.prototype.hasOwnProperty.call(BY_ALIAS, word)) {
      BY_ALIAS[word] = entry;
    }
  }
  for (var i = 0; i < ENTRIES.length; i++) {
    var entry = ENTRIES[i];
    register(entry.english, entry);
    for (var j = 0; j < entry.aliases.length; j++) {
      register(entry.aliases[j], entry);
    }
  }
  // المرادف الإنجليزي var يسجّل على مدخل let مباشرة:
  register('var', BY_ALIAS['let']);

  /** المدخل الكامل لكلمة ما، أو null إن لم تكن كلمة مفتاحية. */
  function entryOf(word) {
    return Object.prototype.hasOwnProperty.call(BY_ALIAS, word) ? BY_ALIAS[word] : null;
  }

  /** هل الكلمة مفتاحية (بأي لغة أو صيغة همزة)؟ */
  function isKeyword(word) {
    return entryOf(word) !== null;
  }

  /** الاسم الداخلي الموحّد، أو null. */
  function canonicalOf(word) {
    var e = entryOf(word);
    return e ? e.canonical : null;
  }

  /** الصورة العربية الأساسية لكلمة قبلت بأي صيغة. */
  function arabicOf(word) {
    var e = entryOf(word);
    return e ? e.arabic : null;
  }

  /** الصورة الإنجليزية الأساسية لكلمة قبلت بأي صيغة. */
  function englishOf(word) {
    var e = entryOf(word);
    return e ? e.english : null;
  }

  /**
   * ترجمة كلمة مفتاحية إلى لغة الهدف.
   * target: 'ar' | 'arabic' | 'en' | 'english' | null (null = كما كتبها المستخدم).
   */
  function translateKeyword(word, target) {
    var e = entryOf(word);
    if (!e) return word;
    if (target === 'ar' || target === 'arabic') return e.arabic;
    if (target === 'en' || target === 'english') return e.english;
    return word;
  }

  // نسخة للعرض في الواجهة والتوثيق.
  var DICTIONARY = [];
  for (var k = 0; k < ENTRIES.length; k++) {
    DICTIONARY.push({
      canonical: ENTRIES[k].canonical,
      english: ENTRIES[k].english,
      arabic: ENTRIES[k].arabic,
      aliases: ENTRIES[k].aliases.slice(0)
    });
  }

  return {
    ENTRIES: ENTRIES,
    DICTIONARY: DICTIONARY,
    entryOf: entryOf,
    isKeyword: isKeyword,
    canonicalOf: canonicalOf,
    arabicOf: arabicOf,
    englishOf: englishOf,
    translateKeyword: translateKeyword
  };
});
