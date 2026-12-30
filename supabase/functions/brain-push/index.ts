// Sends My Brain's twice-daily push. Called only by the database (pg_cron -> _brain_push_call),
// with the x-brain-cron header. VAPID keys are made on first run and kept in brain_settings.
import webpush from "npm:web-push@3.6.7";

const SB_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const APP = "https://benwein1.github.io/my-brain/";
const H = { apikey: SERVICE, Authorization: `Bearer ${SERVICE}`, "Content-Type": "application/json" };

const rpc = async (fn: string, args: unknown = {}) => {
  const r = await fetch(`${SB_URL}/rest/v1/rpc/${fn}`, { method: "POST", headers: H, body: JSON.stringify(args) });
  if (!r.ok) throw new Error(`${fn}: ${r.status} ${await r.text()}`);
  return r.json();
};

type Digest = {
  evening: boolean; day: string;
  items: { area: string; title: string; time: string | null; kind: string }[];
  open_reminders: number; overdue: number;
  next_deadline: { title: string; day: string; days: number } | null;
  kcal_today: number; meals_today: number; gym_week: number;
  goals: { kcal?: number; gym_per_week?: number };
};
const icon: Record<string, string> = { calendar: "📅", study: "🎓", reminders: "⏰" };

function compose(d: Digest, slot: string) {
  const lines: string[] = [];
  const items = d.items.slice(0, 4).map((i) => `${icon[i.area] ?? "•"} ${i.time ? i.time + " " : ""}${i.title}`);
  if (slot === "test") {
    return { title: "My Brain 🧠", body: "ההתראות עובדות. מעכשיו תקבל תזכורת בבוקר ובערב.", url: APP };
  }
  if (items.length) lines.push(...items);
  if (d.items.length > 4) lines.push(`ועוד ${d.items.length - 4}`);
  if (!items.length) lines.push(d.evening ? "מחר אין אירועים ביומן." : "היום אין אירועים ביומן.");
  if (d.overdue) lines.push(`⚠️ ${d.overdue} דברים שהתאריך שלהם עבר`);
  else if (d.open_reminders) lines.push(`⏰ ${d.open_reminders} תזכורות פתוחות`);
  if (d.next_deadline && d.next_deadline.days <= 14) lines.push(`🎓 ${d.next_deadline.title} בעוד ${d.next_deadline.days} ימים`);
  if (d.evening) {
    const goal = d.goals?.kcal ?? 0;
    lines.push(d.meals_today ? `🥗 היום: ${Math.round(d.kcal_today).toLocaleString("he-IL")} מתוך ${goal.toLocaleString("he-IL")} קל׳` : "🥗 עוד לא נרשמה ארוחה היום");
  } else {
    lines.push(`💪 השבוע ${d.gym_week}/${d.goals?.gym_per_week ?? 3} אימונים`);
  }
  return { title: d.evening ? "מה מחכה לך מחר 🧠" : "בוקר טוב, זה היום שלך 🧠", body: lines.join("\n"), url: APP + (d.evening ? "#/area/calendar" : "") };
}

Deno.serve(async (req) => {
  try {
    const cfg = await rpc("brain_push_config");
    if (!cfg?.cron_secret || req.headers.get("x-brain-cron") !== cfg.cron_secret) return new Response("forbidden", { status: 403 });
    const { slot = "test" } = await req.json().catch(() => ({}));

    let pub = cfg.vapid_public, priv = cfg.vapid_private;
    if (!pub || !priv) {
      const k = webpush.generateVAPIDKeys();
      await rpc("brain_push_set_vapid", { p_public: k.publicKey, p_private: k.privateKey });
      const again = await rpc("brain_push_config");
      pub = again.vapid_public; priv = again.vapid_private;
    }
    if (slot === "init") return Response.json({ ok: true, ready: !!pub });
    webpush.setVapidDetails("mailto:my-brain@users.noreply.github.com", pub, priv);

    const r = await fetch(`${SB_URL}/rest/v1/brain_push_subs?select=endpoint,p256dh,auth,fails`, { headers: H });
    const subs: { endpoint: string; p256dh: string; auth: string; fails: number }[] = await r.json();
    if (!subs.length) return Response.json({ ok: true, sent: 0 });

    const msg = compose(await rpc("brain_push_digest", { p_slot: slot }), slot);
    const payload = JSON.stringify({ ...msg, tag: `brain-${slot}` });
    let sent = 0;
    for (const s of subs) {
      const where = `${SB_URL}/rest/v1/brain_push_subs?endpoint=eq.${encodeURIComponent(s.endpoint)}`;
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 6 * 3600, urgency: "normal" });
        sent++;
        await fetch(where, { method: "PATCH", headers: H, body: JSON.stringify({ fails: 0, last_sent_at: new Date().toISOString() }) });
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410 || s.fails >= 4) await fetch(where, { method: "DELETE", headers: H });
        else await fetch(where, { method: "PATCH", headers: H, body: JSON.stringify({ fails: s.fails + 1 }) });
        console.error("push failed", code);
      }
    }
    return Response.json({ ok: true, sent, of: subs.length });
  } catch (e) {
    console.error(e);
    return new Response("error", { status: 500 });
  }
});
