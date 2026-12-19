/* 제품 검색: 한글 입력 → 영문 제품명 매칭 + 추천 순위
 * - KO_DICT: 한글 검색어 → 영문 제품명 단어. 자주 쓰는 살로몬 모델명·품목·색상을 담았습니다.
 *   새 단어는 여기에 한 줄 추가하거나, 스프레드시트 [한글검색어] 탭에 제품별로 적으면 됩니다.
 */
(function () {
  'use strict';
  var KO_DICT = {
    // 모델명 (러닝·트레일)
    '스피드크로스': 'SPEEDCROSS', '스크': 'SPEEDCROSS', '에스랩': 'S/LAB', '슬랩': 'S/LAB', '에스 랩': 'S/LAB',
    '울트라': 'ULTRA', '글라이드': 'GLIDE', '에어로': 'AERO', '센스': 'SENSE', '라이드': 'RIDE', '펄사': 'PULSAR', '펄사르': 'PULSAR',
    '제네시스': 'GENESIS', '썬더크로스': 'THUNDERCROSS', '선더크로스': 'THUNDERCROSS', '알파크로스': 'ALPHACROSS',
    '슈퍼크로스': 'SUPERCROSS', '와일드크로스': 'WILDCROSS', '엑스울트라': 'X ULTRA', '엑스티식스': 'XT-6', '엑스티6': 'XT-6',
    '엑스티': 'XT', '엑스에이': 'XA', '프로': 'PRO', '판타즘': 'PHANTASM', '팬텀즘': 'PHANTASM', '프리딕트': 'PREDICT',
    '하이펄스': 'HYPULSE', '크로스시즌': 'CROSS SEASON', '크로스': 'CROSS', '시즌': 'SEASON', '트레일': 'TRAIL', '로드': 'ROAD', '러닝': 'RUN', '런': 'RUN', '고어텍스': 'GORE-TEX', '고텍': 'GTX', '아웃라인': 'OUTLINE',
    '아웃펄스': 'OUTPULSE', '엘리베이트': 'ELEVATE', '익스플로어': 'EXPLORE', '브리즈': 'BREEZE', '테크': 'TECH',
    '어드밴스드스킨': 'ADV SKIN', '어드밴스스킨': 'ADV SKIN', '어드벤스스킨': 'ADV SKIN', '어드밴스드': 'ADV', '스킨': 'SKIN',
    '액티브스킨': 'ACTIVE SKIN', '액티브': 'ACTIVE', '보나티': 'BONATTI', '아질': 'AGILE', '아자일': 'AGILE',
    // 스키·기타 모델
    '레드스터': 'REDSTER', '시프트': 'SHIFT', '스탠스': 'STANCE', '호크스': 'HAWX', '혹스': 'HAWX', '매그나': 'MAGNA',
    '아이콘': 'ICON', '드라이버': 'DRIVER', '클라우드': 'CLOUD', '사이트': 'SIGHT', '스테레오': 'STEREO', '포토': 'PHOTO',
    '바이저': 'VISOR', '주니어': 'JR', '마운틴': 'MTN', '헬멧': 'HELMET', '고글': 'GOGGLE', '부츠': 'BOOT',
    // 품목
    '베스트': 'VEST', '조끼': 'VEST', '세트': 'SET', '플라스크': 'FLASK', '물통': 'FLASK', '소프트플라스크': 'SOFT FLASK',
    '벨트': 'BELT', '폴': 'POLE', '스틱': 'POLE', '캡': 'CAP', '모자': 'CAP', '햇': 'HAT', '비니': 'BEANIE', '헤드밴드': 'HEADBAND',
    '양말': 'SOCK', '삭스': 'SOCK', '쇼츠': 'SHORT', '반바지': 'SHORT', '타이즈': 'TIGHT', '타이츠': 'TIGHT', '레깅스': 'TIGHT',
    '티셔츠': 'TEE', '반팔': 'TEE', '긴팔': 'LS', '싱글렛': 'SINGLET', '나시': 'SINGLET', '민소매': 'SINGLET',
    '자켓': 'JACKET', '재킷': 'JACKET', '후디': 'HOOD', '후드': 'HOOD', '팬츠': 'PANT', '바지': 'PANT', '장갑': 'GLOVE', '글러브': 'GLOVE',
    '가방': 'BAG', '백팩': 'PACK', '팩': 'PACK', '슈즈': 'SHOE',
    // 색상
    '블랙': 'BLACK', '검정': 'BLACK', '검은': 'BLACK', '화이트': 'WHITE', '흰': 'WHITE', '하양': 'WHITE', '레드': 'RED', '빨강': 'RED',
    '블루': 'BLUE', '파랑': 'BLUE', '그린': 'GREEN', '초록': 'GREEN', '그레이': 'GREY', '회색': 'GREY', '네이비': 'NAVY', '남색': 'NAVY',
    '오렌지': 'ORANGE', '주황': 'ORANGE', '옐로우': 'YELLOW', '노랑': 'YELLOW', '핑크': 'PINK', '퍼플': 'PURPLE', '보라': 'PURPLE',
    '베이지': 'BEIGE', '브라운': 'BROWN', '갈색': 'BROWN', '실버': 'SILVER', '골드': 'GOLD', '카키': 'KHAKI', '올리브': 'OLIVE',
    '민트': 'MINT', '아이보리': 'IVORY', '어소트': 'ASSORTMENT'
  };
  /** 출고계획서(SS25~FW26) 실제 영문 제품명에서 뽑은 단어. 값의 | 는 "둘 중 하나" (예: 자켓 → JACKET 또는 JKT) */
  var KO_EXTRA = {
    '가디건': 'CARDIGAN', '각반': 'GAITERS', '게이터': 'GAITERS', '고어텍스': 'GORE-TEX|GORETEX', '골덴': 'CORDUROY', '그라데이션': 'GRADIENT', '그라벨': 'GRAVEL',
    '그래디언트': 'GRADIENT', '그래벨': 'GRAVEL', '그래블': 'GRVL', '그래픽': 'GRAPHIC', '그레블': 'GRVL', '그레폰': 'GREPON', '그레퐁': 'GREPON', '그리드': 'GRID',
    '그릿': 'GRIT', '나노': 'NANO', '나시': 'SINGLET|TANK', '나이트': 'NIGHT', '남성': 'MEN', '넥워머': 'NECK', '노바': 'NOVA', '노티컬': 'NAUTICAL', '녹티스': 'NOCTIS',
    '누에바': 'NEUVA', '눈': 'SNOW', '뉴바': 'NEUVA', '니트': 'KNIT', '다운': 'DOWN', '다이나믹': 'DYNAMIC', '다이니마': 'DYNEEMA', '다이애그널': 'DIAGONAL', '다잉': 'DYEING',
    '데이팩': 'DAYPACK', '데저트': 'DESERT', '데피': 'DEFY', '드라이': 'DRY', '드라이싱크': 'DRYSYNC', '디알엑스': 'DRX', '디파이': 'DEFY', '딥': 'DEEP', '라이트': 'LIGHT',
    '래디언트': 'RADIANT', '래티스': 'LATTICE', '랩': 'LAB', '러닝': 'RUN|RUNNING', '러시': 'RUSH', '런라이프': 'RUNLIFE', '레그': 'LEG', '레깅스': 'TIGHT|LEGGINGS',
    '레더': 'LTR', '레온': 'RHEON', '레이스': 'RACE', '레이스플래그': 'RACEFLAG', '레이어': 'LAYER', '레인': 'RAIN', '로고': 'LOGO', '로브': 'ROVE', '로슈': 'ROCHE',
    '로우': 'LOW', '롱슬리브': 'LONG', '리그넘': 'LIGNUM', '리랙스': 'REELAX', '리브르': 'LIBRE', '리저버': 'RESERVOIR', '리저브': 'RESERVOIR', '리지': 'RIDGE',
    '리플렉트': 'REFLECT', '리플렉티브': 'REFLECTIVE', '릴랙스': 'REELAX', '릴렉스': 'REELAX', '림버': 'LIMBER', '립스탑': 'RIPSTOP', '릿지': 'RIDGE', '링크': 'LINK',
    '마르지엘라': 'MARGIELA', '마운틴': 'MTN|MOUNTAIN', '맨투맨': 'SWEATSHIRT', '머드스트라이드': 'MUDSTRIDE', '멀티': 'MULTI', '멀티플': 'MULTIPLE', '메사': 'MESA',
    '메쉬': 'MESH', '메시': 'MESH', '메종': 'MAISON', '모데나': 'MODENA', '모디세이': 'MODYSSEY', '모크': 'MOC', '모핑': 'MORPHING', '목': 'MOC', '몽': 'MONT',
    '몽트': 'MONT', '뮬': 'MULE', '미니': 'MINI', '미드': 'MID', '미들러': 'MIDDLER', '미션': 'MISSION', '민소매': 'SINGLET|TANK', '바라클라바': 'BALACLAVA',
    '바람막이': 'WINDBREAKER', '바지': 'PANT|PANTS', '반다나': 'BANDANA', '반바지': 'SHORT|SHORTS', '반집업': 'HALF', '반팔': 'TEE|SS', '방수': 'WP', '배낭': 'BACKPACK',
    '백팩': 'PACK|BACKPACK', '뱅가드': 'VANGUARD', '버킷': 'BUCKET', '벡터': 'VECTOR', '벤트': 'VENT', '벤트라이트': 'VENTLITE', '보이드': 'VOID', '보이저': 'VYGR',
    '보틀': 'BOTTLE', '볼레로': 'BOLERO', '봄버': 'BOMBER', '브라': 'BRA', '브레이크': 'BREAK', '브리즈테크': 'BREEZETECH', '브리즈텍': 'BREEZETECH', '브림': 'BRIM',
    '브이맥스': 'VMAX', '블라스트': 'BLAST', '블럭': 'BLOCK', '블레이즈': 'BLAZE', '블록': 'BLOCK', '블루종': 'BLOUSON', '비저': 'VISOR', '사코슈': 'SACOCHE', '사하라': 'SAHARA',
    '삭스': 'SOCK|SOCKS', '샤모니': 'CHAMONIX', '서멀': 'THERMAL', '서큘': 'CIRCUL', '서클': 'CIRCLE', '선바이저': 'SUNVISOR', '섬머': 'SUMMER', '세라프': 'SERAPH',
    '세락': 'SERAC', '세이크아웃': 'SHKOUT', '센서': 'SENSOR', '센시핏': 'SENSIFIT', '셔츠': 'SHIRT', '셰이크아웃': 'SHKOUT', '셸': 'SHELL', '셸터': 'SHELTER',
    '소바쥬': 'SAUVAGE', '소프트': 'SOFT', '소프트셸': 'SOFTSHELL', '소프트쉘': 'SOFTSHELL', '소프트플라스크': 'SOFT FLASK|SOFT', '소프트피크': 'SOFTPEAK', '솔앰피비안': 'SOLAMPHIBIAN',
    '솔앰피비언': 'SOLAMPHIBIAN', '쇼츠': 'SHORT|SHORTS', '쇼트': 'SHORT', '숏슬리브': 'SS', '숏츠': 'SHORTS', '쉐이드': 'SHADE', '쉐이크아웃': 'SHKOUT', '쉘': 'SHELL',
    '쉘터': 'SHELTER', '스노우': 'SNOW', '스노우크로스': 'SNOWCROSS', '스노우클로그': 'SNOWCLOG', '스노우파일럿': 'SNOWPILOT', '스노클로그': 'SNOWCLOG', '스웨이드': 'SUEDE',
    '스웨트셔츠': 'SWEATSHIRT', '스웻': 'SWEAT', '스웻셔츠': 'SWEATSHIRT', '스위프트': 'SWIFT', '스커트': 'SKIRT', '스커트팬츠': 'SKIRTPANTS', '스컬프트': 'SCULPT',
    '스코프': 'SCOPE', '스토우': 'STOW', '스트레치': 'STRETCH', '스틱': 'POLE|POLES', '스팀플로우': 'STIMFLOW', '스펙터': 'SPECTUR', '스펙투르': 'SPECTUR', '스피드': 'SPEED',
    '스피드버스': 'SPEEDVERSE', '스피랄': 'SPIRALE', '스피어': 'SPHERE', '스피트': 'SPEED', '슬라우치': 'SLOUCHY', '슬라이드': 'SLIDE', '슬램': 'SLAM', '슬랩': 'S/LAB|LAB',
    '슬레이트': 'SLATE', '슬리브': 'SLEEVE', '슬링': 'SLING', '시즈널': 'SEASONAL', '심리스': 'SEAMLESS', '써멀': 'THERMAL', '아노락': 'ANORAK', '아우터패스': 'OUTERPATH',
    '아웃라이프': 'OUTLIFE', '아웃터패스': 'OUTERPATH', '아이리스': 'ARIES', '알엑스': 'RX', '알파': 'ALPHA', '알파인': 'ALPINE', '알파인웨이': 'ALPINEWAY', '알프': 'ALP',
    '알프스': 'ALPS', '암피': 'AMPHI', '액티브': 'ACTIVE|ACTIV', '앰피': 'AMPHI', '앰피비언': 'AMPHIBIAN', '앱솔루트': 'ABSOLUTE', '앵클': 'ANKLE', '양말': 'SOCK|SOCKS',
    '어드밴스': 'ADVANCED', '어드밴스드': 'ADV|ADVANCED', '어드벤스': 'ADVANCED', '어드벤스드': 'ADVANCED', '어드벤처': 'ADVENTURE', '어드벤트라': 'ADVENTRA', '어썰트': 'ASSAULT',
    '에르곤': 'ERGON', '에보': 'EVO', '에스랩': 'S/LAB|LAB', '에어': 'AIR', '에어로텍트': 'AEROTECT', '에어로트랙': 'AEROTREK', '에어로트렉': 'AEROTREK', '에이시에스': 'ACS',
    '에이씨에스': 'ACS', '에퀴페': 'EQUIPE', '에퀴프': 'EQUIPE', '에테르': 'AETHER', '엑스티그라': 'EXTEGRA', '엘리먼트': 'ELEMENT', '엘릭서': 'ELIXIR', '엘릭시르': 'ELIXIR',
    '엠엠6': 'MM6', '엠엠식스': 'MM6', '여성': 'WOMEN', '오디세이': 'ODYSSEY', '오라바': 'ORAVA', '오지': 'OG', '오트리스': 'OTHRYS', '오프로드': 'OFFROAD', '옵티멀': 'OPTIMAL',
    '와이드': 'WIDE', '와플': 'WAFFLE', '우다라': 'UDARA', '우먼': 'WOMEN', '우븐': 'WOVEN', '우비': 'PONCHO', '우산': 'UMBRELLA', '울': 'WOOL', '울트레일': 'ULTRAIL',
    '울티모': 'ULTIMO', '워머': 'WARMER', '원더': 'WANDER', '위스퍼': 'WHISPER', '윈드브레이커': 'WINDBREAKER', '윈드셸': 'WINDSHELL', '윈드쉘': 'WINDSHELL', '윈드스토퍼': 'WSP',
    '윈터': 'WINTER', '윙': 'WINGS', '윙스': 'WINGS', '익스테그라': 'EXTEGRA', '익스팬스': 'EXPANSE', '인터크로스': 'INTERCROSS', '자켓': 'JACKET|JKT', '장갑': 'GLOVE|GLOVES',
    '재킷': 'JACKET|JKT', '잼': 'JAM', '조거': 'JOGGER', '종아리': 'CALF', '지퍼': 'ZIP', '집업': 'ZIP', '치마': 'SKIRT', '카고': 'CARGO', '카디건': 'CARDIGAN',
    '카본': 'CARBON', '카프': 'CALF', '캔버스': 'CANVAS', '캠프': 'CAMP', '커런트': 'COURANT', '커뮤터': 'COMMUTER', '커스텀': 'CUSTOM', '코듀로이': 'CORDUROY',
    '코어': 'CORE', '쿠랑': 'COURANT', '쿼리': 'QUARRY', '쿼터페이스': 'QUARTERFACE', '퀘스트': 'QUEST', '퀴버': 'QUIVER', '퀵레이스': 'QUICKLACE', '크라이오': 'CRYO',
    '크로노웨이브': 'CHRONOWAVE', '크로스바디': 'CROSSBODY', '크로스백': 'CROSSBAG', '크로스트랙': 'CROSSTRAK', '크롭': 'CROPPED', '크루': 'CREW', '크루넥': 'CREWNECK',
    '클로그': 'SNOWCLOG', '키스': 'KITH', '타이즈': 'TIGHT|TIGHTS', '타이츠': 'TIGHT|TIGHTS', '탱크': 'TANK', '테크소닉': 'TECHSONIC', '테크앰피': 'TECHAMPHIBIAN',
    '테크앰피비언': 'TECHAMPHIBIAN', '테크엠피비안': 'TECHAMPHIBIAN', '템포스': 'TEMPOS', '토트': 'TOTE', '토트백': 'TOTE', '투어링': 'TOURING', '튜브': 'TUBE', '트라제': 'TRAJET',
    '트라젯': 'TRAJET', '트래버스': 'TRAVERSE', '트랙라인': 'TRACKLINE', '트러커': 'TRUCKER', '트레일블레이저': 'TRAILBLAZER', '트리엔': 'TRIENT', '트리엔트': 'TRIENT',
    '트리패스': 'TRIPATH', '파라슈트': 'PARACHUTE', '파우더': 'POWDER', '파우치': 'POUCH', '파워': 'POWER', '파워드라이': 'POWERDRY', '파카': 'PARKA', '판초': 'PONCHO',
    '패널': 'PANEL', '패딩': 'DOWN', '패스웨이': 'PATHWAY', '팬츠': 'PANT|PANTS', '퍼시픽': 'PACIFIC', '퍼티그': 'FATIGUE', '펄스': 'PULSE', '펄스웨이브': 'PULSEWAVE',
    '포셰': 'POCHE', '포쉐': 'POCHE', '포쉬': 'POCHE', '포스': 'FORCES', '포시스': 'FORCES', '포켓': 'POCKET', '폴라텍': 'POLARTEC', '폴로': 'POLO', '퐁테': 'PONTE',
    '풀오버': 'PULLOVER', '풀집업': 'FULL', '프라이머리': 'PRIMARY', '프라임': 'PRIME', '프리즘': 'PRISM', '플라스크': 'FLASK|FLASKS', '플라이': 'FLY', '플래그': 'FLAG',
    '플렉스': 'FLEX', '플로': 'FLOW', '플로우': 'FLOW', '플뢰르': 'FLEUR', '플리스': 'FLEECE', '피나클': 'PINNACLE', '피크': 'PEAK', '하이': 'HIGH', '하이드라': 'HYDRA',
    '하이브리드': 'HYBRID', '하이크': 'HIKE', '하이킹': 'HIKING', '하프': 'HALF', '핸드헬드': 'HANDHELD', '헤리티지': 'HERITAGE', '헤어밴드': 'HEADBAND', '헥사곤': 'HEXAGON',
    '헬릭스': 'HELIX', '후드': 'HOOD|HOODIE', '후디': 'HOOD|HOODIE', '후리스': 'FLEECE', '휘스퍼': 'WHISPER'
  };
  Object.keys(KO_EXTRA).forEach(function (k) {
    var cur = KO_DICT[k] ? KO_DICT[k].split('|') : [];
    KO_EXTRA[k].split('|').forEach(function (v) { if (cur.indexOf(v) < 0) cur.push(v); });
    KO_DICT[k] = cur.join('|');
  });
  var KO_KEYS = Object.keys(KO_DICT).sort(function (a, b) { return b.length - a.length; }); // 긴 단어부터

  function compact(s) { return String(s === undefined || s === null ? '' : s).toUpperCase().replace(/[\s\/\-_.()]+/g, ''); }

  /** 검색어를 토큰으로: 한글 사전 단어는 영문으로 바꾸고, 남은 한글은 그대로(별칭 검색용) */
  function tokenize(q) {
    var s = ' ' + String(q || '').trim() + ' ';
    var tokens = [];
    KO_KEYS.forEach(function (k) {
      if (s.indexOf(k) >= 0) { tokens.push({ en: KO_DICT[k], ko: k }); s = s.split(k).join(' '); }
    });
    s.split(/\s+/).filter(Boolean).forEach(function (t) { tokens.push({ raw: t }); });
    return tokens;
  }

  /**
   * products: [{code,name,color,size,price,stock,alias}] → 제품(품번+상품명) 단위로 묶어 순위대로 반환
   */
  var memo = { src: null, groups: null, order: null };
  /** 제품(품번+상품명) 단위 묶음은 목록이 바뀔 때만 한 번 만듭니다 (글자 칠 때마다 다시 만들지 않음) */
  function grouped(products) {
    if (memo.src === products) return memo;
    var groups = {}, order = [];
    products.forEach(function (p) {
      var k = p.code + '|' + p.name;
      if (!groups[k]) { groups[k] = { code: p.code, name: p.name, ko: p.ko || '', alias: p.alias || '', img: p.img || '', colors: [], price: p.price, items: [] }; order.push(k); }
      var g = groups[k];
      if (g.colors.indexOf(p.color) < 0) g.colors.push(p.color);
      if (p.img && (!g.img || (g.imgRef && !p.imgRef))) { g.img = p.img; g.imgRef = !!p.imgRef; } // 정확한 사진 우선
      g.items.push(p);
    });
    order.forEach(function (k) {
      var g = groups[k];
      g._name = compact(g.name); g._hay = compact(g.name + ' ' + g.code + ' ' + g.colors.join(' ')); g._alias = compact(g.alias);
      g._words = String(g.name).toUpperCase().split(/[\s\/\-]+/).map(compact);
    });
    memo = { src: products, groups: groups, order: order };
    return memo;
  }

  function search(products, q, limit) {
    var tokens = tokenize(q);
    if (!tokens.length) return [];
    var m = grouped(products), groups = m.groups;
    var out = [];
    m.order.forEach(function (k) {
      var g = groups[k];
      var nameC = g._name, hay = g._hay, aliasC = g._alias, words = g._words;
      var score = 0, ok = true, hits = 0;
      tokens.forEach(function (t) {
        if (!ok) return;
        var hit = false, cand = [];
        if (t.en) t.en.split('|').forEach(function (x) { cand.push(compact(x)); });
        if (t.ko) cand.push(compact(t.ko));
        if (t.raw) cand.push(compact(t.raw));
        cand.forEach(function (c) {
          if (!c || hit) return;
          if (words.indexOf(c) >= 0) { score += 6; hit = true; }
          else if (nameC.indexOf(c) === 0) { score += 5; hit = true; }
          else if (words.some(function (w) { return w.indexOf(c) === 0; })) { score += 4; hit = true; }
          else if (hay.indexOf(c) >= 0) { score += 2; hit = true; }
          else if (aliasC && aliasC.indexOf(c) >= 0) { score += 5; hit = true; }
        });
        if (hit) hits++;
        else if (t.raw && /[\uAC00-\uD7A3]/.test(t.raw)) score -= 1; // 사전에 없는 한글 단어는 무시(감점만)
        else ok = false;
      });
      if (!ok || !hits) return;
      if (compact(g.code) === compact(q)) score += 20;
      var qc = compact(q);
      if (aliasC && qc.length >= 2 && /[\uAC00-\uD7A3]/.test(qc)) {          // 한글 제품명과 통째로 맞으면 맨 위로
        if (compact(g.ko) === qc) score += 30;
        else if (compact(g.ko).indexOf(qc) === 0) score += 18;
        else if (aliasC.indexOf(qc) >= 0) score += 12;
      }
      out.push({ g: g, score: score - nameC.length / 100 });
    });
    out.sort(function (a, b) { return b.score - a.score; });
    return out.slice(0, limit || 30).map(function (x) { return x.g; });
  }

  // ── 시즌 숨김 + 한글 제품명 붙이기 ──
  function season(code) { var m = String(code || '').trim().match(/^S(\d{2})/i); return m ? m[1] : ''; }
  function enKey(s) { return String(s || '').toUpperCase().replace(/[^A-Z0-9]+/g, ''); }

  /**
   * products: 서버 제품 목록, dict: data/product-names.json, hide: 숨길 시즌 ['27']
   * 1) 품번(S코드 앞 12자리) → 2) 수입품번(L코드) → 3) 영문 제품명이 같음 → 4) 영문 제품명 앞부분이 같음 순서로 한글명을 찾습니다.
   */
  function prepare(products, dict, hide) {
    hide = hide || [];
    var s = (dict && dict.s) || {}, l = (dict && dict.l) || {}, e = (dict && dict.e) || {};
    var eKeys = Object.keys(e).filter(function (k) { return k.length >= 6; }).sort(function (a, b) { return b.length - a.length; });
    var byName = {};
    function findKo(p) {
      var code = String(p.code || '').trim().toUpperCase();
      var ko = s[code.slice(0, 12)] || l[code] || l[code.slice(0, 9)];
      if (ko) return ko;
      var n = enKey(p.name);
      if (!n) return '';
      if (byName[n] !== undefined) return byName[n];
      ko = e[n] || '';
      if (!ko) for (var i = 0; i < eKeys.length; i++) if (n.indexOf(eKeys[i]) === 0) { ko = e[eKeys[i]]; break; }
      return (byName[n] = ko);
    }
    return products.filter(function (p) { return hide.indexOf(season(p.code)) < 0; }).map(function (p) {
      var ko = findKo(p);
      if (!ko) return p;
      var names = ko.split('|'), q = {};                     // 첫 번째가 대표 한글명, 나머지는 검색용 다른 이름
      for (var k in p) q[k] = p[k];
      q.ko = names[0];
      q.alias = names.concat(q.alias ? [q.alias] : []).join(', ');
      return q;
    });
  }

  window.TSSearch = { search: search, tokenize: tokenize, prepare: prepare, season: season, KO_DICT: KO_DICT };
})();
