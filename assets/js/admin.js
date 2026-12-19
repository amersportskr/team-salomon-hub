/* 관리자 페이지 — 주제별 통합 보기 + 선수/계약 관리 */
(function () {
  'use strict';
  var $ = TS.$, h = TS.h, D = null, athleteName = {};
  var s = TS.Session.get();
  if (!s || s.role !== 'admin') { location.replace('login.html?next=admin.html#admin'); return; }

  $('#logoutBtn').addEventListener('click', function () { TS.logout('index.html'); });
  $('#reloadBtn').addEventListener('click', function () { load(true).then(function (ok) { if (ok) TS.toast('최신 데이터로 갱신했습니다'); }); });
  var prodLoaded = false;
  TS.tabs(document.querySelector('.tabs'), function (name) { if (name === 'products' && !prodLoaded && D) loadProducts(); });

  TS.skeleton($('#oTable'), 3);

  /** 캐시로 먼저 그리고, 서버의 최신 데이터가 오면 다시 그림 */
  function load(force) {
    if (force) TS.Cache.drop('adminData');
    return TS.cached('adminData', { maxAge: 6 * 3600 * 1000, force: !!force, onData: apply }).then(function () { return true; }).catch(function (e) {
      if (!TS.handleAuth(e)) TS.toast(e.message, true);
      return false;
    });
  }
  function apply(d) {
      D = d; athleteName = {};
      d.athletes.forEach(function (a) { athleteName[a.id] = a.name; });
      fillAthleteSelect($('#oAthlete')); fillAthleteSelect($('#rAthlete'));
      var meta = d.meta || {};
      if (/^https:\/\/docs\.google\.com\//.test(meta.shippingUrl || '')) { $('#shipSheet').href = meta.shippingUrl; $('#shipSheet').hidden = false; }
      if (meta.imageFolderUrl) { $('#pFolder').href = meta.imageFolderUrl; $('#pFolder').hidden = false; }
      var st = $('#oStatus'), cur = st.value; TS.clear(st).appendChild(h('option', { value: '' }, '전체'));
      d.statuses.forEach(function (x) { st.appendChild(h('option', { value: x, selected: x === cur }, x)); });
      renderAll();
  }
  function fillAthleteSelect(sel) {
    var cur = sel.value; TS.clear(sel).appendChild(h('option', { value: '' }, '전체 선수'));
    D.athletes.forEach(function (a) { sel.appendChild(h('option', { value: a.id, selected: a.id === cur }, a.name + ' (' + a.id + ')')); });
  }
  /** 한 구역에서 오류가 나도 나머지 구역은 그대로 보이게, 오류난 구역에는 원인을 적습니다. */
  function renderAll() {
    [[renderStats, '#stats'], [renderTodo, '#todo'], [renderOrders, '#oTable'], [renderReturns, '#rtTable'], [renderLimits, '#lTable'], [renderResults, '#rTable'], [renderEntries, '#eList'],
     [renderAthletes, '#aTable'], [renderContracts, '#cTable'], [renderNotices, '#nList'], [renderSys, '#sysBox']].forEach(function (x) {
      try { x[0](); } catch (e) {
        console.error(e);
        var box = x[1] && $(x[1]);
        if (box) TS.clear(box).appendChild(h('div', { class: 'empty' }, '이 부분을 그리다 오류가 났습니다: ' + e.message + ' — 이 화면을 캡처해 보내 주세요.'));
      }
    });
  }
  function nameOf(id) { return athleteName[id] || id || '—'; }

  /** 간단한 표: cols = [{label, get, num, cls}] */
  function table(cols, rows, opts) {
    opts = opts || {};
    if (!rows.length) return h('div', { class: 'empty' }, opts.empty || '해당하는 데이터가 없습니다.');
    var thead = h('thead', null, h('tr', null, cols.map(function (c) { return h('th', { class: c.num ? 'num' : '' }, c.label); })));
    var tbody = h('tbody', null, rows.map(function (r) {
      return h('tr', { class: opts.rowClass ? opts.rowClass(r) : '' }, cols.map(function (c) {
        var v = c.get(r);
        return h('td', { class: (c.num ? 'num ' : '') + (c.cls || '') }, v instanceof Node ? v : (v === undefined || v === null || v === '' ? '—' : String(v)));
      }));
    }));
    var foot = opts.foot ? h('tfoot', null, h('tr', null, opts.foot.map(function (f, i) { return h('td', { class: cols[i] && cols[i].num ? 'num' : '' }, f); }))) : null;
    return h('div', { class: 'table-wrap' }, h('table', null, thead, tbody, foot));
  }
  function rateBadge(rate) { var lv = rate > 1 ? 'danger' : rate >= 0.8 ? 'warn' : ''; return h('span', { class: 'badge ' + lv }, TS.pct(rate)); }
  function levelOf(rate) { return rate > 1 ? 'danger' : rate >= 0.8 ? 'warn' : ''; }

  // ── 요약 카드 ──
  function renderStats() {
    var month = TS.todayKST().slice(0, 7), today = TS.todayKST();
    var orderNos = {}; D.orders.forEach(function (o) { if (String(o.date || '').slice(0, 7) === month && o.status !== '취소') orderNos[o.orderNo] = true; });
    var over = {}; D.contracts.forEach(function (c) { if (c.rate > 1) over[c.athleteId] = true; });
    var races = {}; D.entries.forEach(function (e) { if (String(e.date || '').slice(0, 7) === month && e.date >= today) races[e.name + '|' + e.date] = true; });
    var stats = [
      ['전체 선수', D.athletes.filter(function (a) { return a.status !== '비활성'; }).length + '명'],
      ['이번 달 주문', Object.keys(orderNos).length + '건'],
      ['한도 초과 선수', Object.keys(over).length + '명', Object.keys(over).length > 0],
      ['이번 달 참가 예정 대회', Object.keys(races).length + '개']
    ];
    var box = TS.clear($('#stats'));
    stats.forEach(function (x) { box.appendChild(h('div', { class: 'stat' + (x[2] ? ' alert' : '') }, h('div', { class: 'n' }, x[1]), h('div', { class: 'l' }, x[0]))); });
  }

  /** 확인 필요: 처리할 일을 한 곳에 모아 보여 줌 (누르면 해당 목록으로) */
  function renderTodo() {
    var box = TS.clear($('#todo')), today = TS.todayKST(), items = [];
    var groups = {};
    D.orders.forEach(function (o) { if (o.status !== '취소') { var g = groups[o.orderNo] || (groups[o.orderNo] = { st: [], date: o.date, track: false, synced: true }); g.st.push(o.status); if (o.tracking) g.track = true; if (!o.synced) g.synced = false; } });
    var nos = Object.keys(groups);
    var fresh = nos.filter(function (n) { return groups[n].st.indexOf('요청') >= 0 && !groups[n].track; });
    var notSynced = nos.filter(function (n) { return !groups[n].synced && groups[n].st.indexOf('요청') >= 0; });
    var old = nos.filter(function (n) { return groups[n].st.some(function (x) { return x === '요청' || x === '출고'; }) && daysSince(groups[n].date) >= 14; });
    var over = {}; D.contracts.forEach(function (c) { if (c.rate > 1 && c.end >= today) over[c.athleteId] = true; });
    var neverIn = D.athletes.filter(function (a) { return a.status !== '비활성' && !a.passwordSet; });
    var noResult = D.entries.filter(function (e) { return e.date < today && daysSince(e.date) <= 60 && !D.results.some(function (r) { return r.athleteId === e.athleteId && r.date === e.date; }); });
    var rtOpen = (D.returns || []).filter(function (r) { return r.status === '요청'; });
    if (rtOpen.length) items.push(['교환·반품 요청', rtOpen.length + '건', 'returns', function () { $('#rtStatus').value = 'open'; }, true]);
    if (fresh.length) items.push(['출고 전 신청', fresh.length + '건', 'orders', function () { $('#oStatus').value = '요청'; }]);
    if (notSynced.length) items.push(['출고요청서 미반영', notSynced.length + '건', 'settings', null, true]);
    if (old.length) items.push(['2주 넘게 미수령', old.length + '건', 'orders', function () { $('#oStatus').value = ''; $('#oTo').value = shiftDate(today, -14); }, true]);
    var badC = D.contracts.filter(function (c) { return !athleteName[c.athleteId] || !c.start || !c.end; });
    if (badC.length) items.push(['계약 정리 필요 (선수 없음·기간 없음)', badC.length + '건', 'limits', function () { $('#lFilter').value = ''; }, true]);
    if (Object.keys(over).length) items.push(['한도 초과 선수', Object.keys(over).length + '명', 'limits', function () { $('#lFilter').value = 'warn'; }, true]);
    if (noResult.length) items.push(['기록 미입력 (지난 대회)', noResult.length + '건', 'entries', function () { $('#eScope').value = ''; }]);
    if (neverIn.length) items.push(['아직 로그인 안 한 선수', neverIn.length + '명', 'athletes']);
    if (!items.length) return;
    box.appendChild(h('div', { class: 'todo' }, h('b', { class: 'todo-h' }, '확인 필요'), items.map(function (x) {
      return h('button', { type: 'button', class: 'todo-item' + (x[4] ? ' alert' : ''), onclick: function () {
        if (x[3]) x[3](); document.querySelector('[data-tab="' + x[2] + '"]').click(); renderAll();
        document.querySelector('.tabs').scrollIntoView({ behavior: 'smooth' });
      } }, h('span', null, x[0]), h('b', null, x[1]));
    })));
  }
  function daysSince(d) { return Math.round((Date.parse(TS.todayKST()) - Date.parse(String(d).slice(0, 10))) / 864e5); }
  function shiftDate(d, n) { return new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10); }

  // ── 주문 현황 ──
  ['#oAthlete', '#oFrom', '#oTo', '#oStatus'].forEach(function (id) { $(id).addEventListener('change', renderOrders); });
  var oTimer; $('#oSearch').addEventListener('input', function () { clearTimeout(oTimer); oTimer = setTimeout(renderOrders, 150); });
  function filteredOrders() {
    var a = $('#oAthlete').value, f = $('#oFrom').value, t = $('#oTo').value, st = $('#oStatus').value, q = $('#oSearch').value.trim().toUpperCase().replace(/\s+/g, '');
    return D.orders.filter(function (o) {
      if (q && [o.orderNo, o.applicant, nameOf(o.athleteId), o.code, o.name, o.color, o.recipient].join('|').toUpperCase().replace(/\s+/g, '').indexOf(q) < 0) return false;
      return (!a || o.athleteId === a) && (!f || o.date >= f) && (!t || o.date <= t) && (!st || o.status === st);
    }).sort(function (x, y) { return String(x.receivedAt) < String(y.receivedAt) ? 1 : (String(x.receivedAt) > String(y.receivedAt) ? -1 : String(x.itemId) < String(y.itemId) ? -1 : 1); });
  }
  function renderOrders() {
    var rows = filteredOrders();
    $('#oCount').textContent = rows.length + '건';
    // 품번별 합계
    var by = {};
    rows.forEach(function (o) {
      if (o.status === '취소') return;
      var k = o.code; by[k] = by[k] || { code: o.code, name: o.name, qty: 0, amount: 0 };
      by[k].qty += Number(o.qty) || 0; by[k].amount += (Number(o.qty) || 0) * (Number(o.price) || 0);
    });
    var sum = Object.keys(by).map(function (k) { return by[k]; }).sort(function (a, b) { return b.amount - a.amount; });
    var tq = 0, ta = 0; sum.forEach(function (x) { tq += x.qty; ta += x.amount; });
    TS.clear($('#oSummary')).appendChild(table([
      { label: '품번', get: function (r) { return r.code; } }, { label: '제품명', get: function (r) { return r.name; } },
      { label: '수량', num: true, get: function (r) { return TS.comma(r.qty); } }, { label: '정상가 합계', num: true, get: function (r) { return TS.won(r.amount); } }
    ], sum, { foot: ['합계 (취소 제외)', '', TS.comma(tq), TS.won(ta)] }));
    var prevNo = null;
    TS.clear($('#oTable')).appendChild(table([
      { label: '주문일', get: function (r) { return r.orderNo === prevNo ? h('span') : r.date; } },
      { label: '접수번호', get: function (r) { return r.orderNo === prevNo ? h('span') : r.orderNo; } },
      { label: '신청자', get: function (r) { return r.orderNo === prevNo ? h('span') : h('b', null, r.applicant || nameOf(r.athleteId)); } },
      { label: '', get: function (r) { return TS.thumb(r.img, 'xs', r.name, false, true); } },
      { label: '제품', get: function (r) { return h('span', null, r.name, h('div', { class: 'muted' }, r.code + ' · ' + r.color + (r.colorCode ? ' (' + r.colorCode + ')' : '') + ' / ' + r.size)); } },
      { label: '수량', num: true, get: function (r) { return r.qty; } }, { label: '정상가', num: true, get: function (r) { return TS.won(r.price * r.qty); } },
      { label: '지원/구매', get: function (r) { return r.supportType; } },
      { label: '상태', get: statusSelect },
      { label: '출고요청서', get: function (r) { return /^반영/.test(r.synced) ? h('span', { class: 'badge ok', title: r.synced.split('|')[0] }, '반영') : r.status === '취소' ? '' : h('span', { class: 'badge warn' }, '대기'); } },
      { label: '배송', get: function (r) {
          var cell = h('span', { class: 'cell-actions' }, r.method,
            r.tracking ? h('a', { href: TS.trackingUrl(r.courier, r.tracking), target: '_blank', rel: 'noopener noreferrer' }, (r.courier || '') + ' ' + r.tracking) : null);
          if (r.orderNo !== prevNo && (r.status === '요청' || r.status === '출고')) cell.appendChild(h('button', { type: 'button', class: 'btn small ghost', onclick: function () { editTracking(r); } }, r.tracking ? '송장 수정' : '송장 입력'));
          if (r.orderNo !== prevNo && D.orders.some(function (o) { return o.orderNo === r.orderNo && o.status === '요청'; })) cell.appendChild(h('button', { type: 'button', class: 'btn small ghost danger-text', onclick: function () { adminCancel(r); } }, '신청 취소'));
          return cell;
        } },
      { label: '요청 메모', cls: 'wrap', get: function (r) { var v = r.orderNo === prevNo ? h('span') : [r.memo, r.adminMemo ? '[관리] ' + r.adminMemo : ''].filter(Boolean).join(' · '); prevNo = r.orderNo; return v || h('span'); } }
    ], rows, { rowClass: function (r) { return (r.status === '취소' ? 'dim ' : '') + (r.orderNo !== prevNo ? 'group-start' : ''); } }));
  }
  /** 상태는 보기만 합니다. 수령은 선수가 [받았어요]로, 취소는 선수 또는 관리자가 [신청 취소]로, 출고는 송장 입력 또는 물류의 "출고완료"로 바뀝니다. */
  var STATUS_BADGE = { '요청': 'warn', '출고': 'accent', '수령': 'ok', '취소': 'danger', '교환': '', '반품': '' };
  var STATUS_LABEL = { '요청': '출고 전', '출고': '배송 중', '수령': '수령 완료', '취소': '취소', '교환': '교환함', '반품': '반품함' };
  function statusSelect(o) {
    var st = o.status === '요청' && o.tracking ? '출고' : o.status;
    if (st === '요청' && /확정 예정/.test(o.green || '')) return h('span', { class: 'badge accent', title: o.green }, '초록 확인 · ' + (o.green.match(/→ (\S+ \S+)/) || ['', ''])[1].slice(5) + ' 확정');
    return h('span', { class: 'badge ' + (STATUS_BADGE[st] || '') }, STATUS_LABEL[st] || st);
  }
  function adminCancel(o) {
    TS.modalForm({
      title: '신청 취소 · ' + o.orderNo,
      intro: (o.applicant || nameOf(o.athleteId)) + ' 선수 신청 중 "출고 전" 제품을 모두 취소합니다. 한도가 다시 돌아가고, 이미 출고요청서(엑셀)에 적힌 줄에는 취소 표시가 요청됩니다.',
      fields: [{ name: 'reason', label: '취소 사유 (선수에게 안 보임)', value: '', attrs: { placeholder: '예: 시험 신청, 중복 신청' } }],
      submitLabel: '신청 취소'
    }).then(function (v) {
      if (!v) return;
      TS.api('adminCancelOrder', { orderNo: o.orderNo, reason: v.reason }).then(function (res) { TS.toast(res.count + '개 제품을 취소했습니다'); load(true); })
        .catch(function (e) { if (!TS.handleAuth(e)) TS.toast(e.message, true); });
    });
  }
  function editTracking(o) {
    TS.modalForm({
      title: '송장 입력 · ' + o.orderNo, intro: (o.applicant || nameOf(o.athleteId)) + ' 선수 신청 전체에 적용됩니다. 선수 화면에 "배송 중"과 배송 조회 링크가 보이고, 선수는 더 이상 취소할 수 없습니다.',
      fields: [
        { name: 'courier', label: '택배사', type: 'select', value: o.courier || 'CJ대한통운', options: D.couriers || ['CJ대한통운', '우체국택배', '한진택배', '롯데택배', '로젠택배', '퀵', '기타'] },
        { name: 'tracking', label: '송장번호', value: o.tracking, attrs: { inputmode: 'numeric', placeholder: '비우면 송장 삭제' } },
        { name: 'memo', label: '관리자 메모 (선수에게 안 보임)', type: 'textarea', value: o.adminMemo }
      ],
      onSubmit: function (v) {
        return TS.api('setTracking', { orderNo: o.orderNo, courier: v.courier, tracking: v.tracking }).then(function () {
          if ((v.memo || '') !== (o.adminMemo || '')) return TS.api('setAdminMemo', { orderNo: o.orderNo, memo: v.memo });
        });
      }
    }).then(function (r) { if (r) { TS.toast('저장했습니다 ✓'); load(true); } });
  }
  $('#oCsv').addEventListener('click', function () {
    TS.downloadCSV('주문현황_' + TS.todayKST() + '.csv',
      ['주문일', '접수번호', '선수ID', '신청자', '품번', '제품명', '컬러', '컬러코드', '사이즈', '수량', '정상가', '소계', '지원/구매', '상태', '수령인', '연락처', '주소', '우편번호', '배송방법', '택배사', '송장번호', '요청메모', '관리자메모'],
      filteredOrders().map(function (o) { return [o.date, o.orderNo, o.athleteId, o.applicant, o.code, o.name, o.color, o.colorCode, o.size, o.qty, o.price, o.qty * o.price, o.supportType, o.status, o.recipient, o.phone, o.address, o.zip, o.method, o.courier, o.tracking, o.memo, o.adminMemo]; }));
  });

  // ── 교환·반품 ──
  var RT_BADGE = { '요청': 'warn', '승인': 'accent', '완료': 'ok', '거절': 'danger', '취소': '' };
  var RT_LABEL = { '요청': '요청', '승인': '승인 · 회수 대기', '완료': '완료', '거절': '거절', '취소': '선수 취소' };
  $('#rtStatus').addEventListener('change', renderReturns);
  function renderReturns() {
    var f = $('#rtStatus').value;
    var rows = (D.returns || []).filter(function (r) { return f === 'open' ? (r.status === '요청' || r.status === '승인') : (!f || r.status === f); })
      .sort(function (a, b) { return a.at < b.at ? 1 : -1; });
    TS.clear($('#rtTable')).appendChild(table([
      { label: '요청일', get: function (r) { return r.date; } },
      { label: '선수', get: function (r) { return r.applicant || nameOf(r.athleteId); } },
      { label: '제품', get: function (r) { return h('div', null, h('b', null, r.name || r.code || '—'), h('div', { class: 'muted' }, [r.code, r.color, r.curSize, r.qty ? r.qty + '개' : ''].filter(Boolean).join(' · '))); } },
      { label: '종류', get: function (r) { return r.type === '교환' ? '교환 → ' + r.size : '반품'; } },
      { label: '사유', get: function (r) { return r.reason + (r.memo ? ' — ' + r.memo : ''); } },
      { label: '상태', get: function (r) {
        return h('div', null, h('span', { class: 'badge ' + (RT_BADGE[r.status] || '') }, RT_LABEL[r.status] || r.status),
          r.guide ? h('div', { class: 'muted' }, r.guide) : null, r.newOrderNo ? h('div', { class: 'muted' }, '교환 출고 ' + r.newOrderNo) : null);
      } },
      { label: '처리', get: function (r) {
        if (r.status === '요청') return h('div', { class: 'form-actions' },
          h('button', { class: 'btn small primary', type: 'button', onclick: function () { processReturn(r, '승인'); } }, '승인'),
          h('button', { class: 'btn small ghost danger', type: 'button', onclick: function () { processReturn(r, '거절'); } }, '거절'));
        if (r.status === '승인') return h('button', { class: 'btn small', type: 'button', onclick: function () { processReturn(r, '완료'); } }, '회수 완료');
        return '';
      } }
    ], rows, { empty: f === 'open' ? '처리할 교환·반품 요청이 없습니다.' : '해당하는 요청이 없습니다.' }));
  }
  function processReturn(r, action) {
    var who = (r.applicant || nameOf(r.athleteId)) + ' · ' + (r.name || r.code) + ' ' + (r.type === '교환' ? r.curSize + ' → ' + r.size + ' 교환' : '반품');
    if (action === '완료') {
      TS.ask('회수 완료로 바꿀까요?', who + '\n선수가 보낸 제품을 받았을 때 눌러 주세요.' + (r.type === '반품' ? ' 지원 한도 사용액에서 빠집니다.' : ''), '회수 완료').then(function (ok) {
        if (ok) TS.api('processReturn', { id: r.id, action: '완료' }).then(function () { TS.toast('회수 완료로 바꿨습니다 ✓'); load(true); }).catch(function (e) { if (!TS.handleAuth(e)) TS.toast(e.message, true); });
      });
      return;
    }
    TS.modalForm({
      title: (action === '승인' ? '승인' : '거절') + ' · ' + r.type,
      intro: who + (action === '승인' && r.type === '교환' ? ' — 승인하면 ' + r.size + ' 사이즈 출고 신청이 자동으로 생깁니다.' : ''),
      submitLabel: action,
      fields: [{ name: 'note', label: action === '승인' ? '선수에게 보낼 회수 안내' : '거절 사유 (선수에게 보임)', type: 'textarea', required: action === '거절',
                 value: action === '승인' ? '받으신 제품을 택(Tag)과 포장 그대로 담아 주세요. 회수 방법은 담당자가 따로 연락드립니다.' : '' }],
      onSubmit: function (v) { return TS.api('processReturn', { id: r.id, action: action, note: v.note }); }
    }).then(function (res) { if (res) { TS.toast(action === '승인' ? '승인했습니다 ✓ 선수에게 안내 메일이 갑니다' : '거절했습니다'); load(true); } });
  }

  // ── 한도 현황 ──
  $('#lFilter').addEventListener('change', renderLimits);
  function filteredContracts() {
    var f = $('#lFilter').value, today = TS.todayKST();
    return D.contracts.filter(function (c) {
      return !f || (f === 'active' && c.start <= today && c.end >= today) || (f === 'warn' && c.rate >= 0.8);
    }).sort(function (a, b) { return b.rate - a.rate; });
  }
  function renderLimits() {
    TS.clear($('#lTable')).appendChild(table([
      { label: '선수', get: function (r) { return athleteName[r.athleteId] ? nameOf(r.athleteId) : h('span', { class: 'rt-warn' }, '⚠ ' + r.athleteId + ' (없는 선수)'); } },
      { label: '계약명', get: function (r) { return r.name; } },
      { label: '계약 기간', get: function (r) { return r.start && r.end ? r.start + ' ~ ' + r.end : h('span', { class: 'rt-warn' }, '⚠ 기간 없음'); } },
      { label: '지원 한도', num: true, get: function (r) { return TS.won(r.limit); } }, { label: '사용액', num: true, get: function (r) { return TS.won(r.used); } },
      { label: '잔여', num: true, get: function (r) { return TS.won(r.remaining); } }, { label: '사용률', num: true, get: function (r) { return rateBadge(r.rate); } }
    ], filteredContracts(), { rowClass: function (r) { return levelOf(r.rate); } }));
  }
  $('#lCsv').addEventListener('click', function () {
    TS.downloadCSV('한도현황_' + TS.todayKST() + '.csv', ['선수ID', '선수', '계약ID', '계약명', '시작일', '종료일', '지원한도', '사용액', '잔여', '사용률(%)'],
      filteredContracts().map(function (c) { return [c.athleteId, nameOf(c.athleteId), c.id, c.name, c.start, c.end, c.limit, c.used, c.remaining, Math.round(c.rate * 100)]; }));
  });

  // ── 대회 기록 ──
  ['#rGroup', '#rAthlete'].forEach(function (id) { $(id).addEventListener('change', renderResults); });
  function filteredResults() {
    var a = $('#rAthlete').value, g = $('#rGroup').value;
    return D.results.filter(function (r) { return !a || r.athleteId === a; }).sort(function (x, y) {
      var kx = g === 'race' ? x.date + x.name : nameOf(x.athleteId) + x.date, ky = g === 'race' ? y.date + y.name : nameOf(y.athleteId) + y.date;
      if (kx !== ky) return g === 'race' ? (kx < ky ? 1 : -1) : (kx < ky ? -1 : 1);
      return x.time < y.time ? -1 : 1;
    });
  }
  function renderResults() {
    var rows = filteredResults(), g = $('#rGroup').value, prev = null;
    var cols = g === 'race'
      ? [{ label: '대회명', get: function (r) { return r.name + ' (' + r.date + ')'; } }, { label: '선수', get: function (r) { return nameOf(r.athleteId); } }]
      : [{ label: '선수', get: function (r) { return nameOf(r.athleteId); } }, { label: '대회명', get: function (r) { return r.name; } }, { label: '일자', get: function (r) { return r.date; } }];
    cols = cols.concat([
      { label: '종목·거리', get: function (r) { return r.distance; } }, { label: '기록', num: true, get: function (r) { return r.time; } },
      { label: '전체', num: true, get: function (r) { return r.rankOverall ? r.rankOverall + '위' : ''; } },
      { label: '부문', num: true, get: function (r) { return r.rankCategory ? r.rankCategory + '위' : ''; } },
      { label: '비고', cls: 'wrap', get: function (r) { return r.note; } }
    ]);
    // 같은 그룹의 첫 칸은 처음에만 표시
    var first = cols[0].get; cols[0] = { label: cols[0].label, get: function (r) { var k = first(r); var v = k === prev ? '' : k; prev = k; return v ? h('b', null, v) : ''; } };
    TS.clear($('#rTable')).appendChild(table(cols, rows));
  }
  $('#rCsv').addEventListener('click', function () {
    TS.downloadCSV('대회기록_' + TS.todayKST() + '.csv', ['대회명', '일자', '선수ID', '선수', '종목·거리', '기록', '전체순위', '부문순위', '비고'],
      filteredResults().map(function (r) { return [r.name, r.date, r.athleteId, nameOf(r.athleteId), r.distance, r.time, r.rankOverall, r.rankCategory, r.note]; }));
  });

  // ── 참가 예정 ──
  $('#eScope').addEventListener('change', renderEntries);
  function groupedEntries() {
    var scope = $('#eScope').value, today = TS.todayKST(), month = today.slice(0, 7), groups = {};
    D.entries.filter(function (e) { return !scope || (scope === 'upcoming' && e.date >= today) || (scope === 'month' && e.date.slice(0, 7) === month); })
      .forEach(function (e) {
        var k = e.date + '|' + e.name.replace(/\s+/g, '');
        groups[k] = groups[k] || { name: e.name, date: e.date, place: e.place, list: [] };
        groups[k].list.push(e);
      });
    return Object.keys(groups).sort().map(function (k) { return groups[k]; });
  }
  function renderEntries() {
    var box = TS.clear($('#eList')), groups = groupedEntries();
    if (!groups.length) { box.appendChild(h('div', { class: 'empty' }, '참가 예정 대회가 없습니다.')); return; }
    groups.forEach(function (g) {
      var conf = g.list.filter(function (e) { return e.confirmed; }).length;
      box.appendChild(h('article', { class: 'card' },
        h('div', { class: 'row' },
          h('div', null, h('div', { class: 'title' }, g.name), h('div', { class: 'muted' }, [g.date, g.place].filter(Boolean).join(' · '))),
          h('span', { class: 'badge dark' }, g.list.length + '명 · 확정 ' + conf)),
        table([
          { label: '선수', get: function (e) { return nameOf(e.athleteId); } }, { label: '종목·거리', get: function (e) { return e.distance; } },
          { label: '참가', get: function (e) { return h('span', { class: 'badge ' + (e.confirmed ? 'ok' : 'warn') }, e.confirmed ? '확정' : '미확정'); } },
          { label: '지원 요청 메모', cls: 'wrap', get: function (e) { return e.memo; } }
        ], g.list)));
    });
  }
  $('#eCsv').addEventListener('click', function () {
    var rows = [];
    groupedEntries().forEach(function (g) { g.list.forEach(function (e) { rows.push([g.name, g.date, e.place, e.athleteId, nameOf(e.athleteId), e.distance, e.confirmed ? 'Y' : 'N', e.memo]); }); });
    TS.downloadCSV('참가예정_' + TS.todayKST() + '.csv', ['대회명', '일자', '장소', '선수ID', '선수', '종목·거리', '참가확정', '지원요청메모'], rows);
  });

  // ── 선수 관리 ──
  function renderAthletes() {
    TS.clear($('#aTable')).appendChild(table([
      { label: '선수ID', get: function (a) { return a.id; } }, { label: '이름', get: function (a) { return a.name; } },
      { label: '연락처', get: function (a) { return a.phone; } }, { label: '주종목', get: function (a) { return a.discipline; } },
      { label: '최근 로그인', get: function (a) { return a.lastLogin ? String(a.lastLogin).slice(0, 10) : ''; } },
      { label: '상태', get: function (a) { return h('span', { class: 'badge ' + (a.status === '비활성' ? '' : 'ok') }, a.status); } },
      { label: '비밀번호', get: function (a) {
          if (a.locked) return h('span', { class: 'badge danger' }, '잠김');
          return a.passwordSet ? h('span', { class: 'badge ok', title: '설정일 ' + a.passwordSetAt }, '설정됨') : h('span', { class: 'badge warn' }, '첫 로그인 전');
        } },
      { label: '', get: function (a) {
          return h('span', { style: 'display:flex;gap:6px' },
            h('button', { class: 'btn small ghost', type: 'button', onclick: function () { editAthlete(a); } }, '수정'),
            h('button', { class: 'btn small danger', type: 'button', onclick: function () { resetPw(a); } }, '비밀번호 초기화'));
        } }
    ], D.athletes, { empty: '등록된 선수가 없습니다.' }));
  }
  function editAthlete(a) {
    if (!D) { TS.toast('데이터를 아직 불러오는 중입니다. 잠시 후 다시 눌러 주세요.', true); load(true); return; }
    a = a || {};
    TS.modalForm({
      title: a.id ? '선수 정보 수정' : '선수 등록',
      fields: [
        { name: 'name', label: '이름', required: true, value: a.name },
        { name: 'phone', label: '연락처', type: 'tel', value: a.phone, validate: function (v) { return /^[0-9\-+ ]{9,20}$/.test(v) ? '' : '연락처 형식을 확인하세요.'; } },
        { name: 'discipline', label: '주종목', type: 'select', value: a.discipline, options: ['', '트레일러닝', '로드러닝', '트레일·로드'] },
        { name: 'status', label: '상태', type: 'select', value: a.status || '활성', options: ['활성', '비활성'] },
        { name: 'memo', label: '메모', type: 'textarea', value: a.memo }
      ],
      onSubmit: function (v) { v.id = a.id; return TS.api('saveAthlete', v); }
    }).then(function (r) {
      if (!r) return;
      TS.toast(a.id ? '저장했습니다 ✓' : '등록했습니다 ✓ 선수가 이름으로 첫 로그인하면 비밀번호를 정합니다');
      load(true);
    });
  }
  function resetPw(a) {
    TS.ask(a.name + ' 선수 비밀번호를 초기화할까요?', '기존 비밀번호로는 더 이상 로그인할 수 없고, 다음 로그인 때 선수가 새로 정합니다.', '초기화', true).then(function (ok) {
      if (!ok) return;
      TS.api('resetPassword', { athleteId: a.id }).then(function () {
        TS.toast(a.name + ' 선수 비밀번호를 초기화했습니다. 다음 로그인 때 새로 정합니다.');
        load(true);
      }).catch(function (e) { TS.toast(e.message, true); });
    });
  }
  $('#addAthlete').addEventListener('click', function () { editAthlete(); });
  $('#aCsv').addEventListener('click', function () {
    TS.downloadCSV('선수목록_' + TS.todayKST() + '.csv', ['선수ID', '이름', '연락처', '주종목', '상태', '등록일', '비밀번호설정', '메모'],
      D.athletes.map(function (a) { return [a.id, a.name, a.phone, a.discipline, a.status, a.createdAt, a.passwordSet ? 'Y' : 'N', a.memo]; }));
  });

  // ── 계약 ──
  function renderContracts() {
    var rows = D.contracts.slice().sort(function (a, b) { return (nameOf(a.athleteId) + a.start).localeCompare(nameOf(b.athleteId) + b.start, 'ko'); });
    TS.clear($('#cTable')).appendChild(table([
      { label: '선수', get: function (c) { return nameOf(c.athleteId); } }, { label: '계약명', get: function (c) { return c.name; } },
      { label: '계약 기간', get: function (c) { return c.start + ' ~ ' + c.end; } }, { label: '지원 한도', num: true, get: function (c) { return TS.won(c.limit); } },
      { label: '', get: function (c) {
          return h('span', { style: 'display:flex;gap:6px' },
            h('button', { class: 'btn small ghost', type: 'button', onclick: function () { editContract(c); } }, '수정'),
            h('button', { class: 'btn small danger', type: 'button', onclick: function () { deleteContract(c); } }, '삭제'));
        } }
    ], rows, { empty: '등록된 계약이 없습니다.' }));
  }
  function editContract(c) {
    if (!D || !D.athletes) { TS.toast('데이터를 아직 불러오는 중입니다. 잠시 후 다시 눌러 주세요.', true); load(true); return; }
    if (!D.athletes.length) { TS.toast('먼저 [선수 등록]으로 선수를 등록하세요.', true); return; }
    c = c || {};
    TS.modalForm({
      title: c.id ? '계약 수정' : '계약 추가',
      fields: [
        { name: 'athleteId', label: '선수', type: 'select', required: true, value: c.athleteId,
          options: [{ value: '', label: '선수를 선택하세요' }].concat(D.athletes.map(function (a) { return { value: a.id, label: a.name + ' (' + a.id + ')' }; })) },
        { name: 'name', label: '계약명', required: true, value: c.name, hint: '예: 2027 앰배서더' },
        { name: 'start', label: '시작일', type: 'date', required: true, value: c.start },
        { name: 'end', label: '종료일', type: 'date', required: true, value: c.end, validate: function (v, all) { return all.start && v < all.start ? '종료일이 시작일보다 빠릅니다.' : ''; } },
        { name: 'limit', label: '지원 한도 (원)', type: 'number', required: true, value: c.limit, attrs: { min: 0, step: 10000, inputmode: 'numeric' },
          validate: function (v) { return Number(v) >= 0 ? '' : '0 이상의 숫자로 입력하세요.'; } },
        { name: 'memo', label: '메모', type: 'textarea', value: c.memo }
      ],
      onSubmit: function (v) { v.id = c.id; return TS.api('saveContract', v); }
    }).then(function (r) { if (r) { TS.toast('저장했습니다 ✓'); load(true); } });
  }
  function deleteContract(c) {
    TS.ask('계약을 삭제할까요?', nameOf(c.athleteId) + ' · ' + c.name, '삭제', true).then(function (ok) {
      if (ok) TS.api('deleteContract', { id: c.id }).then(function () { TS.toast('삭제했습니다'); load(true); }).catch(function (e) { TS.toast(e.message, true); });
    });
  }
  $('#addContract').addEventListener('click', function () { editContract(); });

  // ── 제품·사진 ──
  var P = null;
  function loadProducts(force) {
    prodLoaded = true;
    TS.skeleton($('#pTable'), 3);
    if (force) TS.Cache.drop('adminProducts');
    return TS.cached('adminProducts', { fresh: force ? 0 : 5 * 60 * 1000 }).then(function (d) {
      P = d; if (d.folderUrl) { $('#pFolder').href = d.folderUrl; $('#pFolder').hidden = false; }
      renderProducts();
    }).catch(function (e) { if (!TS.handleAuth(e)) TS.clear($('#pTable')).appendChild(h('div', { class: 'empty' }, e.message)); });
  }
  ['#pFilter'].forEach(function (id) { $(id).addEventListener('change', renderProducts); });
  var pTimer; $('#pSearch').addEventListener('input', function () { clearTimeout(pTimer); pTimer = setTimeout(renderProducts, 150); });
  function filteredProducts() {
    var f = $('#pFilter').value, q = $('#pSearch').value.trim().toUpperCase().replace(/\s+/g, '');
    return P.items.filter(function (p) {
      if (q && [p.code, p.name, p.color, p.colorCode, p.lcode].join('|').toUpperCase().replace(/\s+/g, '').indexOf(q) < 0) return false;
      if (f === 'unreleased') return !!p.hidden;
      if (f === 'none') return !p.img;
      if (f === 'ref') return p.src === '공식몰(참고)';
      if (f) return p.src.indexOf(f) === 0;
      return true;
    }).sort(function (a, b) { return b.stock - a.stock; });
  }
  function fileName(p) { return p.code + (p.colorCode ? '_' + p.colorCode : '') + '.jpg'; }
  function renderProducts() {
    if (!P) return;
    var total = P.items.length, withImg = P.items.filter(function (p) { return p.img; }).length, folder = P.items.filter(function (p) { return p.src === '폴더'; }).length;
    var box = TS.clear($('#pStats'));
    var hiddenN = P.items.filter(function (p) { return p.hidden; }).length;
    [['선수에게 보이는 제품', TS.comma(total - hiddenN)], ['숨김 (공식몰 미공개·시즌)', TS.comma(hiddenN)], ['사진 있음', TS.comma(withImg) + ' (' + (total ? Math.round(withImg / total * 100) : 0) + '%)'], ['사진 없음', TS.comma(total - withImg), total - withImg > 0]]
      .forEach(function (x) { box.appendChild(h('div', { class: 'stat' + (x[2] ? ' alert' : '') }, h('div', { class: 'n' }, x[1]), h('div', { class: 'l' }, x[0]))); });
    var rows = filteredProducts(), shown = rows.slice(0, 300);
    TS.clear($('#pTable')).appendChild(table([
      { label: '사진', get: function (p) { return TS.thumb(p.img, 'sm', p.name, p.src === '공식몰(참고)', true); } },
      { label: '품번', get: function (p) { return p.code; } }, { label: '제품명', cls: 'wrap', get: function (p) { return p.name; } },
      { label: '컬러', get: function (p) { return p.color + (p.colorCode ? ' (' + p.colorCode + ')' : ''); } },
      { label: '가용재고', num: true, get: function (p) { return TS.comma(p.stock); } },
      { label: '출처', get: function (p) { return p.img ? h('span', { class: 'badge ' + (p.src === '폴더' ? 'ok' : p.src === '공식몰(참고)' ? 'warn' : '') }, p.src || '?') : h('span', { class: 'badge danger' }, '없음'); } },
      { label: '올릴 파일 이름', get: function (p) { return h('code', { class: 'copyable', title: '눌러서 복사', onclick: function (e) { copy(fileName(p)); } }, fileName(p)); } },
      { label: '', get: function (p) { return p.hidden ? h('span', { class: 'badge warn' }, '선수에게 숨김 · ' + (p.hidden === true ? '시즌' : p.hidden)) : h('span'); } }
    ], shown, { empty: $('#pFilter').value === 'none' ? '사진이 없는 제품이 없습니다 🎉' : '해당하는 제품이 없습니다.' }));
    if (rows.length > shown.length) $('#pTable').appendChild(h('p', { class: 'muted' }, '재고 많은 순으로 ' + shown.length + '개만 보여 줍니다. 전체는 [사진 필요 목록 CSV]로 받으세요. (전체 ' + TS.comma(rows.length) + '개)'));
  }
  function copy(t) {
    (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(function () { TS.toast('복사했습니다: ' + t); }).catch(function () { TS.toast(t); });
  }
  $('#pCsv').addEventListener('click', function () {
    if (!P) return;
    var rows = P.items.filter(function (p) { return !p.img || p.src === '공식몰(참고)'; }).sort(function (a, b) { return b.stock - a.stock; });
    TS.downloadCSV('사진필요목록_' + TS.todayKST() + '.csv', ['올릴 파일 이름', '품번', '제품명', '컬러', '컬러코드', 'L품번', '가용재고', '지금 상태'],
      rows.map(function (p) { return [fileName(p), p.code, p.name, p.color, p.colorCode, p.lcode, p.stock, p.img ? '참고 사진(컬러 다름)' : '사진 없음']; }));
  });
  $('#pScan').addEventListener('click', function (e) { runTask('images', e.currentTarget, function () { loadProducts(true); }); });

  // ── 공지 ──
  function renderNotices() {
    var box = TS.clear($('#nList')), today = TS.todayKST();
    var list = (D.notices || []).slice().sort(function (a, b) { return a.createdAt < b.createdAt ? 1 : -1; });
    if (!list.length) { box.appendChild(h('div', { class: 'empty' }, '공지가 없습니다. 신청 마감·출고 일정 같은 안내를 선수 페이지에 띄울 수 있습니다.')); return; }
    list.forEach(function (n) {
      var live = (!n.start || n.start <= today) && (!n.end || n.end >= today);
      box.appendChild(h('article', { class: 'card' + (live ? '' : ' dim') },
        h('div', { class: 'row' }, h('div', null, h('div', { class: 'title' }, n.title), h('div', { class: 'muted' }, (n.start || '바로') + ' ~ ' + (n.end || '계속'))),
          h('span', { class: 'badge-stack' }, n.important ? h('span', { class: 'badge danger' }, '중요') : null, h('span', { class: 'badge ' + (live ? 'ok' : '') }, live ? '게시 중' : '게시 안 함'))),
        n.body ? h('p', { class: 'nb' }, n.body) : null,
        h('div', { class: 'form-actions' },
          h('button', { type: 'button', class: 'btn small ghost', onclick: function () { editNotice(n); } }, '수정'),
          h('button', { type: 'button', class: 'btn small danger', onclick: function () {
            TS.ask('공지를 삭제할까요?', n.title, '삭제', true).then(function (ok) { if (ok) TS.api('deleteNotice', { id: n.id }).then(function () { TS.toast('삭제했습니다'); load(true); }).catch(function (e) { TS.toast(e.message, true); }); });
          } }, '삭제'))));
    });
  }
  function editNotice(n) {
    n = n || {};
    TS.modalForm({
      title: n.id ? '공지 수정' : '공지 쓰기',
      fields: [
        { name: 'title', label: '제목', required: true, value: n.title, hint: '예: 12월 제품 신청은 20일까지' },
        { name: 'body', label: '내용', type: 'textarea', value: n.body },
        { name: 'start', label: '게시 시작일', type: 'date', value: n.start, hint: '비우면 바로' },
        { name: 'end', label: '게시 종료일', type: 'date', value: n.end, hint: '비우면 지울 때까지', validate: function (v, all) { return all.start && v < all.start ? '종료일이 시작일보다 빠릅니다.' : ''; } },
        { name: 'important', label: '중요 (선수가 닫을 수 없게 맨 위에 고정)', type: 'checkbox', value: !!n.important }
      ],
      onSubmit: function (v) { v.id = n.id; return TS.api('saveNotice', v); }
    }).then(function (r) { if (r) { TS.toast('저장했습니다 ✓'); load(true); } });
  }
  $('#addNotice').addEventListener('click', function () { editNotice(); });

  // ── 자동 작업 상태 ──
  function renderSys() {
    var m = D.meta || {}, box = TS.clear($('#sysBox'));
    function card(title, lines, btn, task, link) {
      var b = btn ? h('button', { type: 'button', class: 'btn small', onclick: function (e) { runTask(task, e.currentTarget); } }, btn) : null;
      box.appendChild(h('article', { class: 'card' }, h('div', { class: 'title' }, title),
        lines.filter(Boolean).map(function (l) { return h('div', { class: 'muted' }, l); }),
        h('div', { class: 'form-actions' }, link ? h('a', { class: 'btn small ghost', href: link, target: '_blank', rel: 'noopener' }, '열기 ↗') : null, b)));
    }
    card('원드라이브 출고요청 엑셀', [m.shipMode || '', '새 신청 → 메일 → Power Automate → 엑셀 기입 · 초록색 18시 유지 시 출고 확정', m.shipMsg, m.shipSyncAt ? '마지막 확인 ' + m.shipSyncAt : ''], '지금 보내기', 'shipping', m.shippingUrl);
    card('대회 일정 자동 수집', ['매일 새벽 4시', m.racesMsg || '아직 수집 전'], '지금 가져오기', 'races');
    card('제품 사진 폴더', ['1시간마다 자동으로 읽음', m.imgScanAt ? '마지막 읽음 ' + m.imgScanAt : '아직 읽지 않음'], '지금 읽기', 'images', m.imageFolderUrl);
    box.appendChild(h('p', { class: 'muted', style: 'grid-column:1/-1' }, '서버 버전 ' + (m.version || '?') + ' · 자동 작업이 안 돌면 스프레드시트 메뉴 [팀 살로몬] > [③ 자동 작업 켜기] · [전체 점검]'));
  }
  function runTask(task, btn, after) {
    var label = btn.textContent; btn.disabled = true; btn.textContent = '진행 중…';
    TS.api('runTask', { task: task }).then(function (r) {
      TS.toast(r.msg || '완료했습니다 ✓');
      if (after) after(); else load(true);
    }).catch(function (e) { if (!TS.handleAuth(e)) TS.toast(e.message, true); }).then(function () { btn.disabled = false; btn.textContent = label; });
  }

  load();
})();
