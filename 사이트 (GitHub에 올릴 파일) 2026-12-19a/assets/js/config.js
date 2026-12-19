// Apps Script 웹 앱 주소 (…/exec 로 끝나는 주소). 배포 관리에서 "새 버전"으로 배포하면 주소는 그대로입니다.
window.APP_CONFIG = {
  API_URL: 'https://script.google.com/macros/s/AKfycbxlxlQ-eIv9YLlXsPSuiyxOQatV6MrEDNXUQuxUZPgwyWvIilqV6436_Q_UmVwiMUwJ6g/exec',
  RACES_URL: 'data/races.json',
  // 한글 제품명 사전 (출고계획서에서 만든 품번·영문명 ↔ 한글명 대조표)
  PRODUCT_NAMES_URL: 'data/product-names.json',
  // 아직 발매 전이라 선수에게 숨길 시즌 (품번 맨 앞 S 뒤 두 자리). 발매되면 []로 비우세요.
  // 서버 Code.gs 맨 위 HIDE_SEASONS 도 같이 바꿔야 신청이 가능해집니다.
  HIDE_SEASONS: ['27']
};
