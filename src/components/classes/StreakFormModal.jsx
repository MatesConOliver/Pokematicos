import React, { useEffect, useRef, useState } from "react";
import {
  WEEKLY_RESET_DAYS,
  normalizeAutoResetConfig,
} from "../../utils/streakResetUtils";

export default function StreakFormModal({ request, cards, onClose, onSave }) {
  const initial = request?.initial || {};
  const initialReset = normalizeAutoResetConfig(initial.autoReset);
  const [resetMode, setResetMode] = useState(initialReset.mode);
  const [weeklyDay, setWeeklyDay] = useState(
    initialReset.mode === "weekly" ? initialReset.dayOfWeek : 0
  );
  const isOpen = Boolean(request);
  const requestResolve = request?.resolve ?? null;
  const initialId = request?.initial?.id;
  const initialAutoResetRef = useRef(initial.autoReset);
  initialAutoResetRef.current = initial.autoReset;

  useEffect(() => {
    if (!isOpen) return;
    const norm = normalizeAutoResetConfig(initialAutoResetRef.current);
    setResetMode(norm.mode);
    setWeeklyDay(norm.mode === "weekly" ? norm.dayOfWeek : 0);
  }, [isOpen, requestResolve, initialId]);

  if (!request) return null;

  const selectedRewardIds = Array.isArray(request.rewardCardIds)
    ? request.rewardCardIds
    : Array.isArray(initial.rewardCardIds)
      ? initial.rewardCardIds
      : [];

  function submit(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const emoji = String(form.get("emoji") || "").trim();
    const max = Number(form.get("max"));

    if (!emoji || !Number.isFinite(max) || max <= 0) return;

    const autoReset = normalizeAutoResetConfig(
      resetMode === "weekly"
        ? { mode: "weekly", dayOfWeek: Number(weeklyDay) }
        : { mode: resetMode }
    );

    onSave({
      emoji,
      max,
      float: form.get("float") === "on",
      stickyCelebrate: form.get("stickyCelebrate") === "on",
      rewardCardIds: selectedRewardIds,
      autoReset,
    });
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <form
        key={initial.id || "new"}
        className="modal form-modal"
        onSubmit={submit}
        onClick={(event) => event.stopPropagation()}
      >
        <h3 style={{ marginTop: 0 }}>{request.title || "Create streak"}</h3>
        <p className="muted">Set the goal, optional auto-reset, and what happens when students reach it.</p>

        <label className="form-field">
          <span>Emoji</span>
          <input className="input" name="emoji" defaultValue={initial.emoji || ""} placeholder="For example: 🔥" autoFocus required />
        </label>

        <label className="form-field">
          <span>Maximum of the streak</span>
          <input className="input" name="max" type="number" min="1" step="1" defaultValue={initial.max || ""} placeholder="For example: 5" required />
        </label>

        <label className="form-check">
          <input name="float" type="checkbox" defaultChecked={!!initial.float} />
          <span><strong>Floating emoji</strong><small>Show the emoji in the student's background after reaching the maximum.</small></span>
        </label>

        <label className="form-check">
          <input name="stickyCelebrate" type="checkbox" defaultChecked={!!initial.stickyCelebrate} />
          <span><strong>Persistent celebration</strong><small>Keep the celebration visible for the rest of the day after a reset.</small></span>
        </label>

        <fieldset className="reward-picker">
          <legend>Automatic reset (optional)</legend>
          <label className="form-field" style={{ marginTop: 4 }}>
            <span>Reset schedule</span>
            <select
              className="select"
              name="autoResetMode"
              value={resetMode}
              onChange={(e) => setResetMode(e.target.value)}
            >
              <option value="none">No automatic reset</option>
              <option value="weekly">Weekly — after a chosen day (00:00)</option>
              <option value="monthly">Monthly — end of month (00:00)</option>
              <option value="on_max">Individual — end of day max is reached (00:00)</option>
            </select>
          </label>

          {resetMode === "weekly" && (
            <label className="form-field" style={{ marginTop: 10 }}>
              <span>Last included day of each week</span>
              <select
                className="select"
                name="weeklyDay"
                value={weeklyDay}
                onChange={(e) => setWeeklyDay(Number(e.target.value))}
              >
                {WEEKLY_RESET_DAYS.map((d) => (
                  <option key={d.value} value={d.value}>
                    {d.label}
                  </option>
                ))}
              </select>
              <small className="muted" style={{ fontWeight: 400 }}>
                The chosen day is included until 00:00 before resetting for the next week.
              </small>
            </label>
          )}

          {resetMode === "monthly" && (
            <div className="muted" style={{ marginTop: 8, fontSize: 12 }}>
              The last day of each month is included until 00:00 on the 1st.
            </div>
          )}

          {resetMode === "on_max" && (
            <div className="muted" style={{ marginTop: 8, fontSize: 12 }}>
              Resets individually at 00:00 after the day each student reaches the maximum.
            </div>
          )}
        </fieldset>

        <fieldset className="reward-picker">
          <legend>Reward cards at the maximum</legend>
          <div className="muted">Choose any cards to give automatically. You can leave this empty.</div>
          <div className="reward-picker-list">
            {cards.filter((card) => (card.category || "points") === "points").map((card) => (
              <label className="reward-picker-option" key={card.id}>
                <input
                  type="checkbox"
                  checked={selectedRewardIds.includes(card.id)}
                  onChange={() => request.toggleRewardCard(card.id)}
                />
                <span>{card.title || "Untitled card"}</span>
                <strong>{Number(card.points || 0)} pts</strong>
              </label>
            ))}
            {cards.filter((card) => (card.category || "points") === "points").length === 0 && (
              <div className="muted">No points cards available.</div>
            )}
          </div>
        </fieldset>

        <div className="feedback-dialog-actions">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn primary">Save streak</button>
        </div>
      </form>
    </div>
  );
}
