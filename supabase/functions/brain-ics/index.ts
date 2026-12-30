// iPhone calendar subscription feed for My Brain.
// URL: https://<project>.supabase.co/functions/v1/brain-ics?t=<feed token>[&id=<item id>]
// The token is checked inside the database function brain_feed.
const SB_URL = Deno.env.get("SUPABASE_URL")!;
const SB_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
const TZ = "Asia/Jerusalem";

type Item = {
  id: string; area: string; kind: string; title: string; body: string;
  day: string; at_time: string | null; end_time: string | null; done: boolean; updated_at: string;
  data?: { end_day?: string } | null;
};

function tzOffsetMinutes(utc: Date): number {
  const f = new Intl.DateTimeFormat("en-US", {
    timeZone: TZ, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit",
  });
  const p = Object.fromEntries(f.formatToParts(utc).map((x) => [x.type, x.value]));
  const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
  return Math.round((asUtc - utc.getTime()) / 60000);
}

// local Israel date + time -> UTC Date
function localToUtc(day: string, time: string): Date {
  const [y, m, d] = day.split("-").map(Number);
  const [hh, mm] = time.split(":").map(Number);
  const guess = new Date(Date.UTC(y, m - 1, d, hh, mm));
  const off = tzOffsetMinutes(new Date(guess.getTime() - tzOffsetMinutes(guess) * 60000));
  return new Date(guess.getTime() - off * 60000);
}

const z = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
const esc = (s: string) => (s || "").replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
const fold = (line: string) => {
  const out: string[] = []; let cur = ""; let bytes = 0;
  for (const ch of line) {
    const b = new TextEncoder().encode(ch).length;
    if (bytes + b > 73) { out.push(cur); cur = " " + ch; bytes = 1 + b; } else { cur += ch; bytes += b; }
  }
  out.push(cur); return out.join("\r\n");
};
const emoji: Record<string, string> = { calendar: "", study: "🎓 ", reminders: "⏰ ", workouts: "💪 " };

Deno.serve(async (req) => {
  const q = new URL(req.url).searchParams;
  const t = q.get("t") || "";
  const id = q.get("id");
  if (id && !/^[0-9a-f-]{36}$/i.test(id)) return new Response("not found", { status: 404 });
  const r = await fetch(`${SB_URL}/rest/v1/rpc/brain_feed`, {
    method: "POST",
    headers: { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify(id ? { p_token: t, p_id: id } : { p_token: t }),
  });
  if (!r.ok) return new Response("not found", { status: 404 });
  const items: Item[] = await r.json();
  if (id && !items.length) return new Response("not found", { status: 404 });
  const now = z(new Date());
  const lines = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//My Brain//HE", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
  ];
  if (!id) lines.push("X-WR-CALNAME:My Brain", "X-WR-TIMEZONE:" + TZ, "REFRESH-INTERVAL;VALUE=DURATION:PT30M", "X-PUBLISHED-TTL:PT30M");
  for (const it of items) {
    lines.push("BEGIN:VEVENT", `UID:${it.id}${id ? "-single" : ""}@my-brain`, `DTSTAMP:${now}`);
    if (it.at_time) {
      const s = localToUtc(it.day, it.at_time.slice(0, 5));
      const endDay = it.data?.end_day && /^\d{4}-\d{2}-\d{2}$/.test(it.data.end_day) && it.data.end_day > it.day ? it.data.end_day : it.day;
      const e = it.end_time ? localToUtc(endDay, it.end_time.slice(0, 5)) : endDay !== it.day ? localToUtc(endDay, it.at_time.slice(0, 5)) : new Date(s.getTime() + 60 * 60000);
      lines.push(`DTSTART:${z(s)}`, `DTEND:${z(e > s ? e : new Date(s.getTime() + 60 * 60000))}`);
    } else {
      const d = it.day.replace(/-/g, "");
      const last = it.data?.end_day && /^\d{4}-\d{2}-\d{2}$/.test(it.data.end_day) && it.data.end_day > it.day ? it.data.end_day : it.day;
      const n = new Date(Date.UTC(+last.slice(0, 4), +last.slice(5, 7) - 1, +last.slice(8, 10) + 1));
      lines.push(`DTSTART;VALUE=DATE:${d}`, `DTEND;VALUE=DATE:${n.toISOString().slice(0, 10).replace(/-/g, "")}`);
    }
    lines.push(fold(`SUMMARY:${esc((it.done ? "✓ " : "") + (emoji[it.area] ?? "") + it.title)}`));
    if (it.body) lines.push(fold(`DESCRIPTION:${esc(it.body)}`));
    if (it.at_time && it.area !== "workouts") lines.push("BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:Reminder", "TRIGGER:-PT30M", "END:VALARM");
    lines.push("END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return new Response(lines.join("\r\n") + "\r\n", {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8", "Cache-Control": "no-store",
      "Content-Disposition": `inline; filename="${id ? "event" : "my-brain"}.ics"`,
    },
  });
});
