import {
  getMadridISODate,
  normalizeAutoResetConfig,
  getWeeklyCycleEndISO,
  shouldAutoResetStreak,
  getEffectiveStreakEntry,
  formatAutoResetLabel,
  computeAutoResetUpdatesForStudents,
} from "./streakResetUtils";

describe("streakResetUtils", () => {
  test("getMadridISODate converts UTC timestamps around midnight to Madrid date", () => {
    // 2026-12-09 23:30 UTC is 2026-12-10 00:30 CET (Europe/Madrid)
    expect(getMadridISODate(Date.UTC(2026, 11, 9, 23, 30, 0))).toBe("2026-12-10");
    // 2026-12-09 22:30 UTC is 2026-12-09 23:30 CET (Europe/Madrid)
    expect(getMadridISODate(Date.UTC(2026, 11, 9, 22, 30, 0))).toBe("2026-12-09");
  });

  test("normalizeAutoResetConfig handles missing, invalid, weekly, monthly, and on_max configs", () => {
    expect(normalizeAutoResetConfig(undefined)).toEqual({ mode: "none" });
    expect(normalizeAutoResetConfig({ mode: "weird" })).toEqual({ mode: "none" });
    expect(normalizeAutoResetConfig({ mode: "weekly", dayOfWeek: 5 })).toEqual({
      mode: "weekly",
      dayOfWeek: 5,
    });
    expect(normalizeAutoResetConfig({ mode: "weekly", dayOfWeek: 99 })).toEqual({
      mode: "weekly",
      dayOfWeek: 0,
    });
    expect(normalizeAutoResetConfig({ mode: "monthly" })).toEqual({ mode: "monthly" });
    expect(normalizeAutoResetConfig({ mode: "on_max" })).toEqual({ mode: "on_max" });
  });

  test("weekly reset treats chosen day as last included day until 00:00 next day", () => {
    // 2026-12-09 is Wednesday; 2026-12-13 is Sunday
    const cfgSun = { id: "s1", max: 5, autoReset: { mode: "weekly", dayOfWeek: 0 } };
    expect(getWeeklyCycleEndISO("2026-12-09", 0)).toBe("2026-12-13");
    expect(getWeeklyCycleEndISO("2026-12-13", 0)).toBe("2026-12-13");

    const entryWed = { value: 3, lastUpdated: "2026-12-09" };
    expect(shouldAutoResetStreak(entryWed, cfgSun, "2026-12-13")).toBe(false); // Sunday included
    expect(shouldAutoResetStreak(entryWed, cfgSun, "2026-12-14")).toBe(true); // Monday 00:00 resets

    const entrySun = { value: 4, lastUpdated: "2026-12-13" };
    expect(shouldAutoResetStreak(entrySun, cfgSun, "2026-12-13")).toBe(false);
    expect(shouldAutoResetStreak(entrySun, cfgSun, "2026-12-14")).toBe(true);

    // Mid-week reset: Friday (5) is last included day
    const cfgFri = { id: "s1", max: 5, autoReset: { mode: "weekly", dayOfWeek: 5 } };
    // 2026-12-11 is Friday -> ends 2026-12-11, resets 2026-12-12 (Sat)
    expect(shouldAutoResetStreak({ value: 2, lastUpdated: "2026-12-11" }, cfgFri, "2026-12-11")).toBe(false);
    expect(shouldAutoResetStreak({ value: 2, lastUpdated: "2026-12-11" }, cfgFri, "2026-12-12")).toBe(true);
    // 2026-12-12 (Sat) belongs to NEXT Friday cycle ending 2026-12-18
    expect(shouldAutoResetStreak({ value: 1, lastUpdated: "2026-12-12" }, cfgFri, "2026-12-18")).toBe(false);
    expect(shouldAutoResetStreak({ value: 1, lastUpdated: "2026-12-12" }, cfgFri, "2026-12-19")).toBe(true);
  });

  test("monthly reset includes last day of month until 00:00 of the 1st", () => {
    const cfg = { id: "m1", max: 10, autoReset: { mode: "monthly" } };
    const entryDec = { value: 6, lastUpdated: "2026-12-15" };
    expect(shouldAutoResetStreak(entryDec, cfg, "2026-12-31")).toBe(false);
    expect(shouldAutoResetStreak(entryDec, cfg, "2027-01-01")).toBe(true);

    const entryFeb = { value: 2, lastUpdated: "2026-02-28" };
    expect(shouldAutoResetStreak(entryFeb, cfg, "2026-02-28")).toBe(false);
    expect(shouldAutoResetStreak(entryFeb, cfg, "2026-03-01")).toBe(true);
  });

  test("on_max reset keeps streak at max all day and resets next day while preserving floatWindows & maxAchievedOn", () => {
    const cfg = { id: "x1", max: 5, autoReset: { mode: "on_max" } };
    const maxedEntry = {
      value: 5,
      lastUpdated: "2026-12-09",
      maxAchievedOn: "2026-12-09",
      maxAchievedAt: "2026-12-09T11:00:00.000Z",
      floatWindows: [{ start: "2026-12-10", end: "2026-12-16", multiplierBonus: 0.5 }],
    };

    expect(shouldAutoResetStreak(maxedEntry, cfg, "2026-12-09")).toBe(false);
    expect(shouldAutoResetStreak(maxedEntry, cfg, "2026-12-10")).toBe(true);

    const effective = getEffectiveStreakEntry(maxedEntry, cfg, "2026-12-10");
    expect(effective).toEqual({
      value: 0,
      lastUpdated: "",
      maxAchievedOn: "2026-12-09",
      maxAchievedAt: "2026-12-09T11:00:00.000Z",
      floatWindows: [{ start: "2026-12-10", end: "2026-12-16", multiplierBonus: 0.5 }],
    });

    // If student already started new cycle (value < max), old maxAchievedOn must NOT trigger reset
    const newCycleEntry = {
      value: 2,
      lastUpdated: "2026-12-11",
      maxAchievedOn: "2026-12-09",
    };
    expect(shouldAutoResetStreak(newCycleEntry, cfg, "2026-12-12")).toBe(false);
  });

  test("computeAutoResetUpdatesForStudents returns only students needing updates", () => {
    const configs = [
      { id: "w", max: 5, autoReset: { mode: "weekly", dayOfWeek: 0 } },
      { id: "m", max: 5, autoReset: { mode: "monthly" } },
      { id: "n", max: 5 },
    ];
    const students = [
      {
        id: "s1",
        streaks: {
          w: { value: 3, lastUpdated: "2026-12-13" },
          m: { value: 2, lastUpdated: "2026-12-10" },
        },
      },
      {
        id: "s2",
        streaks: {
          w: { value: 1, lastUpdated: "2026-12-14" },
          n: { value: 4, lastUpdated: "2026-11-01" },
        },
      },
      {
        id: "s3",
        streaks: {
          w: { value: 0, lastUpdated: "" },
        },
      },
    ];

    const updates = computeAutoResetUpdatesForStudents({
      students,
      streakConfigs: configs,
      todayISO: "2026-12-14",
    });

    expect(updates).toHaveLength(1);
    expect(updates[0].studentId).toBe("s1");
    expect(updates[0].nextStreaks.w.value).toBe(0);
    expect(updates[0].nextStreaks.w.lastUpdated).toBe("");
    expect(updates[0].nextStreaks.m.value).toBe(2);
  });

  test("formatAutoResetLabel formats each mode cleanly", () => {
    expect(formatAutoResetLabel()).toBe("");
    expect(formatAutoResetLabel({ mode: "none" })).toBe("");
    expect(formatAutoResetLabel({ mode: "weekly", dayOfWeek: 0 })).toBe("Auto-reset: Weekly after Sun (00:00)");
    expect(formatAutoResetLabel({ mode: "monthly" })).toBe("Auto-reset: End of month (00:00)");
    expect(formatAutoResetLabel({ mode: "on_max" })).toBe("Auto-reset: End of day when max reached");
  });
});
