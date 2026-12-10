import { addDaysISO } from "./dateUtils";

export const MADRID_TIMEZONE = "Europe/Madrid";

export const WEEKLY_RESET_DAYS = [
  { value: 1, label: "Monday", short: "Mon" },
  { value: 2, label: "Tuesday", short: "Tue" },
  { value: 3, label: "Wednesday", short: "Wed" },
  { value: 4, label: "Thursday", short: "Thu" },
  { value: 5, label: "Friday", short: "Fri" },
  { value: 6, label: "Saturday", short: "Sat" },
  { value: 0, label: "Sunday", short: "Sun" },
];

const VALID_RESET_MODES = new Set(["none", "weekly", "monthly", "on_max"]);

const MADRID_DATE_FORMATTER = new Intl.DateTimeFormat("en-GB", {
  timeZone: MADRID_TIMEZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function isValidISODate(value) {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

export function getMadridISODate(now = new Date()) {
  const dt = now instanceof Date ? now : new Date(now);
  const parts = MADRID_DATE_FORMATTER.formatToParts(Number.isFinite(dt.getTime()) ? dt : new Date());
  const map = {};
  for (const part of parts) {
    if (part.type !== "literal") map[part.type] = part.value;
  }
  if (map.year && map.month && map.day) {
    return `${map.year}-${map.month}-${map.day}`;
  }
  const fallback = Number.isFinite(dt.getTime()) ? dt : new Date();
  const y = fallback.getFullYear();
  const m = String(fallback.getMonth() + 1).padStart(2, "0");
  const d = String(fallback.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function getWeekdayFromISO(isoDate) {
  if (!isValidISODate(isoDate)) return null;
  const [y, m, d] = isoDate.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export function normalizeAutoResetConfig(autoReset) {
  if (!autoReset || typeof autoReset !== "object") {
    return { mode: "none" };
  }
  const mode = VALID_RESET_MODES.has(autoReset.mode) ? autoReset.mode : "none";
  if (mode === "weekly") {
    const rawDay = Number(autoReset.dayOfWeek);
    const dayOfWeek = Number.isInteger(rawDay) && rawDay >= 0 && rawDay <= 6 ? rawDay : 0;
    return { mode: "weekly", dayOfWeek };
  }
  return { mode };
}

export function getWeeklyCycleEndISO(isoDate, targetDayOfWeek = 0) {
  const dow = getWeekdayFromISO(isoDate);
  if (dow === null) return "";
  const target = Number.isInteger(targetDayOfWeek) && targetDayOfWeek >= 0 && targetDayOfWeek <= 6
    ? targetDayOfWeek
    : 0;
  const daysUntilEnd = (target - dow + 7) % 7;
  return addDaysISO(isoDate, daysUntilEnd);
}

export function shouldAutoResetStreak(entry, cfg, todayISO = getMadridISODate()) {
  if (!entry || typeof entry !== "object") return false;
  const val = Number(entry.value || 0);
  if (!Number.isFinite(val) || val <= 0) return false;
  if (!isValidISODate(todayISO)) return false;

  const rule = normalizeAutoResetConfig(cfg?.autoReset);
  if (rule.mode === "none") return false;

  if (rule.mode === "weekly") {
    if (!isValidISODate(entry.lastUpdated)) return false;
    const cycleEnd = getWeeklyCycleEndISO(entry.lastUpdated, rule.dayOfWeek);
    return Boolean(cycleEnd && todayISO > cycleEnd);
  }

  if (rule.mode === "monthly") {
    if (!isValidISODate(entry.lastUpdated)) return false;
    return todayISO.slice(0, 7) > entry.lastUpdated.slice(0, 7);
  }

  if (rule.mode === "on_max") {
    const maxVal = Number(cfg?.max || 0);
    if (!Number.isFinite(maxVal) || maxVal <= 0 || val < maxVal) return false;
    const lastUpd = isValidISODate(entry.lastUpdated) ? entry.lastUpdated : "";
    const maxOn = isValidISODate(entry.maxAchievedOn) ? entry.maxAchievedOn : "";
    const refDate = maxOn && lastUpd ? (maxOn >= lastUpd ? maxOn : lastUpd) : (maxOn || lastUpd);
    return Boolean(refDate && todayISO > refDate);
  }

  return false;
}

export function getEffectiveStreakEntry(entry, cfg, todayISO = getMadridISODate()) {
  if (!entry || typeof entry !== "object") {
    return { value: 0, lastUpdated: "" };
  }
  if (!shouldAutoResetStreak(entry, cfg, todayISO)) {
    return entry;
  }
  return {
    ...entry,
    value: 0,
    lastUpdated: "",
    maxAchievedOn: entry.maxAchievedOn || "",
    maxAchievedAt: entry.maxAchievedAt || "",
    floatWindows: Array.isArray(entry.floatWindows) ? entry.floatWindows : [],
  };
}

export function formatAutoResetLabel(autoReset) {
  const rule = normalizeAutoResetConfig(autoReset);
  if (rule.mode === "weekly") {
    const dayObj = WEEKLY_RESET_DAYS.find((d) => d.value === rule.dayOfWeek);
    return `Auto-reset: Weekly after ${dayObj?.short || "Sun"} (00:00)`;
  }
  if (rule.mode === "monthly") {
    return "Auto-reset: End of month (00:00)";
  }
  if (rule.mode === "on_max") {
    return "Auto-reset: End of day when max reached";
  }
  return "";
}

export function computeAutoResetUpdatesForStudents({
  students = [],
  streakConfigs = [],
  todayISO = getMadridISODate(),
} = {}) {
  const safeStudents = Array.isArray(students) ? students : [];
  const safeConfigs = Array.isArray(streakConfigs) ? streakConfigs : [];
  if (safeStudents.length === 0 || safeConfigs.length === 0 || !isValidISODate(todayISO)) {
    return [];
  }

  const updates = [];
  for (const stu of safeStudents) {
    if (!stu?.id) continue;
    const streaks = stu.streaks && typeof stu.streaks === "object" ? stu.streaks : null;
    if (!streaks) continue;

    let changed = false;
    const nextStreaks = { ...streaks };

    for (const cfg of safeConfigs) {
      if (!cfg?.id) continue;
      const entry = streaks[cfg.id];
      if (shouldAutoResetStreak(entry, cfg, todayISO)) {
        nextStreaks[cfg.id] = getEffectiveStreakEntry(entry, cfg, todayISO);
        changed = true;
      }
    }

    if (changed) {
      updates.push({ studentId: stu.id, nextStreaks });
    }
  }

  return updates;
}
