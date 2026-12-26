'use strict';

/**
 * اختبارات المترجم الأساسية:
 * المتغيرات، الثوابت، العمليات، الشروط، الحلقات، الدوال،
 * والأخطاء العربية مع رقم السطر والعمود.
 *
 * التشغيل: npm test  (أي node --test)
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const { compile } = require('../src/index');

/** تنفيذ JavaScript الناتج والتقاط console.log في سياق معزول. */
function runCode(code) {
  const logs = [];
  const fakeConsole = {
    log: (...args) => {
      logs.push(args.map((v) => String(v)).join(' '));
    }
  };
  vm.runInNewContext(code, { console: fakeConsole });
  return logs;
}

/** ترجمة المصدر ثم تنفيذه — وإرجاع الأسطر المطبوعة. */
function runSource(src) {
  const { code } = compile(src);
  return runCode(code);
}

// --------------------------------------------------------------------

test('المتغيرات: تعريف وإسناد', () => {
  assert.deepEqual(runSource('متغير أ = 5\nاطبع(أ)'), ['5']);
  assert.deepEqual(runSource('let a = 2\na = a + 3\nاطبع(a)'), ['5']);
  assert.deepEqual(runSource('var x = 10\nx = x * 2\nprint(x)'), ['20']);
});

test('الثوابت', () => {
  assert.deepEqual(runSource('ثابت pi = 3.14\nاطبع(pi)'), ['3.14']);
  assert.deepEqual(runSource('const limit = 100\nprint(limit)'), ['100']);
});

test('العمليات الحسابية والأسبقية والأقواس', () => {
  assert.deepEqual(runSource('اطبع(2 + 3 * 4)'), ['14']);
  assert.deepEqual(runSource('اطبع((2 + 3) * 4)'), ['20']);
  assert.deepEqual(runSource('اطبع(10 / 4)'), ['2.5']);
  assert.deepEqual(runSource('اطبع(-5 + 3)'), ['-2']);
  assert.deepEqual(runSource('اطبع(1 - 2 - 3)'), ['-4']); // ترابط يساري
});

test('الأرقام العربية-الهندية والفاصلة العربية ٫', () => {
  assert.deepEqual(runSource('اطبع(٥ * ٢)'), ['10']);           // 5 * 2
  assert.deepEqual(runSource('اطبع(١٢٫٥ + ٠٫٥)'), ['13']);       // 12.5 + 0.5
});

test('الشروط: إذا / وإلا (الفرع الصحيح والخاطئ)', () => {
  const out = runSource('متغير age = 20\nإذا (age >= 18) {\n    اطبع("بالغ")\n} وإلا {\n    اطبع("طفل")\n}');
  assert.deepEqual(out, ['بالغ']);
  const out2 = runSource('متغير age = 15\nإذا (age >= 18) {\n    اطبع("بالغ")\n} وإلا {\n    اطبع("طفل")\n}');
  assert.deepEqual(out2, ['طفل']);
});

test('سلسلة وإلا إذا (else-if)', () => {
  const src = 'متغير grade = 85\n' +
    'إذا (grade >= 90) { اطبع("ممتاز") } وإلا إذا (grade >= 80) { اطبع("جيد جدا") } وإلا { اطبع("بحاجة لتحسين") }';
  assert.deepEqual(runSource(src), ['جيد جدا']);
});

test('الحلقات: طالما', () => {
  assert.deepEqual(
    runSource('متغير i = 1\nطالما (i <= 3) {\n    اطبع(i)\n    i = i + 1\n}'),
    ['1', '2', '3']
  );
});

test('الدوال مع إرجاع', () => {
  assert.deepEqual(
    runSource('دالة square(n) {\n    إرجاع n * n\n}\nاطبع(square(5))'),
    ['25']
  );
  assert.deepEqual(
    runSource('دالة greeting(name) {\n    إرجاع "أهلا " + name\n}\nاطبع(greeting("العالم"))'),
    ['أهلا العالم']
  );
  // إرجاع بلا قيمة → undefined
  assert.deepEqual(
    runSource('دالة f() {\n    إرجاع\n}\nاطبع(f())'),
    ['undefined']
  );
});

test('صحيح/خطأ والمقارنات ووسائط متعددة في اطبع', () => {
  assert.deepEqual(
    runSource('اطبع(صحيح, خطأ, 1 == 1, 2 != 2, 3 < 5, 5 <= 5, 6 > 5, 5 >= 6)'),
    ['true false true false true true true false']
  );
});

test('التعليقات والفاصلة المنقوطة الاختيارية', () => {
  assert.deepEqual(
    runSource('// تعليق في البداية\nمتغير x = 10; // وتعليق في السطر\nاطبع(x);'),
    ['10']
  );
});

test('أسماء متغيرات عربية بحتة تبقى كما هي', () => {
  assert.deepEqual(runSource('متغير العمر = 30\nاطبع(العمر)'), ['30']);
});

test('كتل متداخلة: حلقة داخل شرط داخل دالة', () => {
  const src = [
    'دالة عد(n) {',
    '    متغير result = 0',
    '    طالما (result < n) {',
    '        إذا (result > 1) {',
    '            اطبع(result)',
    '        }',
    '        result = result + 1',
    '    }',
    '    إرجاع result',
    '}',
    'اطبع(عد(5))'
  ].join('\n');
  assert.deepEqual(runSource(src), ['2', '3', '4', '5']);
});

// ------------------------- الأخطاء -------------------------

test('خطأ: رمز غير متوقع بعد الجملة — مع السطر والعمود', () => {
  assert.throws(() => compile('متغير x = 5 اطبع(x)'), (e) =>
    e.name === 'CompileError' && e.phase === 'parser' &&
    e.line === 1 && e.col >= 13 && /السطر 1/.test(e.message)
  );
});

test('خطأ: نص غير مكتمل (معجمي) مع السطر والعمود', () => {
  assert.throws(() => compile('متغير s = "abc'), (e) =>
    e.name === 'CompileError' && e.phase === 'lexer' &&
    e.line === 1 && e.col >= 11 && /غير مكتمل|مفقودة/.test(e.message)
  );
});

test('خطأ: إرجاع خارج دالة', () => {
  assert.throws(() => compile('إرجاع 5'), (e) =>
    /دالة/.test(e.message) && e.line === 1
  );
});

test('خطأ: قوس إغلاق مفقود — رقم السطر صحيح', () => {
  assert.throws(() => compile('إذا (صحيح) {\n    اطبع(1)'), (e) =>
    /"}"/.test(e.message) && e.line === 2
  );
});

test('خطأ: حرف غير معروف', () => {
  assert.throws(() => compile('متغير x = 5 @ 3'), (e) =>
    /حرف غير معروف/.test(e.message) && e.line === 1
  );
});

test('خطأ: كلمة مفتاحية كاسم متغير', () => {
  assert.throws(() => compile('متغير صحيح = 5'), (e) =>
    /اسم متغير متوقع/.test(e.message)
  );
});

test('المصدر الفارغ والتعليقات فقط', () => {
  assert.strictEqual(compile('').code, '');
  assert.strictEqual(compile('   \n // فقط تعليق\n').code, '');
});
