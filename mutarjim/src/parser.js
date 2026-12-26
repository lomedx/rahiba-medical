/**
 * mutarjim — المحلّل النحوي (Recursive Descent Parser) و AST.
 *
 * القواعد المدعومة:
 *   program    := statement*
 *   statement  := print | let/const | assignment | if | while
 *               | function | return | expressionStatement
 *   block      := '{' statement* '}'
 *   expr       := comparison
 *   comparison := additive ((== | != | < | > | <= | >=) additive)*
 *   additive   := multiplicative ((+ | -) multiplicative)*
 *   multiplicative := unary ((* | /) unary)*
 *   unary      := '-' unary | primary
 *   primary    := NUMBER | STRING | true | false | IDENT | call | '(' expr ')'
 *
 * الفواصل بين الجمل: سطر جديد أو ';' (اختياري بعد '}' أو في نهاية البرنامج).
 * تُقبل الكتل المتداخلة، وسلاسل وإلا إذا (else-if)، والدوال المتشعبة.
 *
 * الأخطاء: ParseError برسالة عربية تتضمن رقم السطر والعمود.
 */
(function (global, factory) {
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = factory();
  } else {
    global.MutarjimParser = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  class ParseError extends Error {
    constructor(detail, line, col) {
      super('خطأ نحوي في السطر ' + line + '، العمود ' + col + ': ' + detail);
      this.name = 'ParseError';
      this.line = line;
      this.col = col;
    }
  }

  var COMPARISON_OPS = { '==': 1, '!=': 1, '<': 1, '>': 1, '<=': 1, '>=': 1 };

  function Parser(tokens) {
    this.tokens = tokens || [];
    this.pos = 0;
    this.funcDepth = 0; // للتأكد من أن إرجاع داخل دالة فقط
  }

  // ---------- أدوات الوصول إلى الرموز ----------

  Parser.prototype.peek = function (offset) {
    var idx = Math.min(this.pos + (offset || 0), this.tokens.length - 1);
    return this.tokens[idx] || { type: 'EOF', line: 0, col: 0 };
  };

  Parser.prototype.next = function () {
    var t = this.tokens[this.pos];
    if (t && t.type !== 'EOF') this.pos++;
    return t || { type: 'EOF', line: 0, col: 0 };
  };

  Parser.prototype.checkType = function (type) {
    return this.peek().type === type;
  };

  Parser.prototype.checkKeyword = function (canonical) {
    var t = this.peek();
    return t.type === 'KEYWORD' && t.value === canonical;
  };

  Parser.prototype.checkOp = function (op) {
    var t = this.peek();
    return t.type === 'OP' && t.value === op;
  };

  Parser.prototype.skipNewlines = function () {
    while (this.peek().type === 'NEWLINE') this.next();
  };

  Parser.prototype.expectOp = function (op, detail) {
    var t = this.peek();
    if (t.type === 'OP' && t.value === op) return this.next();
    throw new ParseError(detail || ('الحرف "' + op + '" مطلوب هنا'), t.line, t.col);
  };

  Parser.prototype.isTerminator = function (t) {
    return t.type === 'EOF' || t.type === 'NEWLINE' ||
      (t.type === 'OP' && (t.value === ';' || t.value === '}'));
  };

  // ---------- البرنامج والجمل ----------

  Parser.prototype.parse = function () {
    var body = [];
    this.skipNewlines();
    while (!this.checkType('EOF')) {
      if (this.checkOp('}')) {
        var t = this.peek();
        throw new ParseError('قوس إغلاق "}" دون قوس فتح يقابله', t.line, t.col);
      }
      body.push(this.parseStatement());
      this.endStatement();
      this.skipNewlines();
    }
    return { type: 'Program', body: body };
  };

  /** انتهاء الجملة: سطر جديد أو ';' — ويسمح بتكرارهما. */
  Parser.prototype.endStatement = function () {
    var t = this.peek();
    if (t.type === 'NEWLINE' || (t.type === 'OP' && t.value === ';')) {
      // استهلاك كل الفواصل المتتالية (أسطر جديدة و/أو فاصلة منقوطة)
      while (this.peek().type === 'NEWLINE' || this.checkOp(';')) {
        this.next();
      }
      return;
    }
    if (this.isTerminator(t)) return; // '}' أو نهاية الملف: المتصل يعالجها
    throw new ParseError('رمز غير متوقع بعد الجملة — افصل بين الجمل بسطر جديد أو ";"',
      t.line, t.col);
  };

  Parser.prototype.parseStatement = function () {
    var t = this.peek();

    if (t.type === 'KEYWORD') {
      switch (t.value) {
        case 'print':    return this.parsePrint();
        case 'let':
        case 'const':    return this.parseVarDecl();
        case 'if':       return this.parseIf();
        case 'while':    return this.parseWhile();
        case 'function': return this.parseFuncDecl();
        case 'return':   return this.parseReturn();
        // true/false تمر كتعبير (عبارة تعبيرية).
      }
    }

    if (t.type === 'IDENT' && this.peek(1).type === 'OP' && this.peek(1).value === '=') {
      return this.parseAssignment();
    }

    return this.parseExpressionStatement();
  };

  Parser.prototype.parsePrint = function () {
    var t = this.peek();
    this.next();
    this.expectOp('(', 'الأمر اطبع يحتاج قوسين: اطبع(التعبير)');
    this.skipNewlines();
    var args = [];
    if (!this.checkOp(')')) {
      for (;;) {
        args.push(this.parseExpression());
        this.skipNewlines();
        if (this.checkOp(',')) {
          this.next();
          this.skipNewlines();
          continue;
        }
        break;
      }
    }
    this.expectOp(')', 'قوس الإغلاق ")" مفقود بعد قيم اطبع');
    return { type: 'PrintCall', args: args, line: t.line, col: t.col };
  };

  Parser.prototype.parseVarDecl = function () {
    var t = this.peek(); // KEYWORD let/const
    var kind = t.value === 'const' ? 'const' : 'let';
    var written = t.raw;
    this.next();
    var nameTok = this.peek();
    if (nameTok.type !== 'IDENT') {
      throw new ParseError('اسم متغير متوقع بعد "' + written + '"',
        nameTok.line, nameTok.col);
    }
    this.next();
    this.expectOp('=', 'الحرف "=" متوقع لإعطاء القيمة الأولى للمتغير ' + nameTok.value);
    var value = this.parseExpression();
    return { type: 'VarDecl', kind: kind, name: nameTok.value, value: value,
             line: t.line, col: t.col };
  };

  Parser.prototype.parseAssignment = function () {
    var t = this.peek();
    var name = t.value;
    this.next(); // الاسم
    this.next(); // '='
    var value = this.parseExpression();
    return { type: 'Assignment', name: name, value: value, line: t.line, col: t.col };
  };

  Parser.prototype.parseIf = function () {
    var t = this.peek();
    this.next();
    this.expectOp('(', 'الشرط يجب أن يكون بين قوسين: إذا (الشرط) { ... }');
    var test = this.parseExpression();
    this.skipNewlines();
    this.expectOp(')', 'قوس إغلاق الشرط ")" مفقود');
    this.skipNewlines();
    var consequent = this.parseBlock('كل "إذا" يحتاج كتلة { ... } بعد الشرط');
    var alternate = null;
    if (this.checkKeyword('else')) {
      this.next();
      this.skipNewlines();
      if (this.checkKeyword('if')) {
        alternate = this.parseIf(); // سلسلة وإلا إذا
      } else {
        alternate = this.parseBlock('فرع "وإلا" يحتاج كتلة { ... }');
      }
    }
    return { type: 'IfStatement', test: test, consequent: consequent,
             alternate: alternate, line: t.line, col: t.col };
  };

  Parser.prototype.parseWhile = function () {
    var t = this.peek();
    this.next();
    this.expectOp('(', 'شرط "طالما" يجب أن يكون بين قوسين: طالما (الشرط) { ... }');
    var test = this.parseExpression();
    this.skipNewlines();
    this.expectOp(')', 'قوس إغلاق شرط "طالما" مفقود');
    this.skipNewlines();
    var body = this.parseBlock('كل "طالما" يحتاج كتلة { ... } بعد الشرط');
    return { type: 'WhileStatement', test: test, body: body, line: t.line, col: t.col };
  };

  Parser.prototype.parseFuncDecl = function () {
    var t = this.peek();
    this.next();
    var nameTok = this.peek();
    if (nameTok.type !== 'IDENT') {
      throw new ParseError('اسم دالة متوقع بعد "' + nameTok.raw + '"',
        nameTok.line, nameTok.col);
    }
    this.next();
    this.expectOp('(', 'قوس "(" متوقع بعد اسم الدالة ' + nameTok.value);
    this.skipNewlines();
    var params = [];
    if (!this.checkOp(')')) {
      for (;;) {
        var p = this.peek();
        if (p.type !== 'IDENT') {
          throw new ParseError('اسم معامل (باراميتر) متوقع', p.line, p.col);
        }
        params.push(p.value);
        this.next();
        this.skipNewlines();
        if (this.checkOp(',')) { this.next(); this.skipNewlines(); continue; }
        break;
      }
    }
    this.expectOp(')', 'قوس الإغلاق ")" مفقود بعد المعاملات');
    this.skipNewlines();
    this.funcDepth++;
    var body = this.parseBlock('الدالة تحتاج كتلة { ... } بعد المعاملات');
    this.funcDepth--;
    return { type: 'FunctionDecl', name: nameTok.value, params: params,
             body: body, line: t.line, col: t.col };
  };

  Parser.prototype.parseReturn = function () {
    var t = this.peek();
    this.next();
    if (this.funcDepth === 0) {
      throw new ParseError('كلمة "إرجاع" لا تُستخدم إلا داخل دالة',
        t.line, t.col);
    }
    // كالجافاسكربت: قيمة الإرجاع في نفس السطر فقط.
    var value = null;
    if (!this.isTerminator(this.peek())) {
      value = this.parseExpression();
    }
    return { type: 'Return', value: value, line: t.line, col: t.col };
  };

  Parser.prototype.parseBlock = function (missingBraceMsg) {
    if (!this.checkOp('{')) {
      var t = this.peek();
      throw new ParseError(missingBraceMsg || 'قوس "{" متوقع هنا', t.line, t.col);
    }
    this.next();
    var body = [];
    this.skipNewlines();
    for (;;) {
      this.skipNewlines();
      if (this.checkType('EOF')) {
        var e = this.peek();
        throw new ParseError('الكتلة تنقصها قوس إغلاق "}"', e.line, e.col);
      }
      if (this.checkOp('}')) { this.next(); break; }
      body.push(this.parseStatement());
      this.endStatement();
    }
    return { type: 'Block', body: body };
  };

  Parser.prototype.parseExpressionStatement = function () {
    var t = this.peek();
    var expression = this.parseExpression();
    return { type: 'ExpressionStatement', expression: expression, line: t.line, col: t.col };
  };

  // ---------- التعابير ----------

  Parser.prototype.parseExpression = function () {
    return this.parseComparison();
  };

  Parser.prototype.parseComparison = function () {
    var left = this.parseAdditive();
    for (;;) {
      var t = this.peek();
      if (t.type === 'OP' && COMPARISON_OPS[t.value]) {
        this.next();
        var right = this.parseAdditive();
        left = { type: 'BinaryExpression', operator: t.value, left: left, right: right };
      } else {
        return left;
      }
    }
  };

  Parser.prototype.parseAdditive = function () {
    var left = this.parseMultiplicative();
    for (;;) {
      var t = this.peek();
      if (t.type === 'OP' && (t.value === '+' || t.value === '-')) {
        this.next();
        var right = this.parseMultiplicative();
        left = { type: 'BinaryExpression', operator: t.value, left: left, right: right };
      } else {
        return left;
      }
    }
  };

  Parser.prototype.parseMultiplicative = function () {
    var left = this.parseUnary();
    for (;;) {
      var t = this.peek();
      if (t.type === 'OP' && (t.value === '*' || t.value === '/')) {
        this.next();
        var right = this.parseUnary();
        left = { type: 'BinaryExpression', operator: t.value, left: left, right: right };
      } else {
        return left;
      }
    }
  };

  Parser.prototype.parseUnary = function () {
    if (this.checkOp('-')) {
      var t = this.peek();
      this.next();
      var operand = this.parseUnary();
      return { type: 'UnaryExpression', operator: '-', operand: operand,
               line: t.line, col: t.col };
    }
    return this.parsePrimary();
  };

  Parser.prototype.parsePrimary = function () {
    this.skipNewlines();
    var t = this.peek();

    if (t.type === 'NUMBER') {
      this.next();
      return { type: 'NumberLiteral', value: t.value };
    }

    if (t.type === 'STRING') {
      this.next();
      return { type: 'StringLiteral', raw: t.raw, value: t.value };
    }

    if (t.type === 'KEYWORD' && (t.value === 'true' || t.value === 'false')) {
      this.next();
      return { type: 'BooleanLiteral', value: t.value === 'true' };
    }

    if (t.type === 'OP' && t.value === '(') {
      this.next();
      var inner = this.parseExpression();
      this.skipNewlines();
      this.expectOp(')', 'قوس الإغلاق ")" مفقود بعد التعبير');
      return inner;
    }

    if (t.type === 'IDENT') {
      this.next();
      if (this.checkOp('(')) {
        return this.parseCallArgs(t.value, t.line, t.col);
      }
      return { type: 'Identifier', name: t.value };
    }

    if (t.type === 'EOF') {
      throw new ParseError('التعبير غير مكتمل — انتهى الكود بشكل غير متوقع', t.line, t.col);
    }

    throw new ParseError('رمز غير متوقع داخل التعبير: ' + (t.raw || t.type),
      t.line, t.col);
  };

  Parser.prototype.parseCallArgs = function (calleeName, line, col) {
    this.next(); // '('
    this.skipNewlines();
    var args = [];
    if (!this.checkOp(')')) {
      for (;;) {
        args.push(this.parseExpression());
        this.skipNewlines();
        if (this.checkOp(',')) {
          this.next();
          this.skipNewlines();
          continue;
        }
        break;
      }
    }
    this.expectOp(')', 'قوس الإغلاق ")" مفقود بعد وسائط الاستدعاء');
    return { type: 'CallExpression', callee: calleeName, args: args, line: line, col: col };
  };

  return { Parser: Parser, ParseError: ParseError };
});
