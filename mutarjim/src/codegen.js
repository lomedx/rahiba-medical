/**
 * mutarjim — مولّد الكود (Codegen).
 *
 * يولّد JavaScript نظيفاً ومقروءاً من شجرة AST:
 *  - اطبع(...)        → console.log(...)
 *  - متغير/let        → let
 *  - ثابت/const      → const
 *  - إذا / وإلا / وإلا إذا → if / else / else if
 *  - طالما           → while
 *  - دالة            → function
 *  - إرجاع           → return
 *  - الأسماء العربية للمتغيرات والدوال تبقى كما هي (معرّفات JavaScript صحيحة).
 *
 * الأقواس في التعابير تُضاف فقط عند الحاجة (حسب أسبقية العمليات).
 */
(function (global, factory) {
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = factory();
  } else {
    global.MutarjimCodegen = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  // أسبقية العمليات (الأصغر أضعف).
  var PRECEDENCE = {
    '==': 1, '!=': 1, '<': 1, '>': 1, '<=': 1, '>=': 1,
    '+': 2, '-': 2,
    '*': 3, '/': 3
  };
  var UNARY_PREC = 4;
  var PRIMARY_PREC = 5;

  function pad(level, unit) {
    var n = level * (unit || 2);
    return new Array(n + 1).join(' ');
  }

  function generate(program) {
    if (!program || program.type !== 'Program') {
      throw new Error('مولّد الكود يتوقع برنامجاً (Program AST)');
    }
    var lines = [];
    genStatementsInto(program.body, 0, lines);
    if (lines.length === 0) return '';
    return lines.join('\n') + '\n';
  }

  function genStatementsInto(body, indent, lines) {
    for (var i = 0; i < body.length; i++) {
      genStatementInto(body[i], indent, lines);
    }
  }

  function genStatementInto(node, indent, lines) {
    var p = pad(indent);

    switch (node.type) {
      case 'VarDecl':
        lines.push(p + node.kind + ' ' + node.name + ' = ' + genExpr(node.value, 0) + ';');
        break;

      case 'Assignment':
        lines.push(p + node.name + ' = ' + genExpr(node.value, 0) + ';');
        break;

      case 'PrintCall': {
        var parts = [];
        for (var i = 0; i < node.args.length; i++) {
          parts.push(genExpr(node.args[i], 0));
        }
        lines.push(p + 'console.log(' + parts.join(', ') + ');');
        break;
      }

      case 'IfStatement': {
        lines.push(p + 'if (' + genExpr(node.test, 0) + ') {');
        genStatementsInto(node.consequent.body, indent + 1, lines);
        var alt = node.alternate;
        while (alt) {
          if (alt.type === 'IfStatement') {
            lines.push(p + '} else if (' + genExpr(alt.test, 0) + ') {');
            genStatementsInto(alt.consequent.body, indent + 1, lines);
            alt = alt.alternate;
          } else {
            lines.push(p + '} else {');
            genStatementsInto(alt.body, indent + 1, lines);
            alt = null;
          }
        }
        lines.push(p + '}');
        break;
      }

      case 'WhileStatement':
        lines.push(p + 'while (' + genExpr(node.test, 0) + ') {');
        genStatementsInto(node.body.body, indent + 1, lines);
        lines.push(p + '}');
        break;

      case 'FunctionDecl':
        lines.push(p + 'function ' + node.name + '(' + node.params.join(', ') + ') {');
        genStatementsInto(node.body.body, indent + 1, lines);
        lines.push(p + '}');
        break;

      case 'Return':
        lines.push(p + (node.value ? 'return ' + genExpr(node.value, 0) + ';' : 'return;'));
        break;

      case 'ExpressionStatement':
        lines.push(p + genExpr(node.expression, 0) + ';');
        break;

      case 'Block':
        // كتلة مجردة كجملة مستقلة (نادرة) — تُصدّر ككتلة JavaScript.
        lines.push(p + '{');
        genStatementsInto(node.body, indent + 1, lines);
        lines.push(p + '}');
        break;

      default:
        throw new Error('نوع جملة غير مدعوم في مولّد الكود: ' + node.type);
    }
  }

  function genExpr(node, minPrec) {
    switch (node.type) {
      case 'NumberLiteral':
        return String(node.value);

      case 'StringLiteral':
        return node.raw; // النص كما كتبه المستخدم (بعلاماته وأقواسه)

      case 'BooleanLiteral':
        return node.value ? 'true' : 'false';

      case 'Identifier':
        return node.name;

      case 'UnaryExpression': {
        var inner = genExpr(node.operand, UNARY_PREC);
        var text = '-' + inner;
        return (UNARY_PREC < minPrec) ? '(' + text + ')' : text;
      }

      case 'BinaryExpression': {
        var prec = PRECEDENCE[node.operator];
        var left = genExpr(node.left, prec);
        var right = genExpr(node.right, prec + 1);
        var text = left + ' ' + node.operator + ' ' + right;
        return (prec < minPrec) ? '(' + text + ')' : text;
      }

      case 'CallExpression': {
        var args = [];
        for (var i = 0; i < node.args.length; i++) {
          args.push(genExpr(node.args[i], 0));
        }
        var callText = node.callee + '(' + args.join(', ') + ')';
        return (PRIMARY_PREC < minPrec) ? '(' + callText + ')' : callText;
      }

      default:
        throw new Error('نوع تعبير غير مدعوم في مولّد الكود: ' + node.type);
    }
  }

  return { generate: generate };
});
