/* 선수 개인 페이지 — 서버가 본인 데이터만 내려줍니다 */
(function () {
  'use strict';
  var $ = TS.$, h = TS.h, data = null, races = [];
  var s = TS.Session.get();
  if (!s || s.role !== 'athlete') { location.replace('login.html?next=' + encodeURIComponent('athlete.html' + location.search + location.hash)); return; }

  var params = new URLSearchParams(location.search);
  var pendingRace = params.get('addRace');             // 대회 일정에서 "+ 참가 예정"으로 들어온 경우

  $('#logoutBtn').addEventListener('click', function () { TS.logout('index.html'); });
  TS.tabs(document.querySelector('.tabs'));
  TS.loadRaces().then(function (d) { races = d.races; openPendingRace(); }).catch(function () {});

  ['#ordersBox', '#limitsBox', '#resultsBox', '#entriesBox'].forEach(function (id) { TS.skeleton($(id), 2); });

  /** 캐시가 있으면 즉시 그리고, 서버 응답이 오면 다시 그립니다. */
  function load(force) {
    if (force) TS.Cache.drop('me');
    return TS.cached('me', { maxAge: 6 * 3600 * 1000, onData: function (d) { data = d; renderAll(); } })
      .then(function () { openPendingRace(); TS.prefetch('products', 3 * 60 * 1000); })
      .catch(handleErr);
  }
  function handleErr(e) { if (!TS.handleAuth(e)) TS.toast(e.message, true); }

  function renderAll() {
    $('#hello').textContent = data.profile.name + ' 선수';
    $('#subline').textContent = data.profile.id + (data.profile.discipline ? ' · ' + data.profile.discipline : '');
    renderNotices(); renderSummary(); renderOrders(); renderLimits(); renderResults(); renderEntries(); fillProfile();
    // 첫 화면에서만 카드가 차례로 떠오르고, 이후 새로고침 때는 깜빡이지 않게
    if (!document.body.classList.contains('settled')) setTimeout(function () { document.body.classList.add('settled'); }, 700);
  }

  /** 관리자 공지 (닫으면 이 기기에서 다시 안 보임, 중요 공지는 항상) */
  function renderNotices() {
    var box = TS.clear($('#notices')), hidden = TS.store.get(TS.store.local, 'ts_hidden_notices') || [];
    (data.notices || []).filter(function (n) { return n.important || hidden.indexOf(n.id) < 0; }).forEach(function (n) {
      box.appendChild(h('div', { class: 'notice-card' + (n.important ? ' important' : '') },
        h('div', null, h('b', null, n.title), n.body ? h('div', { class: 'nb' }, n.body) : null,
          n.end ? h('div', { class: 'muted' }, '~ ' + n.end) : null),
        n.important ? null : h('button', { type: 'button', class: 'linkbtn', 'aria-label': '공지 닫기', onclick: function (e) {
          hidden.push(n.id); TS.store.set(TS.store.local, 'ts_hidden_notices', hidden.slice(-50)); e.currentTarget.closest('.notice-card').remove();
        } }, '닫기')));
    });
  }

  function activeContracts() {
    var today = TS.todayKST();
    return data.contracts.filter(function (c) { return c.start <= today && c.end >= today; });
  }

  // ── 한눈에 보기 ──
  function renderSummary() {
    var act = activeContracts(), remain = 0, limit = 0;
    act.forEach(function (c) { remain += c.remaining; limit += c.limit; });
    var open = {}; data.orders.forEach(function (o) { if (o.status === '요청' || o.status === '출고') open[o.orderNo || o.receivedAt] = true; });
    var today = TS.todayKST();
    var next = data.entries.filter(function (e) { return e.date >= today; }).sort(function (a, b) { return a.date < b.date ? -1 : 1; })[0];
    var box = TS.clear($('#summary'));
    [
      [act.length ? TS.wonShort(remain) : '—', act.length ? '잔여 지원 한도' : '진행 중인 계약 없음', remain < 0, 'limits'],
      [Object.keys(open).length + '건', '진행 중인 신청', false, 'orders'],
      [next ? TS.dday(next.date) : '—', next ? next.name : '다가오는 대회 없음', false, 'entries']
    ].forEach(function (x, i) {
      box.appendChild(h('a', { class: 'stat rise' + (x[2] ? ' alert' : ''), href: '#' + x[3], style: '--i:' + i,
        onclick: function (e) { e.preventDefault(); document.querySelector('[data-tab="' + x[3] + '"]').click(); } },
        h('div', { class: 'n' }, x[0]), h('div', { class: 'l' }, x[1])));
    });
  }

  // ── 주문 내역 (접수번호별로 묶음) ──
  var STATUS_BADGE = { '요청': '', '출고': 'accent', '수령': 'ok', '취소': 'danger', '교환': '', '반품': '' };
  var STATUS_LABEL = { '요청': '접수됨', '출고': '배송 중', '수령': '수령 완료', '취소': '취소', '교환': '교환함', '반품': '반품함' };
  var FLOW = ['접수', '출고', '수령'];
  /** 송장이 있으면 배송 중으로 */
  function stOf(o) { return o.status === '요청' && o.tracking ? '출고' : o.status; }
  function renderOrders() {
    var box = TS.clear($('#ordersBox'));
    var groups = {}, order = [];
    data.orders.forEach(function (o) {
      var k = o.orderNo || o.receivedAt;
      if (!groups[k]) { groups[k] = { no: o.orderNo, date: o.date, at: o.receivedAt, items: [] }; order.push(k); }
      groups[k].items.push(o);
    });
    var list = order.map(function (k) { return groups[k]; }).sort(function (a, b) { return a.at < b.at ? 1 : -1; });
    if (!list.length) {
      box.appendChild(h('div', { class: 'empty' }, '주문 내역이 없습니다. ', h('a', { href: 'order.html' }, '제품 신청하기 →')));
      return;
    }
    list.forEach(function (g, i) { box.appendChild(orderCard(g, i)); });
  }
  function orderCard(g, i) {
    var live = g.items.filter(function (o) { return o.status !== '취소'; });
    var statuses = (live.length ? live : g.items).map(stOf);
    var one = statuses.every(function (x) { return x === statuses[0]; }) ? statuses[0] : null;
    var sum = 0; live.forEach(function (o) { sum += o.price * o.qty; });
    var step = one === '수령' ? 2 : one === '출고' ? 1 : one === '요청' ? 0 : -1;
    var waiting = (one === '요청' || one === '출고') && g.no;
    var track = g.items.filter(function (o) { return o.tracking; })[0];
    return h('article', { class: 'card rise', style: '--i:' + Math.min(i, 8) },
      h('div', { class: 'row' },
        h('div', null, h('div', { class: 'title' }, g.date + ' 신청'), h('div', { class: 'muted' }, g.no || '')),
        one ? h('span', { class: 'badge ' + (STATUS_BADGE[one] || '') }, STATUS_LABEL[one] || one) : h('span', { class: 'badge' }, '일부 수령')),
      one && one !== '취소' ? h('ol', { class: 'flow', 'aria-label': '진행 상태' }, FLOW.map(function (f, n) {
        return h('li', { class: n <= step ? 'on' : '' }, f);
      })) : null,
      track ? h('div', { class: 'track' }, h('span', null, (track.courier || '택배') + ' ' + track.tracking),
        h('a', { href: TS.trackingUrl(track.courier, track.tracking), target: '_blank', rel: 'noopener noreferrer' }, '배송 조회 ↗')) : null,
      h('ul', { class: 'lines' }, g.items.map(function (o) {
        var rq = returnOf(o.itemId);
        return h('li', { class: o.status === '취소' && one !== '취소' ? 'dim' : '' },
          h('div', { class: 'cart-item' }, TS.thumb(o.img, 'sm', o.name, false, true),
            h('div', null, h('b', null, o.name), h('div', { class: 'muted' }, [o.code, o.color + ' / ' + o.size, o.qty + '개'].join(' · ')),
              rq ? returnNote(rq) : null)),
          h('div', { class: 'r' }, TS.won(o.price * o.qty),
            !one ? h('span', { class: 'badge ' + (STATUS_BADGE[stOf(o)] || '') }, STATUS_LABEL[stOf(o)] || o.status) : null,
            canReturn(o, rq) ? h('button', { class: 'btn small ghost', type: 'button', onclick: function (e) { askReturn(o, e.currentTarget); } }, '교환·반품') : null));
      })),
      h('div', { class: 'row foot-row' },
        h('span', { class: 'badge ' + (g.items[0].supportType === '지원' ? 'dark' : '') }, g.items[0].supportType || '—'),
        h('b', null, '정상가 합계 ' + TS.won(sum))),
      h('div', { class: 'form-actions' },
        g.no ? h('a', { class: 'btn small ghost', href: 'order.html?reorder=' + encodeURIComponent(g.no) }, '다시 신청') : null,
        waiting && one === '요청' ? h('button', { class: 'btn small ghost danger', type: 'button', onclick: function (e) { cancelOrder(g, e.currentTarget); } }, '신청 취소') : null,
        waiting ? h('button', { class: 'btn small primary', type: 'button', onclick: function (e) { confirmReceived(g, e.currentTarget); } }, '받았어요') : null)
    );
  }
  // ── 교환·반품 ──
  var RT_LABEL = { '요청': '요청함 · 확인 중', '승인': '승인됨', '완료': '처리 완료', '거절': '거절됨', '취소': '요청 취소' };
  var RT_BADGE = { '요청': 'warn', '승인': 'accent', '완료': 'ok', '거절': 'danger', '취소': '' };
  /** 이 제품의 가장 최근 교환·반품 요청 */
  function returnOf(itemId) {
    var list = (data.returns || []).filter(function (r) { return r.itemId === itemId; });
    list.sort(function (a, b) { return a.at < b.at ? 1 : -1; });
    return list[0] || null;
  }
  function canReturn(o, rq) {
    var st = stOf(o);
    if (st !== '출고' && st !== '수령') return false;
    if (rq && (rq.status === '요청' || rq.status === '승인')) return false;
    var base = String(o.receivedConfirmedAt || o.shippedAt || o.date).slice(0, 10);
    return (Date.parse(TS.todayKST()) - Date.parse(base)) / 864e5 <= (data.returnDays || 30);
  }
  function returnNote(rq) {
    if (rq.status === '취소') return null;
    var what = rq.type === '교환' ? rq.curSize + ' → ' + rq.size + ' 교환' : '반품';
    return h('div', { class: 'rt-note' },
      h('span', { class: 'badge ' + (RT_BADGE[rq.status] || '') }, what + ' ' + (RT_LABEL[rq.status] || rq.status)),
      rq.guide ? h('div', { class: 'muted' }, (rq.status === '거절' ? '사유: ' : '안내: ') + rq.guide) : null,
      rq.newOrderNo ? h('div', { class: 'muted' }, '교환 제품 접수번호 ' + rq.newOrderNo) : null,
      rq.status === '요청' ? h('button', { class: 'linkish', type: 'button', onclick: function (e) { cancelReturn(rq, e.currentTarget); } }, '요청 취소') : null);
  }
  function askReturn(o, btn) {
    btn.disabled = true;
    TS.api('returnSizes', { itemId: o.itemId }).then(function (res) {
      btn.disabled = false;
      var sizes = res.sizes || [];
      var types = sizes.length ? [{ value: '교환', label: '사이즈 교환' }, { value: '반품', label: '반품' }] : [{ value: '반품', label: '반품' }];
      return TS.modalForm({
        title: '교환·반품 신청',
        intro: o.name + ' · ' + o.color + ' / ' + o.size + ' · ' + o.qty + '개' + (sizes.length ? '' : ' — 지금 바꿀 수 있는 다른 사이즈 재고가 없어 반품만 신청할 수 있어요.'),
        submitLabel: '신청',
        fields: [
          { name: 'type', label: '종류', type: 'select', options: types, value: types[0].value },
          { name: 'size', label: '바꿀 사이즈 (교환일 때)', type: 'select', options: [{ value: '', label: sizes.length ? '선택' : '없음' }].concat(sizes.map(function (z) { return { value: z, label: z }; })),
            validate: function () { return ''; } },
          { name: 'reason', label: '사유', type: 'select', options: data.returnReasons || ['사이즈가 맞지 않음', '제품 불량', '다른 제품이 옴', '기타'] },
          { name: 'memo', label: '메모 (선택)', type: 'textarea', hint: '불량이면 어디가 어떤지 적어 주세요.' }
        ],
        onSubmit: function (v) {
          if (v.type === '교환' && !v.size) return Promise.reject(new Error('바꿀 사이즈를 고르세요.'));
          if (v.reason === '기타' && !v.memo) return Promise.reject(new Error('기타 사유를 메모에 적어 주세요.'));
          return TS.api('requestReturn', { itemId: o.itemId, type: v.type, size: v.type === '교환' ? v.size : '', reason: v.reason, memo: v.memo });
        }
      });
    }).then(function (r) {
      if (r) { TS.toast('신청했습니다 ✓ 담당자가 확인 후 안내드려요'); load(true); }
    }).catch(function (e) {
      btn.disabled = false;
      if (/알 수 없는 요청/.test(e.message)) TS.toast('서버가 아직 예전 버전입니다. 담당자에게 알려 주세요.', true);
      else handleErr(e);
    });
  }
  function cancelReturn(rq, btn) {
    TS.ask('교환·반품 요청을 취소할까요?', '취소한 뒤에도 다시 신청할 수 있어요.', '요청 취소', true).then(function (ok) {
      if (!ok) return;
      btn.disabled = true;
      TS.api('cancelReturn', { id: rq.id }).then(function () { TS.toast('요청을 취소했습니다'); load(true); })
        .catch(function (e) { btn.disabled = false; handleErr(e); });
    });
  }

  function confirmReceived(g, btn) {
    TS.ask('제품을 모두 받으셨나요?', g.no + ' 신청이 "수령 완료"로 바뀝니다.', '네, 받았어요').then(function (ok) { if (ok) doConfirm(g, btn); });
  }
  function doConfirm(g, btn) {
    btn.disabled = true;
    TS.api('confirmReceived', { orderNo: g.no }).then(function () {
      TS.toast('수령 완료로 바꿨습니다 ✓'); load(true);
    }).catch(function (e) {
      btn.disabled = false;
      if (/알 수 없는 요청/.test(e.message)) TS.toast('서버가 아직 예전 버전입니다. 담당자에게 알려 주세요.', true);
      else handleErr(e);
    });
  }
  function cancelOrder(g, btn) {
    TS.ask('신청을 취소할까요?', g.no + ' 신청 전체가 취소됩니다. 되돌릴 수 없습니다.', '신청 취소', true).then(function (ok) { if (ok) doCancel(g, btn); });
  }
  function doCancel(g, btn) {
    btn.disabled = true;
    TS.api('cancelMyOrder', { orderNo: g.no }).then(function () {
      TS.toast('신청을 취소했습니다'); load(true);
    }).catch(function (e) {
      btn.disabled = false;
      if (/알 수 없는 요청/.test(e.message)) TS.toast('지금은 화면에서 취소할 수 없습니다. 담당자에게 취소를 요청해 주세요.', true);
      else handleErr(e);
    });
  }

  // ── 잔여 한도 ──
  function renderLimits() {
    var box = TS.clear($('#limitsBox')), today = TS.todayKST();
    if (!data.contracts.length) { box.appendChild(h('div', { class: 'empty' }, '등록된 계약이 없습니다.')); return; }
    var list = data.contracts.slice().sort(function (a, b) {
      var aa = a.end >= today ? 0 : 1, bb = b.end >= today ? 0 : 1;
      return aa - bb || (a.start < b.start ? 1 : -1);
    });
    list.forEach(function (c, i) {
      var level = c.rate > 1 ? 'danger' : c.rate >= 0.8 ? 'warn' : '';
      var ended = c.end < today, notYet = c.start > today;
      var meter = h('span', { style: 'width:0' });
      box.appendChild(h('article', { class: 'card rise' + (ended ? ' dim' : ''), style: '--i:' + i },
        h('div', { class: 'row' }, h('div', { class: 'title' }, c.name),
          h('span', { class: 'badge ' + (ended ? '' : level) }, ended ? '종료' : notYet ? '시작 전' : '사용률 ' + TS.pct(c.rate))),
        h('div', { class: 'muted' }, '계약 기간 ' + c.start + ' ~ ' + c.end),
        h('div', { class: 'meter ' + level, role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': Math.round(c.rate * 100), 'aria-label': c.name + ' 사용률' }, meter),
        h('div', { class: 'amounts' },
          h('div', null, h('span', null, '지원 한도'), h('b', null, TS.won(c.limit))),
          h('div', null, h('span', null, '사용액'), h('b', null, TS.won(c.used))),
          h('div', null, h('span', null, '잔여 한도'), h('b', { style: c.remaining < 0 ? 'color:var(--danger)' : '' }, TS.won(c.remaining))))
      ));
      requestAnimationFrame(function () { requestAnimationFrame(function () { meter.style.width = Math.min(100, Math.round(c.rate * 100)) + '%'; }); });
    });
    box.appendChild(h('p', { class: 'muted', style: 'grid-column:1/-1' }, '사용액 = 계약 기간 안에 신청한 "지원" 주문의 정상가 × 수량 합계 (취소 제외)'));
  }

  // ── 대회 기록 ──
  function renderResults() {
    var box = TS.clear($('#resultsBox'));
    var list = data.results.slice().sort(function (a, b) { return a.date < b.date ? 1 : -1; });
    if (!list.length) { box.appendChild(h('div', { class: 'empty' }, '아직 입력한 기록이 없습니다. 대회를 마치면 [기록 추가]로 남겨 주세요.')); return; }
    list.forEach(function (r, i) {
      box.appendChild(h('article', { class: 'card rise', style: '--i:' + Math.min(i, 8) },
        h('div', { class: 'row' },
          h('div', null, h('div', { class: 'title' }, r.name), h('div', { class: 'muted' }, r.date + ' · ' + r.distance)),
          h('div', { class: 'title', style: 'font-variant-numeric:tabular-nums' }, r.time)),
        h('div', { class: 'meta' },
          h('span', null, '전체 ', h('b', null, r.rankOverall ? r.rankOverall + '위' : '—')),
          h('span', null, '부문 ', h('b', null, r.rankCategory ? r.rankCategory + '위' : '—')),
          r.note ? h('span', null, r.note) : null),
        h('div', { class: 'form-actions' },
          h('button', { class: 'btn small ghost', type: 'button', onclick: function () { editResult(r); } }, '수정'),
          h('button', { class: 'btn small danger', type: 'button', onclick: function () { remove('deleteResult', r.id, r.name); } }, '삭제'))
      ));
    });
  }

  /** "31245" · "3:12:45" · "3.12.45" → "03:12:45" */
  function normTime(v) {
    var t = String(v || '').trim().replace(/[.\s시분초h'"m]+/gi, ':').replace(/:+$/, '');
    if (/^\d{5,6}$/.test(t)) t = t.padStart(6, '0').replace(/^(\d\d)(\d\d)(\d\d)$/, '$1:$2:$3');
    var m = t.match(/^(\d{1,3}):(\d{1,2}):(\d{1,2})$/);
    return m ? (m[1].length < 2 ? '0' + m[1] : m[1]) + ':' + ('0' + m[2]).slice(-2) + ':' + ('0' + m[3]).slice(-2) : String(v || '').trim();
  }

  function editResult(r) {
    r = r || {};
    TS.modalForm({
      title: r.id ? '대회 기록 수정' : '대회 기록 추가',
      fields: [
        { name: 'name', label: '대회명', required: true, value: r.name },
        { name: 'date', label: '일자', type: 'date', required: true, value: r.date },
        { name: 'distance', label: '종목·거리', required: true, value: r.distance, hint: '예: 트레일 50K, 풀코스' },
        { name: 'time', label: '기록', required: true, value: r.time, normalize: normTime, hint: '예: 03:12:45 (숫자만 031245 로 입력해도 됩니다)',
          attrs: { inputmode: 'numeric', placeholder: '03:12:45' },
          validate: function (v) { return /^\d{1,3}:[0-5]\d:[0-5]\d$/.test(v) ? '' : '시:분:초 형식으로 입력하세요. (예: 03:12:45)'; } },
        { name: 'rankOverall', label: '전체 순위', type: 'number', value: r.rankOverall, attrs: { min: 1, inputmode: 'numeric' } },
        { name: 'rankCategory', label: '부문 순위', type: 'number', value: r.rankCategory, attrs: { min: 1, inputmode: 'numeric' } },
        { name: 'note', label: '비고', type: 'textarea', value: r.note }
      ],
      onSubmit: function (v) { v.id = r.id; return TS.api('saveResult', v); }
    }).then(function (res) { if (res) { TS.toast('저장했습니다 ✓'); load(true); } });
  }

  // ── 참가 예정 대회 (다가오는 / 지난 대회) ──
  function renderEntries() {
    var box = TS.clear($('#entriesBox')), today = TS.todayKST();
    var list = data.entries.slice().sort(function (a, b) { return a.date < b.date ? -1 : 1; });
    if (!list.length) { box.appendChild(h('div', { class: 'empty', style: 'margin-top:16px' }, '참가 예정 대회가 없습니다. [대회 목록에서 추가]를 눌러 보세요.')); return; }
    var up = list.filter(function (e) { return e.date >= today; }), past = list.filter(function (e) { return e.date < today; }).reverse();
    if (up.length) box.appendChild(h('div', { class: 'list cols2' }, up.map(function (e, i) { return entryCard(e, i, false); })));
    if (past.length) {
      box.appendChild(h('h2', null, '지난 대회 ', h('span', { class: 'muted' }, '기록을 남겨 주세요')));
      box.appendChild(h('div', { class: 'list cols2' }, past.map(function (e, i) { return entryCard(e, i, true); })));
    }
  }
  function hasResult(e) {
    return data.results.some(function (r) { return r.date === e.date && r.name.replace(/\s+/g, '') === e.name.replace(/\s+/g, ''); });
  }
  function teamOf(e) {
    var t = data.team || {};
    return (e.raceId && t['id:' + e.raceId]) || t['n:' + e.date + '|' + TS.raceKey(e.name)] || 0;
  }
  function entryCard(e, i, past) {
    var done = past && hasResult(e), team = teamOf(e);
    return h('article', { class: 'card rise', style: '--i:' + Math.min(i, 8) },
      h('div', { class: 'row' },
        h('div', null, h('div', { class: 'title' }, e.name), h('div', { class: 'muted' }, [e.date, e.place, e.distance].filter(Boolean).join(' · '))),
        past ? h('span', { class: 'badge ' + (done ? 'ok' : 'warn') }, done ? '기록 입력됨' : '기록 미입력')
             : h('span', { class: 'badge-stack' }, h('span', { class: 'badge dark' }, TS.dday(e.date)), h('span', { class: 'badge ' + (e.confirmed ? 'ok' : 'warn') }, e.confirmed ? '참가 확정' : '미확정'))),
      !past && team > 1 ? h('div', { class: 'muted' }, '팀 살로몬 ' + team + '명 참가 예정') : null,
      e.memo ? h('div', { class: 'notice' }, '지원 요청: ' + e.memo) : null,
      h('div', { class: 'form-actions' },
        past && !done ? h('button', { class: 'btn small primary', type: 'button', onclick: function () {
          editResult({ name: e.name, date: e.date, distance: e.distance });
        } }, '기록 입력') : null,
        h('button', { class: 'btn small ghost', type: 'button', onclick: function () { editEntry(e); } }, '수정'),
        h('button', { class: 'btn small danger', type: 'button', onclick: function () { remove('deleteEntry', e.id, e.name); } }, '삭제'))
    );
  }

  function editEntry(e) {
    e = e || {};
    TS.modalForm({
      title: e.id ? '참가 예정 대회 수정' : '참가 예정 대회 추가',
      fields: [
        { name: 'name', label: '대회명', required: true, value: e.name },
        { name: 'date', label: '일자', type: 'date', required: true, value: e.date },
        { name: 'place', label: '장소', value: e.place, hint: '예: 대한민국 · 제주' },
        { name: 'distance', label: '종목·거리', required: true, value: e.distance, type: e.options && e.options.length > 1 ? 'select' : 'text',
          options: e.options },
        { name: 'confirmed', label: '참가 확정', type: 'checkbox', value: e.confirmed },
        { name: 'memo', label: '필요한 지원 요청 메모', type: 'textarea', value: e.memo, hint: '예: 참가비 지원, 장비, 숙박 등' }
      ],
      onSubmit: function (v) { v.id = e.id; v.raceId = e.raceId || ''; return TS.api('saveEntry', v); }
    }).then(function (res) { if (res) { TS.toast('저장했습니다 ✓'); load(true); } });
  }
  function entryFromRace(r) {
    return { raceId: r.id, name: r.name, date: r.date, place: [r.country, r.city].filter(Boolean).join(' · '),
             distance: (r.distances || [])[0] || '', options: r.distances || [] };
  }

  function pickRace() {
    if (!races.length) { TS.toast('불러온 대회 일정이 없습니다. 직접 입력해 주세요.', true); return; }
    var taken = {}; (data ? data.entries : []).forEach(function (e) { if (e.raceId) taken[e.raceId] = true; });
    TS.modalForm({
      title: '대회 목록에서 선택',
      submitLabel: '다음',
      fields: [{ name: 'raceId', label: '대회', type: 'select', required: true,
        options: [{ value: '', label: '대회를 선택하세요' }].concat(races.filter(function (r) { return !taken[r.id]; }).map(function (r) {
          return { value: r.id, label: r.date.slice(5).replace('-', '/') + ' · ' + r.name + ' (' + [r.country, r.city].filter(Boolean).join(' ') + ')' };
        })) }],
      onSubmit: function (v) { return v; }
    }).then(function (v) {
      if (!v) return;
      var r = races.filter(function (x) { return x.id === v.raceId; })[0];
      if (r) editEntry(entryFromRace(r));
    });
  }

  /** 대회 일정 화면에서 넘어온 대회를 바로 입력 창으로 */
  function openPendingRace() {
    if (!pendingRace || !data || !races.length) return;
    var id = pendingRace; pendingRace = null;
    setTimeout(function () { try { history.replaceState(null, '', 'athlete.html#entries'); } catch (x) {} }, 800);
    var r = races.filter(function (x) { return x.id === id; })[0];
    if (!r) return;
    if (data.entries.some(function (e) { return e.raceId === id; })) { TS.toast('이미 참가 예정에 있는 대회입니다.'); return; }
    editEntry(entryFromRace(r));
  }

  function remove(action, id, name) {
    TS.ask('삭제할까요?', '"' + name + '"', '삭제', true).then(function (ok) {
      if (ok) TS.api(action, { id: id }).then(function () { TS.toast('삭제했습니다'); load(true); }).catch(handleErr);
    });
  }

  // ── 내 정보: 연락처 · 기본 배송지 · 비밀번호 변경 ──
  var profileFilled = false;
  function fillProfile() {
    if (profileFilled && document.activeElement && document.activeElement.closest && document.activeElement.closest('#profileForm')) return;
    var p = data.profile; profileFilled = true;
    $('#pfPhone').value = p.phone || ''; $('#pfZip').value = p.zip || ''; $('#pfAddr').value = p.address || '';
    $('#pfEmail').value = p.email || ''; $('#pfNotify').checked = p.notify !== false;
  }
  function formErr(form, msg) { var e = form.querySelector('.err'); e.textContent = msg || ''; e.hidden = !msg; if (msg) TS.animate(e, 'shake'); }
  $('#pfFind').addEventListener('click', function () { TS.findAddress(function (a) { $('#pfZip').value = a.zip; $('#pfAddr').value = a.address + ' '; $('#pfAddr').focus(); }); });
  $('#pfPhone').addEventListener('blur', function () { $('#pfPhone').value = TS.phoneFmt($('#pfPhone').value) || $('#pfPhone').value; });
  $('#profileForm').addEventListener('submit', function (e) {
    e.preventDefault(); var f = e.target, btn = f.querySelector('[type=submit]');
    var v = { phone: TS.phoneFmt($('#pfPhone').value) || $('#pfPhone').value.trim(), zip: $('#pfZip').value.trim(), address: $('#pfAddr').value.trim(),
              email: $('#pfEmail').value.trim(), notify: $('#pfNotify').checked };
    if (v.phone && !/^[0-9\-+ ]{9,20}$/.test(v.phone)) return formErr(f, '연락처를 정확히 입력하세요.');
    if (v.address && !v.zip) return formErr(f, '[주소 검색]으로 우편번호와 주소를 입력하세요.');
    if (v.email && !/^[^\s@<>"']+@[^\s@<>"']+\.[A-Za-z]{2,}$/.test(v.email)) return formErr(f, '이메일을 정확히 입력하세요.');
    formErr(f, ''); btn.disabled = true;
    TS.api('saveProfile', v).then(function () { TS.toast('저장했습니다 ✓ 다음 신청부터 자동으로 채워집니다'); load(true); })
      .catch(function (x) { if (!TS.handleAuth(x)) formErr(f, x.message); }).then(function () { btn.disabled = false; });
  });
  ['#pinNow', '#pinNew', '#pinNew2'].forEach(function (id) { $(id).addEventListener('input', function (e) { e.target.value = e.target.value.replace(/\D/g, '').slice(0, 6); }); });
  $('#pinForm').addEventListener('submit', function (e) {
    e.preventDefault(); var f = e.target, btn = f.querySelector('[type=submit]');
    var now = $('#pinNow').value, nw = $('#pinNew').value;
    if (!/^\d{6}$/.test(now)) return formErr(f, '지금 비밀번호 6자리를 입력하세요.');
    var m = TS.validPin(nw); if (m) return formErr(f, m);
    if (nw !== $('#pinNew2').value) return formErr(f, '새 비밀번호 확인이 일치하지 않습니다.');
    formErr(f, ''); btn.disabled = true;
    TS.api('changePin', { pin: now, newPin: nw }).then(function (r) {
      if (r && r.token) TS.Session.setToken(r.token);
      f.reset(); TS.toast('비밀번호를 바꿨습니다 ✓');
    }).catch(function (x) { if (!TS.handleAuth(x)) formErr(f, x.message); }).then(function () { btn.disabled = false; });
  });

  $('#addResult').addEventListener('click', function () { editResult(); });
  $('#addEntry').addEventListener('click', function () { editEntry(); });
  $('#addEntryFromList').addEventListener('click', pickRace);
  load();
})();
