import React, { useEffect, useState } from "react";
import { getCardDisplayImage } from "../../utils/cardImageUtils";
import { formatPoints } from "../../utils/helpers";
import {
  isEvolutionCard,
  checkEvolutionEligibility,
  isCardUnlockedForStudent,
} from "../../services/cardEvolutionService";
import {
  isComboCard,
  evaluateComboProgress,
  isRewardComboUnlocked,
  getComboPeriodShortLabel,
} from "../../services/cardComboService";
import {
  computeRewardProgress,
  resolveRewardProgressDisplay,
} from "../../utils/rewardScopeUtils";
import RewardProgressBar, { getRewardProgressColor } from "./RewardProgressBar";

export default function LibraryCardRow({
  c,
  mode,
  flagValue = "A",
  cardsById,
  activeStudent,
  activeStudentForRewards,
  classTotalPoints = 0,
  defaultCatalystCardId,
  childEvolutions = [],
  onPreview,
  onGive = () => {},
  onDelete,
  onEdit = () => {},
  onDropCatalyst,
  onEvolve,
}) {
  const [isDragOver, setIsDragOver] = useState(false);
  const [selectedRewardView, setSelectedRewardView] = useState("group");
  const isEvo = isEvolutionCard(c);
  const isCombo = isComboCard(c);
  const isReward = (c.category || "points") === "rewards";
  const hasChildEvolutions = Array.isArray(childEvolutions) && childEvolutions.length > 0;
  const rewardStudent =
    activeStudentForRewards !== undefined ? activeStudentForRewards : activeStudent;

  useEffect(() => {
    setSelectedRewardView("group");
  }, [c.id, c.rewardScope]);

  const eligibility =
    isEvo && activeStudent
      ? checkEvolutionEligibility({
          student: activeStudent,
          evolutionCard: c,
          catalystCardId: defaultCatalystCardId,
        })
      : null;

  const allCardsList = cardsById ? Array.from(cardsById.values()) : [];
  const comboProgress =
    isCombo
      ? evaluateComboProgress({
          student: activeStudent || { cards: [] },
          comboCard: c,
          allCards: allCardsList,
        })
      : null;

  const isUnlockedByStudent = Boolean(eligibility?.isAlreadyUnlocked);
  const isComboClaimed = Boolean(activeStudent && comboProgress?.isAlreadyClaimed);
  const isRewardLocked = Boolean(
    isReward &&
      ((isEvo && (!rewardStudent || !isCardUnlockedForStudent(rewardStudent, c))) ||
        (isCombo &&
          (!rewardStudent ||
            !isRewardComboUnlocked(rewardStudent, c, { allCards: allCardsList }))))
  );
  const rewardDisplay = isReward
    ? resolveRewardProgressDisplay({
        rewardScope: c.rewardScope,
        mode,
        activeStudent: rewardStudent,
        isLocked: isRewardLocked,
      })
    : null;
  const activeRewardView = rewardDisplay?.canToggle
    ? rewardDisplay.availableViews.includes(selectedRewardView)
      ? selectedRewardView
      : rewardDisplay.defaultView
    : rewardDisplay?.defaultView;
  const rewardCurrentPoints =
    activeRewardView === "group"
      ? Number(classTotalPoints || 0)
      : Number(rewardStudent?.currentPoints || 0);
  const rewardProgress = rewardDisplay?.showProgress
    ? computeRewardProgress({
        currentPoints: rewardCurrentPoints,
        cost: c.points || 0,
      })
    : null;
  // Extra cards have no locked image. For normal cards, library shows locked preview; for evolution/combo cards, show unlocked once unlocked/claimed.
  const isImgLocked =
    (c.category || "points") === "extra"
      ? false
      : isEvo
      ? !isUnlockedByStudent
      : isCombo
      ? !isComboClaimed
      : true;
  const showURL = getCardDisplayImage(c, flagValue, isImgLocked);

  return (
    <div
      onDragOver={(e) => {
        if (hasChildEvolutions) {
          e.preventDefault();
          e.dataTransfer.dropEffect = "copy";
          setIsDragOver(true);
        }
      }}
      onDragLeave={() => setIsDragOver(false)}
      onDrop={(e) => {
        setIsDragOver(false);
        if (hasChildEvolutions && onDropCatalyst) {
          onDropCatalyst(e, c, childEvolutions);
        }
      }}
      style={{
        display: "flex",
        gap: 12,
        alignItems: "center",
        border: isDragOver
          ? "2px dashed #8b5cf6"
          : isEvo
          ? "1px solid #c7d2fe"
          : isCombo
          ? "1px solid #99f6e4"
          : "1px solid #e2e8f0",
        padding: 12,
        borderRadius: 14,
        background: isDragOver
          ? "#f5f3ff"
          : isEvo
          ? "#faf5ff"
          : isCombo
          ? "#f0fdfa"
          : "#ffffff",
        boxShadow: "0 2px 8px rgba(15, 23, 42, 0.05)",
        marginBottom: 10,
        color: "#0f172a",
        contentVisibility: "auto",
        containIntrinsicSize: "0 110px",
        transition: "all 0.2s ease",
      }}
    >
      <div
        style={{
          width: 68,
          height: 86,
          background: "#f8fafc",
          border: "1px solid #e2e8f0",
          cursor: "pointer",
          borderRadius: 8,
          overflow: "hidden",
          boxShadow: "0 2px 6px rgba(0, 0, 0, 0.06)",
          position: "relative",
          flexShrink: 0,
        }}
        onClick={onPreview}
        title="Click to preview card"
      >
        {showURL ? (
          <img
            src={showURL}
            alt={c.title}
            style={{
              width: "100%",
              height: "100%",
              objectFit: "cover",
              filter: isEvo && !isUnlockedByStudent && mode !== "admin" ? "grayscale(0.6)" : "none",
            }}
          />
        ) : (
          <div style={{ padding: 6, fontSize: 11, color: "#1e293b" }}>{c.title}</div>
        )}

        {isEvo && !isUnlockedByStudent && mode !== "admin" && (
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
          <span style={{ fontWeight: 900, fontSize: 15, color: "#0f172a" }}>{c.title}</span>
          {isReward && (
            <span style={{ fontWeight: 900, fontSize: 15, color: "#0f172a", whiteSpace: "nowrap" }}>
              {rewardProgress?.shouldShowBar ? (
                <>
                  {formatPoints(rewardProgress.current)} / {formatPoints(rewardProgress.needed)} pts
                  {rewardProgress.isComplete && (
                    <span
                      aria-label="Goal reached"
                      style={{
                        marginLeft: 4,
                        color: getRewardProgressColor(activeRewardView),
                      }}
                    >
                      ✓
                    </span>
                  )}
                </>
              ) : (
                `${formatPoints(c.points || 0)} pts`
              )}
            </span>
          )}
          {isEvo && (
            <span
              style={{
                fontSize: 11,
                padding: "2px 8px",
                borderRadius: 999,
                background: isUnlockedByStudent ? "#dcfce7" : "#ede9fe",
                color: isUnlockedByStudent ? "#166534" : "#6d28d9",
                fontWeight: 700,
              }}
            >
              🧬 {isUnlockedByStudent ? "Evolution unlocked" : "Evolution"}
            </span>
          )}
          {isCombo && (
            <span
              style={{
                fontSize: 11,
                padding: "2px 8px",
                borderRadius: 999,
                background: isComboClaimed ? "#dcfce7" : "#ccfbf1",
                color: isComboClaimed ? "#166534" : "#0f766e",
                fontWeight: 700,
              }}
            >
              {(c.category || "points") === "rewards"
                ? `⏱️ Combo unlock · ${getComboPeriodShortLabel(c.combo?.period)}${isComboClaimed ? " 🔓" : ""}`
                : (c.category || "points") === "extra"
                ? `⏱️ Surprise combo · ${getComboPeriodShortLabel(c.combo?.period)}${isComboClaimed ? " ✓" : ""}`
                : `⏱️ Combo · ${getComboPeriodShortLabel(c.combo?.period)}${isComboClaimed ? " ✓" : ""}`}
            </span>
          )}
          {hasChildEvolutions && (
            <span
              style={{
                fontSize: 11,
                padding: "2px 8px",
                borderRadius: 999,
                background: isDragOver ? "#ddd6fe" : "#fef3c7",
                color: isDragOver ? "#5b21b6" : "#92400e",
                fontWeight: 700,
              }}
              title="Drag the catalyst onto this card to evolve"
            >
              🔮 Can evolve
            </span>
          )}
        </div>

        {isReward && rewardProgress?.shouldShowBar && (
          <RewardProgressBar
            viewType={activeRewardView}
            currentPoints={rewardProgress.current}
            cost={rewardProgress.needed}
            canToggle={Boolean(rewardDisplay?.canToggle)}
            onChangeView={setSelectedRewardView}
          />
        )}

        {(!isEvo || isUnlockedByStudent || mode === "admin") && (
          <div className="muted" style={{ color: "#64748b", fontSize: 13, marginTop: 2 }}>
            {c.description}
          </div>
        )}

        {/* Evolution requirements progress tracker */}
        {isEvo && (
          <div style={{ marginTop: 6, display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
            <span
              style={{
                fontSize: 11,
                padding: "2px 6px",
                borderRadius: 6,
                background: eligibility?.hasCopies ? "#dcfce7" : "#f1f5f9",
                color: eligibility?.hasCopies ? "#15803d" : "#475569",
                fontWeight: 700,
                border: "1px solid rgba(0,0,0,0.06)",
              }}
              title="Copies of base card owned"
            >
              🃏 Owned: {eligibility ? eligibility.currentCopies : 0}/{c.evolution?.requiredCopies || 1}
            </span>

            {eligibility?.canEvolve && (
              <button
                className="btn"
                onClick={(e) => {
                  e.stopPropagation();
                  onEvolve?.(c);
                }}
                style={{
                  padding: "2px 10px",
                  fontSize: 11,
                  fontWeight: 800,
                  background: "linear-gradient(135deg, #8b5cf6, #ec4899)",
                  color: "#ffffff",
                  border: "none",
                  borderRadius: 999,
                  boxShadow: "0 2px 8px rgba(139, 92, 246, 0.4)",
                  cursor: "pointer",
                }}
              >
                ✨ Evolve!
              </button>
            )}
          </div>
        )}

        {/* Combo requirements tracker */}
        {isCombo && comboProgress && (() => {
          const totalComboCards = comboProgress.requirementsProgress.reduce(
            (sum, req) => sum + req.requiredCount,
            0
          );
          const isComboSatisfied = Boolean(
            activeStudent && (comboProgress.isAlreadyClaimed || comboProgress.isCompleteNow)
          );
          return (
            <div style={{ marginTop: 6, display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
              {activeStudent && comboProgress.evolutionLocked && (
                <span
                  style={{
                    fontSize: 11,
                    padding: "2px 6px",
                    borderRadius: 6,
                    background: "#ede9fe",
                    color: "#6d28d9",
                    fontWeight: 700,
                    border: "1px solid #ddd6fe",
                  }}
                  title="Unlock the evolution first to earn this combo"
                >
                  🔒 Evolve first
                </span>
              )}
              <span
                style={{
                  fontSize: 11,
                  padding: "2px 6px",
                  borderRadius: 6,
                  background: isComboSatisfied ? "#dcfce7" : "#f1f5f9",
                  color: isComboSatisfied ? "#15803d" : "#475569",
                  fontWeight: 700,
                  border: "1px solid rgba(0,0,0,0.06)",
                }}
                title="Click the card to see the required cards and period progress"
              >
                🃏 {totalComboCards} {totalComboCards === 1 ? "card" : "cards"} combo
              </span>
            </div>
          );
        })()}

        {(c.category || "points") !== "extra" && !isReward && (
          <div style={{ marginTop: 6, fontWeight: 900, color: "#0f172a", display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
            <span>
              {`${c.points || 0} ${(c.category || "points") === "experience" ? "XP" : "pts"}`}
            </span>
            {(c.category || "points") === "experience" && Number(c.multiplierBonus || 0) !== 0 && (
              <span
                style={{
                  fontSize: 11,
                  padding: "2px 8px",
                  borderRadius: 999,
                  background: "#f5f3ff",
                  color: "#6d28d9",
                  border: "1px solid #ddd6fe",
                  fontWeight: 800,
                }}
              >
                {Number(c.multiplierBonus) > 0 ? "+" : ""}{Number(c.multiplierBonus)}x points
              </span>
            )}
          </div>
        )}

        {mode === "admin" && (c.category || "points") === "rewards" && c.allowRedeemMessage && (
          <div style={{ marginTop: 4, fontSize: 12, fontWeight: 600, color: "#b45309", wordBreak: "break-word" }}>
            💬 Optional message enabled{c.redeemMessagePrompt ? `: "${c.redeemMessagePrompt}"` : ""}
          </div>
        )}
      </div>

      {mode === "admin" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {(c.category || "points") !== "rewards" && (
            <button
              className="btn primary"
              onClick={onGive}
            >
              Give card
            </button>
          )}

          <button
            className="btn"
            onClick={onEdit}
            style={{
              background: "#ffffff",
              border: "1px solid #e2e8f0",
              color: "#1e293b",
            }}
          >
            Edit
          </button>

          <button
            className="btn"
            onClick={onDelete}
            style={{
              background: "#ffffff",
              border: "1px solid #fecaca",
              color: "#dc2626",
            }}
          >
            Delete
          </button>
        </div>
      )}
    </div>
  );
}
