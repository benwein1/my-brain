import { SUPABASE_URL, SUPABASE_KEY } from "./config.js";

const CODE_KEY = "brain_code";
export const getCode = () => localStorage.getItem(CODE_KEY) || "";
export const setCode = (c) => (c ? localStorage.setItem(CODE_KEY, c) : localStorage.removeItem(CODE_KEY));

export async function rpc(fn, args = {}) {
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
};

export const feedUrl = (token, id) =>
  `${SUPABASE_URL}/functions/v1/brain-ics?t=${encodeURIComponent(token)}${id ? `&id=${encodeURIComponent(id)}` : ""}`;
export const healthUrl = `${SUPABASE_URL}/rest/v1/rpc/brain_ingest_health`;
export { SUPABASE_KEY };
