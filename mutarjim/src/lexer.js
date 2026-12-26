/**
 * mutarjim — المحلّل المعجمي (Lexer / Tokenizer).
 *
 * يدعم:
 *  - الأرقام الصحيحة والعشرية (بالرقمين العربية-الهندية ٠١٢٣ والغربية 0123،
 *    مع الفاصلة العشرية '.' أو '٫').
 *  - النصوص "..." و '...' مع تسلسلات الهروب \\n \\t \\r \\" \\'
 *  - العمليات + - * / والأقواس ( )
 *  - المقارنات == != < > <= >=
 *  - التعليقات // ... حتى نهاية السطر
 *  - المعرّفات العربية والإنجليزية، مع تتبع السطر والعمود لكل رمز.
 *
 * كل رمز (Token) يخرج بالشكل:
 *   { type: 'NUMBER'|'STRING'|'IDENT'|'KEYWORD'|'OP'|'COMMENT'|'NEWLINE'|'EOF',
 *     value, raw, line, col }
 *
 * الأخطاء: LexerError برسالة عربية تتضمن رقم السطر والعمود.
 */
(function (global, factory) {
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = factory(require('./keywords'));
  } else {
    global.MutarjimLexer = factory(global.MutarjimKeywords);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (Keywords) {
  'use strict';

  class LexerError extends Error {
    constructor(detail, line, col) {
      super('خطأ إملائي في السطر ' + line + '، العمود ' + col + ': ' + detail);
      this.name = 'LexerError';
      this.line = line;
      this.col = col;
    }
  }

  /** قيمة الرقم (٠-٩ الغربية، ٠-٩ العربية-الهندية، ۰-۹ الممتدة) أو -1. */
  function digitValue(c) {
    if (c === null || c === undefined) return -1;
    var code = c.charCodeAt(0);
    if (code >= 0x30 && code <= 0x39) return code - 0x30;   // 0-9
    if (code >= 0x0660 && code <= 0x0669) return code - 0x0660; // ٠-٩
    if (code >= 0x06F0 && code <= 0x06F9) return code - 0x06F0; // ۰-۹
    return -1;
  }

  /** حرف عربي (حروف المعجم، دون الأرقام العربية-الهندية وفواصلها). */
  function isArabicLetter(c) {
    if (c === null || c === undefined) return false;
    var code = c.charCodeAt(0);
    if (code < 0x0621 || code > 0x06FF) return false;
    if (code >= 0x0660 && code <= 0x066F) return false; // أرقام ورموز رقمية
    if (code >= 0x06F0 && code <= 0x06F9) return false; // أرقام ممتدة
    return true;
  }

  function isAsciiLetter(c) {
    return (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z');
  }

  function isIdentStart(c) {
    return isAsciiLetter(c) || isArabicLetter(c) || c === '_' || c === '$';
  }

  function isIdentPart(c) {
    return isIdentStart(c) || digitValue(c) >= 0;
  }

  // --------------------------------------------------------------------

  function Lexer(source, options) {
    this.src = String(source);
    this.i = 0;
    this.line = 1;
    this.col = 1;
    this.keepComments = !!(options && options.keepComments);
    this.tokens = [];
    this.tokLine = 1;
    this.tokCol = 1;
  }

  Lexer.prototype.peekCh = function (offset) {
    var j = this.i + (offset || 0);
    return j < this.src.length ? this.src[j] : null;
  };

  Lexer.prototype.advance = function () {
    var c = this.src[this.i++];
    if (c === '\n') { this.line++; this.col = 1; }
    else { this.col++; }
    return c;
  };

  Lexer.prototype.start = function () {
    this.tokLine = this.line;
    this.tokCol = this.col;
  };

  Lexer.prototype.push = function (type, value, raw) {
    this.tokens.push({
      type: type,
      value: value,
      raw: raw === undefined ? value : raw,
      line: this.tokLine,
      col: this.tokCol
    });
  };

  Lexer.prototype.tokenize = function () {
    while (this.i < this.src.length) {
      this.readToken();
    }
    this.tokens.push({ type: 'EOF', value: null, raw: null, line: this.line, col: this.col });
    return this.tokens;
  };

  Lexer.prototype.readToken = function () {
    this.start();
    var c = this.peekCh();

    if (c === '\n') { this.advance(); this.push('NEWLINE', '\n'); return; }
    if (c === '\r') {
      this.advance();
      if (this.peekCh() === '\n') { this.advance(); }
      else { this.line++; this.col = 1; }
      this.push('NEWLINE', '\n');
      return;
    }
    if (c === ' ' || c === '\t') { this.advance(); return; }

    if (c === '/' && this.peekCh(1) === '/') { this.readComment(); return; }

    if (digitValue(c) >= 0 ||
        (c === '.' && digitValue(this.peekCh(1)) >= 0) ||
        (c === '\u066B' && digitValue(this.peekCh(1)) >= 0)) {
      this.readNumber();
      return;
    }

    if (c === '"' || c === "'") { this.readString(); return; }

    if (isIdentStart(c)) { this.readWord(); return; }

    this.readOperator();
  };

  Lexer.prototype.readComment = function () {
    var startIdx = this.i;
    while (this.i < this.src.length) {
      var ch = this.src[this.i];
      if (ch === '\n' || ch === '\r') break;
      this.i++;
      this.col++;
    }
    var raw = this.src.slice(startIdx, this.i);
    if (this.keepComments) {
      this.push('COMMENT', raw.replace(/\s+$/, ''), raw);
    }
  };

  Lexer.prototype.readNumber = function () {
    var startIdx = this.i;
    var normalized = '';
    while (digitValue(this.peekCh()) >= 0) {
      normalized += String.fromCharCode(48 + digitValue(this.peekCh()));
      this.advance();
    }
    var decSep = this.peekCh() === '.' || this.peekCh() === '\u066B';
    if (decSep && digitValue(this.peekCh(1)) >= 0) {
      normalized += '.';
      this.advance(); // استهلاك الفاصلة العشرية
      while (digitValue(this.peekCh()) >= 0) {
        normalized += String.fromCharCode(48 + digitValue(this.peekCh()));
        this.advance();
      }
    }
    var raw = this.src.slice(startIdx, this.i);
    this.push('NUMBER', parseFloat(normalized), raw);
  };

  Lexer.prototype.readString = function () {
    var startIdx = this.i;
    var quote = this.advance();
    var value = '';
    for (;;) {
      var ch = this.peekCh();
      if (ch === null || ch === '\n' || ch === '\r') {
        throw new LexerError('نص غير مكتمل — علامة الإغلاق ' + quote + ' مفقودة',
          this.tokLine, this.tokCol);
      }
      if (ch === quote) { this.advance(); break; }
      if (ch === '\\') {
        this.advance();
        var esc = this.peekCh();
        if (esc === null || esc === '\n' || esc === '\r') {
          throw new LexerError('تسلسل هروب غير مكتمل داخل النص',
            this.tokLine, this.tokCol);
        }
        this.advance();
        if (esc === 'n') value += '\n';
        else if (esc === 't') value += '\t';
        else if (esc === 'r') value += '\r';
        else value += esc; // \" \' \\ وغيرها: الحرف نفسه
      } else {
        value += ch;
        this.advance();
      }
    }
    var raw = this.src.slice(startIdx, this.i);
    this.push('STRING', value, raw);
  };

  Lexer.prototype.readWord = function () {
    var startIdx = this.i;
    while (this.i < this.src.length && isIdentPart(this.src[this.i])) {
      this.advance();
    }
    var word = this.src.slice(startIdx, this.i);
    if (Keywords.isKeyword(word)) {
      this.push('KEYWORD', Keywords.canonicalOf(word), word);
    } else {
      this.push('IDENT', word, word);
    }
  };

  var TWO_CHAR_OPS = { '==': 1, '!=': 1, '<=': 1, '>=': 1 };
  var SINGLE_OPS = '+-*/(){}=<>;,';

  Lexer.prototype.readOperator = function () {
    var c = this.peekCh();
    var two = c + (this.peekCh(1) || '');
    if (TWO_CHAR_OPS[two]) {
      this.advance(); this.advance();
      this.push('OP', two, two);
      return;
    }
    if (SINGLE_OPS.indexOf(c) !== -1) {
      this.advance();
      this.push('OP', c, c);
      return;
    }
    if (c === '.') {
      throw new LexerError('علامة عشرية يجب أن يتبعها رقم', this.tokLine, this.tokCol);
    }
    if (c === '!') {
      throw new LexerError('الحرف "!" غير مدعوم في هذا الإصدار (لا توجد عمليات نفي منطقي)',
        this.tokLine, this.tokCol);
    }
    throw new LexerError('حرف غير معروف: ' + c, this.tokLine, this.tokCol);
  };

  return { Lexer: Lexer, LexerError: LexerError };
});
