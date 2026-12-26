/**
 * mutarjim — منطق واجهة الويب (بدون أي تبعيات خارجية).
 *
 * المسؤوليات:
 *  - محرر مع عمود أرقام أسطر متزامن وشريط حالة (سطر/عمود/أحرف/أسطر).
 *  - الترجمة والتشغيل داخل iframe معزول (sandbox="allow-scripts") مع
 *    التقاط console.log وضبط أسطر الأخطاء حسب أسطر التغليف.
 *  - المنسّق الآلي وخيار "تنسيق تلقائي قبل الترجمة".
 *  - مكتبة أمثلة متدرجة، قاموس قابل للطي مع "إدراج" وتلميح للكلمة تحت المؤشر.
 *  - حفظ/تحميل/حذف/تصدير/استيراد البرامج في localStorage ببادئة فريدة.
 *  - اختصار Ctrl+Enter (Cmd+Enter على macOS) مع منع التكرار.
 */
(function () {
  'use strict';

  // ------------------------------------------------------------------
  // أدوات مساعدة
  // ------------------------------------------------------------------
  function $(id) { return document.getElementById(id); }

  var editor = $('editor');
  var gutter = $('gutter');
  var jsOut = $('jsOut');
  var consoleOut = $('consoleOut');
  var runState = $('runState');
  var tooltip = $('tooltip');
  var jumpBtn = $('jumpBtn');
  var stLine = $('stLine');
  var stCol = $('stCol');
  var stChars = $('stChars');
  var stLinesCount = $('stLinesCount');
  var examplesSelect = $('examples');
  var autoFormatChk = $('autoFormat');
  var dictBody = $('dictBody');
  var saveTitle = $('saveTitle');
  var savedList = $('savedList');
  var storageMsg = $('storageMsg');
  var importFile = $('importFile');

  var LINE_H = 21; // يجب أن يطابق line-height في styles.css
  var STORAGE_PREFIX = 'mutarjim.v1.prog:';

  var running = false;
  var currentIframe = null;
  var watchdog = null;
  var runtimeErrorText = null;
  var currentErrorLine = null;

  // ------------------------------------------------------------------
  // مكتبة الأمثلة المتدرجة
  // ------------------------------------------------------------------
  var EXAMPLES = [
    {
      id: 'beginner',
      title: 'مستوى 1 (مبتدئ): حساب بسيط',
      source: [
        '// مستوى مبتدئ: متغيرات وعمليات',
        'متغير أ = 5',
        'ثابت ب = 3',
        'اطبع(أ + ب)',
        'اطبع(أ * ب)',
        'اطبع(أ / ب)',
        '',
        '// جرّب بنفسك: بدّل الكلمات بالإنجليزية',
        '// let a = 5',
        '// const b = 3',
        '// print(a + b)'
      ].join('\n')
    },
    {
      id: 'intermediate',
      title: 'مستوى 2 (متوسط): شرط وإلا + حلقة طالما',
      source: [
        '// مستوى متوسط: الشروط والحلقات',
        'متغير age = 20',
        'إذا (age >= 18) {',
        '    اطبع("بالغ")',
        '} وإلا {',
        '    اطبع("قاصر")',
        '}',
        '',
        'متغير i = 1',
        'طالما (i <= 3) {',
        '    اطبع(i)',
        '    i = i + 1',
        '}'
      ].join('\n')
    },
    {
      id: 'advanced',
      title: 'مستوى 3 (متقدم): دالة مع إرجاع',
      source: [
        '// مستوى متقدم: الدوال والإرجاع',
        'دالة square(n) {',
        '    إرجاع n * n',
        '}',
        '',
        'اطبع(square(6))',
        '',
        'دالة greeting(name) {',
        '    إرجاع "أهلا وسهلا " + name',
        '}',
        'اطبع(greeting("العالم"))',
        '',
        'دالة max(a, b) {',
        '    إذا (a > b) { إرجاع a } وإلا { إرجاع b }',
        '}',
        'اطبع(max(10, 20))'
      ].join('\n')
    },
    {
      id: 'mixed',
      title: 'بونص: كود مختلط عربي/إنجليزي',
      source: [
        '// نفس البرنامج يعمل بلغتين معاً!',
        'function double(x) {',
        '    return x * 2',
        '}',
        '',
        'متغير result = double(21)',
        'print(result)',
        '',
        'let i = 1',
        'طالما (i <= 3) {',
        '    اطبع("دورة رقم " + i)',
        '    i = i + 1',
        '}'
      ].join('\n')
    }
  ];

  function initExamples() {
    for (var i = 0; i < EXAMPLES.length; i++) {
      var opt = document.createElement('option');
      opt.value = EXAMPLES[i].id;
      opt.textContent = EXAMPLES[i].title;
      examplesSelect.appendChild(opt);
    }
    examplesSelect.addEventListener('change', function () {
      var id = examplesSelect.value;
      for (var j = 0; j < EXAMPLES.length; j++) {
        if (EXAMPLES[j].id === id) {
          editor.value = EXAMPLES[j].source;
          break;
        }
      }
      afterEditorChange(true);
      editor.focus();
    });
  }

  // ------------------------------------------------------------------
  // عمود الأرقام + شريط الحالة + التمييز
  // ------------------------------------------------------------------
  function lineCount() {
    return editor.value.split('\n').length;
  }

  function refreshGutter() {
    var n = lineCount();
    if (gutter.childElementCount !== n) {
      var frag = document.createDocumentFragment();
      for (var i = 1; i <= n; i++) {
        var d = document.createElement('div');
        d.className = 'gutter-line';
        d.textContent = String(i);
        frag.appendChild(d);
      }
      gutter.innerHTML = '';
      gutter.appendChild(frag);
    }
    syncGutterScroll();
    applyErrorHighlight();
  }

  function syncGutterScroll() {
    gutter.scrollTop = editor.scrollTop;
  }

  function applyErrorHighlight() {
    if (!currentErrorLine) return;
    var el = gutter.children[currentErrorLine - 1];
    if (el) el.classList.add('error-line');
  }

  function clearHighlights() {
    currentErrorLine = null;
    jumpBtn.hidden = true;
    var kids = gutter.children;
    for (var i = 0; i < kids.length; i++) {
      kids[i].classList.remove('error-line');
    }
  }

  function highlightLine(n) {
    clearHighlights();
    currentErrorLine = n;
    applyErrorHighlight();
    jumpBtn.hidden = false;
  }

  function updateStatus() {
    var pos = editor.selectionStart;
    var before = editor.value.slice(0, pos);
    var line = before.split('\n').length;
    var lastNl = before.lastIndexOf('\n');
    var col = pos - lastNl; // lastNl = -1 → col = pos + 1
    stLine.textContent = 'السطر ' + line;
    stCol.textContent = 'العمود ' + col;
    stChars.textContent = editor.value.length + ' حرف';
    stLinesCount.textContent = lineCount() + ' سطر';
  }

  function afterEditorChange(structural) {
    if (structural !== false) refreshGutter();
    updateStatus();
    clearHighlights(); // إزالة التمييز عند التعديل
    updateTooltip();
  }

  // ------------------------------------------------------------------
  // تلميح الكلمة تحت المؤشر (القاموس التفاعلي)
  // ------------------------------------------------------------------
  var WORD_RE = /[0-9A-Za-z\u0600-\u06FF_$]/;

  function wordAtCaret() {
    if (editor.selectionStart !== editor.selectionEnd) return null;
    var pos = editor.selectionStart;
    var v = editor.value;
    var start = pos;
    var end = pos;
    while (start > 0 && WORD_RE.test(v.charAt(start - 1))) start--;
    while (end < v.length && WORD_RE.test(v.charAt(end))) end++;
    if (end === start) return null;
    return v.slice(start, end);
  }

  function updateTooltip() {
    var word = wordAtCaret();
    var text = '';
    if (word) {
      var entry = MutarjimKeywords.entryOf(word);
      if (entry) {
        text = word + ' : العربية "' + entry.arabic + '" · الإنجليزية "' + entry.english + '"';
      }
    }
    tooltip.textContent = text;
    tooltip.hidden = !text;
  }

  // ------------------------------------------------------------------
  // جدول القاموس مع زر إدراج
  // ------------------------------------------------------------------
  function initDictionary() {
    var entries = MutarjimKeywords.DICTIONARY;
    for (var i = 0; i < entries.length; i++) {
      (function (entry) {
        var tr = document.createElement('tr');

        var tdAr = document.createElement('td');
        tdAr.className = 'ar';
        tdAr.textContent = entry.arabic;

        var tdEn = document.createElement('td');
        tdEn.className = 'en';
        tdEn.textContent = entry.canonical === 'let' ? 'let / var' : entry.english;

        var tdAl = document.createElement('td');
        tdAl.className = 'aliases';
        tdAl.dir = 'auto';
        var variants = entry.aliases.slice(0);
        variants.push(entry.english);
        tdAl.textContent = variants.join(' · ');

        var tdBtn = document.createElement('td');
        var btn = document.createElement('button');
        btn.className = 'insert-btn';
        btn.type = 'button';
        btn.textContent = 'إدراج';
        btn.title = 'إدراج "' + entry.arabic + '" عند مؤشر الكتابة';
        btn.addEventListener('click', function () { insertAtCursor(entry.arabic + ' '); });
        tdBtn.appendChild(btn);

        tr.appendChild(tdAr);
        tr.appendChild(tdEn);
        tr.appendChild(tdAl);
        tr.appendChild(tdBtn);
        dictBody.appendChild(tr);
      })(entries[i]);
    }
  }

  function insertAtCursor(text) {
    var s = editor.selectionStart;
    var e = editor.selectionEnd;
    if (editor.setRangeText) {
      editor.setRangeText(text, s, e, 'end');
    } else {
      editor.value = editor.value.slice(0, s) + text + editor.value.slice(e);
      var newPos = s + text.length;
      editor.setSelectionRange(newPos, newPos);
    }
    afterEditorChange(true);
    editor.focus();
  }

  // ------------------------------------------------------------------
  // الترجمة (compile) + خيار التنسيق التلقائي
  // ------------------------------------------------------------------
  function setState(text, cls) {
    runState.textContent = text;
    runState.className = 'run-state' + (cls ? ' ' + cls : '');
  }

  function translate(run) {
    if (!editor.value.trim()) {
      setState('المحرر فارغ — اختر مثالاً أو اكتب كوداً أولاً', 'warn');
      consoleOut.textContent = '';
      consoleOut.classList.remove('has-error');
      jsOut.textContent = '';
      return null;
    }
    if (running) {
      setState('برنامج سابق ما زال قيد التشغيل…', 'warn');
      return null;
    }

    var src = editor.value;
    if (autoFormatChk.checked) {
      var fmt = MutarjimFormatter.formatDetailed(src, { indent: 2 });
      if (fmt.fallback) {
        setState('تنسيق آمن (وضع الأمان): في الكود أخطاء تمنع التنسيق الذكي', 'warn');
      }
      if (fmt.code !== editor.value) {
        editor.value = fmt.code;
        refreshGutter();
      }
      src = fmt.code;
    }

    clearHighlights();
    runtimeErrorText = null;
    consoleOut.classList.remove('has-error');

    try {
      var result = Mutarjim.compile(src);
      jsOut.textContent = result.code;
      if (!run) {
        setState('تمت الترجمة بنجاح — اضغط «ترجم وشغّل» لرؤية النتائج', 'ok');
        return result;
      }
      executeInSandbox(result.code);
      return result;
    } catch (err) {
      jsOut.textContent = jsOut.textContent || '';
      runtimeErrorText = 'خطأ ترجمة: ' + (err.message || 'خطأ غير معروف');
      consoleOut.textContent = runtimeErrorText;
      consoleOut.classList.add('has-error');
      setState('خطأ في الترجمة — راجع لوحة المخرجات', 'err');
      if (err && typeof err.line === 'number' && err.line >= 1) {
        highlightLine(err.line);
      }
      return null;
    }
  }

  // ------------------------------------------------------------------
  // التنفيذ المعزول داخل iframe sandbox
  // ------------------------------------------------------------------
  var HARNESS = [
    '(function () {',
    "  'use strict';",
    '  var logs = [];',
    '  function fmt(v) {',
    '    if (typeof v === "string") return v;',
    '    if (v === null) return "null";',
    '    if (v === undefined) return "undefined";',
    '    if (typeof v === "number" && v !== v) return "NaN";',
    '    if (typeof v === "object") { try { return JSON.stringify(v); } catch (e) { return String(v); } }',
    '    return String(v);',
    '  }',
    '  var orig = console.log.bind(console);',
    '  console.log = function () {',
    '    var parts = [];',
    '    for (var i = 0; i < arguments.length; i++) parts.push(fmt(arguments[i]));',
    '    logs.push(parts.join(" "));',
    '    orig.apply(null, arguments);',
    '  };',
    '  window.onerror = function (message, source, line, col) {',
    '    var userLine = (typeof line === "number") ? line - __USER_OFFSET__ : null;',
    '    if (userLine !== null && userLine < 1) userLine = null;',
    '    try {',
    '      window.parent.postMessage({',
    '        source: "mutarjim", type: "error",',
    '        message: String(message), line: userLine,',
    '        col: (typeof col === "number") ? col : null',
    '      }, "*");',
    '    } catch (e) {}',
    '    return true;',
    '  };',
    '  window.__mutarjimLogs = logs;',
    '})();'
  ].join('\n');

  var TAIL = [
    '(function () {',
    "  'use strict';",
    '  try {',
    '    window.parent.postMessage({',
    '      source: "mutarjim", type: "done",',
    '      logs: window.__mutarjimLogs || []',
    '    }, "*");',
    '  } catch (e) {}',
    '})();'
  ].join('\n');

  function executeInSandbox(code) {
    killIframe();
    running = true;
    setState('جارٍ التشغيل…', 'warn');

    // حماية من إغلاق وسم السكربت داخل كود المستخدم (داخل النصوص)
    var escaped = code.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');

    // البادئة تُبنى ثم يُستبدل الإزاحة برقم يطابق عدد الأسطر قبل كود المستخدم
    var prefix = '<!DOCTYPE html><html><head><meta charset="utf-8"></head><body><script>\n' +
      HARNESS + '\n</script><script>\n';
    var offset = prefix.split('\n').length - 1; // أسطر التغليف قبل كود المستخدم
    prefix = prefix.replace('__USER_OFFSET__', String(offset));

    var doc = prefix + escaped + '\n</script><script>\n' + TAIL + '\n</script></body></html>';

    var iframe = document.createElement('iframe');
    iframe.setAttribute('sandbox', 'allow-scripts');
    iframe.setAttribute('aria-hidden', 'true');
    iframe.style.display = 'none';
    iframe.srcdoc = doc;
    currentIframe = iframe;
    document.body.appendChild(iframe);

    watchdog = setTimeout(function () {
      if (!running) return;
      running = false;
      killIframe();
      setState('البرنامج لم ينتهِ — يبدو حلقة لا نهائية (طالما بلا شرط خروج؟)', 'err');
      consoleOut.classList.add('has-error');
      consoleOut.textContent = 'انتهت مهلة التشغيل: يبدو أن البرنامج عالق في حلقة لا نهائية.\n' +
        'تلميح: تأكد أن شرط «طالما» يصبح خاطئاً في لحظة ما (i = i + 1 داخل الحلقة مثلاً).';
    }, 4000);
  }

  function killIframe() {
    if (currentIframe) {
      currentIframe.remove();
      currentIframe = null;
    }
    if (watchdog) {
      clearTimeout(watchdog);
      watchdog = null;
    }
  }

  window.addEventListener('message', function (ev) {
    if (!ev.data || ev.data.source !== 'mutarjim') return;
    if (!currentIframe || ev.source !== currentIframe.contentWindow) return;

    if (ev.data.type === 'error') {
      running = false;
      killIframe();
      var where = (typeof ev.data.line === 'number') ? ' (السطر ' + ev.data.line + ' في برنامجك)' : '';
      runtimeErrorText = 'خطأ تشغيل' + where + ': ' + ev.data.message;
      consoleOut.classList.add('has-error');
      consoleOut.textContent = runtimeErrorText;
      setState('خطأ أثناء التشغيل — راجع لوحة المخرجات', 'err');
      if (typeof ev.data.line === 'number' && ev.data.line >= 1) {
        highlightLine(ev.data.line);
      }
      return;
    }

    if (ev.data.type === 'done') {
      running = false;
      killIframe();
      var logs = ev.data.logs || [];
      if (runtimeErrorText) {
        consoleOut.textContent = runtimeErrorText +
          (logs.length ? '\n\nالمخرجات قبل الخطأ:\n' + logs.join('\n') : '');
      } else {
        consoleOut.textContent = logs.length
          ? logs.join('\n')
          : '(تم التشغيل دون مخرجات — لم يُستخدم اطبع(print) في البرنامج)';
        consoleOut.classList.remove('has-error');
        setState('تم التشغيل بنجاح ✔', 'ok');
        clearHighlights();
      }
    }
  });

  // ------------------------------------------------------------------
  // الانتقال للخطأ
  // ------------------------------------------------------------------
  function lineStartIndex(n) {
    var lines = editor.value.split('\n');
    var idx = 0;
    for (var i = 0; i < n - 1 && i < lines.length; i++) {
      idx += lines[i].length + 1;
    }
    return Math.min(idx, editor.value.length);
  }

  jumpBtn.addEventListener('click', function () {
    if (!currentErrorLine) return;
    var n = Math.min(currentErrorLine, lineCount());
    var pos = lineStartIndex(n);
    editor.focus();
    editor.setSelectionRange(pos, pos);
    var target = Math.max(0, (n - 1) * LINE_H - editor.clientHeight / 2 + LINE_H / 2);
    editor.scrollTop = target;
    syncGutterScroll();
    updateStatus();
    updateTooltip();
  });

  // ------------------------------------------------------------------
  // ربط الأزرار والاختصارات
  // ------------------------------------------------------------------
  $('runBtn').addEventListener('click', function () { translate(true); });
  $('translateBtn').addEventListener('click', function () { translate(false); });

  $('formatBtn').addEventListener('click', function () {
    if (!editor.value.trim()) {
      setState('لا شيء لتنسيقه — المحرر فارغ', 'warn');
      return;
    }
    var fmt = MutarjimFormatter.formatDetailed(editor.value, { indent: 2 });
    if (fmt.code !== editor.value) {
      editor.value = fmt.code;
    }
    afterEditorChange(true);
    if (fmt.fallback) {
      setState('تنسيق آمن (وضع الأمان): في الكود أخطاء معجمية', 'warn');
    } else {
      setState('تم تنسيق الكود ✔', 'ok');
    }
  });

  $('clearBtn').addEventListener('click', function () {
    editor.value = '';
    jsOut.textContent = '';
    consoleOut.textContent = '';
    consoleOut.classList.remove('has-error');
    runtimeErrorText = null;
    setState('جاهز', '');
    afterEditorChange(true);
    editor.focus();
  });

  // نسخ (مع بديل execCommand للمتصفحات القديمة/غير الآمنة)
  function copyText(text, btn) {
    if (!text) {
      flash(btn, 'لا يوجد شيء للنسخ');
      return;
    }
    var done = function () { flash(btn, 'تم النسخ ✔'); };
    var fail = function () { flash(btn, 'تعذر النسخ'); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, function () {
        if (legacyCopy(text)) done(); else fail();
      });
    } else if (legacyCopy(text)) {
      done();
    } else {
      fail();
    }
  }

  function legacyCopy(text) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      var ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch (e) {
      return false;
    }
  }

  function flash(btn, msg) {
    var old = btn.textContent;
    btn.textContent = msg;
    setTimeout(function () { btn.textContent = old; }, 1300);
  }

  $('copyArBtn').addEventListener('click', function () { copyText(editor.value, this); });
  $('copyJsBtn').addEventListener('click', function () { copyText(jsOut.textContent, this); });
  $('copyOutBtn').addEventListener('click', function () { copyText(consoleOut.textContent, this); });

  // اختصار التشغيل: Ctrl+Enter (وCmd+Enter على ماك) مع منع التكرار
  editor.addEventListener('keydown', function (e) {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      if (e.repeat) return; // منع التكرار العشوائي عند الاستمرار بالضغط
      translate(true);
      return;
    }
    if (e.key === 'Tab' && !e.shiftKey) {
      e.preventDefault();
      insertAtCursor('  ');
    }
  });

  // تحديث عمود الأرقام والحالة عند التمرير والتحرير
  editor.addEventListener('scroll', syncGutterScroll);
  editor.addEventListener('input', function () { refreshGutter(); updateStatus(); clearHighlights(); });
  editor.addEventListener('keyup', function () { updateStatus(); updateTooltip(); });
  editor.addEventListener('click', function () { updateStatus(); updateTooltip(); });

  if (typeof ResizeObserver === 'function') {
    new ResizeObserver(syncGutterScroll).observe(editor);
  }

  // ------------------------------------------------------------------
  // برامجي: localStorage ببادئة فريدة + تصدير/استيراد
  // ------------------------------------------------------------------
  function storageErrorText(e) {
    if (!e) return 'خطأ غير معروف في التخزين.';
    if (e.name === 'QuotaExceededError' || (e.code && e.code === 22)) {
      return 'التخزين ممتلئ — احذف بعض البرامج المحفوظة ثم حاول مجدداً.';
    }
    if (e.name === 'SecurityError' || (e.code && e.code === 18)) {
      return 'المتصفح حجب التخزين المحلي (وضع خاص أو إعدادات خصوصية) — لن يعمل الحفظ في هذه الجلسة.';
    }
    return 'تعذر التخزين المحلي: ' + (e.message || e.name || 'سبب غير معروف');
  }

  function setMsg(text, cls) {
    storageMsg.textContent = text;
    storageMsg.className = 'storage-msg' + (cls ? ' ' + cls : '');
  }

  function storageSet(key, value) {
    try { localStorage.setItem(key, value); return null; }
    catch (e) { return e; }
  }
  function storageGet(key) {
    try { return localStorage.getItem(key); }
    catch (e) { return null; }
  }
  function storageRemove(key) {
    try { localStorage.removeItem(key); return null; }
    catch (e) { return e; }
  }
  function storageKeys() {
    var keys = [];
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (k && k.indexOf(STORAGE_PREFIX) === 0) keys.push(k);
      }
    } catch (e) { setMsg(storageErrorText(e), 'err'); }
    return keys;
  }

  function listSaved() {
    var keys = storageKeys();
    savedList.innerHTML = '';
    if (keys.length === 0) {
      var opt = document.createElement('option');
      opt.textContent = '(لا برامج محفوظة بعد)';
      opt.value = '';
      savedList.appendChild(opt);
      return;
    }
    for (var i = 0; i < keys.length; i++) {
      var raw = storageGet(keys[i]);
      var title = keys[i].slice(STORAGE_PREFIX.length);
      var item = null;
      try { item = raw ? JSON.parse(raw) : null; } catch (e) { item = null; }
      var opt2 = document.createElement('option');
      opt2.value = title;
      var when = item && item.savedAt ? ' · ' + String(item.savedAt).slice(0, 10) : '';
      opt2.textContent = title + when;
      savedList.appendChild(opt2);
    }
  }

  function currentSavedTitle() {
    var t = savedList.value;
    return t ? t : null;
  }

  $('saveBtn').addEventListener('click', function () {
    var title = (saveTitle.value || '').trim();
    if (!title) { setMsg('اكتب عنواناً للبرنامج قبل الحفظ.', 'warn'); return; }
    if (!editor.value.trim()) { setMsg('المحرر فارغ — لا شيء يُحفظ.', 'warn'); return; }
    var payload = JSON.stringify({
      title: title,
      source: editor.value,
      savedAt: new Date().toISOString()
    });
    var err = storageSet(STORAGE_PREFIX + title, payload);
    if (err) { setMsg(storageErrorText(err), 'err'); return; }
    setMsg('تم الحفظ: "' + title + '" ✔', 'ok');
    listSaved();
    savedList.value = title;
  });

  $('loadBtn').addEventListener('click', function () {
    var title = currentSavedTitle();
    if (!title) { setMsg('اختر برنامجاً محفوظاً للتحميل.', 'warn'); return; }
    var raw = storageGet(STORAGE_PREFIX + title);
    if (!raw) { setMsg('لم يتم العثور على البرنامج.', 'err'); return; }
    try {
      var item = JSON.parse(raw);
      editor.value = String(item.source || '');
      saveTitle.value = title;
      afterEditorChange(true);
      setMsg('تم تحميل: "' + title + '" ✔', 'ok');
    } catch (e) {
      setMsg('بيانات البرنامج تالفة — تعذر التحليل.', 'err');
    }
  });

  $('deleteBtn').addEventListener('click', function () {
    var title = currentSavedTitle();
    if (!title) { setMsg('اختر برنامجاً محفوظاً لحذفه.', 'warn'); return; }
    if (!window.confirm('حذف البرنامج المحفوظ "' + title + '"؟ لا يمكن التراجع.')) return;
    var err = storageRemove(STORAGE_PREFIX + title);
    if (err) { setMsg(storageErrorText(err), 'err'); return; }
    setMsg('تم حذف: "' + title + '"', 'ok');
    listSaved();
  });

  $('exportBtn').addEventListener('click', function () {
    var keys = storageKeys();
    var items = [];
    for (var i = 0; i < keys.length; i++) {
      var raw = storageGet(keys[i]);
      if (!raw) continue;
      try {
        var item = JSON.parse(raw);
        items.push({ title: item.title, source: item.source });
      } catch (e) { /* تخطّي التالف */ }
    }
    if (items.length === 0) { setMsg('لا برامج محفوظة للتصدير.', 'warn'); return; }
    var blob = new Blob([JSON.stringify(items, null, 2)], { type: 'application/json' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'mutarjim-programs.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
    setMsg('تم تصدير ' + items.length + ' برنامجاً بصيغة JSON ✔', 'ok');
  });

  $('importBtn').addEventListener('click', function () { importFile.click(); });

  importFile.addEventListener('change', function () {
    var file = importFile.files && importFile.files[0];
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      var items;
      try { items = JSON.parse(String(reader.result)); }
      catch (e) { setMsg('الملف ليس بصيغة JSON صحيحة.', 'err'); return; }
      if (!Array.isArray(items)) { setMsg('صيغة الملف غير صحيحة: المتوقع مصفوفة برامج.', 'err'); return; }
      var saved = 0;
      var lastErr = null;
      for (var i = 0; i < items.length; i++) {
        var it = items[i];
        if (!it || typeof it.title !== 'string' || typeof it.source !== 'string') continue;
        var err = storageSet(STORAGE_PREFIX + it.title, JSON.stringify({
          title: it.title,
          source: it.source,
          savedAt: new Date().toISOString()
        }));
        if (err) { lastErr = err; }
        else { saved++; }
      }
      listSaved();
      if (lastErr) { setMsg('استُورد ' + saved + ' ثم توقف: ' + storageErrorText(lastErr), 'warn'); }
      else if (saved > 0) { setMsg('تم استيراد ' + saved + ' برنامجاً ✔', 'ok'); }
      else { setMsg('لم يُعثر على برامج صالحة داخل الملف.', 'warn'); }
    };
    reader.onerror = function () { setMsg('تعذّر قراءة الملف.', 'err'); };
    reader.readAsText(file);
    importFile.value = '';
  });

  // ------------------------------------------------------------------
  // التهيئة
  // ------------------------------------------------------------------
  initExamples();
  initDictionary();
  listSaved();
  editor.value = EXAMPLES[0].source; // تجربة أولى جاهزة (المستوى المبتدئ)
  afterEditorChange(true);
  setState('جاهز — Ctrl+Enter للتشغيل السريع', '');
})();
