/**
 * mutarjim — المنسّق الآلي (Auto-Formatter).
 *
 * formatArabicCode(source, options):
 *  - إزاحة افتراضية بمقدار مسافتين (options.indent = 2 أو 4 أو أي رقم 1-8).
 *  - الحفاظ على النصوص ("..." و '...') والتعليقات // كما كُتبت حرفياً.
 *  - ضبط المسافات حول = و == و != و <= و >= (وبقية العمليات للمتابعة).
 *  - تقليص الأسطر الفارغة المتتالية إلى سطر فارغ واحد كحد أقصى.
 *  - إزالة الفراغات الزائدة في نهاية الأسطر.
 *  - وضع أمان (Fallback): عند وجود أخطاء معجمية (مثل نص غير مكتمل) يطبّق
 *    تنظيفاً آمناً بسيطاً بدل الانهيار — مناسب لكود غير مكتمل.
 *  - الحفاظ على الكلمات كما كتبها المستخدم افتراضياً؛ مع خيار اختياري
 *    لتوحيدها إلى العربية أو الإنجليزية (options.keywordTarget، معطل افتراضياً).
 *
 * formatDetailed(source, options) يرجع { code, fallback, warning }
 * ليعرف المتصل إن جرى استخدام وضع الأمان.
 */
(function (global, factory) {
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = factory(require('./keywords'), require('./lexer'));
  } else {
    global.MutarjimFormatter = factory(global.MutarjimKeywords, global.MutarjimLexer);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (Keywords, LexerModule) {
  'use strict';

  function normalizeOptions(options) {
    var opts = options || {};
    var indent = opts.indent;
    if (typeof indent !== 'number' || !isFinite(indent) || indent < 1 || indent > 8) {
      indent = 2;
    }
    indent = Math.floor(indent);
    var target = opts.keywordTarget;
    if (target === 'ar' || target === 'arabic') target = 'ar';
    else if (target === 'en' || target === 'english') target = 'en';
    else target = null;
    return { indent: indent, keywordTarget: target };
  }

  function formatDetailed(source, options) {
    if (typeof source !== 'string') source = String(source == null ? '' : source);
    var opts = normalizeOptions(options);
    try {
      return tokenReflow(source, opts);
    } catch (e) {
      // وضع الأمان: أي خطأ (متوقع أو غير متوقع) لا يُسقط المنسّق.
      return safeMode(source, e);
    }
  }

  function formatArabicCode(source, options) {
    return formatDetailed(source, options).code;
  }

  // ------------------------------------------------------------------
  // التنظيف الآمن (بلا تحليل): يُستخدم عند وجود أخطاء في الكود.
  // ------------------------------------------------------------------
  function safeMode(source, err) {
    var text = source.replace(/\r\n?/g, '\n');
    var rawLines = text.split('\n');
    var out = [];
    var blanks = 0;
    for (var i = 0; i < rawLines.length; i++) {
      var line = rawLines[i].replace(/\s+$/, '');
      if (line === '') {
        blanks++;
        if (blanks <= 1) out.push('');
      } else {
        blanks = 0;
        out.push(line);
      }
    }
    while (out.length > 0 && out[out.length - 1] === '') out.pop();
    while (out.length > 0 && out[0] === '') out.shift();
    var code = out.length > 0 ? out.join('\n') + '\n' : '';
    return {
      code: code,
      fallback: true,
      warning: err && err.message ? err.message : 'تنسيق آمن (وضع الأمان)'
    };
  }

  // ------------------------------------------------------------------
  // التنسيق الذكي: إعادة تدفق الرموز المعجمية.
  // ------------------------------------------------------------------
  function tokenReflow(source, opts) {
    var Lexer = LexerModule.Lexer;
    var tokens = new Lexer(source, { keepComments: true }).tokenize();

    var indentUnit = opts.indent;
    var keywordTarget = opts.keywordTarget;

    var lines = [];      // الأسطر الناتجة
    var cur = '';       // محتوى السطر الحالي (بلا إزاحة)
    var indent = 0;      // عمق الكتل الحالي
    var pendingBlank = false;   // سطر فارغ معلّق (بعد أسطر فارغة متتالية)
    var pendingSuppress = false; // سطر تالٍ انتهى ضمنياً (بعد ';' أو '}' أو '{' أو تعليق)
    var prevCls = null;  // صنف آخر رمز مُلحق في السطر الحالي
    var prevTok = null;

    function pad() {
      var n = indent * indentUnit;
      return new Array(n + 1).join(' ');
    }

    function flush() {
      if (cur === '') return;
      if (pendingBlank && lines.length > 0 && lines[lines.length - 1] !== '') {
        lines.push('');
      }
      pendingBlank = false;
      lines.push(pad() + cur);
      cur = '';
      prevCls = null;
      prevTok = null;
    }

    function needsSpace(cls) {
      if (prevCls === null) return false;

      if (cls === 'open') {
        // قوس "(" يسبقه فراغ فقط بعد كلمات التحكم (إذا/طالما).
        return prevCls === 'kw' && prevTok &&
          (prevTok.value === 'if' || prevTok.value === 'while');
      }
      if (cls === 'close' || cls === 'comma') return false;
      if (cls === 'unaryop') {
        // إشارة أحادية: فراغ فقط بعد معامل ثنائي أو إشارة أحادية سابقة أو كلمة.
        return prevCls === 'op' || prevCls === 'unaryop' || prevCls === 'kw';
      }
      if (cls === 'op') {
        if (prevCls === 'open' || prevCls === 'comma') return false;
        return true;
      }
      // كلمة/رقم/نص:
      if (prevCls === 'open') return false;
      if (prevCls === 'comma') return true;
      if (prevCls === 'unaryop') return false;
      return true;
    }

    function appendToken(text, cls, tok) {
      if (cur === '' && pendingBlank) {
        // سطر فارغ معلّق قبل أول رمز في السطر الجديد.
      }
      var space = needsSpace(cls);
      if (space && cur !== '' && !/\s$/.test(cur)) cur += ' ';
      cur += text;
      prevCls = cls;
      prevTok = tok;
    }

    function appendComment(tok) {
      var text = String(tok.raw || '').replace(/\s+$/, '');
      if (cur !== '') {
        if (!/\s$/.test(cur)) cur += ' ';
        cur += text;
        flush();
      } else {
        if (pendingBlank && lines.length > 0 && lines[lines.length - 1] !== '') {
          lines.push('');
        }
        pendingBlank = false;
        lines.push(pad() + text);
      }
    }

    for (var k = 0; k < tokens.length; k++) {
      var tok = tokens[k];

      if (tok.type === 'EOF') break;

      if (tok.type === 'NEWLINE') {
        if (cur !== '') {
          flush();
        } else if (pendingSuppress) {
          // سطر النهاية بعد نهاية ضمنية (; } { أو تعليق) — لا يُعد فراغاً
          pendingSuppress = false;
        } else {
          pendingBlank = true;
        }
        continue;
      }

      if (tok.type === 'COMMENT') {
        appendComment(tok);
        pendingSuppress = true;
        continue;
      }

      if (tok.type === 'OP') {
        if (tok.value === '{') {
          if (cur !== '' && !/\s$/.test(cur) && !/[(\[{]$/.test(cur)) cur += ' ';
          cur += '{';
          flush();
          indent++;
          pendingSuppress = true;
          continue;
        }
        if (tok.value === '}') {
          if (cur !== '') flush();
          indent = Math.max(0, indent - 1);
          cur = '}';
          prevCls = 'close';
          prevTok = tok;
          var nxt = tokens[k + 1];
          var keepOnLine = nxt && nxt.type !== 'EOF' && nxt.type !== 'NEWLINE' &&
            ((nxt.type === 'KEYWORD' && nxt.value === 'else') || nxt.type === 'COMMENT');
          if (!keepOnLine) {
            flush();
            pendingSuppress = true;
          }
          continue;
        }
        if (tok.value === ';') {
          cur += ';';
          flush();
          pendingSuppress = true;
          continue;
        }
        if (tok.value === ',') {
          cur += ',';
          prevCls = 'comma';
          prevTok = tok;
          continue;
        }
        if (tok.value === '(') { appendToken('(', 'open', tok); continue; }
        if (tok.value === ')') { appendToken(')', 'close', tok); continue; }

        // العمليات المتبقية: + - * / = == != < > <= >=
        var unaryStart = (tok.value === '-' || tok.value === '+') &&
          (prevCls === null || prevCls === 'open' || prevCls === 'comma' ||
           prevCls === 'op' || prevCls === 'unaryop' || prevCls === 'kw');
        appendToken(tok.value, unaryStart ? 'unaryop' : 'op', tok);
        continue;
      }

      if (tok.type === 'KEYWORD') {
        var kwText = keywordTarget ? Keywords.translateKeyword(tok.raw, keywordTarget) : tok.raw;
        appendToken(kwText, 'kw', tok);
        continue;
      }
      if (tok.type === 'NUMBER') { appendToken(tok.raw, 'num', tok); continue; }
      if (tok.type === 'STRING') { appendToken(tok.raw, 'str', tok); continue; }
      if (tok.type === 'IDENT') { appendToken(tok.raw, 'word', tok); continue; }
    }

    flush();
    // إزالة الأسطر الفارغة في النهاية.
    while (lines.length > 0 && lines[lines.length - 1] === '') lines.pop();
    var code = lines.length > 0 ? lines.join('\n') + '\n' : '';
    return { code: code, fallback: false, warning: null };
  }

  return {
    formatArabicCode: formatArabicCode,
    formatDetailed: formatDetailed
  };
});
