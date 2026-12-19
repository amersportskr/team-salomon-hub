/* 제품 출고 신청 (팀 살로몬 전용) — 선수: 제품 → 배송 → 확인 (3단계) / 관리자: 선수 선택이 앞에 붙음 */
(function () {
  'use strict';
  var $ = TS.$, h = TS.h;
  var CATEGORY = '팀 살로몬';
  var METHODS = ['택배', '퀵', '묶음 퀵', '방문수령', '직접전달'];
  var ADDRESS_METHODS = ['택배', '퀵', '묶음 퀵'];
  var DRAFT_KEY = 'ts_order_draft', SHIP_KEY = 'ts_last_ship';
  var state = { step: 0, supportType: '지원', method: '택배', items: [], products: [], athletes: [], me: null, picked: null, color: '', size: '' };
  var session = TS.Session.get();
  var isAthlete = session && session.role === 'athlete', isAdmin = session && session.role === 'admin';
  // 제품 신청은 로그인한 선수(또는 관리자)만 할 수 있습니다.
  if (!isAthlete && !isAdmin) { location.replace('login.html?next=' + encodeURIComponent('order.html' + location.search)); return; }
  var FIRST = isAthlete ? 2 : 1;                         // 선수는 바로 제품 선택부터
  var params = new URLSearchParams(location.search), reorderNo = params.get('reorder');

  TS.warmUp();

  // ── 초기 데이터: 저장된 목록이 있으면 서버를 기다리지 않고 바로 그리고, 뒤에서 최신으로 바꿉니다 ──
  // (재고는 제출할 때 서버가 다시 확인하므로 잠깐 오래된 목록이어도 잘못 신청되지 않습니다)
  var CFG = window.APP_CONFIG || {};
  if (!CFG.PRODUCT_NAMES_URL) CFG.PRODUCT_NAMES_URL = 'data/product-names.json';
  if (!Array.isArray(CFG.HIDE_SEASONS)) CFG.HIDE_SEASONS = ['27'];
  var PRODUCTS_FRESH = 2 * 60 * 1000, ME_FRESH = 60 * 1000;
  var namesP = fetch(CFG.PRODUCT_NAMES_URL).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; });
  var cachedProducts = TS.Cache.peek('products', 864e5), cachedMe = isAthlete ? TS.Cache.peek('me', 6 * 3600e3) : null;
  var productsP = cachedProducts ? Promise.resolve(cachedProducts) : TS.cached('products', { fresh: PRODUCTS_FRESH });
  var meP = !isAthlete ? Promise.resolve(null) : cachedMe ? Promise.resolve(cachedMe) : TS.cached('me', { fresh: ME_FRESH });
  Promise.all([
    Promise.all([productsP, namesP]).then(function (x) { return TSSearch.prepare(TS.expandProducts(x[0]), x[1], CFG.HIDE_SEASONS); }),
    meP
  ]).then(function (r) {
    state.products = r[0]; state.me = r[1];
    if (cachedProducts && TS.Cache.age('products') > PRODUCTS_FRESH) setTimeout(refreshProducts, 0);
    if (cachedMe && TS.Cache.age('me') > ME_FRESH) setTimeout(refreshMe, 0);
    return isAthlete ? [] : TS.cached('publicAthletes', { fresh: 10 * 60 * 1000 });
  }).then(function (athletes) {
    state.athletes = (athletes || []).slice().sort(function (a, b) { return a.name.localeCompare(b.name, 'ko'); });
    buildStep1(); buildStep2(); buildStep3();
    var restored = restoreDraft();
    if (reorderNo) applyReorder(reorderNo);
    $('#loading').hidden = true;
    go(restored && state.items.length && athleteId() ? 2 : FIRST, true);
  }).catch(function (e) {
    if (TS.handleAuth(e)) return;
    TS.clear($('#loading')).className = 'empty';
    $('#loading').textContent = e.message;
  });

  // ── 단계 이동 ──
  if (isAthlete) { $('.steps li[data-for="1"]').remove(); $('#prev2').hidden = true; }
  function go(n, first) {
    var back = n < state.step;
    state.step = n;
    document.querySelectorAll('[data-step]').forEach(function (f) {
      var show = Number(f.dataset.step) === n;
      f.hidden = !show;
      if (show && !first) TS.animate(f, back ? 'slide-back' : 'slide-in');
    });
    document.querySelectorAll('.steps li').forEach(function (s) {
      var k = Number(s.dataset.for);
      s.classList.toggle('on', k <= n); s.classList.toggle('now', k === n);
      if (k === n) s.setAttribute('aria-current', 'step'); else s.removeAttribute('aria-current');
    });
    if (n === 3) setTimeout(function () { TS.loadPostcode().catch(function () {}); }, 300);   // 주소 검색 미리 받아 두기
    if (!first) window.scrollTo({ top: 0, behavior: 'smooth' });
    saveDraft();
  }
  document.querySelectorAll('[data-prev]').forEach(function (b) { b.addEventListener('click', function () { go(Math.max(FIRST, state.step - 1)); }); });

  function add(el) { for (var i = 1; i < arguments.length; i++) if (arguments[i]) el.appendChild(arguments[i]); return el; }
  function err(form, msg) { var e = form.querySelector('.err'); e.textContent = msg || ''; e.hidden = !msg; if (msg) TS.animate(e, 'shake'); return !msg; }
  function radioChips(box, values, current, onPick, labels) {
    TS.clear(box);
    values.forEach(function (v) {
      box.appendChild(h('button', { type: 'button', class: 'chip', role: 'radio', 'aria-checked': String(v === current), 'aria-pressed': String(v === current),
        onclick: function (e) {
          box.querySelectorAll('.chip').forEach(function (c) { c.setAttribute('aria-pressed', 'false'); c.setAttribute('aria-checked', 'false'); });
          e.currentTarget.setAttribute('aria-pressed', 'true'); e.currentTarget.setAttribute('aria-checked', 'true');
          onPick(v);
        } }, labels ? labels[v] || v : v));
    });
  }

  // ── 한도 (로그인한 선수만: 진행 중 계약의 잔여 한도 합계) ──
  function limitInfo() {
    if (!state.me || !state.me.contracts) return null;
    var today = TS.todayKST(), act = state.me.contracts.filter(function (c) { return c.start <= today && c.end >= today; });
    if (!act.length) return null;
    var remain = 0, limit = 0; act.forEach(function (c) { remain += c.remaining; limit += c.limit; });
    return { remain: remain, limit: limit, names: act.map(function (c) { return c.name; }).join(', ') };
  }
  function cartSum() { return state.items.reduce(function (s, i) { return s + i.p.price * i.qty; }, 0); }

  // ── 1단계: 선수 선택 (관리자) ──
  function buildStep1() {
    if (isAthlete) return;
    $('#adminLogout').addEventListener('click', function () { TS.logout('login.html?next=order.html'); });
    var sel = $('#athleteSel'), names = {};
    state.athletes.forEach(function (a) { names[a.name] = (names[a.name] || 0) + 1; });
    sel.appendChild(h('option', { value: '' }, '선수 이름을 선택하세요'));
    state.athletes.forEach(function (a) { sel.appendChild(h('option', { value: a.id }, names[a.name] > 1 ? a.name + ' (' + a.id + ')' : a.name)); });
    sel.addEventListener('change', function () { prefillShipping(); saveDraft(); renderMe(); });
  }
  function athleteId() { return isAthlete ? state.me.profile.id : $('#athleteSel').value; }
  function athleteName() {
    if (isAthlete) return state.me.profile.name;
    var a = state.athletes.filter(function (x) { return x.id === $('#athleteSel').value; })[0];
    return a ? a.name : '';
  }
  $('#step1').addEventListener('submit', function (e) {
    e.preventDefault();
    if (!athleteId()) return err(e.target, '선수 이름을 선택하세요.');
    err(e.target, ''); prefillShipping(); renderMe(); go(2);
  });

  /** 2단계 위쪽: 누구 이름으로 신청하는지 + 잔여 한도 */
  function renderMe() {
    var box = $('#meBox'), li = limitInfo();
    box.hidden = false;
    add(TS.clear(box),
      h('div', null, h('b', null, athleteName() + ' 선수'), h('span', { class: 'muted' }, isAthlete ? ' · 본인 이름으로 신청' : ' · 관리자 대리 신청')),
      li ? h('div', { class: 'me-limit' }, h('span', { class: 'muted' }, '잔여 지원 한도 '), h('b', null, TS.won(li.remain))) : null);
  }

  // ── 2단계: 제품 선택 ──
  function buildStep2() {
    var inp = $('#pName');
    inp.addEventListener('input', onType);
    inp.addEventListener('compositionend', onType);
    inp.addEventListener('focus', function () { if (inp.value.trim() && !state.picked) onType(); });
    inp.addEventListener('keydown', onKey);
    inp.addEventListener('blur', function () { setTimeout(closeList, 150); });
    $('#addItem').addEventListener('click', addItem);
    document.querySelectorAll('[data-qty]').forEach(function (b) {
      b.addEventListener('click', function () {
        var q = $('#pQty'); q.value = Math.max(1, Math.min(99, (Math.floor(Number(q.value)) || 1) + Number(b.dataset.qty)));
      });
    });
    radioChips($('#supportChips'), ['지원', '구매'], state.supportType, setSupport, { '지원': '지원 (한도 차감)', '구매': '구매' });
    if (isAthlete) renderMe();
    renderRecent();
    renderCart();
  }
  function setSupport(v) { state.supportType = v; renderLimitBar(); saveDraft(); }

  // ── 제품 검색 (한글 → 영문 매칭, 추천 목록) ──
  function key(s) { return String(s === undefined || s === null ? '' : s).replace(/\s+/g, '').toUpperCase(); }
  var suggest = [], active = -1, typeTimer;
  function onType() { clearTimeout(typeTimer); typeTimer = setTimeout(runSearch, 80); }
  function runSearch() {
    var q = $('#pName').value.trim();
    if (state.picked && q === state.picked.name) return;
    state.picked = null; showPicker();
    suggest = q ? TSSearch.search(state.products, q, 30) : [];
    active = suggest.length ? 0 : -1;
    renderList(q);
    var exact = suggest.filter(function (g) { return key(g.code) === key(q); });
    if (exact.length === 1) applyPick(exact[0]);
  }
  function renderList(q) {
    var ul = TS.clear($('#pList')), inp = $('#pName');
    if (!q) { closeList(); return; }
    if (!suggest.length) ul.appendChild(h('li', { class: 'none' }, '"' + q + '"에 맞는 제품이 없습니다. 다른 단어로 찾아보세요. (지금 신청할 수 있는 제품만 나옵니다)'));
    suggest.forEach(function (g, i) {
      ul.appendChild(h('li', { role: 'option', id: 'opt' + i, 'aria-selected': String(i === active),
        onmousedown: function (e) { e.preventDefault(); applyPick(g); } },
        TS.thumb(g.img, 'sm', g.name, g.imgRef),
        h('div', { class: 'txt' },
          h('div', { class: 'n' }, g.name, g.ko ? h('span', { class: 'ko-name' }, g.ko) : null),
          h('div', { class: 's' }, [g.code, g.colors.length + '컬러', TS.won(g.price)].join(' · ')))));
    });
    ul.hidden = false; inp.setAttribute('aria-expanded', 'true');
    if (active >= 0) inp.setAttribute('aria-activedescendant', 'opt' + active);
  }
  function closeList() { $('#pList').hidden = true; $('#pName').setAttribute('aria-expanded', 'false'); $('#pName').removeAttribute('aria-activedescendant'); }
  function onKey(e) {
    if ($('#pList').hidden || !suggest.length) { if (e.key === 'Enter') e.preventDefault(); return; }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      active = (active + (e.key === 'ArrowDown' ? 1 : -1) + suggest.length) % suggest.length;
      renderList($('#pName').value.trim());
      var el = document.getElementById('opt' + active); if (el && el.scrollIntoView) el.scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter') {
      e.preventDefault(); if (active >= 0) applyPick(suggest[active]);
    } else if (e.key === 'Escape') { closeList(); }
  }
  function applyPick(g, color, size) {
    state.picked = { code: g.code, name: g.name };
    $('#pName').value = g.name; closeList();
    state.color = color || ''; state.size = size || '';
    showPicker();
  }
  function matches() {
    if (!state.picked) return [];
    return state.products.filter(function (p) { return p.code === state.picked.code && p.name === state.picked.name; });
  }
  function colorsOf(list) { var cs = []; list.forEach(function (p) { if (cs.indexOf(p.color) < 0) cs.push(p.color); }); return cs; }
  /** 고른 제품의 사진 · 컬러 · 사이즈 버튼 */
  function showPicker() {
    var list = matches(), box = $('#picker');
    box.hidden = !list.length;
    if (!list.length) { $('#pInfo').hidden = false; $('#pInfo').textContent = $('#pName').value.trim() ? '아래 추천 목록에서 제품을 골라 주세요.' : '한글로 검색해도 됩니다. 추천 목록에서 고르면 사진·컬러·사이즈가 나옵니다.'; return; }
    $('#pInfo').hidden = true;
    var colors = colorsOf(list);
    if (colors.indexOf(state.color) < 0) state.color = colors[0];
    var c = TS.clear($('#pColor'));
    colors.forEach(function (col) {
      var one = list.filter(function (p) { return p.color === col; })[0];
      c.appendChild(h('button', { type: 'button', class: 'opt', role: 'radio', 'aria-checked': String(col === state.color),
        onclick: function () { state.color = col; state.size = ''; showPicker(); } },
        one.img ? TS.thumb(one.img, 'xs', '', one.imgRef) : null, h('span', null, col)));
    });
    var sizes = list.filter(function (p) { return p.color === state.color; });
    if (!sizes.some(function (p) { return p.size === state.size; })) state.size = sizes.length === 1 ? sizes[0].size : '';
    var s = TS.clear($('#pSize'));
    sizes.forEach(function (p) {
      s.appendChild(h('button', { type: 'button', class: 'opt', role: 'radio', 'aria-checked': String(p.size === state.size),
        onclick: function () { state.size = p.size; showPicker(); } }, p.size));
    });
    var p = selected() || sizes[0];
    var pv = TS.clear($('#pPreview'));
    pv.appendChild(TS.thumb(p.img, 'lg', p.name + ' ' + p.color, p.imgRef, true));
    TS.clear($('#pTitle')).appendChild(h('div', null,
      h('b', null, p.name), p.ko ? h('div', { class: 'ko-sub' }, p.ko) : null,
      h('div', { class: 'muted' }, '품번 ' + p.code + ' · 정상가 ' + TS.won(p.price) + (state.size ? '' : ' · 사이즈를 고르세요'))));
  }
  function selected() {
    return matches().filter(function (p) { return p.color === state.color && p.size === state.size; })[0];
  }
  function addItem() {
    var f = $('#step2'), p = selected(), qty = Math.floor(Number($('#pQty').value));
    if (!state.picked) return err(f, '제품을 검색해서 골라 주세요.');
    if (!p) return err(f, '사이즈를 골라 주세요.');
    if (!(qty >= 1 && qty <= 99)) return err(f, '수량은 1~99 사이로 입력하세요.');
    var already = state.items.filter(function (i) { return i.p === p; })[0];
    var total = qty + (already ? already.qty : 0);
    if (total > 99) return err(f, '한 제품은 99개까지 신청할 수 있습니다.');
    if (already) already.qty = total; else state.items.push({ p: p, qty: qty });
    err(f, ''); $('#pName').value = ''; state.picked = null; $('#pQty').value = 1; showPicker();
    renderCart(already ? null : p); TS.toast('담았습니다 ✓'); saveDraft();
    $('#pName').focus();
  }

  /** 최근에 신청한 제품 (지금 신청 가능한 것만) — 눌러서 바로 고르기 */
  function renderRecent() {
    var box = $('#recentBox');
    if (!isAthlete || !state.me || !state.me.orders || !state.me.orders.length) { box.hidden = true; return; }
    var seen = {}, picks = [];
    state.me.orders.slice().sort(function (a, b) { return String(a.receivedAt) < String(b.receivedAt) ? 1 : -1; }).forEach(function (o) {
      var k = o.code + '|' + o.name;
      if (seen[k] || picks.length >= 6) return; seen[k] = true;
      var p = state.products.filter(function (x) { return x.code === o.code && x.color === o.color; })[0];
      if (p) picks.push({ p: p, size: o.size });
    });
    if (!picks.length) { box.hidden = true; return; }
    box.hidden = false;
    add(TS.clear(box), h('span', { class: 'lbl' }, '최근 신청한 제품'),
      h('div', { class: 'recent' }, picks.map(function (x) {
        return h('button', { type: 'button', class: 'recent-item', onclick: function () {
          var g = { code: x.p.code, name: x.p.name };
          applyPick(g, x.p.color, state.products.some(function (q) { return q.code === x.p.code && q.color === x.p.color && q.size === x.size; }) ? x.size : '');
          $('#picker').scrollIntoView({ behavior: 'smooth', block: 'center' });
        } }, TS.thumb(x.p.img, 'md', x.p.name, x.p.imgRef), h('span', null, x.p.ko || x.p.name));
      })));
  }

  /** 내 주문 내역의 [다시 신청]: 그 신청의 제품 중 지금 신청 가능한 것만 담기 */
  function applyReorder(no) {
    if (!state.me) return;
    var lines = state.me.orders.filter(function (o) { return o.orderNo === no; }), added = 0, miss = 0;
    lines.forEach(function (o) {
      var p = state.products.filter(function (x) { return x.code === o.code && x.color === o.color && x.size === o.size; })[0];
      if (!p) { miss++; return; }
      if (!state.items.some(function (i) { return i.p === p; })) { state.items.push({ p: p, qty: o.qty }); added++; }
    });
    if (lines[0] && lines[0].supportType) { state.supportType = lines[0].supportType; radioChips($('#supportChips'), ['지원', '구매'], state.supportType, setSupport, { '지원': '지원 (한도 차감)', '구매': '구매' }); }
    renderCart();
    try { history.replaceState(null, '', 'order.html'); } catch (e) {}
    TS.toast(added ? '지난 신청의 제품 ' + added + '개를 담았습니다' + (miss ? ' (재고 없는 ' + miss + '개 제외)' : '') : '지난 신청의 제품은 지금 재고가 없습니다.', !added);
  }

  function renderCart(added) {
    var box = TS.clear($('#cart'));
    $('#next2').textContent = state.items.length ? '다음 · 배송 정보 (' + state.items.reduce(function (s, i) { return s + i.qty; }, 0) + '개)' : '다음 · 배송 정보';
    if (!state.items.length) { box.appendChild(h('div', { class: 'empty' }, '담은 제품이 없습니다. 위에서 제품을 검색해 담아 주세요.')); renderLimitBar(); return; }
    box.appendChild(h('h2', { class: 'cart-head' }, '담은 제품'));
    state.items.forEach(function (it, idx) {
      box.appendChild(h('div', { class: 'card cart-card' + (it.p === added ? ' pop' : '') },
        h('div', { class: 'row' },
          h('div', { class: 'cart-item' }, TS.thumb(it.p.img, 'md', it.p.name, it.p.imgRef, true),
            h('div', null, h('div', { class: 'title' }, it.p.name), it.p.ko ? h('div', { class: 'ko-sub' }, it.p.ko) : null,
              h('div', { class: 'muted' }, it.p.code + ' · ' + it.p.color + ' / ' + it.p.size))),
          h('b', { style: 'white-space:nowrap' }, TS.won(it.p.price * it.qty))),
        h('div', { class: 'row', style: 'align-items:center;margin-top:10px' },
          h('div', { class: 'stepper small' },
            h('button', { type: 'button', 'aria-label': '수량 줄이기', onclick: function () { changeQty(idx, -1); } }, '−'),
            h('span', { class: 'q' }, it.qty + '개'),
            h('button', { type: 'button', 'aria-label': '수량 늘리기', onclick: function () { changeQty(idx, 1); } }, '+')),
          h('button', { type: 'button', class: 'btn small ghost danger', onclick: function (e) {
            var card = e.currentTarget.closest('.card'); card.classList.add('leaving');
            setTimeout(function () { state.items.splice(idx, 1); renderCart(); saveDraft(); }, 160);
          } }, '빼기'))));
    });
    box.appendChild(h('div', { class: 'row', style: 'padding:10px 4px' }, h('b', null, '정상가 합계 · ' + state.items.reduce(function (s, i) { return s + i.qty; }, 0) + '개'), h('b', null, TS.won(cartSum()))));
    renderLimitBar();
  }
  function changeQty(idx, d) {
    var it = state.items[idx], n = it.qty + d;
    if (n < 1) return;
    if (n > 99) { TS.toast('한 제품은 99개까지 신청할 수 있습니다.', true); return; }
    it.qty = n; renderCart(); saveDraft();
  }
  /** 지원 신청이면: 이번 신청 후 남는 한도를 미리 보여 줌 (초과해도 신청은 가능, 담당자가 판단) */
  function renderLimitBar() {
    var bar = $('#limitBar'), li = limitInfo();
    if (!li || state.supportType !== '지원' || !state.items.length) { bar.hidden = true; return; }
    var after = li.remain - cartSum(), rate = li.limit > 0 ? Math.max(0, Math.min(1, (li.limit - after) / li.limit)) : 1;
    var level = after < 0 ? 'danger' : rate >= 0.8 ? 'warn' : '';
    bar.hidden = false;
    TS.clear(bar).className = 'card limit-bar ' + level;
    add(bar,
      h('div', { class: 'row' }, h('span', { class: 'muted' }, '이번 신청 후 잔여 한도'), h('b', null, TS.won(after))),
      h('div', { class: 'meter ' + level }, h('span', { style: 'width:' + Math.round(rate * 100) + '%' })),
      after < 0 ? h('div', { class: 'hint', style: 'color:var(--danger)' }, '지원 한도를 ' + TS.won(-after) + ' 넘습니다. 신청은 가능하며, 담당자가 확인 후 연락드립니다.') : null);
  }
  $('#step2').addEventListener('submit', function (e) {
    e.preventDefault();
    if (!state.items.length) return err(e.target, selected() ? '[+ 담기]를 눌러 제품을 담아 주세요.' : '제품을 1개 이상 담아 주세요.');
    err(e.target, ''); go(3);
  });

  // ── 3단계: 배송 정보 ──
  function buildStep3() {
    radioChips($('#methodChips'), METHODS, state.method, function (m) { state.methodTouched = true; setMethod(m); });
    $('#phone').addEventListener('blur', function () { $('#phone').value = TS.phoneFmt($('#phone').value) || $('#phone').value; });
    $('#findAddr').addEventListener('click', function () {
      var btn = $('#findAddr'); btn.disabled = true;
      TS.findAddress(function (a) { $('#zip').value = a.zip; $('#address').value = a.address; $('#address2').value = ''; $('#address2').focus(); addrChanged(); saveDraft(); })
        .then(function () { btn.disabled = false; });
    });
    ['#recipient', '#phone', '#zip', '#address', '#address2', '#memo'].forEach(function (id) { $(id).addEventListener('input', saveDraftSoon); });
    ['#zip', '#address', '#address2'].forEach(function (id) { $(id).addEventListener('input', addrChanged); });
    prefillShipping();
  }
  function setMethod(m) { state.method = m; $('#addrBox').hidden = ADDRESS_METHODS.indexOf(m) < 0; saveDraft(); }
  function setMethodUI(m) { radioChips($('#methodChips'), METHODS, m, function (x) { state.methodTouched = true; setMethod(x); }); setMethod(m); }
  function fullAddress() { return [$('#address').value.trim(), $('#address2').value.trim()].filter(Boolean).join(' '); }
  /** 선수의 기본 배송지와 다르면 "기본 배송지로 저장" 보이기 */
  function addrChanged() {
    if (!isAthlete) return;
    var p = state.me.profile, differs = fullAddress() && (fullAddress() !== (p.address || '') || $('#zip').value.trim() !== (p.zip || ''));
    $('#saveAddrBox').hidden = !differs;
    if (!p.address && differs) $('#saveAddr').checked = true;
  }

  /** 빈칸만 채움: ① 이 기기에서 같은 선수로 마지막에 쓴 배송 정보 ② 내 정보(기본 배송지·연락처) */
  function prefillShipping() {
    var last = TS.store.get(TS.store.local, SHIP_KEY), id = athleteId();
    var fill = function (sel, v) { if (v && !$(sel).value) $(sel).value = v; };
    if (isAthlete) {
      var p = state.me.profile;
      fill('#recipient', p.name); fill('#phone', p.phone);
      if (p.address) { fill('#zip', p.zip); fill('#address', p.address); }
    }
    if (last && last.athleteId === id) {
      fill('#recipient', last.recipient); fill('#phone', last.phone); fill('#zip', last.zip); fill('#address', last.address); fill('#address2', last.address2);
      if (last.method && METHODS.indexOf(last.method) >= 0 && !state.methodTouched) setMethodUI(last.method);
    }
    addrChanged();
  }
  function needsAddress() { return ADDRESS_METHODS.indexOf(state.method) >= 0; }

  $('#step3').addEventListener('submit', function (e) {
    e.preventDefault(); var f = e.target;
    $('#phone').value = TS.phoneFmt($('#phone').value) || $('#phone').value.trim();
    if (!$('#recipient').value.trim()) return err(f, '수령인을 입력하세요.');
    if (!/^[0-9\-+ ]{9,20}$/.test($('#phone').value.trim())) return err(f, '연락처를 정확히 입력하세요. (예: 010-1234-5678)');
    if (needsAddress() && (!$('#address').value.trim() || !$('#zip').value.trim())) return err(f, '[주소 검색]으로 주소와 우편번호를 입력하세요.');
    err(f, ''); renderReview(); go(4);
  });

  // ── 4단계: 최종 확인 ──
  function renderReview() {
    var box = TS.clear($('#review')), sum = cartSum(), li = limitInfo();
    function line(k, v, editStep) {
      return h('div', { class: 'review-line' }, h('span', null, k), h('b', null, v),
        editStep ? h('button', { type: 'button', class: 'linkbtn', onclick: function () { go(editStep); } }, '고치기') : null);
    }
    box.appendChild(h('div', { class: 'card' },
      line('신청자', athleteName() + ' · ' + CATEGORY, isAthlete ? 0 : 1),
      line('지원 / 구매', state.supportType, 2),
      line('제품', state.items.length + '종 · ' + state.items.reduce(function (s, i) { return s + i.qty; }, 0) + '개', 2),
      line('정상가 합계', TS.won(sum)),
      li && state.supportType === '지원' ? line('신청 후 잔여 한도', TS.won(li.remain - sum)) : null,
      line('수령인', $('#recipient').value.trim() + ' · ' + $('#phone').value.trim(), 3),
      line('배송', state.method + (needsAddress() ? ' · (' + $('#zip').value.trim() + ') ' + fullAddress() : ''), 3),
      $('#memo').value.trim() ? line('요청 메모', $('#memo').value.trim(), 3) : null
    ));
    box.appendChild(itemList());
  }
  function itemList() {
    return h('ul', { class: 'lines review-items' }, state.items.map(function (it) {
      return h('li', null, h('div', { class: 'cart-item' }, TS.thumb(it.p.img, 'sm', it.p.name, it.p.imgRef),
          h('div', null, h('b', null, it.p.name), h('div', { class: 'muted' }, (it.p.ko ? it.p.ko + ' · ' : '') + it.p.color + ' / ' + it.p.size + ' · ' + it.qty + '개'))),
        h('div', { class: 'r' }, TS.won(it.p.price * it.qty)));
    }));
  }
  var submitting = false;
  $('#step4').addEventListener('submit', function (e) {
    e.preventDefault();
    if (submitting) return;                                   // 두 번 눌러 중복 신청되는 것 방지
    var f = e.target, btn = $('#submitBtn');
    submitting = true; btn.disabled = true; btn.classList.add('busy'); btn.textContent = '제출 중…';
    var ship = { recipient: $('#recipient').value.trim(), phone: $('#phone').value.trim(), method: state.method,
                 address: needsAddress() ? fullAddress() : '', zip: needsAddress() ? $('#zip').value.trim() : '' };
    var payload = {
      athleteId: athleteId(), supportType: state.supportType,
      items: state.items.map(function (i) { return { code: i.p.code, color: i.p.color, size: i.p.size, qty: i.qty }; }),
      shipping: ship, memo: $('#memo').value.trim(), requestId: state.requestId || (state.requestId = Date.now().toString(36) + Math.random().toString(36).slice(2, 10)),
      saveAddress: isAthlete && needsAddress() && !$('#saveAddrBox').hidden && $('#saveAddr').checked
    };
    TS.api('submitOrder', payload).then(function (r) {
      TS.store.set(TS.store.local, SHIP_KEY, { athleteId: payload.athleteId, recipient: ship.recipient, phone: ship.phone, method: ship.method,
        zip: $('#zip').value.trim(), address: $('#address').value.trim(), address2: $('#address2').value.trim() });
      clearDraft(); TS.Cache.drop('me'); if (isAdmin) TS.Cache.drop('adminData');
      showDone(r);
    }).catch(function (x) {
      submitting = false; btn.disabled = false; btn.classList.remove('busy'); btn.textContent = '신청서 제출';
      if (TS.handleAuth(x)) { saveDraft(); return; }
      if (/재고|신청할 수 없습니다/.test(x.message)) { TS.Cache.drop('products'); refreshProducts(); }
      err(f, x.message);
    });
  });
  function refreshProducts() {
    Promise.all([TS.cached('products', { fresh: 0 }), namesP]).then(function (x) {
      var list = state.products = TSSearch.prepare(TS.expandProducts(x[0]), x[1], CFG.HIDE_SEASONS);
      var gone = [];
      state.items = state.items.filter(function (it) {                   // 담은 제품을 새 목록으로 교체 (없어진 건 빼고 알려 주기)
        var p = list.filter(function (x) { return x.code === it.p.code && x.color === it.p.color && x.size === it.p.size; })[0];
        if (p) it.p = p; else gone.push(it.p.name + ' ' + it.p.color + '/' + it.p.size);
        return !!p;
      });
      if (gone.length) { goneNotice(gone); saveDraft(); }
      if (state.picked) showPicker();
      if (state.step === 2) renderCart();
    }).catch(function () {});
  }
  function refreshMe() {
    TS.cached('me', { fresh: ME_FRESH }).then(function (me) {
      state.me = me;
      if (state.step === 2) { renderMe(); renderRecent(); renderLimitBar(); }
    }).catch(function (e) { TS.handleAuth(e); });
  }
  function showDone(r) {
    $('#orderNo').textContent = r.orderNo;
    $('#doneText').textContent = isAthlete ? '담당자 확인 후 보내 드립니다. 제품을 받으면 [내 주문 내역]에서 [받았어요]를 눌러 주세요.'
      : '담당자 확인 후 보내 드립니다. 선수 본인이 로그인해 제품을 받은 뒤 [받았어요]를 누르면 수령 완료로 바뀝니다.';
    TS.clear($('#doneItems')).replaceWith(itemList());
    $('#myOrders').hidden = !isAthlete;
    document.querySelectorAll('[data-step], .steps, #draftNote').forEach(function (x) { x.hidden = true; });
    $('#done').hidden = false; TS.animate($('#done'), 'slide-in'); window.scrollTo({ top: 0 });
  }
  $('#newBtn').addEventListener('click', function () { location.href = 'order.html'; });

  // ── 작성 중 내용 보관 (새로고침하거나 다른 화면에 다녀와도 그대로) ──
  var draftTimer;
  function saveDraftSoon() { clearTimeout(draftTimer); draftTimer = setTimeout(saveDraft, 300); }
  // 담은 제품은 이 기기(localStorage)에도 계정별로 따로 보관합니다 → 탭을 닫거나, 휴대폰이 화면을 새로 불러오거나,
  // 로그인이 끊겨 다시 들어와도 장바구니가 남아 있습니다. (주소·연락처는 개인정보라 이 탭(sessionStorage)에만)
  var CART_KEY = 'ts_cart_', CART_DAYS = 3;
  function who() { return isAthlete ? 'a:' + (state.me && state.me.profile.id) : 'admin'; }
  function itemsOut() { return state.items.map(function (i) { return { code: i.p.code, name: i.p.name, color: i.p.color, size: i.p.size, qty: i.qty }; }); }
  function saveDraft() {
    if (!state.products.length || !state.step) return;
    TS.store.set(TS.store.session, DRAFT_KEY, {
      who: who(), athleteId: isAthlete ? '' : $('#athleteSel').value,
      supportType: state.supportType, method: state.method,
      items: itemsOut(),
      ship: { recipient: $('#recipient').value, phone: $('#phone').value, zip: $('#zip').value, address: $('#address').value, address2: $('#address2').value },
      memo: $('#memo').value
    });
    if (state.items.length) TS.store.set(TS.store.local, CART_KEY + who(), { at: Date.now(), athleteId: isAthlete ? '' : $('#athleteSel').value, supportType: state.supportType, items: itemsOut() });
    else TS.store.del(TS.store.local, CART_KEY + who());
  }
  function clearDraft() { TS.store.del(TS.store.session, DRAFT_KEY); TS.store.del(TS.store.local, CART_KEY + who()); }
  function restoreDraft() {
    var d = TS.store.get(TS.store.session, DRAFT_KEY);
    if (d && d.who && d.who !== who()) { TS.store.del(TS.store.session, DRAFT_KEY); d = null; }   // 다른 계정의 작성 중 내용
    if (!d || !(d.items && d.items.length)) {
      var c = TS.store.get(TS.store.local, CART_KEY + who());                                       // 이 기기에 보관한 장바구니
      if (c && c.at > Date.now() - CART_DAYS * 864e5 && c.items && c.items.length) d = { items: c.items, athleteId: c.athleteId, supportType: c.supportType };
      else { if (c) TS.store.del(TS.store.local, CART_KEY + who()); return false; }
    }
    var gone = [];
    d.items.forEach(function (x) {
      // 제품 이름은 목록이 갱신되며 바뀔 수 있어 품번·컬러·사이즈로만 찾습니다
      var p = state.products.filter(function (p) { return p.code === x.code && p.color === x.color && p.size === x.size; })[0];
      if (p) state.items.push({ p: p, qty: x.qty }); else gone.push((x.name || x.code) + ' ' + x.color + '/' + x.size);
    });
    if (!isAthlete && d.athleteId) { $('#athleteSel').value = d.athleteId; renderMe(); }
    if (d.supportType) { state.supportType = d.supportType; radioChips($('#supportChips'), ['지원', '구매'], d.supportType, setSupport, { '지원': '지원 (한도 차감)', '구매': '구매' }); }
    if (d.method) { setMethodUI(d.method); state.methodTouched = true; }
    Object.keys(d.ship || {}).forEach(function (k) { if (d.ship[k]) $('#' + k).value = d.ship[k]; });
    if (d.memo !== undefined) $('#memo').value = d.memo || '';
    renderCart(); addrChanged();
    $('#draftNote').hidden = false;
    if (gone.length) goneNotice(gone);
    return true;
  }
  /** 담아 둔 제품이 지금 신청할 수 없게 됐을 때: 조용히 빼지 않고 무엇이 빠졌는지 알려 줍니다 */
  function goneNotice(list) {
    TS.toast('재고가 바뀌어 담은 제품 ' + list.length + '개가 빠졌습니다: ' + list.slice(0, 3).join(', ') + (list.length > 3 ? ' 외' : ''), true);
  }
  $('#resetDraft').addEventListener('click', function () { clearDraft(); location.href = 'order.html'; });
})();
