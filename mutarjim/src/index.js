/**
 * mutarjim — الواجهة العامة للمترجم.
 *
 * compile(source) → { ast, code }
 *   - يترجم كوداً عربياً/إنجليزياً/مختلطاً إلى JavaScript نظيف.
 *   - الأخطاء تُرمى كـ CompileError برسائل عربية واضحة تتضمن رقم السطر
 *     والعمود (line / col) ومرحلة الخطأ (phase: 'lexer' | 'parser' | 'input').
 *
 * التصدير يعمل في Node.js (require) وفي المتصفح (<script>).
 */
(function (global, factory) {
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = factory(
      require('./lexer'),
      require('./parser'),
      require('./codegen'),
      require('./keywords'),
      require('./formatter')
    );
  } else {
    global.Mutarjim = factory(
      global.MutarjimLexer,
      global.MutarjimParser,
      global.MutarjimCodegen,
      global.MutarjimKeywords,
      global.MutarjimFormatter
    );
  }
})(typeof globalThis !== 'undefined' ? globalThis : this,
  function (LexerModule, ParserModule, Codegen, Keywords, Formatter) {
  'use strict';

  class CompileError extends Error {
    constructor(original, phase) {
      super(original && original.message ? original.message : 'خطأ غير معروف أثناء الترجمة');
      this.name = 'CompileError';
      this.line = original && typeof original.line === 'number' ? original.line : 0;
      this.col = original && typeof original.col === 'number' ? original.col : 0;
      this.phase = phase || 'unknown';
      this.original = original || null;
    }
  }

  /**
   * ترجمة المصدر إلى JavaScript.
   * @param {string} source الكود المصدري (عربي/إنجليزي/مختلط).
   * @returns {{ ast: object, code: string }}
   */
  function compile(source) {
    if (typeof source !== 'string') {
      throw new CompileError({
        message: 'الكود المصدري يجب أن يكون نصاً (string)',
        line: 0, col: 0
      }, 'input');
    }

    var tokens;
    try {
      tokens = new LexerModule.Lexer(source).tokenize();
    } catch (e) {
      throw new CompileError(e, 'lexer');
    }

    var ast;
    try {
      ast = new ParserModule.Parser(tokens).parse();
    } catch (e) {
      throw new CompileError(e, 'parser');
    }

    var code;
    try {
      code = Codegen.generate(ast);
    } catch (e) {
      throw new CompileError(e, 'codegen');
    }

    return { ast: ast, code: code };
  }

  return {
    compile: compile,
    CompileError: CompileError,
    version: '0.1.0',
    // إعادة تصدير الوحدات للراحة (الواجهة والاختبارات).
    Lexer: LexerModule.Lexer,
    Parser: ParserModule.Parser,
    Codegen: Codegen,
    Keywords: Keywords,
    Formatter: Formatter
  };
});
