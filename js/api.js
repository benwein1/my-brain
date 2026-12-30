import { SUPABASE_URL, SUPABASE_KEY } from "./config.js";

const CODE_KEY = "brain_code";
export const getCode = () => (new URLSearchParams(location.search).has("demo") ? "demo" : localStorage.getItem(CODE_KEY) || "");
export const setCode = (c) => (c ? localStorage.setItem(CODE_KEY, c) : localStorage.removeItem(CODE_KEY));

// ?demo shows the design with made-up sample data and never touches the database.
const DEMO = new URLSearchParams(location.search).has("demo");
let demoData = null;
async function demo(fn, args) {
  if (!demoData) demoData = (await import("./demo.js")).sample();
  if (fn === "brain_get") return demoData;
  if (fn === "brain_save_item") { const it = { id: crypto.randomUUID(), created_at: new Date().toISOString(), data: {}, ...args.p_item }; demoData.items = demoData.items.filter((x) => x.id !== it.id).concat(it); return it; }
  if (fn === "brain_push_status") return { devices: 0, times: ["08:30", "20:00"] };
  if (fn === "brain_delete_area") { const n = demoData.items.filter((x) => x.area === args.p_key).length;
    demoData.items = args.p_move_to ? demoData.items.map((x) => (x.area === args.p_key ? { ...x, area: args.p_move_to } : x)) : demoData.items.filter((x) => x.area !== args.p_key);
    demoData.areas = demoData.areas.filter((a) => a.key !== args.p_key); return { deleted: args.p_key, items: n, moved_to: args.p_move_to }; }
  if (fn === "brain_save_area") { demoData.areas = demoData.areas.map((a) => (a.key === args.p_area.key ? args.p_area : a)); return args.p_area; }
  return true;
}

export async function rpc(fn, args = {}) {
  if (DEMO) return demo(fn, args);
  const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers: { apikey: SUPABASE_KEY, "Content-Type": "application/json" },
    body: JSON.stringify(args),
  });
  const text = await r.text();
  let body = null;
  try { body = text ? JSON.parse(text) : null; } catch { body = text; }
  if (!r.ok) {
    const msg = (body && body.message) || r.statusText || "error";
    const e = new Error(msg);
    e.code = body && body.code;
    throw e;
  }
  return body;
}

const withCode = (fn, args = {}) => rpc(fn, { p_code: getCode(), ...args });

export const api = {
  status: () => rpc("brain_status"),
  setup: (code) => rpc("brain_setup", { p_code: code }),
  check: (code) => rpc("brain_check", { p_code: code }),
  changeCode: (next) => withCode("brain_change_code", { p_new: next }),
  get: () => withCode("brain_get"),
  saveItem: (item) => withCode("brain_save_item", { p_item: item }),
  deleteItem: (id) => withCode("brain_delete_item", { p_id: id }),
  setGoals: (goals) => withCode("brain_set_goals", { p_goals: goals }),
  saveArea: (area) => withCode("brain_save_area", { p_area: area }),
  deleteArea: (key, moveTo = null) => withCode("brain_delete_area", { p_key: key, p_move_to: moveTo }),
  pushKey: () => rpc("brain_push_public_key"),
  pushSubscribe: (sub) => withCode("brain_push_subscribe", { p_sub: sub, p_ua: navigator.userAgent }),
  pushUnsubscribe: (endpoint) => withCode("brain_push_unsubscribe", { p_endpoint: endpoint }),
  pushStatus: () => withCode("brain_push_status"),
  pushTimes: (times) => withCode("brain_set_push_times", { p_times: times }),
  pushTest: () => withCode("brain_push_test"),
};

export const feedUrl = (token, id) =>
  `${SUPABASE_URL}/functions/v1/brain-ics?t=${encodeURIComponent(token)}${id ? `&id=${encodeURIComponent(id)}` : ""}`;
export const healthUrl = `${SUPABASE_URL}/rest/v1/rpc/brain_ingest_health`;
export { SUPABASE_KEY };
