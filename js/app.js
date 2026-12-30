import { api, getCode, setCode, feedUrl, healthUrl, SUPABASE_KEY } from "./api.js";
import { classify, classifyMany, forceArea } from "./classify.js";
import { today, addDays, weekStart, prettyDay, hhmm, daysBetween, DAYS } from "./dates.js";
import { brainSVG } from "./brain.js";

const $app = document.getElementById("app");
const $sheet = document.getElementById("sheet-root");
let D = null; // { goals, feed_token, areas, items, health }
let brainOpen = false;

/* ---------------- helpers ---------------- */
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const area = (k) => D.areas.find((a) => a.key === k) || { key: k, name: k, emoji: "•", color: "#8b5cf6" };
const liveAreas = () => D.areas.filter((a) => a.active !== false);
const itemsOf = (k) => D.items.filter((i) => i.area === k);
const num = (v) => (v == null || v === "" ? 0 : +v || 0);
let toastT;
function toast(msg) {
  const t = document.getElementById("toast");
  t.textContent = msg; t.classList.add("show");
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("show"), 2400);
}
function go(hash) { if (location.hash === hash) render(); else location.hash = hash; }
const shortDay = (d) => `${+d.slice(8)}.${+d.slice(5, 7)}`;
const whenLabel = (i) => i.data?.end_day && i.day && i.data.end_day > i.day
  ? [`${shortDay(i.day)} עד ${shortDay(i.data.end_day)}`, hhmm(i.at_time)].filter(Boolean).join(" · ")
  : [prettyDay(i.day), hhmm(i.at_time)].filter(Boolean).join(" · ");
const DATED = ["calendar", "study", "reminders"];

async function save(item, msg = "נשמר במוח 🧠") {
  try {
    const saved = await api.saveItem(item);
    const idx = D.items.findIndex((x) => x.id === saved.id);
    if (idx >= 0) D.items[idx] = saved; else D.items.unshift(saved);
    if (msg) toast(msg);
    render();
    return saved;
  } catch (e) { handleErr(e); }
}
async function remove(id) {
  try { await api.deleteItem(id); D.items = D.items.filter((x) => x.id !== id); toast("נמחק"); render(); }
  catch (e) { handleErr(e); }
}
function handleErr(e) {
  console.error(e);
  if (e.code === "28000" || /bad_code/.test(e.message)) { setCode(""); D = null; boot(); return; }
  toast(navigator.onLine ? "משהו השתבש, נסה שוב" : "אין חיבור לאינטרנט");
}

function nutritionTotals(day = today()) {
  const t = { kcal: 0, protein: 0, carbs: 0, fat: 0, missing: 0 };
  for (const m of itemsOf("nutrition").filter((m) => m.day === day && m.kind === "meal")) {
    for (const k of ["kcal", "protein", "carbs", "fat"]) t[k] += num(m.data?.[k]);
    if (m.data?.needs_estimate) t.missing++;
  }
  return t;
}
function weekLogs() {
  const s = weekStart(), e = addDays(s, 6);
  return itemsOf("workouts").filter((w) => w.kind === "log" && w.day && w.day >= s && w.day <= e);
}
function healthOf(metric, day) { return D.health.find((h) => h.metric === metric && (!day || h.day === day)); }
function latestHealthDay() { return D.health.length ? D.health.map((h) => h.day).sort().pop() : null; }

/* ---------------- boot / lock ---------------- */
async function boot() {
  $app.innerHTML = `<div class="spinner"></div>`;
  if (!getCode()) {
    let ready = true;
    try { ready = (await api.status()).ready; } catch { /* offline: show login */ }
    return renderLock(!ready);
  }
  try { D = await api.get(); api.pushStatus().then((p) => { D.push = p; }).catch(() => {}); render(); }
  catch (e) { if (e.code === "28000" || /bad_code/.test(e.message)) { setCode(""); return boot(); } $app.innerHTML = `<div class="empty">אין חיבור כרגע. <button class="small-btn" id="retry">לנסות שוב</button></div>`; document.getElementById("retry").onclick = boot; }
}

function renderLock(firstTime) {
  $app.innerHTML = `
    <section class="lock">
      <div class="brain-wrap">${brainSVG("lk")}<div class="brain-shadow"></div></div>
      <h2 style="margin:0">My Brain</h2>
      <p>${firstTime ? "פעם ראשונה כאן. בחר קוד אישי (לפחות 6 תווים). הוא שומר על המידע שלך, ותצטרך אותו בכל מכשיר חדש." : "הכנס את הקוד האישי שלך"}</p>
      <form id="lockf">
        <input id="code" type="password" autocomplete="current-password" inputmode="text" placeholder="קוד אישי" minlength="6" required />
        ${firstTime ? `<input id="code2" type="password" autocomplete="new-password" placeholder="שוב, לאימות" minlength="6" required />` : ""}
        <button class="primary" type="submit">${firstTime ? "יוצרים את המוח" : "נכנסים"}</button>
      </form>
    </section>`;
  document.getElementById("lockf").onsubmit = async (ev) => {
    ev.preventDefault();
    const c = document.getElementById("code").value.trim();
    try {
      if (firstTime) {
        if (c !== document.getElementById("code2").value.trim()) return toast("הקודים לא זהים");
        await api.setup(c);
      } else if (!(await api.check(c))) return toast("קוד לא נכון");
      setCode(c); boot();
    } catch (e) {
      if (/already_set/.test(e.message)) { toast("כבר נקבע קוד. הכנס אותו."); renderLock(false); }
      else if (/code_too_short/.test(e.message)) toast("לפחות 6 תווים");
      else toast("לא הצלחתי להתחבר");
    }
  };
}

/* ---------------- router ---------------- */
window.addEventListener("hashchange", () => render());
function render() {
  if (!D) return;
  const h = location.hash.replace(/^#\/?/, "");
  const [view, arg] = h.split("/");
  window.scrollTo(0, 0);
  if (liveTimer) { clearInterval(liveTimer); liveTimer = null; }
  if (view === "area" && arg) renderArea(decodeURIComponent(arg));
  else if (view === "workout" && arg) renderLive(decodeURIComponent(arg));
  else if (view === "workout-edit" && arg) renderTplEdit(decodeURIComponent(arg));
  else if (view === "settings") renderSettings();
  else renderHome();
}

/* ---------------- home ---------------- */
function ring(pct, color1, color2, big, small) {
  const r = 46, c = 2 * Math.PI * r, off = c * (1 - Math.max(0, Math.min(1, pct)));
  return `<div class="ring"><svg viewBox="0 0 104 104"><defs><linearGradient id="rg${color1.slice(1)}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${color1}"/><stop offset="1" stop-color="${color2}"/></linearGradient></defs>
    <circle class="tr" cx="52" cy="52" r="${r}"/><circle class="pr" cx="52" cy="52" r="${r}" stroke="url(#rg${color1.slice(1)})" stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${off.toFixed(1)}"/></svg>
    <div class="c"><div><b>${big}</b><span>${small}</span></div></div></div>`;
}
const dock = (opts = {}) => `<div class="capture-bar">
  <button class="dock-btn" data-dock="${opts.left || "calendar"}" aria-label="${opts.left === "home" ? "בית" : "לו״ז"}">${opts.left === "home" ? "🧠" : "📅"}</button>
  <button class="mic-btn" id="mic"><span class="dot">🎙️</span>מה לשמור במוח?</button>
  <button class="dock-btn" data-dock="claude" aria-label="Claude">✨</button></div>`;
function bindDock(key = null) {
  document.getElementById("mic").onclick = () => openCapture(true, key);
  $app.querySelectorAll("[data-dock]").forEach((b) => (b.onclick = () => go(b.dataset.dock === "home" ? "#/" : `#/area/${b.dataset.dock}`)));
}

function renderHome() {
  const areas = D.areas.filter((a) => a.active !== false);
  const t = today();
  const counts = Object.fromEntries(areas.map((a) => {
    const list = itemsOf(a.key);
    let n = 0;
    if (a.key === "reminders") n = list.filter((i) => !i.done).length;
    else if (a.key === "calendar" || a.key === "study") n = list.filter((i) => i.day && i.day >= t && !i.done).length;
    else if (a.key === "nutrition") n = list.filter((i) => i.day === t).length;
    else if (a.key === "workouts") n = weekLogs().length;
    else if (a.key === "claude") n = 0;
    else n = list.filter((i) => !i.done).length;
    return [a.key, n];
  }));
  const tot = nutritionTotals();
  const kGoal = num(D.goals?.kcal) || 2500;
  const logs = weekLogs().filter((w) => w.data?.workout !== "basketball");
  const goalGym = num(D.goals?.gym_per_week) || 3;
  const steps = healthOf("steps", t);
  const todayList = D.items.filter((i) => i.day === t && !i.done && ["calendar", "study", "reminders"].includes(i.area));
  const openRem = itemsOf("reminders").filter((i) => !i.done).length;
  const upcoming = D.items.filter((i) => i.day && i.day >= t && !i.done && ["calendar", "study", "reminders"].includes(i.area))
    .sort((a, b) => (a.day + (a.at_time || "99")).localeCompare(b.day + (b.at_time || "99")))[0];
  const hour = +new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Jerusalem", hour: "numeric", hourCycle: "h23" }).format(new Date());
  const hello = hour < 5 ? "לילה טוב" : hour < 12 ? "בוקר טוב" : hour < 17 ? "צהריים טובים" : hour < 21 ? "ערב טוב" : "לילה טוב";
  const summary = todayList.length ? (todayList.length === 1 ? "דבר אחד היום" : `${todayList.length} דברים היום`)
    : openRem ? (openRem === 1 ? "תזכורת פתוחה אחת" : `${openRem} תזכורות פתוחות`) : "הכול רגוע היום";

  const st = () => Math.min(window.innerWidth * 1.12, 450);
  const R = () => Math.min(Math.min(window.innerWidth - 36, 440) * 0.4, st() / 2 - 46);
  const pos = (i, n) => {
    const a = -Math.PI / 2 + (2 * Math.PI * i) / n;
    return { x: Math.round(Math.cos(a) * R()), y: Math.round(Math.sin(a) * R() * 0.98) };
  };
  const showPushBanner = pushSupported() && Notification.permission === "default" && !localStorage.getItem("push_dismissed");

  $app.innerHTML = `
    <section class="home fade-in">
      <div class="topbar">
        <button class="icon-btn" id="set" aria-label="הגדרות">⚙️</button>
        <div class="brand">MY <b>BRAIN</b></div>
        <button class="icon-btn" data-go="claude" aria-label="Claude">✨</button>
      </div>
      <div class="hello"><h1>${hello}, <span>בן</span></h1><p>יום ${DAYS[new Date(t + "T12:00").getDay()]}, ${+t.slice(8)}.${+t.slice(5, 7)} · ${summary}</p></div>
      <div class="stage ${brainOpen ? "open" : ""}" id="stage">
        <div class="rings"><i></i><i></i><i></i><b></b><b></b><b></b></div>
        <svg class="links" id="links"></svg>
        <div class="brain-wrap" id="brain">${brainSVG("hm")}<div class="brain-shadow"></div></div>
        <div class="orbit">
          ${areas.map((a, i) => { const p = pos(i, areas.length); return `
            <button class="node" data-k="${esc(a.key)}" style="--c:${esc(a.color)};--x:${p.x}px;--y:${p.y}px;transition-delay:${brainOpen ? i * 35 : 0}ms">
              ${counts[a.key] ? `<span class="b">${counts[a.key]}</span>` : ""}
              <span class="e">${esc(a.emoji)}</span><span class="n">${esc(a.name)}</span>
            </button>`; }).join("")}
        </div>
        <div class="hint">לגעת במוח כדי לפתוח אותו</div>
      </div>
      <div class="bento">
        <button class="tile big" data-go="nutrition"><div class="k">🥗 תזונה היום</div>
          ${ring(tot.kcal / kGoal, "#a78bfa", "#f472b6", tot.kcal.toLocaleString(), `מתוך ${kGoal.toLocaleString()}`)}
          <div class="k" style="text-align:center">${Math.round(tot.protein)} / ${num(D.goals?.protein)} ג׳ חלבון</div></button>
        <div class="col">
          <button class="tile" data-go="workouts"><div class="k">💪 אימונים השבוע</div><div class="v">${logs.length}<small> / ${goalGym}</small></div>
            <div class="dotsrow">${Array.from({ length: goalGym }, (_, i) => `<i class="${i < logs.length ? "on" : ""}"></i>`).join("")}</div></button>
          <button class="tile" data-go="workouts"><div class="k">⌚ צעדים היום</div><div class="v">${steps ? Math.round(steps.value).toLocaleString() : "—"}</div></button>
        </div>
      </div>
      ${upcoming ? `<button class="next" data-item="${upcoming.id}" style="--c:${esc(area(upcoming.area).color)}"><span class="ic">${esc(area(upcoming.area).emoji)}</span>
        <div class="main"><div class="t">${esc(upcoming.title)}</div><div class="s">הבא בתור · ${esc(whenLabel(upcoming))}</div></div><span class="muted">‹</span></button>` : ""}
      ${showPushBanner ? `<div class="banner"><span style="font-size:24px">🔔</span><div class="t"><b>תזכורת בבוקר ובערב</b>${isStandalone() ? "08:30 ו-20:00, עם מה שקרוב" : "קודם מוסיפים את האפליקציה למסך הבית, ואז מפעילים כאן"}</div>
        ${isStandalone() ? `<button class="small-btn" id="pushon">להפעיל</button>` : ""}<button class="small-btn" id="pushx" aria-label="סגירה">✕</button></div>` : ""}
    </section>${dock()}`;

  const stage = document.getElementById("stage");
  const svg = document.getElementById("links");
  const w = stage.clientWidth, hgt = stage.clientHeight;
  svg.setAttribute("viewBox", `0 0 ${w} ${hgt}`);
  svg.innerHTML = areas.map((_, i) => { const p = pos(i, areas.length); return `<line x1="${w / 2}" y1="${hgt / 2}" x2="${w / 2 + p.x}" y2="${hgt / 2 + p.y}"/>`; }).join("");
  document.getElementById("brain").onclick = () => {
    brainOpen = !brainOpen; stage.classList.toggle("open", brainOpen);
    stage.querySelectorAll(".node").forEach((n, i) => (n.style.transitionDelay = brainOpen ? `${i * 35}ms` : "0ms"));
    if (navigator.vibrate) navigator.vibrate(10);
  };
  stage.querySelectorAll(".node").forEach((n) => (n.onclick = () => go(`#/area/${encodeURIComponent(n.dataset.k)}`)));
  $app.querySelectorAll("[data-go]").forEach((b) => (b.onclick = () => go(`#/area/${b.dataset.go}`)));
  $app.querySelectorAll("[data-item]").forEach((b) => (b.onclick = () => openItem(D.items.find((x) => x.id === b.dataset.item))));
  document.getElementById("set").onclick = () => go("#/settings");
  const po = document.getElementById("pushon"); if (po) po.onclick = () => enablePush();
  const px = document.getElementById("pushx"); if (px) px.onclick = () => { localStorage.setItem("push_dismissed", "1"); render(); };
  bindDock();
}

/* ---------------- area pages ---------------- */
function head(title, emoji, color = "#8b5cf6", extra = "") {
  return `<div class="page-head" style="--ac:${esc(color)}"><button class="back" onclick="history.length>1?history.back():location.hash=''">→</button>
    <span class="em">${esc(emoji)}</span><h2>${esc(title)}</h2>${extra}</div>`;
}
function rowHTML(i, opts = {}) {
  const a = area(i.area);
  const sub = [opts.showArea ? `${a.emoji} ${a.name}` : "", whenLabel(i), i.body && !opts.noBody ? i.body.slice(0, 70) : ""].filter(Boolean).join(" · ");
  const check = opts.check !== false && ["reminders", "calendar", "study", "notes"].includes(i.area);
  return `<div class="row ${i.done ? "done" : ""}" data-id="${i.id}" style="--ac:${esc(a.color)}">
    ${check ? `<button class="chk ${i.done ? "on" : ""}" data-chk="${i.id}" aria-label="סימון">${i.done ? "✓" : ""}</button>` : ""}
    <div class="main" data-open="${i.id}"><div class="t">${esc(i.title)}</div>${sub ? `<div class="s">${esc(sub)}</div>` : ""}</div>
    ${opts.right || ""}
  </div>`;
}
function bindRows(root = $app) {
  root.querySelectorAll("[data-chk]").forEach((b) => (b.onclick = (ev) => {
    ev.stopPropagation();
    const it = D.items.find((x) => x.id === b.dataset.chk);
    save({ ...it, done: !it.done }, it.done ? "סומן כפתוח" : "כל הכבוד ✓");
  }));
  root.querySelectorAll("[data-open]").forEach((b) => (b.onclick = () => openItem(D.items.find((x) => x.id === b.dataset.open))));
  root.querySelectorAll("[data-ics]").forEach((b) => (b.onclick = (ev) => { ev.stopPropagation(); addToIphone(b.dataset.ics); }));
}
function quickAdd(areaKey, placeholder) {
  return `<form class="quick-add" data-qa="${areaKey}"><input placeholder="${esc(placeholder)}" /><button class="small-btn" type="submit">הוספה</button></form>`;
}
function bindQuickAdd() {
  $app.querySelectorAll("[data-qa]").forEach((f) => (f.onsubmit = (ev) => {
    ev.preventDefault();
    const input = f.querySelector("input"); const text = input.value.trim(); if (!text) return;
    const c = classify(text, liveAreas());
    const k = f.dataset.qa;
    const item = { ...c, area: k, source: "text" };
    if (k !== c.area) item.kind = { reminders: "task", calendar: "event", ideas: "idea", notes: "note", study: "deadline", nutrition: "meal" }[k] || "note";
    if (k === "nutrition") item.day = item.day || today();
    input.value = "";
    if (k === "calendar" && !item.day) { toast("לא זיהיתי תאריך. בחר יום ושמור"); return openItem(item); }
    save(item);
  }));
}

function renderArea(key) {
  const a = area(key);
  const t = today();
  let body = "";
  if (key === "reminders") {
    const open = itemsOf(key).filter((i) => !i.done).sort((x, y) => (x.day || "9999").localeCompare(y.day || "9999"));
    const done = itemsOf(key).filter((i) => i.done);
    body = quickAdd(key, "מה לא לשכוח?") +
      `<div class="list">${open.map((i) => rowHTML(i, { right: i.day && i.day < t ? `<span class="pill bad">עבר</span>` : "" })).join("") || `<div class="empty">אין תזכורות פתוחות 🎉</div>`}</div>` +
      (done.length ? `<div class="section-title">בוצעו לאחרונה</div><div class="list">${done.map((i) => rowHTML(i)).join("")}</div>` : "");
  } else if (key === "calendar") {
    const undated = itemsOf("calendar").filter((i) => !i.day && !i.done);
    const up = D.items.filter((i) => i.day && (i.day >= t || (i.data?.end_day && i.data.end_day >= t)) && ["calendar", "study", "reminders", "workouts"].includes(i.area) && !(i.area === "workouts" && i.kind === "log"))
      .sort((x, y) => (x.day + (x.at_time || "99")).localeCompare(y.day + (y.at_time || "99")));
    const byDay = {};
    for (const i of up) (byDay[i.day] ||= []).push(i);
    body = `<div class="card" style="margin-bottom:12px"><div class="t" style="font-weight:600">📲 חיבור ליומן של האייפון</div>
        <div class="s muted" style="font-size:14px;margin:6px 0 10px">כל מה שיש לו תאריך כאן (לו״ז, לימודים, תזכורות עם שעה) מופיע אוטומטית ביומן שלך, כולל מה ש-Claude מוסיף.</div>
        <button class="primary" id="sub">להוסיף את היומן My Brain לאייפון</button></div>` +
      quickAdd(key, "למשל: פגישה עם דני ביום חמישי ב-18:30") +
      (Object.keys(byDay).length ? Object.entries(byDay).map(([d, list]) => `<div class="section-title">${esc(prettyDay(d))}${daysBetween(t, d) > 6 ? ` · ${+d.slice(8)}.${+d.slice(5, 7)}` : ""}</div>
        <div class="list">${list.map((i) => rowHTML(i, { showArea: i.area !== "calendar", right: `<button class="small-btn" data-ics="${i.id}" aria-label="להוסיף ליומן">➕📅</button>` })).join("")}</div>`).join("")
        : `<div class="empty">אין אירועים קרובים</div>`) +
      (undated.length ? `<div class="section-title">בלי תאריך · לא יופיעו ביומן</div>
        <div class="list">${undated.map((i) => rowHTML(i, { right: `<button class="small-btn" data-open="${i.id}">לקבוע יום</button>` })).join("")}</div>` : "");
  } else if (key === "study") {
    const list = itemsOf(key).filter((i) => !i.done).sort((x, y) => (x.day || "9999").localeCompare(y.day || "9999"));
    body = quickAdd(key, "מטלה, מבחן או הגשה") + `<div class="list">${list.map((i) => {
      const left = i.day ? daysBetween(t, i.day) : null;
      const pill = left == null ? `<span class="pill">בלי תאריך</span>` : left < 0 ? `<span class="pill bad">עבר</span>` : `<span class="pill ${left <= 7 ? "warn" : ""}">${left === 0 ? "היום" : `עוד ${left} ימים`}</span>`;
      return rowHTML(i, { right: pill });
    }).join("") || `<div class="empty">אין משימות לימודים פתוחות</div>`}</div>`;
  } else if (key === "nutrition") body = nutritionView();
  else if (key === "workouts") body = workoutsView();
  else if (key === "ideas") {
    const list = itemsOf(key);
    body = quickAdd(key, "רעיון חדש...") + (list.length ? `<div class="ideas">${list.map((i) => `<button class="idea" data-open="${i.id}" style="text-align:right"><div class="t">💡 ${esc(i.title)}</div><div class="s">${esc(prettyDay(i.created_at.slice(0, 10)))}${i.body ? " · " + esc(i.body.slice(0, 60)) : ""}</div></button>`).join("")}</div>` : `<div class="empty">עוד אין רעיונות. תגיד לי מה עלה לך בראש.</div>`);
  } else if (key === "claude") {
    const list = itemsOf(key).sort((x, y) => y.created_at.localeCompare(x.created_at));
    body = `<div class="card" style="margin-bottom:12px;line-height:1.55">אני (Claude) קורא את המוח שלך ומשאיר כאן ניתוחים והערות. כדי לבקש ניתוח, תכתוב לי בצ׳אט ב-Claude Duet, למשל "תנתח לי את התזונה של השבוע" או "מה אני מזניח?".</div>` +
      `<div class="list">${list.map((i) => `<div class="card insight" data-open="${i.id}"><div style="font-weight:700">${esc(i.title)}</div><div class="muted" style="font-size:12px;margin:4px 0 8px">${esc(prettyDay(i.created_at.slice(0, 10)))}</div><div style="white-space:pre-wrap;line-height:1.55">${esc(i.body)}</div></div>`).join("") || `<div class="empty">עוד אין הערות</div>`}</div>`;
  } else {
    const list = itemsOf(key);
    body = quickAdd(key, "להוסיף...") + `<div class="list">${list.map((i) => rowHTML(i)).join("") || `<div class="empty">ריק בינתיים</div>`}</div>`;
  }
  $app.innerHTML = `<div class="fade-in">${head(a.name, a.emoji, a.color, D.areas.some((x) => x.key === key) ? `<button class="back" id="editarea" aria-label="עריכת האזור">✏️</button>` : "")}${body}</div>` + dock({ left: "home" });
  const ea = document.getElementById("editarea"); if (ea) ea.onclick = () => openAreaEdit(area(key));
  bindRows(); bindQuickAdd(); bindDock(key === "claude" ? null : key);
  const sub = document.getElementById("sub");
  if (sub) sub.onclick = () => { location.href = feedUrl(D.feed_token).replace(/^https:/, "webcal:"); };
  if (key === "nutrition") bindNutrition();
  if (key === "workouts") bindWorkouts();
}

function addToIphone(id) { location.href = feedUrl(D.feed_token, id); }

/* nutrition */
function nutritionView() {
  const t = today();
  const g = D.goals || {};
  const tot = nutritionTotals(t);
  const bar = (label, v, goal, unit) => {
    const pct = goal ? Math.min(100, Math.round((v / goal) * 100)) : 0;
    return `<div class="macro"><div class="top"><span>${label}</span><span><b>${Math.round(v).toLocaleString()}</b> / ${num(goal).toLocaleString()} ${unit}</span></div><div class="bar ${goal && v > goal * 1.05 ? "over" : ""}"><i style="width:${pct}%"></i></div></div>`;
  };
  const meals = itemsOf("nutrition").filter((m) => m.kind === "meal" && m.day).sort((a, b) => (b.day + b.created_at).localeCompare(a.day + a.created_at));
  const days = [...new Set(meals.map((m) => m.day))].slice(0, 7);
  return `<div class="card">
      ${bar("קלוריות", tot.kcal, g.kcal, "")}${bar("חלבון", tot.protein, g.protein, "ג׳")}${bar("פחמימות", tot.carbs, g.carbs, "ג׳")}${bar("שומן", tot.fat, g.fat, "ג׳")}
      ${tot.missing ? `<div class="muted" style="font-size:13px">${tot.missing} ארוחות בלי ערכים. Claude יכול להעריך אותן אם תבקש בצ׳אט.</div>` : ""}
      <div class="actions" style="display:flex;gap:8px;margin-top:8px"><button class="primary" id="addmeal" style="flex:1">➕ ארוחה</button></div>
    </div>
    ${days.map((d) => { const list = meals.filter((m) => m.day === d); const dt = nutritionTotals(d);
      return `<div class="section-title">${esc(prettyDay(d))} · ${dt.kcal.toLocaleString()} קל׳ · ${dt.protein} ג׳ חלבון</div>
      <div class="list">${list.map((m) => rowHTML(m, { check: false, noBody: true, right: `<span class="pill ${m.data?.needs_estimate ? "warn" : ""}">${m.data?.needs_estimate ? "בלי ערכים" : `${num(m.data?.kcal)} קל׳`}</span>` })).join("")}</div>`; }).join("") || `<div class="empty">עוד לא נרשמו ארוחות</div>`}`;
}
function bindNutrition() { document.getElementById("addmeal").onclick = () => openMeal(); }

function openMeal(m = null) {
  const d = m?.data || {};
  sheet(`<h3>${m ? "עריכת ארוחה" : "ארוחה חדשה"}</h3>
    <label class="f">מה אכלת?</label><input id="mt" value="${esc(m?.title || "")}" placeholder="למשל: חזה עוף עם אורז" />
    <div class="grid4" style="margin-top:10px">
      ${[["kcal", "קל׳"], ["protein", "חלבון"], ["carbs", "פחמ׳"], ["fat", "שומן"]].map(([k, l]) => `<div><label class="f">${l}</label><input id="m_${k}" inputmode="decimal" value="${d[k] ?? ""}" /></div>`).join("")}
    </div>
    <label class="f">יום</label><input id="md" type="date" value="${m?.day || today()}" />
    <div class="actions">${m ? `<button class="ghost" id="mdel">מחיקה</button>` : ""}<button class="primary" id="msave">שמירה</button></div>`);
  document.getElementById("msave").onclick = () => {
    const title = document.getElementById("mt").value.trim(); if (!title) return toast("מה אכלת?");
    const data = { ...d };
    for (const k of ["kcal", "protein", "carbs", "fat"]) { const v = document.getElementById("m_" + k).value.trim(); if (v === "") delete data[k]; else data[k] = +v; }
    if (data.kcal != null) delete data.needs_estimate; else data.needs_estimate = true;
    const day = document.getElementById("md").value || today();
    closeSheet(); save({ ...(m || {}), area: "nutrition", kind: "meal", title, day, data, source: m?.source || "app" });
  };
  const del = document.getElementById("mdel"); if (del) del.onclick = () => { closeSheet(); remove(m.id); };
}

/* workouts */
function workoutsView() {
  const t = today(), s = weekStart();
  const logs = weekLogs();
  const gym = logs.filter((w) => w.data?.workout !== "basketball");
  const goal = num(D.goals?.gym_per_week) || 3;
  const tpls = itemsOf("workouts").filter((w) => w.kind === "template").sort((a, b) => num(a.data?.order) - num(b.data?.order));
  const hd = latestHealthDay();
  const hv = (m) => { const x = hd && healthOf(m, hd); return x ? Math.round(x.value).toLocaleString() : "—"; };
  const last7 = Array.from({ length: 7 }, (_, i) => addDays(t, i - 6));
  const kc = last7.map((d) => num(healthOf("active_kcal", d)?.value));
  const max = Math.max(...kc, 1);
  const lv = getLive(), ltpl = lv && D.items.find((x) => x.id === lv.tpl);
  return `${ltpl ? `<button class="resume" data-live="${ltpl.id}"><span style="font-size:22px">⏱️</span><span class="t">אימון ${esc(ltpl.title)} פעיל · ${Math.max(1, Math.round((Date.now() - lv.started) / 60000))} דק׳</span><span>להמשיך ‹</span></button>` : ""}<div class="card">
      <div style="display:flex;justify-content:space-between;align-items:baseline"><b style="font-size:18px">השבוע: ${gym.length}/${goal} אימונים</b><span class="muted" style="font-size:13px">כדורסל: ${logs.length - gym.length}</span></div>
      <div class="week mt">${Array.from({ length: 7 }, (_, i) => { const d = addDays(s, i); const has = logs.filter((w) => w.day === d);
        return `<div class="d ${has.length ? "has" : ""} ${d === t ? "today" : ""}">${DAYS[i].slice(0, 1)}׳<br>${has.map((w) => w.data?.workout === "basketball" ? "🏀" : "💪").join("") || "·"}</div>`; }).join("")}</div>
      <div class="muted mt" style="font-size:13px">${esc(D.goals?.basketball ? "כדורסל: " + D.goals.basketball : "")}</div>
    </div>
    <div class="section-title">⌚ מהשעון${hd ? ` · ${esc(prettyDay(hd))}` : ""}</div>
    ${hd ? `<div class="health">
        <div class="stat"><div class="v">${hv("steps")}</div><div class="l">צעדים</div></div>
        <div class="stat"><div class="v">${hv("active_kcal")}</div><div class="l">קלוריות פעילות</div></div>
        <div class="stat"><div class="v">${hv("exercise_min")}</div><div class="l">דקות אימון</div></div>
        <div class="stat"><div class="v">${hv("resting_hr")}</div><div class="l">דופק במנוחה</div></div>
      </div><div class="card mt"><div class="muted" style="font-size:13px">קלוריות פעילות, 7 ימים</div><div class="spark-bars">${kc.map((v) => `<i style="height:${Math.max(4, Math.round((v / max) * 100))}%"></i>`).join("")}</div></div>`
      : `<div class="card">עוד לא הגיעו נתונים מהשעון. <a href="#/settings">איך מחברים את Apple Watch</a></div>`}
    <div class="section-title">התוכניות שלך</div>
    ${tpls.map((w) => { const last = lastLogOf(w);
      return `<div class="card tpl"><div class="h"><b>${esc(w.title)}</b><button class="small-btn" data-tedit="${w.id}" aria-label="עריכת האימון">✏️ עריכה</button></div>
      <ul>${(w.data?.exercises || []).map((e) => `<li>${esc(e.name)} · ${esc(e.sets)}×${esc(e.reps)}</li>`).join("") || `<li>עוד אין תרגילים</li>`}</ul>
      ${last ? `<div class="last">פעם אחרונה: ${esc(prettyDay(last.day))}${last.data?.minutes ? ` · ${last.data.minutes} דק׳` : ""}</div>` : ""}
      <div class="acts"><button class="primary" data-live="${w.id}">▶ להתחיל אימון</button><button class="ghost" data-done="${w.id}" style="padding:11px 14px">סיימתי ✓</button></div></div>`; }).join("")}
    <button class="ghost" id="newtpl" style="width:100%;margin-bottom:10px">➕ סוג אימון חדש</button>
    <div style="display:flex;gap:8px"><button class="ghost" id="bb" style="flex:1">🏀 הייתי בכדורסל</button><button class="ghost" id="other" style="flex:1">אימון אחר</button></div>
    ${logs.length ? `<div class="section-title">נרשמו השבוע</div><div class="list">${logs.map((w) => rowHTML(w, { check: false })).join("")}</div>` : ""}`;
}
function bindWorkouts() {
  $app.querySelectorAll("[data-done]").forEach((b) => (b.onclick = () => {
    const tpl = D.items.find((x) => x.id === b.dataset.done);
    save({ area: "workouts", kind: "log", title: `אימון ${tpl.title}`, day: today(), data: { workout: tpl.ext_id?.replace("workout:", "") || tpl.title, template_id: tpl.id }, source: "app" }, "אימון נרשם 💪");
  }));
  $app.querySelectorAll("[data-live]").forEach((b) => (b.onclick = () => go(`#/workout/${b.dataset.live}`)));
  $app.querySelectorAll("[data-tedit]").forEach((b) => (b.onclick = () => go(`#/workout-edit/${b.dataset.tedit}`)));
  document.getElementById("newtpl").onclick = () => go("#/workout-edit/new");
  document.getElementById("bb").onclick = () => save({ area: "workouts", kind: "log", title: "כדורסל", day: today(), data: { workout: "basketball" }, source: "app" }, "כדורסל נרשם 🏀");
  document.getElementById("other").onclick = () => openItem({ area: "workouts", kind: "log", title: "", day: today(), data: {} });
}

/* ---------------- capture (voice / text) ---------------- */
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
function openCapture(autoStart = false, forceKey = null) {
  const areas = D.areas.filter((a) => a.active !== false && a.key !== "claude");
  sheet(`<h3>מה לשמור במוח?</h3>
    <div class="rec">
      ${SR ? `<button class="rec-btn" id="rec">🎙️</button><div class="s" id="recs">לחץ ודבר. אני אמיין לבד.</div>`
           : `<div class="s">ההקלטה הקולית לא זמינה כאן. לחץ על המיקרופון במקלדת של האייפון כדי להכתיב.</div>`}
    </div>
    <textarea id="cap" placeholder="למשל: תזכיר לי מחר לקנות מתנה לליה"></textarea>
    <div id="pv"></div>
    <div class="actions"><button class="ghost" id="cx">ביטול</button><button class="primary" id="cs">שמירה במוח</button></div>`);
  const ta = document.getElementById("cap");
  let source = "text"; let current = []; const picked = {}; const when = {};
  const update = () => {
    const text = ta.value.trim();
    const pv = document.getElementById("pv");
    if (!text) { pv.innerHTML = ""; current = []; return; }
    current = classifyMany(text, liveAreas()).map((c, i) => {
      const k = picked[i] || (forceKey && !picked[i] ? forceKey : null);
      let out = k ? forceArea(c, k) : c;
      const o = when[i];
      if (o) { out = { ...out, data: { ...(out.data || {}) } };
        if ("day" in o) out.day = o.day || null;
        if ("time" in o) out.at_time = o.time || null;
        if ("end" in o) { if (o.end) out.data.end_day = o.end; else delete out.data.end_day; } }
      return out;
    });
    const many = current.length > 1;
    pv.innerHTML = (many ? `<div class="muted" style="font-size:13px;margin-top:8px">זיהיתי ${current.length} דברים נפרדים:</div>` : "") + current.map((c, i) => {
      const a = area(c.area);
      return `<div class="preview" style="border-color:${esc(a.color)}66">
        ${many ? `<button class="x" data-rm="${i}" aria-label="הסרה">✕</button>` : ""}
        <div class="k">${esc(a.emoji)} ישמר ב${esc(a.name)}</div><div style="font-weight:600;margin-top:3px">${esc(c.title)}</div>
        ${DATED.includes(c.area) ? `<div class="grid2 pv-when" style="margin-top:8px">
            <div><label class="f" style="margin-top:0">יום</label><input type="date" data-pd="${i}" value="${esc(c.day || "")}" /></div>
            <div><label class="f" style="margin-top:0">${c.area === "calendar" ? "עד יום" : "שעה"}</label>${c.area === "calendar"
              ? `<input type="date" data-pe="${i}" value="${esc(c.data?.end_day || "")}" />` : `<input type="time" data-pt="${i}" value="${esc(c.at_time || "")}" />`}</div></div>
          ${c.area === "calendar" && c.at_time ? `<div class="k" style="margin-top:6px">🕒 ${esc(c.at_time)}</div>` : ""}
          ${c.area === "calendar" && !c.day ? `<div class="k" style="margin-top:6px;color:#fbbf24">לא זיהיתי תאריך. בחר יום כדי שזה יופיע בלו״ז וביומן.</div>` : ""}`
          : c.day || c.at_time ? `<div class="k" style="margin-top:6px">📅 ${esc(whenLabel(c))}</div>` : ""}
        ${c.area === "nutrition" ? `<div class="k" style="margin-top:6px">${c.data.kcal != null ? `${c.data.kcal} קל׳` : "בלי קלוריות. אפשר לבקש מ-Claude להעריך."}${c.data.protein != null ? ` · ${c.data.protein} ג׳ חלבון` : ""}</div>` : ""}
        <div class="chips">${areas.map((x) => `<button class="chip ${x.key === c.area ? "on" : ""}" data-i="${i}" data-a="${x.key}" style="--c:${x.color}">${x.emoji} ${esc(x.name)}</button>`).join("")}</div>
      </div>`;
    }).join("");
    pv.querySelectorAll("[data-a]").forEach((c) => (c.onclick = () => { picked[c.dataset.i] = c.dataset.a; update(); }));
    const setWhen = (el, f) => { el.onchange = () => { (when[el.dataset[f === "day" ? "pd" : f === "end" ? "pe" : "pt"]] ||= {})[f] = el.value; update(); }; };
    pv.querySelectorAll("[data-pd]").forEach((el) => setWhen(el, "day"));
    pv.querySelectorAll("[data-pe]").forEach((el) => setWhen(el, "end"));
    pv.querySelectorAll("[data-pt]").forEach((el) => setWhen(el, "time"));
    pv.querySelectorAll("[data-rm]").forEach((c) => (c.onclick = () => {
      const keep = current.filter((_, j) => j !== +c.dataset.rm).map((x) => x.title);
      ta.value = keep.join("\n"); Object.keys(picked).forEach((k) => delete picked[k]); Object.keys(when).forEach((k) => delete when[k]); update();
    }));
  };
  ta.oninput = () => { Object.keys(when).forEach((k) => delete when[k]); update(); };
  document.getElementById("cx").onclick = closeSheet;
  document.getElementById("cs").onclick = async () => {
    if (!current.length) return toast("כתוב או הקלט משהו");
    if (current.some((c) => c.area === "calendar" && !c.day)) return toast("חסר יום לאירוע בלו״ז. בחר יום ושמור");
    stopRec(); closeSheet();
    const list = current.map((c) => (c.data?.end_day && (!c.day || c.data.end_day <= c.day) ? { ...c, data: { ...c.data, end_day: undefined } } : c));
    for (const c of list) await save({ ...c, source }, null);
    toast(list.length > 1 ? `נשמרו ${list.length} דברים במוח 🧠` : `נשמר ב${area(list[0].area).name} 🧠`);
  };
  let rec = null, listening = false, base = "";
  const recBtn = document.getElementById("rec");
  function stopRec() { if (rec && listening) try { rec.stop(); } catch {} listening = false; recBtn?.classList.remove("on"); }
  if (recBtn) {
    recBtn.onclick = () => {
      if (listening) return stopRec();
      rec = new SR(); rec.lang = "he-IL"; rec.interimResults = true; rec.continuous = true;
      base = ta.value ? ta.value.trim() + " " : "";
      rec.onresult = (ev) => {
        let txt = "";
        for (let i = 0; i < ev.results.length; i++) txt += ev.results[i][0].transcript;
        ta.value = (base + txt).trim(); source = "voice"; update();
      };
      rec.onerror = (e) => { document.getElementById("recs").textContent = e.error === "not-allowed" ? "צריך לאשר גישה למיקרופון" : "ההקלטה נעצרה. אפשר גם להקליד או להכתיב מהמקלדת."; stopRec(); };
      rec.onend = () => { listening = false; recBtn.classList.remove("on"); const s = document.getElementById("recs"); if (s && ta.value) s.textContent = "סיימתי לשמוע. אפשר לתקן ולשמור."; };
      try { rec.start(); listening = true; recBtn.classList.add("on"); document.getElementById("recs").textContent = "מקשיב... לחץ שוב כדי לעצור"; }
      catch { document.getElementById("recs").textContent = "לא הצלחתי להתחיל הקלטה"; }
    };
    if (autoStart) setTimeout(() => recBtn.click(), 250);
  } else setTimeout(() => ta.focus(), 250);
  $sheet.dataset.onclose = "rec";
  sheetCleanup = stopRec;
}

/* ---------------- item editor ---------------- */
function openItem(it) {
  if (!it) return;
  if (it.area === "nutrition" && it.kind === "meal") return openMeal(it);
  const areas = D.areas.filter((a) => a.active !== false);
  sheet(`<h3>${it.id ? "עריכה" : "חדש"}</h3>
    <label class="f">כותרת</label><input id="it" value="${esc(it.title)}" />
    <label class="f">פרטים</label><textarea id="ib" style="min-height:80px">${esc(it.body || "")}</textarea>
    <label class="f">אזור במוח</label><select id="ia">${areas.map((a) => `<option value="${a.key}" ${a.key === it.area ? "selected" : ""}>${a.emoji} ${esc(a.name)}</option>`).join("")}</select>
    <div class="grid2"><div><label class="f">יום</label><input id="id" type="date" value="${it.day || ""}" /></div><div><label class="f">שעה</label><input id="ih" type="time" value="${hhmm(it.at_time)}" /></div></div>
    <div id="iendw" ${it.area === "calendar" ? "" : "hidden"}><label class="f">עד יום (לאירוע של כמה ימים)</label><input id="iend" type="date" value="${esc(it.data?.end_day || "")}" /></div>
    <div class="actions">${it.id ? `<button class="ghost" id="idel">מחיקה</button>` : ""}${it.id && it.day ? `<button class="ghost" id="iics">➕📅 לאייפון</button>` : ""}<button class="primary" id="isave">שמירה</button></div>`);
  const iaSel = document.getElementById("ia");
  iaSel.onchange = () => { document.getElementById("iendw").hidden = iaSel.value !== "calendar"; };
  document.getElementById("isave").onclick = () => {
    const title = document.getElementById("it").value.trim(); if (!title) return toast("חסרה כותרת");
    const ar = iaSel.value;
    const day = document.getElementById("id").value || null;
    if (ar === "calendar" && !day) return toast("בחר יום, כדי שזה יופיע בלו״ז וביומן");
    let end = ar === "calendar" ? document.getElementById("iend").value || null : null;
    if (end && (!day || end <= day)) end = null;
    const data = { ...(it.data || {}) }; if (end) data.end_day = end; else delete data.end_day;
    const body = document.getElementById("ib").value, at_time = document.getElementById("ih").value || null;
    closeSheet();
    save({ ...it, title, body, area: ar, kind: ar === it.area ? it.kind : ({ reminders: "task", calendar: "event", ideas: "idea", study: "deadline", workouts: "log" }[ar] || "note"),
      day, at_time, data, source: it.source || "app" });
  };
  const del = document.getElementById("idel"); if (del) del.onclick = () => { if (confirm("למחוק?")) { closeSheet(); remove(it.id); } };
  const ics = document.getElementById("iics"); if (ics) ics.onclick = () => addToIphone(it.id);
}

/* ---------------- settings ---------------- */
function renderSettings() {
  const g = D.goals || {};
  const body = JSON.stringify({ p_code: "הקוד שלך", p_payload: { steps: "…", active_kcal: "…", exercise_min: "…", resting_hr: "…" } });
  const pushOn = pushSupported() && Notification.permission === "granted" && localStorage.getItem("push_on");
  $app.innerHTML = head("הגדרות", "⚙️", "#64748b") + `
    <div class="section-title">🔔 תזכורות בפוש</div>
    <div class="card">
      <div style="line-height:1.55">פעמיים ביום אשלח לך מה קרוב: בבוקר מה יש היום, ובערב מה מחכה מחר.</div>
      ${!pushSupported() || !isStandalone() ? `<div class="muted mt" style="font-size:14px">באייפון התראות עובדות רק מהאפליקציה שעל מסך הבית: ב-Safari לוחצים שיתוף ← הוסף למסך הבית, פותחים משם, וחוזרים לכאן.</div>` : ""}
      <form id="pt" class="grid2 mt"><div><label class="f">בוקר</label><input name="a" type="time" value="${esc(D.push?.times?.[0] || "08:30")}" /></div><div><label class="f">ערב</label><input name="b" type="time" value="${esc(D.push?.times?.[1] || "20:00")}" /></div></form>
      <div style="display:flex;gap:8px" class="mt">
        ${pushOn ? `<button class="ghost" id="pt-test" style="flex:1">התראת בדיקה</button><button class="ghost" id="pt-off" style="flex:1">כיבוי</button>` : `<button class="primary" id="pt-on" style="flex:1" ${pushSupported() ? "" : "disabled"}>להפעיל התראות</button>`}
        <button class="ghost" id="pt-save" style="flex:1">שמירת שעות</button>
      </div>
    </div>
    <div class="section-title">⌚ חיבור Apple Watch (דרך Shortcuts)</div>
    <div class="card">
      <div style="line-height:1.55">אפליקציה מהדפדפן לא יכולה לקרוא את Apple Health ישירות, אז קיצור דרך באייפון שולח את הנתונים למוח פעם ביום.</div>
      <ol class="steps">
        <li>באפליקציית <b>קיצורים</b> צור קיצור חדש בשם "My Brain בריאות".</li>
        <li>הוסף <b>חפש דגימות בריאות</b>: סוג <b>צעדים</b>, תאריך התחלה <b>היום</b>. אחריו <b>חשב סטטיסטיקה</b>: <b>סכום</b>.</li>
        <li>חזור על זה עבור <b>אנרגיה פעילה</b> (סכום), <b>דקות אימון</b> (סכום) ו<b>דופק במנוחה</b> (ממוצע).</li>
        <li>הוסף <b>קבל תוכן של כתובת URL</b> עם הכתובת למטה. שיטה <b>POST</b>, כותרות: <code>apikey</code> עם המפתח למטה, ו-<code>Content-Type</code> = <code>application/json</code>.</li>
        <li>גוף בקשה <b>JSON</b>: שדה <code>p_code</code> עם הקוד האישי שלך, ושדה <code>p_payload</code> מסוג מילון עם <code>steps</code>, <code>active_kcal</code>, <code>exercise_min</code>, <code>resting_hr</code>, כל אחד עם התוצאה המתאימה.</li>
        <li>בלשונית <b>אוטומציה</b>: <b>שעה ביום</b>, 23:00 כל יום, <b>הפעל מיד</b>, ובחר את הקיצור.</li>
      </ol>
      <div class="copybox"><code id="hu">${esc(healthUrl)}</code><button class="small-btn" data-copy="hu">העתקה</button></div>
      <div class="copybox"><code id="hk">${esc(SUPABASE_KEY)}</code><button class="small-btn" data-copy="hk">העתקה</button></div>
      <div class="muted" style="font-size:13px">דוגמה לגוף: <code>${esc(body)}</code></div>
    </div>

    <div class="section-title">📅 יומן האייפון</div>
    <div class="card"><div style="line-height:1.55">מנוי ליומן My Brain: כל פריט עם תאריך מופיע באייפון ומתעדכן לבד. אפשר גם להוסיף אירוע בודד ליומן הרגיל עם הכפתור ➕📅.</div>
      <button class="primary mt" id="sub" style="width:100%">להוסיף את היומן לאייפון</button></div>

    <div class="section-title">🎯 יעדים</div>
    <form class="card" id="gf">
      <div class="grid2">
        <div><label class="f">קלוריות</label><input name="kcal" inputmode="numeric" value="${g.kcal ?? ""}" /></div>
        <div><label class="f">חלבון (ג׳)</label><input name="protein" inputmode="numeric" value="${g.protein ?? ""}" /></div>
        <div><label class="f">פחמימות (ג׳)</label><input name="carbs" inputmode="numeric" value="${g.carbs ?? ""}" /></div>
        <div><label class="f">שומן (ג׳)</label><input name="fat" inputmode="numeric" value="${g.fat ?? ""}" /></div>
        <div><label class="f">אימונים בשבוע</label><input name="gym_per_week" inputmode="numeric" value="${g.gym_per_week ?? ""}" /></div>
      </div>
      <button class="primary mt" style="width:100%">שמירת יעדים</button>
    </form>

    <div class="section-title">🧠 אזורי המוח</div>
    <div class="list" id="arealist">${D.areas.map((a, i) => `<div class="row" style="--ac:${esc(a.color)}">
        <span style="font-size:22px">${esc(a.emoji)}</span>
        <div class="main" data-edit="${esc(a.key)}"><div class="t">${esc(a.name)}</div>${a.active === false ? `<div class="s">מוסתר</div>` : ""}</div>
        <button class="small-btn" data-move="${i}" data-dir="-1" aria-label="למעלה" ${i === 0 ? "disabled style=opacity:.3" : ""}>↑</button>
        <button class="small-btn" data-move="${i}" data-dir="1" aria-label="למטה" ${i === D.areas.length - 1 ? "disabled style=opacity:.3" : ""}>↓</button>
        <button class="small-btn" data-edit="${esc(a.key)}">עריכה</button></div>`).join("")}</div>
    <div class="section-title">🧩 אזור חדש במוח</div>
    <form class="card" id="af">
      <div class="grid2"><div><label class="f">שם</label><input name="name" placeholder="למשל: כספים" required /></div><div><label class="f">אימוג׳י</label><input name="emoji" placeholder="💰" /></div></div>
      <label class="f">מילים שישייכו לכאן (מופרדות בפסיק)</label><input name="kw" placeholder="משכורת, השקעה, חשבון" />
      <label class="f">צבע</label><input name="color" type="color" value="#14b8a6" style="height:48px;padding:4px" />
      <button class="primary mt" style="width:100%">הוספת אזור</button>
    </form>

    <div class="section-title">🔐 קוד אישי</div>
    <form class="card" id="cf"><input name="c" type="password" placeholder="קוד חדש (לפחות 6 תווים)" minlength="6" required /><button class="ghost mt" style="width:100%">החלפת קוד</button></form>
    <button class="ghost mt" id="lo" style="width:100%">יציאה מהמכשיר הזה</button>
    <div class="muted mt" style="font-size:12px;text-align:center">My Brain · גרסה 1</div>`;
  const on = document.getElementById("pt-on"); if (on) on.onclick = enablePush;
  const off = document.getElementById("pt-off"); if (off) off.onclick = disablePush;
  const tst = document.getElementById("pt-test"); if (tst) tst.onclick = async () => { try { await api.pushTest(); toast("נשלחה התראת בדיקה"); } catch (e) { handleErr(e); } };
  document.getElementById("pt-save").onclick = async () => {
    const f = new FormData(document.getElementById("pt"));
    try { D.push = await api.pushTimes([f.get("a"), f.get("b")].filter(Boolean)); toast("השעות נשמרו"); } catch (e) { toast("שעה לא תקינה"); }
  };
  $app.querySelectorAll("[data-edit]").forEach((b) => (b.onclick = () => openAreaEdit(area(b.dataset.edit))));
  $app.querySelectorAll("[data-move]").forEach((b) => (b.onclick = () => moveArea(+b.dataset.move, +b.dataset.dir)));
  $app.querySelectorAll("[data-copy]").forEach((b) => (b.onclick = async () => { try { await navigator.clipboard.writeText(document.getElementById(b.dataset.copy).textContent); toast("הועתק"); } catch { toast("לא הצלחתי להעתיק"); } }));
  document.getElementById("sub").onclick = () => { location.href = feedUrl(D.feed_token).replace(/^https:/, "webcal:"); };
  document.getElementById("gf").onsubmit = async (ev) => {
    ev.preventDefault(); const f = new FormData(ev.target); const goals = {};
    for (const [k, v] of f) if (String(v).trim() !== "") goals[k] = +v;
    try { D.goals = await api.setGoals(goals); toast("היעדים נשמרו"); } catch (e) { handleErr(e); }
  };
  document.getElementById("af").onsubmit = async (ev) => {
    ev.preventDefault(); const f = new FormData(ev.target);
    const name = String(f.get("name")).trim(); if (!name) return;
    const key = "a_" + Date.now().toString(36);
    try {
      const a = await api.saveArea({ key, name, emoji: String(f.get("emoji") || "•").trim() || "•", color: f.get("color"), sort: 50 + D.areas.length,
        keywords: String(f.get("kw") || "").split(/[,،]/).map((s) => s.trim()).filter(Boolean) });
      D.areas.push(a); toast(`האזור ${name} נוסף למוח`); ev.target.reset();
    } catch (e) { handleErr(e); }
  };
  document.getElementById("cf").onsubmit = async (ev) => {
    ev.preventDefault(); const c = new FormData(ev.target).get("c").trim();
    try { await api.changeCode(c); setCode(c); toast("הקוד הוחלף"); ev.target.reset(); } catch (e) { /code_too_short/.test(e.message) ? toast("לפחות 6 תווים") : handleErr(e); }
  };
  document.getElementById("lo").onclick = () => { if (confirm("לצאת? תצטרך את הקוד כדי להיכנס שוב.")) { setCode(""); D = null; location.hash = ""; boot(); } };
}




/* ---------------- live workout + workout editor ---------------- */
let liveTimer = null;
const LIVE_KEY = "brain_live";
const getLive = () => { try { return JSON.parse(localStorage.getItem(LIVE_KEY) || "null"); } catch { return null; } };
const setLive = (v) => (v ? localStorage.setItem(LIVE_KEY, JSON.stringify(v)) : localStorage.removeItem(LIVE_KEY));
const workoutKey = (tpl) => tpl.ext_id?.startsWith("workout:") ? tpl.ext_id.slice(8) : tpl.id;
const lastLogOf = (tpl) => itemsOf("workouts").filter((w) => w.kind === "log" && (w.data?.template_id === tpl.id || w.data?.workout === workoutKey(tpl)))
  .sort((a, b) => (b.day + b.created_at).localeCompare(a.day + a.created_at))[0];
const clock = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
  return (h ? h + ":" + String(m).padStart(2, "0") : String(m)) + ":" + String(x).padStart(2, "0"); };

function renderLive(id) {
  const tpl = D.items.find((x) => x.id === id && x.kind === "template");
  if (!tpl) return go("#/area/workouts");
  let lv = getLive();
  if (lv && lv.tpl !== id) {
    const other = D.items.find((x) => x.id === lv.tpl);
    if (other && !confirm(`יש אימון ${other.title} פעיל. לסגור אותו בלי לשמור ולהתחיל ${tpl.title}?`)) return go(`#/workout/${other.id}`);
    lv = null;
  }
  if (!lv) { lv = { tpl: id, started: Date.now(), done: {} }; setLive(lv); }
  const ex = tpl.data?.exercises || [];
  const last = lastLogOf(tpl);
  const lastDone = (name) => last?.data?.exercises?.find?.((e) => e.name === name)?.done;
  const totals = () => { const target = ex.reduce((n, e) => n + (num(e.sets) || 1), 0); const done = ex.reduce((n, e, i) => n + (lv.done[i] || 0), 0); return { target, done }; };
  const draw = () => {
    const { target, done } = totals();
    $app.innerHTML = `<div class="fade-in">${head("אימון " + tpl.title, "⏱️", "#ef4444")}
      <div class="card live-bar"><div class="live-head"><span class="clock" id="clk">${clock(Date.now() - lv.started)}</span>
        <div style="flex:1"><div class="muted" style="font-size:13px">${done} מתוך ${target} סטים</div><div class="bar mt" style="margin-top:6px"><i style="width:${target ? Math.round((done / target) * 100) : 0}%"></i></div></div></div></div>
      <div class="list">${ex.map((e, i) => { const n = lv.done[i] || 0, goal = num(e.sets) || 1, prev = lastDone(e.name);
        return `<div class="card ex ${n >= goal ? "done" : ""}">
          <div class="main" data-all="${i}"><div class="t">${esc(e.name)}</div><div class="s">יעד ${esc(goal)}×${esc(e.reps)}${prev != null ? ` · פעם קודמת ${prev}` : ""}</div>
            <div class="setdots">${Array.from({ length: Math.max(goal, n) }, (_, k) => `<i class="${k < n ? "on" : ""}"></i>`).join("")}</div></div>
          <div class="counter"><button data-minus="${i}" aria-label="להוריד סט">−</button><b>${n}/${goal}</b><button class="plus" data-plus="${i}" aria-label="סט בוצע">+</button></div></div>`; }).join("") || `<div class="empty">אין תרגילים באימון הזה. <a href="#/workout-edit/${tpl.id}">להוסיף תרגילים</a></div>`}</div>
      <div class="actions" style="display:flex;gap:10px;margin-top:16px"><button class="ghost" id="lcancel" style="flex:1">ביטול</button><button class="primary" id="lfinish" style="flex:2">סיום ושמירה</button></div></div>`;
    $app.querySelectorAll("[data-plus]").forEach((b) => (b.onclick = () => { const i = +b.dataset.plus; lv.done[i] = (lv.done[i] || 0) + 1; setLive(lv); if (navigator.vibrate) navigator.vibrate(15); draw(); }));
    $app.querySelectorAll("[data-minus]").forEach((b) => (b.onclick = () => { const i = +b.dataset.minus; lv.done[i] = Math.max(0, (lv.done[i] || 0) - 1); setLive(lv); draw(); }));
    $app.querySelectorAll("[data-all]").forEach((b) => (b.onclick = () => { const i = +b.dataset.all, goal = num(ex[i].sets) || 1; lv.done[i] = (lv.done[i] || 0) >= goal ? 0 : goal; setLive(lv); draw(); }));
    document.getElementById("lcancel").onclick = () => { if (confirm("לבטל את האימון בלי לשמור?")) { setLive(null); go("#/area/workouts"); } };
    document.getElementById("lfinish").onclick = async () => {
      const { target, done } = totals();
      if (!done && !confirm("לא סימנת אף סט. לשמור בכל זאת?")) return;
      const minutes = Math.max(1, Math.round((Date.now() - lv.started) / 60000));
      const exercises = ex.map((e, i) => ({ name: e.name, sets: num(e.sets) || 1, reps: e.reps, done: lv.done[i] || 0 }));
      const saved = await save({ area: "workouts", kind: "log", title: `אימון ${tpl.title}`, day: today(), body: `${done} מתוך ${target} סטים · ${minutes} דק׳`,
        data: { workout: workoutKey(tpl), template_id: tpl.id, minutes, sets_done: done, sets_target: target, exercises }, source: "app" }, "האימון נשמר 💪");
      if (saved) { setLive(null); go("#/area/workouts"); }
    };
  };
  draw();
  liveTimer = setInterval(() => { const c = document.getElementById("clk"); if (c) c.textContent = clock(Date.now() - lv.started); }, 1000);
}

function renderTplEdit(id) {
  const isNew = id === "new";
  const tpl = isNew ? null : D.items.find((x) => x.id === id && x.kind === "template");
  if (!isNew && !tpl) return go("#/area/workouts");
  let name = tpl?.title || "";
  let ex = (tpl?.data?.exercises || []).map((e) => ({ name: e.name || "", sets: e.sets ?? 3, reps: e.reps ?? "10" }));
  if (isNew && !ex.length) ex = [{ name: "", sets: 3, reps: "10" }];
  const read = () => { name = document.getElementById("tn").value; $app.querySelectorAll(".ex-edit").forEach((r, i) => {
    ex[i] = { name: r.querySelector("[data-f=name]").value, sets: r.querySelector("[data-f=sets]").value, reps: r.querySelector("[data-f=reps]").value }; }); };
  const draw = () => {
    $app.innerHTML = `<div class="fade-in">${head(isNew ? "אימון חדש" : "עריכת " + name, "✏️", "#ef4444")}
      <label class="f">שם האימון</label><input id="tn" maxlength="40" value="${esc(name)}" placeholder="למשל: גב וכתפיים" />
      <div class="section-title">תרגילים</div>
      <div class="muted" style="font-size:12.5px;margin:-4px 6px 8px">שם · סטים · חזרות</div>
      <div class="list">${ex.map((e, i) => `<div class="card ex-edit">
        <input data-f="name" value="${esc(e.name)}" placeholder="תרגיל" />
        <input data-f="sets" inputmode="numeric" value="${esc(e.sets)}" aria-label="סטים" />
        <input data-f="reps" value="${esc(e.reps)}" aria-label="חזרות" />
        <div class="tools"><button data-up="${i}" aria-label="למעלה" ${i ? "" : "disabled style=opacity:.3"}>↑</button><button data-del="${i}" aria-label="מחיקה">✕</button></div></div>`).join("")}</div>
      <button class="ghost mt" id="addex" style="width:100%">➕ תרגיל</button>
      <div class="actions" style="display:flex;gap:10px;margin-top:18px">${isNew ? "" : `<button class="ghost" id="tdel" style="flex:1">מחיקת האימון</button>`}<button class="primary" id="tsave" style="flex:2">שמירה</button></div></div>`;
    document.getElementById("addex").onclick = () => { read(); ex.push({ name: "", sets: 3, reps: "10" }); draw(); const ins = $app.querySelectorAll('[data-f="name"]'); ins[ins.length - 1]?.focus(); };
    $app.querySelectorAll("[data-del]").forEach((b) => (b.onclick = () => { read(); ex.splice(+b.dataset.del, 1); draw(); }));
    $app.querySelectorAll("[data-up]").forEach((b) => (b.onclick = () => { read(); const i = +b.dataset.up; if (i) [ex[i - 1], ex[i]] = [ex[i], ex[i - 1]]; draw(); }));
    document.getElementById("tsave").onclick = async () => {
      read();
      const title = name.trim(); if (!title) return toast("חסר שם לאימון");
      const exercises = ex.filter((e) => e.name.trim()).map((e) => ({ name: e.name.trim(), sets: Math.max(1, Math.min(20, parseInt(e.sets, 10) || 1)), reps: String(e.reps || "").trim() || "10" }));
      const order = tpl?.data?.order ?? 1 + Math.max(0, ...itemsOf("workouts").filter((w) => w.kind === "template").map((w) => num(w.data?.order)));
      const saved = await save({ ...(tpl || {}), area: "workouts", kind: "template", title, data: { ...(tpl?.data || {}), order, exercises }, source: tpl?.source || "app" }, "האימון נשמר");
      if (saved) go("#/area/workouts");
    };
    const del = document.getElementById("tdel");
    if (del) del.onclick = () => { if (confirm(`למחוק את האימון ${tpl.title}? האימונים שכבר נרשמו נשארים.`)) { remove(tpl.id); go("#/area/workouts"); } };
  };
  draw();
}

/* ---------------- edit an area ---------------- */
const EMOJIS = ["🧠", "⏰", "📅", "💪", "🥗", "💡", "🎓", "📝", "✨", "💰", "📈", "🏠", "❤️", "👨‍👩‍👦", "🐶", "✈️", "🎮", "🏀", "📚", "🎵", "🛒", "🚗", "💼", "🧘"];
const COLORS = ["#f59e0b", "#3b82f6", "#ef4444", "#22c55e", "#a855f7", "#06b6d4", "#ec4899", "#14b8a6", "#f97316", "#64748b"];
function openAreaEdit(a) {
  let emoji = a.emoji || "•", color = a.color || "#8b5cf6";
  sheet(`<h3>עריכת אזור</h3>
    <label class="f">שם</label><input id="an" maxlength="30" value="${esc(a.name)}" />
    <label class="f">אימוג׳י</label>
    <div class="chips" id="ae">${EMOJIS.map((e) => `<button class="chip ${e === emoji ? "on" : ""}" data-e="${e}" style="font-size:20px;padding:6px 10px">${e}</button>`).join("")}</div>
    <input id="aei" maxlength="8" value="${esc(emoji)}" placeholder="או כל אימוג׳י אחר" />
    <label class="f">צבע</label>
    <div class="chips" id="ac">${COLORS.map((c) => `<button class="chip ${c === color ? "on" : ""}" data-c="${c}" style="--c:${c};width:38px;height:38px;padding:0;background:${c}" aria-label="צבע"></button>`).join("")}</div>
    <label class="f">מילים שישייכו לכאן (מופרדות בפסיק)</label><textarea id="ak" style="min-height:70px">${esc((a.keywords || []).join(", "))}</textarea>
    <label class="f" style="display:flex;align-items:center;gap:10px;color:var(--text)"><input id="aa" type="checkbox" style="width:22px;height:22px" ${a.active === false ? "" : "checked"} />להציג במוח</label>
    <div class="actions"><button class="ghost" id="ax">ביטול</button><button class="primary" id="as">שמירה</button></div>
    ${PROTECTED_AREAS.includes(a.key) ? `<div class="muted" style="font-size:13px;margin-top:14px;text-align:center">את האזור הזה אפשר רק להסתיר: הווידג׳ט, ההתראות והיומן נשענים עליו.</div>`
      : `<button class="ghost danger" id="adel" style="width:100%;margin-top:14px">🗑️ מחיקת האזור</button>`}`);
  const del = document.getElementById("adel"); if (del) del.onclick = () => openAreaDelete(a);
  const ei = document.getElementById("aei");
  document.querySelectorAll("#ae [data-e]").forEach((b) => (b.onclick = () => { emoji = b.dataset.e; ei.value = emoji; document.querySelectorAll("#ae .chip").forEach((x) => x.classList.toggle("on", x === b)); }));
  ei.oninput = () => { emoji = ei.value.trim() || "•"; document.querySelectorAll("#ae .chip").forEach((x) => x.classList.toggle("on", x.dataset.e === emoji)); };
  document.querySelectorAll("#ac [data-c]").forEach((b) => (b.onclick = () => { color = b.dataset.c; document.querySelectorAll("#ac .chip").forEach((x) => x.classList.toggle("on", x === b)); }));
  document.getElementById("ax").onclick = closeSheet;
  document.getElementById("as").onclick = async () => {
    const name = document.getElementById("an").value.trim(); if (!name) return toast("חסר שם");
    const next = { ...a, name, emoji: emoji || "•", color, active: document.getElementById("aa").checked,
      keywords: document.getElementById("ak").value.split(/[,،\n]/).map((x) => x.trim()).filter(Boolean) };
    try {
      const saved = await api.saveArea(next);
      D.areas = D.areas.map((x) => (x.key === saved.key ? saved : x));
      closeSheet(); toast("האזור עודכן"); render();
    } catch (e) { handleErr(e); }
  };
}
const PROTECTED_AREAS = ["calendar", "study", "reminders"];
function openAreaDelete(a) {
  const n = itemsOf(a.key).length;
  const targets = D.areas.filter((x) => x.key !== a.key && x.key !== "claude");
  const def = targets.find((x) => x.key === "notes") || targets[0];
  sheet(`<h3>למחוק את ${esc(a.emoji)} ${esc(a.name)}?</h3>
    <div style="line-height:1.55">האזור יימחק מהמוח לגמרי. ${n ? `יש בו ${n} פריטים. מה לעשות איתם?` : "אין בו פריטים."}</div>
    ${n ? `<label class="f" style="display:flex;align-items:center;gap:10px;color:var(--text)"><input type="radio" name="dm" value="move" checked style="width:20px;height:20px" />להעביר אותם לאזור:</label>
      <select id="dt">${targets.map((x) => `<option value="${x.key}" ${x === def ? "selected" : ""}>${x.emoji} ${esc(x.name)}</option>`).join("")}</select>
      <label class="f" style="display:flex;align-items:center;gap:10px;color:var(--text)"><input type="radio" name="dm" value="drop" style="width:20px;height:20px" />למחוק אותם יחד עם האזור</label>` : ""}
    <div class="actions"><button class="ghost" id="dx">ביטול</button><button class="primary danger" id="dgo">מחיקה</button></div>`);
  document.getElementById("dx").onclick = () => openAreaEdit(a);
  document.getElementById("dgo").onclick = async () => {
    const drop = n && document.querySelector('input[name="dm"]:checked')?.value === "drop";
    const moveTo = n && !drop ? document.getElementById("dt").value : null;
    if (drop && !confirm(`למחוק את האזור ואת ${n} הפריטים שבו?`)) return;
    try {
      await api.deleteArea(a.key, moveTo);
      closeSheet(); D = await api.get();
      toast(moveTo ? `האזור נמחק. ${n} פריטים עברו ל${area(moveTo).name}` : "האזור נמחק");
      if (location.hash === "#/settings") render(); else go("#/settings");
    } catch (e) { handleErr(e); }
  };
}
async function moveArea(i, dir) {
  const j = i + dir; if (j < 0 || j >= D.areas.length) return;
  const list = D.areas.slice(); [list[i], list[j]] = [list[j], list[i]];
  try {
    const changed = list.map((a, k) => ({ ...a, sort: k + 1 })).filter((a, k) => a.sort !== D.areas.find((x) => x.key === a.key).sort);
    for (const a of changed) await api.saveArea(a);
    D.areas = list.map((a, k) => ({ ...a, sort: k + 1 })); render();
  } catch (e) { handleErr(e); }
}

/* ---------------- push ---------------- */
const isStandalone = () => window.matchMedia?.("(display-mode: standalone)").matches || navigator.standalone === true;
const pushSupported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
const b64ToBytes = (b64) => { const p = "=".repeat((4 - (b64.length % 4)) % 4); const s = atob((b64 + p).replace(/-/g, "+").replace(/_/g, "/")); return Uint8Array.from(s, (c) => c.charCodeAt(0)); };
async function enablePush() {
  if (!pushSupported()) return toast(isStandalone() ? "המכשיר הזה לא תומך בהתראות" : "קודם להוסיף את האפליקציה למסך הבית");
  try {
    const perm = await Notification.requestPermission();
    if (perm !== "granted") return toast("ההתראות לא אושרו. אפשר לאשר בהגדרות האייפון");
    const reg = await navigator.serviceWorker.ready;
    const key = await api.pushKey();
    let sub = await reg.pushManager.getSubscription();
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(key) });
    await api.pushSubscribe(sub.toJSON());
    localStorage.setItem("push_on", "1");
    toast("ההתראות פועלות 🔔");
    render();
  } catch (e) { console.error(e); toast("לא הצלחתי להפעיל התראות"); }
}
async function disablePush() {
  try {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    if (sub) { await api.pushUnsubscribe(sub.endpoint); await sub.unsubscribe(); }
    localStorage.removeItem("push_on"); toast("ההתראות כבויות במכשיר הזה"); render();
  } catch (e) { handleErr(e); }
}

/* ---------------- sheet ---------------- */
let sheetCleanup = null;
function sheet(html) {
  $sheet.innerHTML = `<div class="sheet-bg" id="sbg"></div><div class="sheet"><div class="grab"></div>${html}</div>`;
  document.getElementById("sbg").onclick = closeSheet;
}
function closeSheet() { if (sheetCleanup) { sheetCleanup(); sheetCleanup = null; } $sheet.innerHTML = ""; }

/* ---------------- start ---------------- */
/* ---------------- updates ----------------
   A Home Screen app keeps running in the background, so a new version would only show after a full restart.
   On each return to the app we ask the server for version.json; when BUILD differs we reload once. */
const BUILD = "2026-12-30.1802";
let swReg = null;
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).then((r) => { swReg = r; }).catch(() => {});
  let hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener("controllerchange", () => { if (hadController && !$sheet.innerHTML) location.reload(); hadController = true; });
}
async function checkForUpdate() {
  try {
    swReg?.update().catch(() => {});
    const r = await fetch("version.json?t=" + Date.now(), { cache: "no-store" });
    const v = await r.json();
    if (v.build && v.build !== BUILD && !$sheet.innerHTML && sessionStorage.getItem("reloaded_for") !== v.build) {
      sessionStorage.setItem("reloaded_for", v.build);
      location.reload();
    }
  } catch { /* offline */ }
}
setTimeout(checkForUpdate, 3000);
document.addEventListener("visibilitychange", async () => {
  if (document.visibilityState === "visible") checkForUpdate();
  if (document.visibilityState === "visible" && D && getCode() && !$sheet.innerHTML) {
    try { D = await api.get(); api.pushStatus().then((p) => { D.push = p; }).catch(() => {}); render(); } catch {}
  }
});
boot();
