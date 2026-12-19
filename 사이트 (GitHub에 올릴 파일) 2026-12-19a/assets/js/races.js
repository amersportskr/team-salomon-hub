/* 첫 화면: 대회 일정 보드 */
(function () {
  'use strict';
  var h = TS.h, state = { region: 'domestic', type: 'all', q: '', races: [], loaded: false };
  var TYPE_LABEL = { trail: '트레일러닝', road: '로드러닝' };
  var MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
  var DAYS = ['일', '월', '화', '수', '목', '금', '토'];
  var s = TS.Session.get(), isAthlete = s && s.role === 'athlete';

  TS.warmUp();
  if (isAthlete) TS.prefetch('me', 60 * 1000);            // 내 페이지를 바로 열 수 있게 미리 받아 둠
  TS.skeleton(TS.$('#raceList'), 4, 'race-skel');

  TS.tabs(document.querySelector('.tabs'), function (name) { state.region = name; render(); });
  document.querySelectorAll('.chip').forEach(function (c) {
    c.addEventListener('click', function () {
      state.type = c.dataset.type;
      document.querySelectorAll('.chip').forEach(function (x) { x.setAttribute('aria-pressed', String(x === c)); });
      render();
    });
  });

  var qTimer;
  TS.$('#raceSearch').addEventListener('input', function (e) { clearTimeout(qTimer); qTimer = setTimeout(function () { state.q = e.target.value.trim().toLowerCase(); render(); }, 120); });

  TS.loadRaces().then(function (d) {
    state.races = d.races; state.loaded = true;
    TS.$('#updated').textContent = '마지막 업데이트: ' + (d.lastUpdated || '—');
    render();
  }).catch(function (e) {
    TS.clear(TS.$('#raceList')).appendChild(h('div', { class: 'empty' }, e.message));
  });

  /** 이미 참가 예정에 넣은 대회 (캐시에 있을 때만, 서버 호출 없음) */
  function myRaceIds() {
    var me = isAthlete && TS.Cache.peek('me'), ids = {};
    if (me && me.entries) me.entries.forEach(function (e) { if (e.raceId) ids[e.raceId] = true; ids['n:' + e.date + '|' + TS.raceKey(e.name)] = true; });
    return ids;
  }
  /** 팀 살로몬 참가 예정 인원 (로그인한 선수에게만, 숫자만) */
  function teamCount(r) {
    var me = isAthlete && TS.Cache.peek('me'), t = (me && me.team) || {};
    return t['id:' + r.id] || t['n:' + r.date + '|' + TS.raceKey(r.name)] || 0;
  }
  /** 접수 상태: 접수 중 / 접수 예정 / 마감 */
  function regState(r) {
    var g = r.registration, today = TS.todayKST();
    if (!g || (!g.start && !g.end)) return '';
    if (g.start && today < g.start) return 'soon';
    if (g.end && today > g.end) return 'closed';
    return 'open';
  }

  function render() {
    if (!state.loaded) return;
    var list = TS.clear(TS.$('#raceList'));
    var mine = myRaceIds();
    var items = state.races.filter(function (r) {
      if (r.region !== state.region) return false;
      if (state.type === 'open') { if (regState(r) !== 'open') return false; }
      else if (state.type !== 'all' && r.type !== state.type) return false;
      if (state.q && [r.name, r.country, r.city, (r.distances || []).join(' ')].join(' ').toLowerCase().indexOf(state.q) < 0) return false;
      return true;
    });
    if (!items.length) {
      list.appendChild(h('div', { class: 'empty fade-in', style: 'margin-top:16px' }, state.q || state.type === 'open' ? '조건에 맞는 대회가 없습니다.' : '아직 발표된 대회 일정이 없습니다. 매일 새벽 자동으로 업데이트됩니다.'));
      return;
    }
    var month = '';
    items.forEach(function (r, i) {
      var m = r.date.slice(0, 7);
      if (m !== month) { month = m; list.appendChild(h('div', { class: 'month-head' }, m.slice(0, 4) + '년 ' + Number(m.slice(5)) + '월')); }
      list.appendChild(row(r, i, mine[r.id] || mine['n:' + r.date + '|' + TS.raceKey(r.name)]));
    });
  }

  function row(r, i, joined) {
    var d = new Date(r.date + 'T12:00:00Z');
    var reg = r.registration || {};
    var regText = reg.start || reg.end ? short(reg.start) + ' – ' + short(reg.end) : '링크 참고';
    var period = r.endDate && r.endDate !== r.date ? r.date.slice(5).replace('-', '.') + ' – ' + r.endDate.slice(5).replace('-', '.') : null;
    var link = /^https?:\/\//.test(r.url || '') ? h('a', { href: r.url, target: '_blank', rel: 'noopener noreferrer' },
      /trailrunners\.kr|ultraracecalendar|marathongo/.test(r.url) ? '대회 정보 ↗' : '공식 사이트 ↗') : null;
    var action = !isAthlete ? null
      : joined ? h('span', { class: 'badge ok' }, '참가 예정')
      : h('a', { class: 'add-entry', href: 'athlete.html?addRace=' + encodeURIComponent(r.id) + '#entries' }, '+ 참가 예정');
    return h('article', { class: 'race rise', style: '--i:' + Math.min(i, 10) },
      h('div', { class: 'race-date', 'aria-label': r.date },
        h('div', { class: 'm' }, MONTHS[d.getUTCMonth()]),
        h('div', { class: 'd' }, String(d.getUTCDate())),
        h('div', { class: 'w' }, d.getUTCFullYear() + ' · ' + DAYS[d.getUTCDay()])),
      h('div', null,
        h('div', { class: 'race-title' },
          h('b', null, r.name),
          h('span', { class: 'badge ' + (r.type === 'trail' ? 'dark' : '') }, TYPE_LABEL[r.type] || r.type)),
        h('div', { class: 'race-sub' }, [r.country, r.city].filter(Boolean).join(' · ') + (period ? '  ·  ' + period : '') + '  ·  ' + TS.dday(r.date)),
        h('div', { class: 'race-info' },
          h('span', null, '거리 ', h('b', null, (r.distances || []).join(' / ') || '미확정')),
          h('span', null, '접수 ', h('b', null, regText)),
          regState(r) === 'open' ? h('span', { class: 'badge ok' }, '접수 중') : regState(r) === 'soon' ? h('span', { class: 'badge accent' }, '접수 예정') : regState(r) === 'closed' ? h('span', { class: 'badge' }, '접수 마감') : null,
          teamCount(r) ? h('span', { class: 'badge dark' }, '팀 ' + teamCount(r) + '명') : null),
        r.memo ? h('div', { class: 'race-memo' }, r.memo) : null,
        h('div', { class: 'race-foot' },
          h('span', null, (r.status === '미확정' ? h('span', { class: 'badge warn', style: 'margin-right:6px' }, '미확정') : null),
            '출처 ' + (r.source || '—') + ' · ' + (r.updatedAt || '—')),
          h('span', { class: 'race-actions' }, action, link)))
    );
  }
  function short(iso) { return iso ? iso.slice(2).replace(/-/g, '.') : '?'; }
})();
