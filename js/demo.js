// Made-up sample data for ?demo (design preview only).
import { today, addDays } from "./dates.js";
export function sample() {
  const t = today(), id = () => crypto.randomUUID(), at = new Date().toISOString();
  const it = (o) => ({ id: id(), body: "", data: {}, day: null, at_time: null, done: false, created_at: at, ...o });
  const areas = [
    ["reminders", "תזכורות", "⏰", "#f59e0b"], ["calendar", "לו״ז", "📅", "#3b82f6"], ["workouts", "אימונים", "💪", "#ef4444"],
    ["nutrition", "תזונה", "🥗", "#22c55e"], ["ideas", "רעיונות", "💡", "#a855f7"], ["study", "לימודים", "🎓", "#06b6d4"],
    ["notes", "הערות", "📝", "#64748b"], ["claude", "Claude", "✨", "#ec4899"],
  ].map(([key, name, emoji, color], sort) => ({ key, name, emoji, color, sort, keywords: [], active: true }));
  return {
    goals: { kcal: 2500, protein: 185, carbs: 270, fat: 75, gym_per_week: 3 }, feed_token: "demo", areas,
    items: [
      it({ area: "reminders", kind: "task", title: "לקנות מתנה ליום הולדת" }),
      it({ area: "reminders", kind: "task", title: "להתקשר לבנק", day: t, at_time: "10:00:00" }),
      it({ area: "calendar", kind: "event", title: "ארוחת ערב עם חברים", day: t, at_time: "20:30:00" }),
      it({ area: "calendar", kind: "event", title: "פגישה עם המנהל", day: addDays(t, 1), at_time: "09:00:00" }),
      it({ area: "study", kind: "exam", title: "מבחן לדוגמה", day: addDays(t, 12), at_time: "15:00:00" }),
      it({ area: "workouts", kind: "template", title: "Push", data: { order: 1, exercises: [{ name: "Bench press", sets: 4, reps: "10" }, { name: "Shoulder press", sets: 3, reps: "10" }] } }),
      it({ area: "workouts", kind: "log", title: "אימון Push", day: t, data: { workout: "push" } }),
      it({ area: "nutrition", kind: "meal", title: "יוגורט עם גרנולה", day: t, data: { kcal: 330, protein: 26, carbs: 33, fat: 10 } }),
      it({ area: "nutrition", kind: "meal", title: "חזה עוף עם אורז", day: t, data: { kcal: 720, protein: 55, carbs: 80, fat: 14 } }),
      it({ area: "ideas", kind: "idea", title: "אפליקציה לתכנון טיולים" }),
      it({ area: "claude", kind: "insight", title: "דוגמה להערה של Claude", body: "כאן מופיעים ניתוחים והערות על מה שיש במוח." }),
    ],
    health: [{ day: t, metric: "steps", value: 6240 }, { day: t, metric: "active_kcal", value: 410 }, { day: t, metric: "exercise_min", value: 38 }, { day: t, metric: "resting_hr", value: 58 }],
  };
}
