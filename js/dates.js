import { TZ } from "./config.js";

// Today's date in Israel as YYYY-MM-DD
export function today(offsetDays = 0) {
  const d = new Date(Date.now() + offsetDays * 86400000);
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}
export function addDays(ymd, n) {
  const [y, m, d] = ymd.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return t.toISOString().slice(0, 10);
}
export function weekday(ymd) {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0 = Sunday
}
export function weekStart(ymd = today()) { return addDays(ymd, -weekday(ymd)); }
export function daysBetween(a, b) {
  const p = (s) => { const [y, m, d] = s.split("-").map(Number); return Date.UTC(y, m - 1, d); };
  return Math.round((p(b) - p(a)) / 86400000);
}
const DAYS = ["ראשון", "שני", "שלישי", "רביעי", "חמישי", "שישי", "שבת"];
export function prettyDay(ymd) {
  if (!ymd) return "";
  const t = today();
  const diff = daysBetween(t, ymd);
  if (diff === 0) return "היום";
  if (diff === 1) return "מחר";
  if (diff === -1) return "אתמול";
  const [, m, d] = ymd.split("-");
  const name = DAYS[weekday(ymd)];
  return diff > 1 && diff < 7 ? `יום ${name}` : `${name} ${+d}.${+m}`;
}
export const hhmm = (t) => (t ? t.slice(0, 5) : "");
export { DAYS };
