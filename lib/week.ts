// lib/week.ts
export function getWeekKey(date = new Date()) {
  // "이번 주"의 기준을 월요일 00:00으로 잡음
  const d = new Date(date);
  const day = d.getDay(); // 0=일, 1=월 ... 6=토
  const diffToMonday = (day + 6) % 7; // 월=0, 일=6
  d.setDate(d.getDate() - diffToMonday);
  d.setHours(0, 0, 0, 0);

  // YYYY-MM-DD 형태로 반환
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${dd}`;
}