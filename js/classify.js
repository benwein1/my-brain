// Sorts a free-text (or dictated) note into an area of the brain, and pulls out a date and time.
// Rule based, no outside service. Keywords per area come from the database (brain_areas.keywords),
// so new areas and words can be added without changing code.
import { today, addDays, weekday, DAYS } from "./dates.js";

const STRONG = [
  { re: /^(רעיון|יש לי רעיון|idea)(?=[\s:,]|$)/i, area: "ideas", w: 10 },
  { re: /(אכלתי|שתיתי|נשנשתי|ארוחת (בוקר|צהריים|ערב))/, area: "nutrition", w: 8 },
  { re: /(סיימתי|עשיתי|גמרתי) אימון|התאמנתי|הייתי בחדר כושר/, area: "workouts", w: 9, kind: "log" },
  { re: /(מבחן|בוחן|מועד [אב]|הגש|מטל[הו]|תרגיל|קורס)/, area: "study", w: 5 },
  { re: /^(תזכיר|תזכורת|להזכיר|אל תיתן לי לשכוח)/, area: "reminders", w: 8 },
  { re: /(פגישה|אירוע|יום הולדת|חתונה|טיסה|תור ל|תור אצל|צימר|חופשה|טיול|מסיבה|הופעה)/, area: "calendar", w: 5 },
  { re: /(ל|ב)(לו\s*["״'׳]?\s*ז|יומן)(?=[\s,.:]|$)/, area: "calendar", w: 9 },
];
const MONTHS = ["ינואר", "פברואר", "מרץ", "אפריל", "מאי", "יוני", "יולי", "אוגוסט", "ספטמבר", "אוקטובר", "נובמבר", "דצמבר"];
const MONTH_RE = "(ינואר|פברואר|מרץ|מרס|אפריל|מאי|יוני|יולי|אוגוסט|ספטמבר|אוקטובר|נובמבר|דצמבר)";
const monthNum = (w) => (w === "מרס" ? 3 : MONTHS.indexOf(w) + 1);

const PREFIXES = [
  /^(תזכיר לי ש?|תזכיר לי|תזכורת:?|להזכיר לי ש?|אל תיתן לי לשכוח ש?)\s*/,
  /^(רעיון:?|יש לי רעיון:?)\s*/,
  /^(תוסיף|תוסיפי|תכניס|תכניסי|תשמור|תשמרי|שמור|תרשום|תרשמי|תקבע|תקבעי)( לי)?( (?:ב|ל)(?:יומן|לו\s*["״'׳]?\s*ז|מוח))?:?\s*/,
  /^(?:ב|ל)(?:יומן|לו\s*["״'׳]?\s*ז)\s*:?\s*/,
  /^(הערה:?|פתק:?)\s*/,
];

function parseWhen(text) {
  let day = null, time = null, s = text;
  const t = today();
  const cut = (m) => { s = s.replace(m, " "); };

  let m;
  if ((m = s.match(/(^|\s)ל?מחרתיים(?=\s|$)/))) { day = addDays(t, 2); cut(m[0]); }
  else if ((m = s.match(/(^|\s)(ל?מחר)(\s|$)/))) { day = addDays(t, 1); cut(m[2]); }
  else if ((m = s.match(/(^|\s)(ה?היום|הערב)(\s|$)/))) { day = t; cut(m[2] === "הערב" ? "" : m[2]); }
  if (!day && (m = s.match(/בעוד (\d+|יומיים|שבוע) ?(ימים|יום)?/))) {
    const n = m[1] === "יומיים" ? 2 : m[1] === "שבוע" ? 7 : +m[1];
    day = addDays(t, n); cut(m[0]);
  }
  if (!day && (m = s.match(/(ב?יום )?(ראשון|שני|שלישי|רביעי|חמישי|שישי|שבת)( הבא)?/))) {
    if (m[1] || m[3] || /^ב/.test(m[0])) {
      const target = DAYS.indexOf(m[2]);
      let diff = (target - weekday(t) + 7) % 7;
      if (diff === 0) diff = 7;
      day = addDays(t, diff); cut(m[0]);
    }
  }
  let endDay = null;
  const mk = (dd, mm, yy, keepPast) => {
    if (!(dd >= 1 && dd <= 31 && mm >= 1 && mm <= 12)) return null;
    let y = yy ? +yy : +t.slice(0, 4); if (y < 100) y += 2000;
    let c = `${y}-${String(mm).padStart(2, "0")}-${String(dd).padStart(2, "0")}`;
    if (!yy && !keepPast && c < t) c = `${y + 1}${c.slice(4)}`;
    return c;
  };
  // "ב-28 עד ה-30 בינואר", "ב28-30 לינואר", "ה-5 במרץ", "28 בינואר 2027"
  const P = "(?:(?<![^\\s])(?:עד |ב|ל|ה|מ)-? ?(?:ה-?)?)?";
  if (!day && (m = s.match(new RegExp(P + "(\\d{1,2})(?:\\s*(?:-|–|עד|ועד)\\s*(?:ה-?)?(\\d{1,2}))?\\s*(?:ב|ל)?-?\\s?" + MONTH_RE + "(?:\\s+(\\d{4}))?")))) {
    const mm = monthNum(m[3]);
    const a = mk(+m[1], mm, m[4]);
    if (a) { day = a; if (m[2] && +m[2] > +m[1]) endDay = `${a.slice(0, 8)}${String(+m[2]).padStart(2, "0")}`; cut(m[0]); }
  }
  // "28.1-30.1", "28-30.1", "28/1 עד 2/2"
  if (!day && (m = s.match(/(?:(?<![^\s])(?:עד |ב|ל|ה|מ)-? ?(?:ה-?)?)?(\d{1,2})(?:[./](\d{1,2}))?\s*(?:-|–|עד|ועד)\s*(?:ה-?)?(\d{1,2})[./](\d{1,2})(?:[./](\d{2,4}))?/))) {
    const a = mk(+m[1], +(m[2] || m[4]), m[5]);
    if (a) {
      let b = mk(+m[3], +m[4], m[5] || a.slice(0, 4), true);
      if (b && b < a) b = `${+b.slice(0, 4) + 1}${b.slice(4)}`;
      day = a; if (b && b > a) endDay = b; cut(m[0]);
    }
  }
  if (!day && (m = s.match(/(?:(?<![^\s])(?:עד |ב|ל|ה|מ)-? ?(?:ה-?)?)?(\d{1,2})[./](\d{1,2})(?:[./](\d{2,4}))?/))) {
    const dd = +m[1], mm = +m[2];
    if (dd >= 1 && dd <= 31 && mm >= 1 && mm <= 12) {
      let yy = m[3] ? +m[3] : +t.slice(0, 4);
      if (yy < 100) yy += 2000;
      let cand = `${yy}-${String(mm).padStart(2, "0")}-${String(dd).padStart(2, "0")}`;
      if (!m[3] && cand < t) cand = `${yy + 1}${cand.slice(4)}`;
      day = cand; cut(m[0]);
    }
  }
  if ((m = s.match(/(?:בשעה|בשעה ה?-?|ב-?|ב )?(\d{1,2}):(\d{2})/))) {
    const h = +m[1], mi = +m[2];
    if (h < 24 && mi < 60) { time = `${String(h).padStart(2, "0")}:${m[2]}`; cut(m[0]); }
  } else if ((m = s.match(/בשעה (\d{1,2})(?!\d)/)) || (m = s.match(/(?:^|\s)ב-?(\d{1,2}) (בבוקר|בערב|בצהריים|אחה"צ|בלילה)/))) {
    let h = +m[1];
    const part = m[2] || "";
    if (/ערב|אחה|צהריים|לילה/.test(part) && h < 12) h += 12;
    if (!part && h >= 1 && h <= 7) h += 12; // "בשעה 5" usually means afternoon
    if (h < 24) { time = `${String(h).padStart(2, "0")}:00`; cut(m[0]); }
  }
  if (!time && /הערב/.test(text) && day === t) time = null;
  return { day, time, endDay, rest: s.replace(/\s{2,}/g, " ").trim() };
}

function parseFood(text) {
  const n = (re) => { const m = text.match(re); return m ? Math.round(+m[1].replace(",", "")) : null; };
  const kcal = n(/(\d[\d,]*)\s*(קלוריות|קל׳|קל'|kcal)/);
  const protein = n(/(\d+)\s*(גרם|ג׳|ג'|g)?\s*חלבון/);
  const carbs = n(/(\d+)\s*(גרם|ג׳|ג'|g)?\s*(פחמימות|פחמ׳)/);
  const fat = n(/(\d+)\s*(גרם|ג׳|ג'|g)?\s*שומן/);
  const data = {};
  if (kcal != null) data.kcal = kcal;
  if (protein != null) data.protein = protein;
  if (carbs != null) data.carbs = carbs;
  if (fat != null) data.fat = fat;
  if (kcal == null) data.needs_estimate = true;
  return data;
}

function stripMacros(s) {
  return s.replace(/\d[\d,]*\s*(קלוריות|קל׳|קל'|kcal)/g, " ")
    .replace(/\d+\s*(גרם|ג׳|ג'|g)?\s*(חלבון|פחמימות|פחמ׳|שומן)/g, " ")
    .replace(/\s(ו|עם)?\s*$/, "").replace(/\s{2,}/g, " ").trim();
}

function cleanTitle(s) {
  let t = s.trim().replace(/^(וגם|ובנוסף|ועוד)\s+/, "");
  for (const p of PREFIXES) t = t.replace(p, "");
  t = t.replace(/[.,;!]+$/, "");
  t = t.replace(/^(אכלתי|שתיתי)\s+/, "").replace(/\s+[,.]$/, "").replace(/\s{2,}/g, " ").trim();
  return t ? t[0].toUpperCase() + t.slice(1) : s.trim();
}

export function classify(raw, areas) {
  const text = (raw || "").trim();
  const low = text.toLowerCase();
  const scores = {};
  const add = (a, w) => { scores[a] = (scores[a] || 0) + w; };
  let kind = null;

  for (const r of STRONG) if (r.re.test(text)) { add(r.area, r.w); if (r.kind) kind = r.kind; }
  for (const a of areas) for (const k of a.keywords || []) {
    if (k && low.includes(k.toLowerCase())) add(a.key, k.length > 4 ? 2 : 1);
  }
  const when = parseWhen(text);
  if (when.day || when.time) {
    if ((scores.reminders || 0) >= (scores.calendar || 0) && scores.reminders) add("reminders", 1);
    else add("calendar", 2);
  }

  const known = new Set(areas.map((a) => a.key));
  let area = Object.entries(scores).filter(([k]) => known.has(k)).sort((a, b) => b[1] - a[1])[0]?.[0];
  if (!area) area = text.length > 80 ? "notes" : "reminders";
  if (area === "study" && /מבחן|בוחן|מועד/.test(text)) kind = "exam";
  if (area === "study" && !kind) kind = "deadline";
  if (area === "reminders") kind = "task";
  if (area === "calendar") kind = "event";
  if (area === "nutrition") kind = "meal";
  if (area === "ideas") kind = "idea";
  if (area === "workouts" && !kind) kind = "log";

  const item = {
    area, kind: kind || "note",
    title: cleanTitle(area === "nutrition" ? stripMacros(when.rest || text) : (when.rest || text)).slice(0, 300),
    body: text.length > 120 ? text : "",
    day: when.day || (area === "nutrition" || (area === "workouts" && kind === "log") ? today() : null),
    at_time: when.time,
    data: area === "nutrition" ? parseFood(text) : when.endDay ? { end_day: when.endDay } : {},
  };
  if (area === "workouts" && kind === "log") {
    const m = text.match(/(?:^|[\s,.:])(push|pull|legs|פוש|פול|רגליים|כדורסל)(?=[\s,.]|$)/i);
    if (m) item.data.workout = ({ "פוש": "push", "פול": "pull", "רגליים": "legs", "כדורסל": "basketball" })[m[1]] || m[1].toLowerCase();
  }
  return item;
}

const KIND_OF = { reminders: "task", calendar: "event", ideas: "idea", notes: "note", study: "deadline", nutrition: "meal", workouts: "log" };
export function forceArea(item, key) {
  if (!key || item.area === key) return item;
  const out = { ...item, area: key, kind: KIND_OF[key] || "note" };
  if (key === "nutrition") out.data = { needs_estimate: true, ...item.data };
  if (["nutrition", "workouts"].includes(key) && !out.day) out.day = item.day || null;
  return out;
}

// One dictation can hold several things. iOS marks pauses in dictated text with RTL marks;
// "and also", new lines and full stops split it too. "To the X area add ..." picks an area by its name.
export function classifyMany(raw, areas) {
  let text = (raw || "").replace(/[\u200e\u200f\u202a-\u202e]+/g, "\n").replace(/\s+(וזהו|זהו|זה הכל|זה הכול|תודה)\s*[.!]?\s*$/, "").trim();
  let forced = null;
  const m = text.match(/^(?:ל|ב)?(?:אזור|איזור)(?: של)? (.+?)\s+(?:תוסיף|תכניס|תשמור|שמור|הוסף|תרשום)(?: לי)?\s*/);
  if (m) {
    const want = m[1].replace(/^ה/, "");
    const hit = areas.find((a) => a.name && (a.name.includes(want) || want.includes(a.name) || a.name.split(/\s+/).some((w) => w.length > 2 && want.includes(w.replace(/^ה/, "")))));
    if (hit) { forced = hit.key; text = text.slice(m[0].length); }
  }
  const parts = text.split(/\n+|(?<=[.!?])\s+|\s+(?:וגם|ובנוסף|ועוד דבר)\s+/).map((x) => x.trim()).filter((x) => x.replace(/[^\p{L}\p{N}]/gu, "").length >= 2);
  const list = (parts.length ? parts : [text]).map((t) => {
    const c = classify(t, areas);
    return forced ? forceArea(c, forced) : c;
  });
  return list;
}
