'use strict';

/**
 * اختبارات الثنائية اللغوية والمنسّق الآلي:
 *  - تطابق المخرجات حرفياً بين البرامج العربية/الإنجليزية/المختلطة.
 *  - توحيد الهمزات (إذا/اذا، وإلا/والا، إرجاع/ارجاع).
 *  - تكامل formatArabicCode مع compile() والتنفيذ.
 *  - حالات الحافة: نصوص تحوي { أو = أو //، كتل متداخلة، أكواد غير مكتملة.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const { compile } = require('../src/index');
const { formatArabicCode, formatDetailed } = require('../src/formatter');

function runCode(code) {
  const logs = [];
  const fakeConsole = {
    log: (...args) => { logs.push(args.map((v) => String(v)).join(' ')); }
  };
  vm.runInNewContext(code, { console: fakeConsole });
  return logs;
}

function runSource(src) {
  const { code } = compile(src);
  return runCode(code);
}

// ---------------------------------------------------------------------
// برامج ثلاثية: نفس المنطق بلغات مختلفة — يجب أن تتطابق المخرجات حرفياً.
// ---------------------------------------------------------------------

const PROGRAM_ARABIC = [
  'دالة square(n) {',
  '    إرجاع n * n',
  '}',
  'متغير result = square(4)',
  'اطبع(result)',
  '',
  'متغير i = 1',
  'طالما (i <= 5) {',
  '    إذا (i > 2) { اطبع(i) }',
  '    i = i + 1',
  '}'
].join('\n');

const PROGRAM_ENGLISH = [
  'function square(n) {',
  '    return n * n',
  '}',
  'let result = square(4)',
  'print(result)',
  '',
  'let i = 1',
  'while (i <= 5) {',
  '    if (i > 2) { print(i) }',
  '    i = i + 1',
  '}'
].join('\n');

const PROGRAM_MIXED = [
  'function square(n) {',
  '    إرجاع n * n',
  '}',
  'متغير result = square(4)',
  'print(result)',
  '',
  'let i = 1',
  'طالما (i <= 5) {',
  '    إذا (i > 2) { اطبع(i) }',
  '    i = i + 1',
  '}'
].join('\n');

const PROGRAM_MESSY = [
  'function square( n ) {',
  '    return   n*n',
  '}',
  'متغير   result=square(4)',
  '',
  '',
  '',
  'print( result )'
].join('\n') + '\n\n\n';

const EXPECTED = ['16', '3', '4', '5'];

// ---------------------------------------------------------------------

test('تطابق المخرجات حرفياً: عربي كامل مقابل إنجليزي كامل ومختلط', () => {
  assert.deepEqual(runSource(PROGRAM_ARABIC), EXPECTED);
  assert.deepEqual(runSource(PROGRAM_ENGLISH), EXPECTED);
  assert.deepEqual(runSource(PROGRAM_MIXED), EXPECTED);
  // حرفياً: نفس الكود الناتج من العربية والإنجليزية
  assert.strictEqual(compile(PROGRAM_ARABIC).code, compile(PROGRAM_ENGLISH).code);
});

test('توحيد الهمزات: إذا/اذا وإلا/والا وإرجاع/ارجاع تعطي النتيجة نفسها', () => {
  const a = runSource('متغير n = 7\nإذا (n > 5) { اطبع("كبير") } وإلا { اطبع("صغير") }');
  const b = runSource('متغير n = 7\nاذا (n > 5) { اطبع("كبير") } والا { اطبع("صغير") }');
  assert.deepEqual(a, ['كبير']);
  assert.deepEqual(b, ['كبير']);

  const r1 = runSource('دالة f() {\n    إرجاع 2\n}\nاطبع(f())');
  const r2 = runSource('دالة f() {\n    ارجاع 2\n}\nاطبع(f())');
  assert.deepEqual(r1, ['2']);
  assert.deepEqual(r2, ['2']);

  // الهمزات لا تكسر أسماء المتغيرات العادية
  assert.deepEqual(runSource('متغير امل = 3\nاطبع(امل)'), ['3']);
});

// ---------------------------------------------------------------------
// المنسّق الآلي
// ---------------------------------------------------------------------

test('التنسيق: المسافات والأقواس والأسطر الفارغة والفراغ الزائد', () => {
  assert.strictEqual(
    formatArabicCode('متغير   x=5\n\n\n\nاطبع(x)   \n'),
    'متغير x = 5\n\nاطبع(x)\n'
  );
});

test('التنسيق: الكتل المتداخلة والإزاحة والمعاملات المقارنة', () => {
  assert.strictEqual(
    formatArabicCode('إذا(x>=18){اطبع("بالغ")}وإلا{اطبع("طفل")}'),
    'إذا (x >= 18) {\n  اطبع("بالغ")\n} وإلا {\n  اطبع("طفل")\n}\n'
  );
  const nested = formatArabicCode('طالما (i < 3) { إذا (i > 0) { اطبع(i) } i = i + 1 }');
  const nestedLines = nested.split('\n');
  // سطر اطبع(i) داخل كتلتين → إزاحة 4 (مسافتان × 2)
  assert.match(nestedLines[2], /^ {4}اطبع\(i\)/);
});

test('التنسيق: حفظ النصوص والتعليقات كما هي (ولو احوت { أو = أو //)', () => {
  assert.strictEqual(
    formatArabicCode('اطبع("a { b = c // d")'),
    'اطبع("a { b = c // d")\n'
  );
  assert.strictEqual(
    formatArabicCode('// ملاحظة هامة\nمتغير x = 1'),
    '// ملاحظة هامة\nمتغير x = 1\n'
  );
  assert.strictEqual(
    formatArabicCode('اطبع("نص \\"يقتبس\\"")'),
    'اطبع("نص \\"يقتبس\\"")\n'
  );
});

test('التنسيق: الفاصلة المنقوطة محفوظة والفراغ حول العمليات', () => {
  assert.strictEqual(
    formatArabicCode('متغير x = 5;\nاطبع(x);'),
    'متغير x = 5;\nاطبع(x);\n'
  );
  assert.strictEqual(
    formatArabicCode('متغير y = a==b'),
    'متغير y = a == b\n'
  );
});

test('التنسيق: الإشارة الأحادية (ناقص) والعمليات المتتالية', () => {
  assert.strictEqual(
    formatArabicCode('متغير x = -5 + 3'),
    'متغير x = -5 + 3\n'
  );
  assert.strictEqual(
    formatArabicCode('اطبع(5--3)'),
    'اطبع(5 - -3)\n'
  );
});

test('التنسيق: توحيد الكلمات المفتاحية (خيار اختياري معطل افتراضياً)', () => {
  // افتراضياً: تبقى كما كتبها المستخدم
  assert.strictEqual(
    formatArabicCode('if (x) { print(1) }'),
    'if (x) {\n  print(1)\n}\n'
  );
  // توحيد إلى العربية
  assert.strictEqual(
    formatArabicCode('if (x) { print(1) }', { keywordTarget: 'ar' }),
    'إذا (x) {\n  اطبع(1)\n}\n'
  );
  // توحيد إلى الإنجليزية (مع اختلافات الهمزة والمرادفات)
  assert.strictEqual(
    formatArabicCode('اذا (x) { اطبع(1) } والا { اطبع(2) }', { keywordTarget: 'en' }),
    'if (x) {\n  print(1)\n} else {\n  print(2)\n}\n'
  );
  // توحيد العربية إلى إنجليزية ثم تشغيلها
  const unified = formatArabicCode(PROGRAM_ARABIC, { keywordTarget: 'en' });
  assert.deepEqual(runSource(unified), EXPECTED);
});

test('التكامل: تنسيق ثم ترجمة ثم تنفيذ — نتائج مطابقة قبل وبعد التنسيق', () => {
  const formatted = formatArabicCode(PROGRAM_MESSY);
  assert.notStrictEqual(formatted, PROGRAM_MESSY); // تغيّر فعلاً
  assert.deepEqual(runSource(formatted), ['16']);
  assert.deepEqual(runSource(PROGRAM_MESSY), ['16']);

  // إزاحة 4 مسافات
  const with4 = formatArabicCode(PROGRAM_MESSY, { indent: 4 });
  assert.match(with4.split('\n')[1], /^ {4}return/);
  assert.deepEqual(runSource(with4), ['16']);
});

test('حالات الحافة: كود غير مكتمل لا يُسقط المنسّق', () => {
  // نص غير مكتمل → وضع الأمان (تنظيف بسيط بلا انهيار)
  const detailed = formatDetailed('متغير s = "abc\n\n\n');
  assert.strictEqual(detailed.fallback, true);
  assert.strictEqual(detailed.code, 'متغير s = "abc\n');

  // أقواس غير متوازنة → يتسامح دون رمي
  const out = formatArabicCode('إذا (x {\n اطبع(1)');
  assert.ok(typeof out === 'string');
  assert.match(out, /^إذا \(x \{/);

  // أما الترجمة فتعطي خطأ عربياً واضحاً
  assert.throws(() => compile('إذا (x { اطبع(1) }'), (e) =>
    e.name === 'CompileError' && e.line === 1 && /\)/.test(e.message)
  );
});

test('نصوص تحوي أقواساً وعلامات تعليق لا تكسر الترجمة نفسها', () => {
  assert.deepEqual(
    runSource('اطبع("a { b = c // d")'),
    ['a { b = c // d']
  );
  assert.deepEqual(
    runSource('اطبع("سطر الأول")\n// متغير x = 5 هذا داخل تعليق\nاطبع("سطر الثاني")'),
    ['سطر الأول', 'سطر الثاني']
  );
});

test('تنسيق برنامج إنجليزي كامل ثم تنفيذه', () => {
  assert.deepEqual(runSource(formatArabicCode(PROGRAM_ENGLISH)), EXPECTED);
});
