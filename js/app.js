import { api, getCode, setCode, feedUrl, healthUrl, SUPABASE_KEY } from "./api.js";
import { classify } from "./classify.js";
import { today, addDays, weekStart, prettyDay, hhmm, daysBetween, DAYS } from "./dates.js";
import { brainSVG } from "./brain.js";

const $app = document.getElementById("app");
const $sheet = document.getElementById("sheet-root");
let D = null; // { goals, feed_token, areas, items, health }
let brainOpen = false;

/* ---------------- helpers ---------------- */
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const area = (k) => D.areas.find((a) => a.key === k) || { key: k, name: k, emoji: "•", color: "#8b5cf6" };
const itemsOf = (k) => D.items.filter((i) => i.area === k);
const num = (v) => (v == null || v === "" ? 0 : +v || 0);
let toastT;
function toast(msg) {
  const t = document.getElementById("toast");
  t.textContent = msg; t.classList.add("show");
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("show"), 2400);
}
function go(hash) { if (location.hash === hash) render(); else location.hash = hash; }
const whenLabel = (i) => [prettyDay(i.day), hhmm(i.at_time)].filter(Boolean).join(" · ");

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
  try { D = await api.get(); render(); }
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
  if (view === "area" && arg) renderArea(decodeURIComponent(arg));
  else if (view === "settings") renderSettings();
  else renderHome();
}

/* ---------------- home ---------------- */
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
    else n = list.filter((i) => !i.done).length;
    return [a.key, n];
  }));
  const tot = nutritionTotals();
  const logs = weekLogs().filter((w) => w.data?.workout !== "basketball");
  const goalGym = num(D.goals?.gym_per_week) || 3;
  const steps = healthOf("steps", t);
  const upcoming = D.items.filter((i) => i.day && i.day >= t && !i.done && ["calendar", "study", "reminders"].includes(i.area))
    .sort((a, b) => (a.day + (a.at_time || "99")).localeCompare(b.day + (b.at_time || "99")))[0];
  const hour = +new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Jerusalem", hour: "numeric", hourCycle: "h23" }).format(new Date());
  const hello = hour < 5 ? "לילה טוב" : hour < 12 ? "בוקר טוב" : hour < 17 ? "צהריים טובים" : hour < 21 ? "ערב טוב" : "לילה טוב";

  const R = () => Math.min(window.innerWidth - 40, 440) * 0.42;
  const pos = (i, n) => {
    const a = -Math.PI / 2 + (2 * Math.PI * i) / n;
    return { x: Math.round(Math.cos(a) * R()), y: Math.round(Math.sin(a) * R() * 1.08) };
  };

  $app.innerHTML = `
    <section class="home">
      <div class="topbar">
        <button class="icon-btn" id="set" aria-label="הגדרות">⚙️</button>
        <h1>My <span>Brain</span></h1>
        <button class="icon-btn" id="cl" aria-label="Claude">✨</button>
      </div>
      <div class="greeting">${hello} בן · ${prettyDay(t)} ${+t.slice(8)}.${+t.slice(5, 7)}</div>
      <div class="stage ${brainOpen ? "open" : ""}" id="stage">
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
      <div class="today">
        <button class="stat" data-go="nutrition"><div class="v">${tot.kcal.toLocaleString()}</div><div class="l">מתוך ${num(D.goals?.kcal).toLocaleString()} קל׳</div></button>
        <button class="stat" data-go="workouts"><div class="v">${logs.length}/${goalGym}</div><div class="l">אימונים השבוע</div></button>
        <button class="stat" data-go="workouts"><div class="v">${steps ? Math.round(steps.value).toLocaleString() : "—"}</div><div class="l">צעדים היום</div></button>
      </div>
      ${upcoming ? `<button class="row next" data-item="${upcoming.id}"><span style="font-size:22px">${esc(area(upcoming.area).emoji)}</span>
        <div class="main"><div class="t">${esc(upcoming.title)}</div><div class="s">הבא בתור · ${esc(whenLabel(upcoming))}</div></div></button>` : ""}
    </section>
    <div class="capture-bar"><button class="mic-btn" id="mic"><span class="dot">🎙️</span>מה לשמור במוח?</button></div>`;

  const stage = document.getElementById("stage");
  const drawLinks = () => {
    const svg = document.getElementById("links");
    const w = stage.clientWidth, hgt = stage.clientHeight;
    svg.setAttribute("viewBox", `0 0 ${w} ${hgt}`);
    svg.innerHTML = areas.map((_, i) => { const p = pos(i, areas.length); return `<line x1="${w / 2}" y1="${hgt / 2}" x2="${w / 2 + p.x}" y2="${hgt / 2 + p.y}"/>`; }).join("");
  };
  drawLinks();
  document.getElementById("brain").onclick = () => {
    brainOpen = !brainOpen; stage.classList.toggle("open", brainOpen);
    stage.querySelectorAll(".node").forEach((n, i) => (n.style.transitionDelay = brainOpen ? `${i * 35}ms` : "0ms"));
    if (navigator.vibrate) navigator.vibrate(10);
  };
  stage.querySelectorAll(".node").forEach((n) => (n.onclick = () => go(`#/area/${encodeURIComponent(n.dataset.k)}`)));
  $app.querySelectorAll("[data-go]").forEach((b) => (b.onclick = () => go(`#/area/${b.dataset.go}`)));
  $app.querySelectorAll("[data-item]").forEach((b) => (b.onclick = () => openItem(D.items.find((x) => x.id === b.dataset.item))));
  document.getElementById("set").onclick = () => go("#/settings");
  document.getElementById("cl").onclick = () => go("#/area/claude");
  document.getElementById("mic").onclick = () => openCapture(true);
}

/* ---------------- area pages ---------------- */
function head(title, emoji, extra = "") {
  return `<div class="page-head"><button class="back" onclick="history.length>1?history.back():location.hash=''">→</button>
    <h2>${esc(emoji)} ${esc(title)}</h2>${extra}</div>`;
}
function rowHTML(i, opts = {}) {
  const a = area(i.area);
  const sub = [opts.showArea ? `${a.emoji} ${a.name}` : "", whenLabel(i), i.body && !opts.noBody ? i.body.slice(0, 70) : ""].filter(Boolean).join(" · ");
  const check = opts.check !== false && ["reminders", "calendar", "study", "notes"].includes(i.area);
  return `<div class="row ${i.done ? "done" : ""}" data-id="${i.id}">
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
    const c = classify(text, D.areas);
    const k = f.dataset.qa;
    const item = { ...c, area: k, source: "text" };
    if (k !== c.area) item.kind = { reminders: "task", calendar: "event", ideas: "idea", notes: "note", study: "deadline", nutrition: "meal" }[k] || "note";
    if (k === "nutrition") item.day = item.day || today();
    input.value = ""; save(item);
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
    const up = D.items.filter((i) => i.day && i.day >= t && ["calendar", "study", "reminders", "workouts"].includes(i.area) && !(i.area === "workouts" && i.kind === "log"))
      .sort((x, y) => (x.day + (x.at_time || "99")).localeCompare(y.day + (y.at_time || "99")));
    const byDay = {};
    for (const i of up) (byDay[i.day] ||= []).push(i);
    body = `<div class="card" style="margin-bottom:12px"><div class="t" style="font-weight:600">📲 חיבור ליומן של האייפון</div>
        <div class="s muted" style="font-size:14px;margin:6px 0 10px">כל מה שיש לו תאריך כאן (לו״ז, לימודים, תזכורות עם שעה) מופיע אוטומטית ביומן שלך, כולל מה ש-Claude מוסיף.</div>
        <button class="primary" id="sub">להוסיף את היומן My Brain לאייפון</button></div>` +
      quickAdd(key, "למשל: פגישה עם דני ביום חמישי ב-18:30") +
      (Object.keys(byDay).length ? Object.entries(byDay).map(([d, list]) => `<div class="section-title">${esc(prettyDay(d))}${daysBetween(t, d) > 6 ? ` · ${+d.slice(8)}.${+d.slice(5, 7)}` : ""}</div>
        <div class="list">${list.map((i) => rowHTML(i, { showArea: i.area !== "calendar", right: `<button class="small-btn" data-ics="${i.id}" aria-label="להוסיף ליומן">➕📅</button>` })).join("")}</div>`).join("")
        : `<div class="empty">אין אירועים קרובים</div>`);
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
  $app.innerHTML = head(a.name, a.emoji) + body + `<div class="capture-bar"><button class="mic-btn" id="mic"><span class="dot">🎙️</span>מה לשמור במוח?</button></div>`;
  bindRows(); bindQuickAdd();
  document.getElementById("mic").onclick = () => openCapture(true, key === "claude" ? null : key);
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
    closeSheet(); save({ ...(m || {}), area: "nutrition", kind: "meal", title, day: document.getElementById("md").value || today(), data, source: m?.source || "app" });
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
  return `<div class="card">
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
    ${tpls.map((w) => `<div class="card tpl"><div class="h"><b>${esc(w.title)}</b><button class="small-btn" data-done="${w.id}">סיימתי ✓</button></div>
      <ul>${(w.data?.exercises || []).map((e) => `<li>${esc(e.name)} · ${esc(e.sets)}×${esc(e.reps)}</li>`).join("")}</ul></div>`).join("")}
    <div style="display:flex;gap:8px"><button class="ghost" id="bb" style="flex:1">🏀 הייתי בכדורסל</button><button class="ghost" id="other" style="flex:1">אימון אחר</button></div>
    ${logs.length ? `<div class="section-title">נרשמו השבוע</div><div class="list">${logs.map((w) => rowHTML(w, { check: false })).join("")}</div>` : ""}`;
}
function bindWorkouts() {
  $app.querySelectorAll("[data-done]").forEach((b) => (b.onclick = () => {
    const tpl = D.items.find((x) => x.id === b.dataset.done);
    save({ area: "workouts", kind: "log", title: `אימון ${tpl.title}`, day: today(), data: { workout: tpl.ext_id?.replace("workout:", "") || tpl.title, template_id: tpl.id }, source: "app" }, "אימון נרשם 💪");
  }));
  document.getElementById("bb").onclick = () => save({ area: "workouts", kind: "log", title: "כדורסל", day: today(), data: { workout: "basketball" }, source: "app" }, "כדורסל נרשם 🏀");
  document.getElementById("other").onclick = () => openItem({ area: "workouts", kind: "log", title: "", day: today(), data: {} });
}

/* ---------------- capture (voice / text) ---------------- */
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
function openCapture(autoStart = false, forceArea = null) {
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
  let chosen = forceArea; let source = "text"; let current = null;
  const update = () => {
    const text = ta.value.trim();
    const pv = document.getElementById("pv");
    if (!text) { pv.innerHTML = ""; current = null; return; }
    current = classify(text, D.areas);
    if (chosen && chosen !== current.area) {
      current.kind = { reminders: "task", calendar: "event", ideas: "idea", notes: "note", study: "deadline", nutrition: "meal", workouts: "log" }[chosen] || "note";
      if (["nutrition", "workouts"].includes(chosen) && !current.day) current.day = today();
      current.area = chosen;
    }
    const a = area(current.area);
    pv.innerHTML = `<div class="chips">${areas.map((x) => `<button class="chip ${x.key === current.area ? "on" : ""}" data-a="${x.key}" style="--c:${x.color}">${x.emoji} ${esc(x.name)}</button>`).join("")}</div>
      <div class="preview"><div class="k">ישמר ב${esc(a.name)} בתור</div><div style="font-weight:600;margin-top:3px">${esc(current.title)}</div>
      ${current.day || current.at_time ? `<div class="k" style="margin-top:6px">📅 ${esc(whenLabel(current))}</div>` : ""}
      ${current.area === "nutrition" ? `<div class="k" style="margin-top:6px">${current.data.kcal != null ? `${current.data.kcal} קל׳` : "בלי קלוריות. אפשר לבקש מ-Claude להעריך."}${current.data.protein != null ? ` · ${current.data.protein} ג׳ חלבון` : ""}</div>` : ""}</div>`;
    pv.querySelectorAll("[data-a]").forEach((c) => (c.onclick = () => { chosen = c.dataset.a; update(); }));
  };
  ta.oninput = update;
  document.getElementById("cx").onclick = closeSheet;
  document.getElementById("cs").onclick = async () => {
    if (!current) return toast("כתוב או הקלט משהו");
    stopRec(); closeSheet();
    await save({ ...current, source }, `נשמר ב${area(current.area).name} 🧠`);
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
    <div class="actions">${it.id ? `<button class="ghost" id="idel">מחיקה</button>` : ""}${it.id && it.day ? `<button class="ghost" id="iics">➕📅 לאייפון</button>` : ""}<button class="primary" id="isave">שמירה</button></div>`);
  document.getElementById("isave").onclick = () => {
    const title = document.getElementById("it").value.trim(); if (!title) return toast("חסרה כותרת");
    const ar = document.getElementById("ia").value;
    closeSheet();
    save({ ...it, title, body: document.getElementById("ib").value, area: ar, kind: ar === it.area ? it.kind : ({ reminders: "task", calendar: "event", ideas: "idea", study: "deadline", workouts: "log" }[ar] || "note"),
      day: document.getElementById("id").value || null, at_time: document.getElementById("ih").value || null, source: it.source || "app" });
  };
  const del = document.getElementById("idel"); if (del) del.onclick = () => { if (confirm("למחוק?")) { closeSheet(); remove(it.id); } };
  const ics = document.getElementById("iics"); if (ics) ics.onclick = () => addToIphone(it.id);
}

/* ---------------- settings ---------------- */
function renderSettings() {
  const g = D.goals || {};
  const body = JSON.stringify({ p_code: "הקוד שלך", p_payload: { steps: "…", active_kcal: "…", exercise_min: "…", resting_hr: "…" } });
  $app.innerHTML = head("הגדרות", "⚙️") + `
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

/* ---------------- sheet ---------------- */
let sheetCleanup = null;
function sheet(html) {
  $sheet.innerHTML = `<div class="sheet-bg" id="sbg"></div><div class="sheet"><div class="grab"></div>${html}</div>`;
  document.getElementById("sbg").onclick = closeSheet;
}
function closeSheet() { if (sheetCleanup) { sheetCleanup(); sheetCleanup = null; } $sheet.innerHTML = ""; }

/* ---------------- start ---------------- */
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
document.addEventListener("visibilitychange", async () => {
  if (document.visibilityState === "visible" && D && getCode() && !$sheet.innerHTML) {
    try { D = await api.get(); render(); } catch {}
  }
});
boot();
