import React, { useMemo } from "react";
import { getCardDisplayImage } from "../../../utils/cardImageUtils";
import { round2, formatPoints } from "../../../utils/helpers";
import { checkEvolutionEligibility } from "../../../services/cardEvolutionService";
import {
  evaluateComboProgress,
  getComboPeriodLabel,
} from "../../../services/cardComboService";

export default function ProfileSpecialCardsTab({
  mode,
  student,
  allCards = [],
  cardsMap,
  comboCards = [],
  evolutionCards = [],
  defaultCatalystCardId = "",
  displayFlagValue,
  effectiveMultiplier,
  onEvolve,
}) {
  const comboProgressList = useMemo(() => {
    const items = comboCards.map((comboCard) => ({
      comboCard,
      progress: evaluateComboProgress({
        student,
        comboCard,
        allCards,
      }),
    }));
    // Show active/incomplete combos (sorted by highest progress first) above already-claimed ones
    return items.sort((a, b) => {
      if (a.progress.isAlreadyClaimed !== b.progress.isAlreadyClaimed) {
        return a.progress.isAlreadyClaimed ? 1 : -1;
      }
      return b.progress.progressRatio - a.progress.progressRatio;
    });
  }, [comboCards, student, allCards]);

  const defaultCatalystCard = useMemo(
    () => (defaultCatalystCardId ? cardsMap.get(defaultCatalystCardId) || null : null),
    [defaultCatalystCardId, cardsMap]
  );

  return (
    <div style={{ display: "grid", gap: 22 }}>
      {comboProgressList.length > 0 && (
        <div>
          <div style={{ marginBottom: 12 }}>
            <div
              style={{
                fontSize: 12,
                textTransform: "uppercase",
                letterSpacing: "0.5px",
                color: "#0f766e",
                fontWeight: 800,
              }}
            >
              ⏱️ Temporal Combos
            </div>
            <div className="muted" style={{ fontSize: 12 }}>
              Collect all required cards within the same natural period to earn combo cards or unlock rewards automatically
              {effectiveMultiplier !== 1
                ? ` (your x${effectiveMultiplier} multiplier applies to points combos).`
                : "."}
            </div>
          </div>

          <div style={{ display: "grid", gap: 12 }}>
            {comboProgressList.map(({ comboCard, progress }) => {
              const isRewardCombo = (comboCard.category || "points") === "rewards";
              const isLockedComboEvo = Boolean(progress.evolutionLocked);
              const isThumbnailLocked = !progress.isAlreadyClaimed || isLockedComboEvo;
              const comboImg = getCardDisplayImage(
                comboCard,
                displayFlagValue,
                isThumbnailLocked
              );
              const basePts = Number(comboCard.points || 0);
              const multipliedPts = round2(basePts * effectiveMultiplier);
              const pct = Math.round((progress.progressRatio || 0) * 100);

              return (
                <div
                  key={comboCard.id}
                  style={{
                    border: progress.isAlreadyClaimed
                      ? "1px solid #86efac"
                      : "1px solid #99f6e4",
                    borderRadius: 12,
                    padding: 12,
                    background: progress.isAlreadyClaimed ? "#f0fdf4" : "#ffffff",
                    display: "flex",
                    gap: 12,
                    alignItems: "center",
                  }}
                >
                  <div
                    style={{
                      width: 66,
                      height: 88,
                      borderRadius: 8,
                      overflow: "hidden",
                      background: "#f3f4f6",
                      flexShrink: 0,
                      position: "relative",
                      border: "1px solid #e2e8f0",
                    }}
                  >
                    {comboImg ? (
                      <img
                        src={comboImg}
                        alt={comboCard.title}
                        style={{
                          width: "100%",
                          height: "100%",
                          objectFit: "cover",
                          filter: !isThumbnailLocked ? "none" : "grayscale(0.65)",
                        }}
                      />
                    ) : (
                      <div style={{ padding: 6, fontSize: 10 }}>{comboCard.title}</div>
                    )}
                    {isThumbnailLocked && (
                      <div
                        style={{
                          position: "absolute",
                          inset: 0,
                          background: "rgba(15, 23, 42, 0.35)",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          fontSize: 18,
                        }}
                      >
                        🔒
                      </div>
                    )}
                  </div>

                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                      <span style={{ fontWeight: 800, fontSize: 15, color: "#111827" }}>
                        {comboCard.title}
                      </span>
                      <span
                        style={{
                          fontSize: 11,
                          padding: "2px 8px",
                          borderRadius: 999,
                          background: "#ccfbf1",
                          color: "#0f766e",
                          fontWeight: 700,
                        }}
                      >
                        ⏱️ {getComboPeriodLabel(progress.period)}
                      </span>
                      {isRewardCombo ? (
                        <span
                          style={{
                            fontSize: 11,
                            padding: "2px 8px",
                            borderRadius: 999,
                            background: "#fef3c7",
                            color: "#92400e",
                            fontWeight: 700,
                          }}
                        >
                          🎁 Unlocks reward ({formatPoints(basePts)} pts)
                        </span>
                      ) : basePts > 0 ? (
                        <span
                          style={{
                            fontSize: 11,
                            padding: "2px 8px",
                            borderRadius: 999,
                            background: "#e0f2fe",
                            color: "#0369a1",
                            fontWeight: 700,
                          }}
                        >
                          +{formatPoints(multipliedPts)} pts
                          {effectiveMultiplier !== 1
                            ? ` (${formatPoints(basePts)} × ${effectiveMultiplier})`
                            : ""}
                        </span>
                      ) : null}
                      {isLockedComboEvo && (
                        <span
                          style={{
                            fontSize: 11,
                            padding: "2px 8px",
                            borderRadius: 999,
                            background: "#ede9fe",
                            color: "#6d28d9",
                            fontWeight: 700,
                          }}
                        >
                          🔒 Evolution locked
                        </span>
                      )}
                      {progress.isAlreadyClaimed ? (
                        <span
                          style={{
                            fontSize: 11,
                            padding: "2px 8px",
                            borderRadius: 999,
                            background: "#dcfce7",
                            color: "#166534",
                            fontWeight: 700,
                          }}
                        >
                          {isRewardCombo
                            ? `🔓 Unlocked${progress.repeatMode === "once" ? " (One-time)" : " this period"}`
                            : `✅ Earned${progress.repeatMode === "once" ? " (One-time)" : " this period"}`}
                        </span>
                      ) : (
                        <span
                          style={{
                            fontSize: 11,
                            padding: "2px 8px",
                            borderRadius: 999,
                            background: "#f1f5f9",
                            color: "#475569",
                            fontWeight: 700,
                          }}
                        >
                          {isRewardCombo
                            ? `🔒 Unlocks in Rewards (${progress.repeatMode === "once" ? "One-time" : "Repeatable"})`
                            : progress.repeatMode === "once"
                            ? "One-time"
                            : "Repeatable"}
                        </span>
                      )}
                    </div>

                    {comboCard.description && (!isLockedComboEvo || mode === "admin") && (
                      <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>
                        {comboCard.description}
                      </div>
                    )}

                    {/* Visual progress bar */}
                    <div
                      style={{
                        marginTop: 6,
                        height: 6,
                        borderRadius: 999,
                        background: "#e2e8f0",
                        overflow: "hidden",
                      }}
                    >
                      <div
                        style={{
                          width: `${pct}%`,
                          height: "100%",
                          background: progress.isAlreadyClaimed ? "#16a34a" : "#0d9488",
                          transition: "width 0.25s ease",
                        }}
                      />
                    </div>

                    {/* Requirement progress chips */}
                    <div style={{ marginTop: 6, display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                      {progress.requirementsProgress.map((req) => (
                        <span
                          key={req.cardId}
                          style={{
                            fontSize: 11,
                            padding: "2px 7px",
                            borderRadius: 6,
                            background: req.met || progress.isAlreadyClaimed ? "#dcfce7" : "#f1f5f9",
                            color: req.met || progress.isAlreadyClaimed ? "#15803d" : "#475569",
                            fontWeight: 700,
                          }}
                        >
                          🃏 {req.title}: {req.currentCount}/{req.requiredCount}
                          {req.met ? " ✓" : ""}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {evolutionCards.length > 0 && (
        <div>
          <div style={{ marginBottom: 14 }}>
            <div
              style={{
                fontSize: 12,
                textTransform: "uppercase",
                letterSpacing: "0.5px",
                color: "#6b7280",
                fontWeight: 700,
              }}
            >
              🧬 Available Evolutions
            </div>
            <div className="muted" style={{ fontSize: 12 }}>
              Collect the required copies of the base card and 1{" "}
              <strong>{defaultCatalystCard?.title || "catalyst"}</strong> to unlock new forms.
            </div>
          </div>

          <div style={{ display: "grid", gap: 12 }}>
            {evolutionCards.map((evoCard) => {
              const baseCard = cardsMap.get(evoCard.evolution?.baseCardId);
              const catalystId = evoCard.evolution?.catalystCardId || defaultCatalystCardId;
              const catalystCard = catalystId ? cardsMap.get(catalystId) : null;
              const catalystLabel = catalystCard?.title || defaultCatalystCard?.title || "Catalyst";
              const eligibility = checkEvolutionEligibility({
                student,
                evolutionCard: evoCard,
                catalystCardId: defaultCatalystCardId,
              });
              const evoImg = getCardDisplayImage(evoCard, displayFlagValue, !eligibility.isAlreadyUnlocked);

              return (
                <div
                  key={evoCard.id}
                  style={{
                    border: eligibility.canEvolve
                      ? "2px solid #8b5cf6"
                      : eligibility.isAlreadyUnlocked
                      ? "1px solid #86efac"
                      : "1px solid #e5e7eb",
                    borderRadius: 12,
                    padding: 12,
                    background: eligibility.isAlreadyUnlocked ? "#f0fdf4" : "#ffffff",
                    display: "flex",
                    gap: 12,
                    alignItems: "center",
                  }}
                >
                  <div
                    style={{
                      width: 66,
                      height: 88,
                      borderRadius: 8,
                      overflow: "hidden",
                      background: "#f3f4f6",
                      flexShrink: 0,
                      position: "relative",
                      border: "1px solid #e2e8f0",
                    }}
                  >
                    {evoImg ? (
                      <img
                        src={evoImg}
                        alt={evoCard.title}
                        style={{
                          width: "100%",
                          height: "100%",
                          objectFit: "cover",
                          filter: eligibility.isAlreadyUnlocked ? "none" : "grayscale(0.65)",
                        }}
                      />
                    ) : (
                      <div style={{ padding: 6, fontSize: 10 }}>{evoCard.title}</div>
                    )}
                    {!eligibility.isAlreadyUnlocked && (
                      <div
                        style={{
                          position: "absolute",
                          inset: 0,
                          background: "rgba(15, 23, 42, 0.35)",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          fontSize: 18,
                        }}
                      >
                        🔒
                      </div>
                    )}
                  </div>

                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                      <span style={{ fontWeight: 800, fontSize: 15, color: "#111827" }}>
                        {evoCard.title}
                      </span>
                      {eligibility.isAlreadyUnlocked ? (
                        <span
                          style={{
                            fontSize: 11,
                            padding: "2px 8px",
                            borderRadius: 999,
                            background: "#dcfce7",
                            color: "#166534",
                            fontWeight: 700,
                          }}
                        >
                          ✅ Unlocked
                        </span>
                      ) : (
                        <span
                          style={{
                            fontSize: 11,
                            padding: "2px 8px",
                            borderRadius: 999,
                            background: "#ede9fe",
                            color: "#6d28d9",
                            fontWeight: 700,
                          }}
                        >
                          🧬 From {baseCard?.title || "Base Card"}
                        </span>
                      )}
                    </div>

                    <div style={{ marginTop: 6, display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                      <span
                        style={{
                          fontSize: 11,
                          padding: "2px 7px",
                          borderRadius: 6,
                          background: eligibility.hasCopies ? "#dcfce7" : "#f1f5f9",
                          color: eligibility.hasCopies ? "#15803d" : "#475569",
                          fontWeight: 700,
                        }}
                      >
                        🃏 {baseCard?.title || "Base"}: {eligibility.currentCopies}/{eligibility.requiredCopies}
                      </span>

                      <span
                        style={{
                          fontSize: 11,
                          padding: "2px 7px",
                          borderRadius: 6,
                          background: eligibility.hasCatalyst ? "#e0e7ff" : "#fef2f2",
                          color: eligibility.hasCatalyst ? "#4338ca" : "#b91c1c",
                          fontWeight: 700,
                        }}
                      >
                        🔮 {catalystLabel}:{" "}
                        {eligibility.missingCatalystConfig
                          ? "Not configured"
                          : eligibility.hasCatalyst
                          ? `${eligibility.catalystCount} owned ✓`
                          : "Missing"}
                      </span>
                    </div>

                    {eligibility.canEvolve && (
                      <button
                        type="button"
                        className="btn"
                        onClick={() => onEvolve?.(evoCard)}
                        style={{
                          marginTop: 8,
                          padding: "6px 14px",
                          fontSize: 12,
                          fontWeight: 800,
                          background: "linear-gradient(135deg, #8b5cf6, #ec4899)",
                          color: "#ffffff",
                          border: "none",
                          borderRadius: 999,
                          boxShadow: "0 2px 8px rgba(139, 92, 246, 0.4)",
                          cursor: "pointer",
                        }}
                      >
                        ✨ Evolve now! (Uses 1 {catalystLabel})
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
