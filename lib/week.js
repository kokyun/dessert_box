// 로스트아크 주간 초기화 기준 (수요일 오전 6시 KST) week_key 생성
export function getLostArkWeekKey(date = new Date()) {
  // KST = UTC + 9시간, 수요일 06:00 KST 기준이므로 6시간을 빼고 수요일 시작으로 정렬
  const kstMs = date.getTime() + 9 * 60 * 60 * 1000 - 6 * 60 * 60 * 1000;
  const kst = new Date(kstMs);
  const day = kst.getUTCDay(); // 0=일, 3=수
  const diffToWed = (day - 3 + 7) % 7;
  const wed = new Date(kstMs - diffToWed * 24 * 60 * 60 * 1000);
  const y = wed.getUTCFullYear();
  const m = String(wed.getUTCMonth() + 1).padStart(2, '0');
  const d = String(wed.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export const SUPPORT_CLASSES = new Set([
  '바드',
  '홀리나이트',
  '도화가',
  '발키리',
]);

export function guessRole(className) {
  return SUPPORT_CLASSES.has(className) ? '서포터' : '딜러';
}

export function parseItemLevel(levelStr) {
  return Number(String(levelStr || '0').replace(/,/g, '')) || 0;
}
