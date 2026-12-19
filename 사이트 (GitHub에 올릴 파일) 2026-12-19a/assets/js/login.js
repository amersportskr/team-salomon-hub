/* 로그인: 선수(이름 입력 → 최초면 비밀번호 설정, 아니면 입력) · 관리자 */
(function () {
  'use strict';
  var $ = TS.$, current = null; // { name, needsSetup }
  var NAME_KEY = 'ts_last_name';
  var next = safeNext(new URLSearchParams(location.search).get('next'));

  // 이미 로그인되어 있으면 바로 이동
  var s = TS.Session.get();
  if (s) { location.replace(next || (s.role === 'admin' ? 'admin.html' : 'athlete.html')); return; }

  TS.warmUp();
  TS.tabs(document.querySelector('.tabs'));

  /** 다른 사이트로 보내지 않도록 같은 폴더의 페이지만 허용 */
  function safeNext(v) { return v && /^[a-z]+\.html([?#][^\s]*)?$/i.test(v) ? v : ''; }
  function go(role) { location.href = next && (role === 'admin') === /^admin\.html/.test(next) ? next : (role === 'admin' ? 'admin.html' : 'athlete.html'); }
  function showErr(id, msg) { var el = $('#' + id); el.textContent = msg || ''; el.hidden = !msg; if (msg) TS.animate(el, 'shake'); return false; }
  function remember() { return $('#remember').checked; }

  // 지난번에 쓴 이름 채워 두기 (이 기기에만 저장)
  var last = TS.store.local && TS.store.local.getItem(NAME_KEY);
  if (last) $('#name').value = last;

  ['#pin', '#pin2'].forEach(function (id) {
    $(id).addEventListener('input', function (e) {
      e.target.value = e.target.value.replace(/\D/g, '').slice(0, 6);
      // 기존 비밀번호 로그인은 6자리를 다 치면 바로 제출
      if (id === '#pin' && current && !current.needsSetup && e.target.value.length === 6) $('#pinForm').requestSubmit ? $('#pinForm').requestSubmit() : $('#pinSubmit').click();
    });
  });

  // 1단계: 이름
  $('#nameForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var name = $('#name').value.replace(/\s+/g, ' ').trim();
    if (!name) return showErr('nameErr', '이름을 입력하세요.');
    var btn = e.target.querySelector('button'); btn.disabled = true; btn.classList.add('busy');
    TS.api('loginCheck', { name: name }).then(function (r) {
      current = r; showErr('nameErr', '');
      $('#whoName').textContent = r.name + ' 선수';
      $('#setupNotice').hidden = !r.needsSetup;
      $('#pin2Field').hidden = !r.needsSetup;
      $('#pinLabel').textContent = r.needsSetup ? '새 비밀번호 (숫자 6자리)' : '비밀번호';
      $('#pin').setAttribute('autocomplete', r.needsSetup ? 'new-password' : 'current-password');
      $('#pinSubmit').textContent = r.needsSetup ? '비밀번호 설정하고 시작하기' : '로그인';
      $('#nameForm').hidden = true; $('#pinForm').hidden = false; TS.animate($('#pinForm'), 'slide-in');
      $('#pin').value = ''; $('#pin2').value = ''; $('#pin').focus();
    }).catch(function (err) { showErr('nameErr', err.message); }).then(function () { btn.disabled = false; btn.classList.remove('busy'); });
  });

  $('#changeName').addEventListener('click', function () {
    current = null; showErr('pinErr', '');
    $('#pinForm').hidden = true; $('#nameForm').hidden = false; TS.animate($('#nameForm'), 'slide-in'); $('#name').focus();
  });

  // 2단계: 비밀번호
  var sending = false;
  $('#pinForm').addEventListener('submit', function (e) {
    e.preventDefault();
    if (!current || sending) return;
    var pin = $('#pin').value, req;
    if (current.needsSetup) {
      var msg = TS.validPin(pin);
      if (msg) return showErr('pinErr', msg);
      if (pin !== $('#pin2').value) return showErr('pinErr', '비밀번호 확인이 일치하지 않습니다.');
      req = TS.api('setupPassword', { name: current.name, pin: pin });
    } else {
      if (!/^\d{6}$/.test(pin)) return showErr('pinErr', '숫자 6자리를 입력하세요.');
      req = TS.api('login', { name: current.name, pin: pin });
    }
    var btn = $('#pinSubmit'); btn.disabled = true; btn.classList.add('busy'); sending = true;
    req.then(function (r) {
      TS.Session.set({ token: r.token, role: 'athlete', name: r.name }, remember());
      try { TS.store.local && TS.store.local.setItem(NAME_KEY, r.name); } catch (x) {}
      go('athlete');
    }).catch(function (err) {
      sending = false; btn.disabled = false; btn.classList.remove('busy');
      $('#pin').value = ''; $('#pin2').value = ''; showErr('pinErr', err.message); $('#pin').focus();
    });
  });

  $('#adminForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var pw = $('#adminPw').value;
    if (!pw) return showErr('adminErr', '비밀번호를 입력하세요.');
    var btn = e.target.querySelector('button'); btn.disabled = true; btn.classList.add('busy');
    TS.api('adminLogin', { password: pw }).then(function (r) {
      TS.Session.set({ token: r.token, role: 'admin' }, remember());
      go('admin');
    }).catch(function (err) { btn.disabled = false; btn.classList.remove('busy'); $('#adminPw').value = ''; showErr('adminErr', err.message); });
  });
})();
