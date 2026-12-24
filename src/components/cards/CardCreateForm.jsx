import React, { useEffect, useState } from "react";
import { DEFAULT_REWARD_SCOPE, normalizeRewardScope } from "../../utils/rewardScopeUtils";

export default function CardCreateForm({
  cards = [],
  defaultCategory = "points",
  defaultCatalystCardId = "",
  onCreate,
  lockedInputRef,
  unlockedInputRef,
  lockedInputBRef,
  unlockedInputBRef,
  flagConfig,
  streakConfigs = [],
  onValidationError,
}) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [points, setPoints] = useState(defaultCategory === "extra" ? 0 : 1);
  const [category, setCategory] = useState(defaultCategory);
  const [multiplierBonus, setMultiplierBonus] = useState(0);
  const [lockedFile, setLockedFile] = useState(null);
  const [unlockedFile, setUnlockedFile] = useState(null);
  const [lockedFile_B, setLockedFileB] = useState(null);
  const [unlockedFile_B, setUnlockedFileB] = useState(null);
  const [linkedStreakIds, setLinkedStreakIds] = useState([]);
  const [streakPick, setStreakPick] = useState("");
  const [streakLookup, setStreakLookup] = useState("");

  // Evolution configuration
  const [isEvolution, setIsEvolution] = useState(false);
  const [baseCardId, setBaseCardId] = useState("");
  const [requiredCopies, setRequiredCopies] = useState(3);
  const [catalystCardId, setCatalystCardId] = useState("");

  // Temporal combo configuration
  const [isCombo, setIsCombo] = useState(false);
  const [comboPeriod, setComboPeriod] = useState("week");
  const [comboRepeatMode, setComboRepeatMode] = useState("per_period");
  const [comboRequirements, setComboRequirements] = useState([{ cardId: "", count: 1 }]);

  // Optional redemption message box (rewards only)
  const [allowRedeemMessage, setAllowRedeemMessage] = useState(false);
  const [redeemMessagePrompt, setRedeemMessagePrompt] = useState("");
  const [rewardScope, setRewardScope] = useState(DEFAULT_REWARD_SCOPE);

  useEffect(() => {
    setCategory(defaultCategory);
    if (defaultCategory === "extra") {
      setPoints(0);
      setLockedFile(null);
      setLockedFileB(null);
      if (lockedInputRef?.current) lockedInputRef.current.value = "";
      if (lockedInputBRef?.current) lockedInputBRef.current.value = "";
    } else {
      setPoints((prev) => (Number(prev) === 0 ? 1 : prev));
    }
    if (defaultCategory !== "experience") {
      setMultiplierBonus(0);
    }
    if (defaultCategory !== "points") {
      setLinkedStreakIds([]);
      setStreakPick("");
      setStreakLookup("");
    }
    if (defaultCategory === "experience") {
      setIsCombo(false);
      setComboPeriod("week");
      setComboRepeatMode("per_period");
      setComboRequirements([{ cardId: "", count: 1 }]);
    }
    if (defaultCategory !== "rewards") {
      setAllowRedeemMessage(false);
      setRedeemMessagePrompt("");
      setRewardScope(DEFAULT_REWARD_SCOPE);
    }
  }, [defaultCategory, lockedInputRef, lockedInputBRef]);

  async function handleCreate() {
    if (!title.trim()) {
      if (onValidationError) onValidationError("Title required");
      return;
    }

    if (isEvolution && !baseCardId) {
      if (onValidationError) onValidationError("Select the base card for the evolution");
      return;
    }

    if (category !== "experience" && isCombo) {
      const validReqs = comboRequirements.filter((r) => Boolean(r.cardId));
      const hasEmptyRow = comboRequirements.some((r) => !r.cardId);
      if (validReqs.length === 0 || hasEmptyRow) {
        if (onValidationError) onValidationError("Select a card for each combo requirement row");
        return;
      }
    }

    const evolution = isEvolution && baseCardId ? {
      isEvolution: true,
      baseCardId,
      requiredCopies: Math.max(1, parseInt(requiredCopies, 10) || 1),
      catalystCardId: catalystCardId || "",
    } : null;

    const combo = category !== "experience" && isCombo ? {
      isCombo: true,
      period: comboPeriod,
      repeatMode: comboRepeatMode,
      requirements: comboRequirements
        .filter((r) => Boolean(r.cardId))
        .map((r) => ({
          cardId: r.cardId,
          count: Math.max(1, parseInt(r.count, 10) || 1),
        })),
    } : null;

    const parsedMultBonus = parseFloat(multiplierBonus);
    const isExtra = category === "extra";
    const isRewards = category === "rewards";
    const result = await onCreate({
      title,
      description,
      points: isExtra ? 0 : points,
      category,
      multiplierBonus:
        category === "experience" && Number.isFinite(parsedMultBonus) ? parsedMultBonus : 0,
      linkedStreakIds: category === "points" ? linkedStreakIds : [],
      lockedFile: isExtra ? null : lockedFile,
      unlockedFile,
      lockedFile_B: isExtra ? null : lockedFile_B,
      unlockedFile_B,
      evolution,
      combo,
      allowRedeemMessage: isRewards && allowRedeemMessage,
      redeemMessagePrompt: isRewards && allowRedeemMessage ? redeemMessagePrompt.trim() : "",
      ...(isRewards ? { rewardScope: normalizeRewardScope(rewardScope) } : {}),
    });
    if (result === false) return;
    setTitle("");
    setDescription("");
    setPoints(defaultCategory === "extra" ? 0 : 1);
    setCategory(defaultCategory);
    setMultiplierBonus(0);
    setIsEvolution(false);
    setBaseCardId("");
    setRequiredCopies(3);
    setCatalystCardId("");
    setIsCombo(false);
    setComboPeriod("week");
    setComboRepeatMode("per_period");
    setComboRequirements([{ cardId: "", count: 1 }]);
    setAllowRedeemMessage(false);
    setRedeemMessagePrompt("");
    setRewardScope(DEFAULT_REWARD_SCOPE);
    setLinkedStreakIds([]);
    setStreakPick("");
    setStreakLookup("");
    setLockedFile(null);
    setUnlockedFile(null);
    setLockedFileB(null);
    setUnlockedFileB(null);
    if (lockedInputRef?.current) lockedInputRef.current.value = "";
    if (unlockedInputRef?.current) unlockedInputRef.current.value = "";
    if (lockedInputBRef?.current) lockedInputBRef.current.value = "";
    if (unlockedInputBRef?.current) unlockedInputBRef.current.value = "";
  }

  function addStreakId(id) {
    if (!id) return;
    setLinkedStreakIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
    setStreakPick("");
  }

  function removeStreakId(id) {
    setLinkedStreakIds((prev) => prev.filter((x) => x !== id));
  }

  function resolveCreateStreakIdFromText(txt) {
    const t = (txt || "").trim();
    if (!t) return "";
    const n = parseInt(t, 10);
    if (Number.isFinite(n) && n >= 1 && n <= streakConfigs.length) return streakConfigs[n - 1].id;
    const byEmoji = streakConfigs.find((cfg) => (cfg.emoji || "").trim() === t);
    return byEmoji ? byEmoji.id : "";
  }

  return (
    <div>
      <input
        placeholder="Title"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        style={{ width: "100%", padding: 8, marginBottom: 8, borderRadius: 8, border: "1px solid #ddd" }}
      />
      <textarea
        placeholder="Description"
        value={description}
        onChange={(e) => setDescription(e.target.value)}
        style={{ width: "100%", padding: 8, height: 70, borderRadius: 8, border: "1px solid #ddd" }}
      />
      <div style={{ display: "flex", gap: 8, marginTop: 8, alignItems: "center", flexWrap: "wrap" }}>
        <select
          value={category}
          onChange={(e) => {
            const next = e.target.value;
            setCategory(next);
            if (next === "extra") {
              setPoints(0);
              setLockedFile(null);
              setLockedFileB(null);
              if (lockedInputRef?.current) lockedInputRef.current.value = "";
              if (lockedInputBRef?.current) lockedInputBRef.current.value = "";
            } else if (Number(points) === 0) {
              setPoints(1);
            }
            if (next !== "experience") {
              setMultiplierBonus(0);
            }
            if (next !== "points") {
              setLinkedStreakIds([]);
              setStreakPick("");
              setStreakLookup("");
            }
            if (next === "experience") {
              setIsCombo(false);
            }
            if (next !== "rewards") {
              setAllowRedeemMessage(false);
              setRedeemMessagePrompt("");
              setRewardScope(DEFAULT_REWARD_SCOPE);
            }
          }}
          style={{ padding: 8, borderRadius: 8, border: "1px solid #ddd" }}
        >
          <option value="points">Points</option>
          <option value="rewards">Rewards</option>
          <option value="experience">Experience</option>
          <option value="extra">Extra</option>
        </select>

        {category !== "extra" && (
          <input
            type="number"
            value={points}
            onChange={(e) => setPoints(e.target.value)}
            placeholder={
              category === "experience"
                ? "XP"
                : category === "rewards"
                ? "Cost (pts)"
                : "Points"
            }
            style={{ width: 90, padding: 8, borderRadius: 8, border: "1px solid #ddd" }}
          />
        )}

        {category === "rewards" && (
          <select
            aria-label="Reward redemption type"
            value={rewardScope}
            onChange={(e) => setRewardScope(normalizeRewardScope(e.target.value))}
            style={{ padding: 8, borderRadius: 8, border: "1px solid #ddd" }}
          >
            <option value="individual">Individual only</option>
            <option value="group">Group only</option>
            <option value="both">Both (group &amp; individual)</option>
          </select>
        )}

        {category === "experience" && (
          <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 700, color: "#475569" }}>
            <span>Multiplier (+x)</span>
            <input
              type="number"
              step="0.01"
              value={multiplierBonus}
              onChange={(e) => setMultiplierBonus(e.target.value)}
              placeholder="0"
              title="Added to the student's multiplier when unlocked or owned (e.g. 0.25)"
              style={{ width: 90, padding: 8, borderRadius: 8, border: "1px solid #ddd" }}
            />
          </label>
        )}
      </div>

      {category === "points" && (
        <div style={{ border: "1px solid #eee", borderRadius: 12, padding: 10, marginTop: 10 }}>
          <div style={{ fontWeight: 800 }}>Link to streaks (optional)</div>

          {(!streakConfigs || streakConfigs.length === 0) ? (
            <div className="muted" style={{ marginTop: 6 }}>
              No streak types yet. Click <b>New streak</b> at the top to create one.
            </div>
          ) : (
            <>
              <div className="muted" style={{ marginTop: 4 }}>
                Add one or more streaks by dropdown, emoji, or number order.
              </div>

              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8, alignItems: "center" }}>
                <select
                  value={streakPick}
                  onChange={(e) => setStreakPick(e.target.value)}
                  style={{ padding: 8, borderRadius: 8, border: "1px solid #ddd", minWidth: 180 }}
                >
                  <option value="">Choose streak…</option>
                  {streakConfigs.map((cfg, idx) => (
                    <option key={cfg.id} value={cfg.id}>
                      {idx + 1}) {cfg.emoji} (max {cfg.max})
                    </option>
                  ))}
                </select>

                <button className="btn" type="button" onClick={() => addStreakId(streakPick)} disabled={!streakPick}>
                  Add
                </button>
              </div>

              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8, alignItems: "center" }}>
                <input
                  value={streakLookup}
                  onChange={(e) => setStreakLookup(e.target.value)}
                  placeholder='Type emoji (🔥) or number (1)'
                  style={{ padding: 8, borderRadius: 8, border: "1px solid #ddd", minWidth: 220 }}
                />
                <button
                  className="btn"
                  type="button"
                  onClick={() => addStreakId(resolveCreateStreakIdFromText(streakLookup))}
                >
                  Add from text
                </button>
              </div>

              {linkedStreakIds.length > 0 && (
                <div style={{ marginTop: 10, display: "flex", gap: 6, flexWrap: "wrap" }}>
                  {linkedStreakIds.map((id) => {
                    const cfg = streakConfigs.find((s) => s.id === id);
                    return (
                      <span
                        key={id}
                        className="pill"
                        style={{ display: "inline-flex", gap: 6, alignItems: "center" }}
                      >
                        {cfg ? cfg.emoji : "?"}
                        <button className="btn" type="button" onClick={() => removeStreakId(id)} style={{ padding: "2px 8px" }}>
                          ✕
                        </button>
                      </span>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* Evolution configuration */}
      <div
        style={{
          border: "1px solid #c7d2fe",
          borderRadius: 12,
          padding: 12,
          marginTop: 12,
          background: isEvolution ? "#eef2ff" : "#f8fafc",
          transition: "background 0.2s",
        }}
      >
        <label
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            cursor: "pointer",
            fontWeight: 800,
            fontSize: 14,
            color: "#4338ca",
          }}
        >
          <input
            type="checkbox"
            checked={isEvolution}
            onChange={(e) => setIsEvolution(e.target.checked)}
            style={{ width: 16, height: 16, accentColor: "#4f46e5" }}
          />
          🧬 Is this an evolution of another card?
        </label>

        {isEvolution && (
          <div style={{ marginTop: 10, display: "grid", gap: 10 }}>
            <div>
              <div style={{ fontSize: 12, fontWeight: 700, color: "#374151", marginBottom: 4 }}>
                Pre-evolution base card:
              </div>
              <select
                value={baseCardId}
                onChange={(e) => setBaseCardId(e.target.value)}
                style={{
                  width: "100%",
                  padding: 8,
                  borderRadius: 8,
                  border: "1px solid #cbd5e1",
                  background: "#ffffff",
                }}
              >
                <option value="">Select base card...</option>
                {cards.map((c) => {
                  const cat = c.category || "points";
                  const metric =
                    cat === "extra"
                      ? "extra"
                      : `${c.points || 0} ${cat === "experience" ? "XP" : "pts"} - ${cat}`;
                  return (
                    <option key={c.id} value={c.id}>
                      {c.title} ({metric})
                    </option>
                  );
                })}
              </select>
            </div>

            <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
              <div style={{ flex: 1, minWidth: 140 }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: "#374151", marginBottom: 4 }}>
                  Required base copies:
                </div>
                <input
                  type="number"
                  min="1"
                  value={requiredCopies}
                  onChange={(e) => setRequiredCopies(e.target.value)}
                  style={{
                    width: "100%",
                    padding: 8,
                    borderRadius: 8,
                    border: "1px solid #cbd5e1",
                    background: "#ffffff",
                  }}
                />
              </div>

              <div style={{ flex: 1, minWidth: 160 }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: "#374151", marginBottom: 4 }}>
                  Catalyst item:
                </div>
                <select
                  value={catalystCardId}
                  onChange={(e) => setCatalystCardId(e.target.value)}
                  style={{
                    width: "100%",
                    padding: 8,
                    borderRadius: 8,
                    border: "1px solid #cbd5e1",
                    background: "#ffffff",
                  }}
                >
                  <option value="">
                    {defaultCatalystCardId
                      ? `(Universal catalyst: ${cards.find((c) => c.id === defaultCatalystCardId)?.title || "Configured"})`
                      : "(Universal catalyst — select one in Library)"}
                  </option>
                  {cards
                    .filter((c) => (c.category || "points") === "rewards" || c.category === "extra")
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.title}
                      </option>
                    ))}
                </select>
              </div>
            </div>
            <div style={{ fontSize: 11, color: "#6366f1" }}>
              💡 When evolving, 1 Catalyst from the student's inventory will be consumed and the base cards will be kept.
            </div>
          </div>
        )}
      </div>

      {/* Temporal combo configuration */}
      {category !== "experience" && (
        <div
          style={{
            border: "1px solid #99f6e4",
            borderRadius: 12,
            padding: 12,
            marginTop: 12,
            background: isCombo ? "#f0fdfa" : "#f8fafc",
            transition: "background 0.2s",
          }}
        >
          <label
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              cursor: "pointer",
              fontWeight: 800,
              fontSize: 14,
              color: "#0f766e",
            }}
          >
            <input
              type="checkbox"
              checked={isCombo}
              onChange={(e) => setIsCombo(e.target.checked)}
              style={{ width: 16, height: 16, accentColor: "#0d9488" }}
            />
            {category === "rewards"
              ? "⏱️ Is this a temporal combo unlock? (unlocks reward in shop)"
              : category === "extra"
              ? "⏱️ Is this a surprise temporal combo card? (auto-awarded, hidden)"
              : "⏱️ Is this a temporal combo card? (auto-awarded)"}
          </label>

          {isCombo && (
            <div style={{ marginTop: 10, display: "grid", gap: 10 }}>
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                <div style={{ flex: 1, minWidth: 150 }}>
                  <div style={{ fontSize: 12, fontWeight: 700, color: "#374151", marginBottom: 4 }}>
                    Natural period:
                  </div>
                  <select
                    value={comboPeriod}
                    onChange={(e) => setComboPeriod(e.target.value)}
                    style={{
                      width: "100%",
                      padding: 8,
                      borderRadius: 8,
                      border: "1px solid #cbd5e1",
                      background: "#ffffff",
                    }}
                  >
                    <option value="day">Same day</option>
                    <option value="week">Same week (Mon–Sun)</option>
                    <option value="month">Same month</option>
                  </select>
                </div>

                <div style={{ flex: 1, minWidth: 170 }}>
                  <div style={{ fontSize: 12, fontWeight: 700, color: "#374151", marginBottom: 4 }}>
                    Frequency:
                  </div>
                  <select
                    value={comboRepeatMode}
                    onChange={(e) => setComboRepeatMode(e.target.value)}
                    style={{
                      width: "100%",
                      padding: 8,
                      borderRadius: 8,
                      border: "1px solid #cbd5e1",
                      background: "#ffffff",
                    }}
                  >
                    <option value="per_period">Repeatable (once per period)</option>
                    <option value="once">One time only</option>
                  </select>
                </div>
              </div>

              <div>
                <div style={{ fontSize: 12, fontWeight: 700, color: "#374151", marginBottom: 4 }}>
                  Required cards within the period:
                </div>
                <div style={{ display: "grid", gap: 6 }}>
                  {comboRequirements.map((req, idx) => (
                    <div key={idx} style={{ display: "flex", gap: 6, alignItems: "center" }}>
                      <select
                        value={req.cardId}
                        onChange={(e) => {
                          const val = e.target.value;
                          setComboRequirements((prev) =>
                            prev.map((row, i) => (i === idx ? { ...row, cardId: val } : row))
                          );
                        }}
                        style={{
                          flex: 1,
                          minWidth: 0,
                          padding: 8,
                          borderRadius: 8,
                          border: "1px solid #cbd5e1",
                          background: "#ffffff",
                        }}
                      >
                        <option value="">Select required card...</option>
                        {cards.map((c) => {
                          const cat = c.category || "points";
                          const suffix =
                            cat === "points"
                              ? `${c.points || 0} pts`
                              : cat === "rewards"
                              ? `reward · ${c.points || 0} pts`
                              : cat === "experience"
                              ? `experience · ${c.points || 0} XP`
                              : cat;
                          return (
                            <option key={c.id} value={c.id}>
                              {c.title} ({suffix})
                            </option>
                          );
                        })}
                      </select>

                      <input
                        type="number"
                        min="1"
                        value={req.count}
                        onChange={(e) => {
                          const val = e.target.value;
                          setComboRequirements((prev) =>
                            prev.map((row, i) => (i === idx ? { ...row, count: val } : row))
                          );
                        }}
                        title="Required quantity in period"
                        style={{
                          width: 68,
                          padding: 8,
                          borderRadius: 8,
                          border: "1px solid #cbd5e1",
                          background: "#ffffff",
                        }}
                      />

                      {comboRequirements.length > 1 && (
                        <button
                          type="button"
                          className="btn"
                          onClick={() =>
                            setComboRequirements((prev) => prev.filter((_, i) => i !== idx))
                          }
                          style={{ padding: "6px 10px", color: "#dc2626", borderColor: "#fecaca" }}
                          title="Remove requirement"
                        >
                          ✕
                        </button>
                      )}
                    </div>
                  ))}
                </div>

                <button
                  type="button"
                  className="btn"
                  onClick={() =>
                    setComboRequirements((prev) => [...prev, { cardId: "", count: 1 }])
                  }
                  style={{ marginTop: 8, fontSize: 12 }}
                >
                  + Add required card
                </button>
              </div>

              <div style={{ fontSize: 11, color: "#0f766e" }}>
                {category === "rewards"
                  ? "💡 Unlocks this reward in the shop during the period when requirements are met (still costs its points to redeem). Visible in students' combo tracker."
                  : category === "extra"
                  ? "💡 Surprise combo: awarded automatically with 0 points when requirements are met. Hidden from students' combo tracker until earned."
                  : "💡 Awarded automatically (with student multiplier applied to points) when the requirements are met in the same natural period. Students cannot request combo cards manually."}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Optional redemption message configuration (rewards only) */}
      {category === "rewards" && (
        <div
          style={{
            border: "1px solid #fde68a",
            borderRadius: 12,
            padding: 12,
            marginTop: 12,
            background: allowRedeemMessage ? "#fffbeb" : "#f8fafc",
            transition: "background 0.2s",
          }}
        >
          <label
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              cursor: "pointer",
              fontWeight: 800,
              fontSize: 14,
              color: "#b45309",
              minHeight: 28,
            }}
          >
            <input
              type="checkbox"
              checked={allowRedeemMessage}
              onChange={(e) => setAllowRedeemMessage(e.target.checked)}
              style={{ width: 16, height: 16, accentColor: "#d97706" }}
            />
            💬 Allow optional message box on redemption
          </label>

          {allowRedeemMessage && (
            <div style={{ marginTop: 10, display: "grid", gap: 6 }}>
              <label
                htmlFor="create-redeem-message-prompt"
                style={{ fontSize: 12, fontWeight: 700, color: "#374151" }}
              >
                Optional prompt for students:
              </label>
              <input
                id="create-redeem-message-prompt"
                type="text"
                maxLength={200}
                value={redeemMessagePrompt}
                onChange={(e) => setRedeemMessagePrompt(e.target.value)}
                placeholder="e.g. Write which seat, partner, or task you want to apply this to"
                style={{
                  width: "100%",
                  padding: 8,
                  borderRadius: 8,
                  border: "1px solid #cbd5e1",
                  background: "#ffffff",
                  boxSizing: "border-box",
                }}
              />
              <div style={{ fontSize: 11, color: "#92400e" }}>
                Students (and admins) will see an optional text box when confirming redemption. Only admins can view the message in News and History.
              </div>
            </div>
          )}
        </div>
      )}

      {flagConfig && (
        <div style={{ fontWeight: 800, marginTop: 12 }}>
          Option A ({flagConfig.optionA}) {category === "extra" ? "image" : "images"}
        </div>
      )}
      {category !== "extra" && (
        <div style={{ marginTop: 10, fontSize: 13 }}>
          <div style={{ marginBottom: 4 }}>Locked card (grey with lock)</div>
          <input
            ref={lockedInputRef}
            type="file"
            accept="image/*"
            onChange={(e) => setLockedFile(e.target.files?.[0] || null)}
          />
        </div>
      )}

      <div style={{ marginTop: 10, fontSize: 13 }}>
        <div style={{ marginBottom: 4 }}>
          {category === "extra" ? "Card image" : "Unlocked card (original/full colour)"}
        </div>
        <input
          ref={unlockedInputRef}
          type="file"
          accept="image/*"
          onChange={(e) => setUnlockedFile(e.target.files?.[0] || null)}
        />
      </div>

      {flagConfig && (
        <div style={{ borderTop: "1px solid #eee", marginTop: 12, paddingTop: 10 }}>
          <div style={{ fontWeight: 800, marginBottom: 8 }}>
            Option B ({flagConfig.optionB}) {category === "extra" ? "image" : "images"} (optional)
          </div>
          {category !== "extra" && (
            <div style={{ marginTop: 8, fontSize: 13 }}>
              <div style={{ marginBottom: 4 }}>Locked card</div>
              <input
                ref={lockedInputBRef}
                type="file"
                accept="image/*"
                onChange={(e) => setLockedFileB(e.target.files?.[0] || null)}
              />
            </div>
          )}
          <div style={{ marginTop: 10, fontSize: 13 }}>
            <div style={{ marginBottom: 4 }}>
              {category === "extra" ? "Card image" : "Unlocked card"}
            </div>
            <input
              ref={unlockedInputBRef}
              type="file"
              accept="image/*"
              onChange={(e) => setUnlockedFileB(e.target.files?.[0] || null)}
            />
          </div>
        </div>
      )}

      <div style={{ marginTop: 10 }}>
        <button className="btn primary" onClick={handleCreate}>
          Add card
        </button>
      </div>
    </div>
  );
}
