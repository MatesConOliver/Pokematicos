import React, { useEffect, useState } from "react";
import { getCardDisplayImage } from "../../../utils/cardImageUtils";
import { formatPoints, round2 } from "../../../utils/helpers";
import { isCardUnlockedForStudent } from "../../../services/cardEvolutionService";
import {
  isComboCard,
  isRewardComboUnlocked,
  getComboPeriodShortLabel,
} from "../../../services/cardComboService";
import {
  computeRewardProgress,
  isIndividualAllowed,
  normalizeRewardScope,
  resolveRewardProgressDisplay,
} from "../../../utils/rewardScopeUtils";
import RewardProgressBar, { getRewardProgressColor } from "../../cards/RewardProgressBar";

function RewardShopCard({
  r,
  mode,
  student,
  allCards,
  cardsMap,
  currentPoints,
  classTotalPoints,
  displayFlagValue,
  onRedeemReward,
}) {
  const scope = normalizeRewardScope(r.rewardScope);
  const [selectedView, setSelectedView] = useState("group");

  useEffect(() => {
    setSelectedView("group");
  }, [r.id, scope]);

  const cost = Number(r.cost || 0);
  const projectedBalance = round2(currentPoints - cost);
  const goesNegative = projectedBalance < 0;
  const isAdmin = mode === "admin";
  const isGroupOnly = !isIndividualAllowed(scope);
  const insufficientPoints = goesNegative && !isAdmin;
  const missingPoints = round2(cost - currentPoints);
  const linkedCard = r.cardId ? cardsMap.get(r.cardId) : null;
  const evoUnlocked = !linkedCard || isCardUnlockedForStudent(student, linkedCard);
  const isComboReward = Boolean(linkedCard && isComboCard(linkedCard));
  const comboUnlocked =
    !isComboReward || isRewardComboUnlocked(student, linkedCard, { allCards });
  const isRewardLocked = !evoUnlocked || !comboUnlocked;
  const cardImg = getCardDisplayImage(linkedCard, displayFlagValue, isRewardLocked);
  const desc = evoUnlocked ? (linkedCard?.description || r.description || "") : "";

  const display = resolveRewardProgressDisplay({
    rewardScope: scope,
    mode,
    activeStudent: student,
    isLocked: isRewardLocked,
  });
  const activeView = display.canToggle
    ? display.availableViews.includes(selectedView)
      ? selectedView
      : display.defaultView
    : display.defaultView;
  const activePts =
    activeView === "group" ? Number(classTotalPoints || 0) : Number(currentPoints || 0);
  const progress = display.showProgress
    ? computeRewardProgress({ currentPoints: activePts, cost })
    : null;

  return (
    <div
      style={{
        border: "1px solid #e5e7eb",
        borderRadius: 12,
        padding: 12,
        background: "#ffffff",
        boxShadow: "0 1px 3px rgba(0,0,0,0.03)",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        gap: 10,
        opacity: isRewardLocked ? 0.72 : 1,
      }}
    >
      <div style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
        <div
          style={{
            width: 60,
            height: 76,
            borderRadius: 8,
            background: "#f3f4f6",
            overflow: "hidden",
            flexShrink: 0,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            position: "relative",
          }}
        >
          {cardImg ? (
            <img
              src={cardImg}
              alt={r.title}
              style={{
                width: "100%",
                height: "100%",
                objectFit: "cover",
                filter: isRewardLocked ? "grayscale(0.7)" : "none",
              }}
            />
          ) : (
            <span style={{ fontSize: 28 }}>🎁</span>
          )}
          {isRewardLocked && (
            <div
              style={{
                position: "absolute",
                inset: 0,
                background: "rgba(15, 23, 42, 0.35)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: 16,
              }}
            >
              🔒
            </div>
          )}
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div
            style={{
              display: "flex",
              alignItems: "baseline",
              gap: 6,
              flexWrap: "wrap",
              fontWeight: 800,
              fontSize: 14,
              color: "#111827",
              lineHeight: "1.25em",
            }}
          >
            <span>{r.title}</span>
            <span style={{ whiteSpace: "nowrap" }}>
              {progress?.shouldShowBar ? (
                <>
                  {formatPoints(progress.current)} / {formatPoints(progress.needed)} pts
                  {progress.isComplete && (
                    <span
                      aria-label="Goal reached"
                      style={{
                        marginLeft: 4,
                        color: getRewardProgressColor(activeView),
                      }}
                    >
                      ✓
                    </span>
                  )}
                </>
              ) : (
                `${formatPoints(cost)} pts`
              )}
            </span>
          </div>

          {progress?.shouldShowBar && (
            <RewardProgressBar
              viewType={activeView}
              currentPoints={progress.current}
              cost={progress.needed}
              canToggle={display.canToggle}
              onChangeView={setSelectedView}
            />
          )}

          {isComboReward && (
            <div style={{ marginTop: 6, display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
              <span
                style={{
                  fontSize: 10,
                  padding: "2px 6px",
                  borderRadius: 999,
                  background: comboUnlocked ? "#dcfce7" : "#ccfbf1",
                  color: comboUnlocked ? "#166534" : "#0f766e",
                  fontWeight: 700,
                }}
              >
                {comboUnlocked
                  ? "🔓 Unlocked via combo"
                  : `⏱️ ${getComboPeriodShortLabel(linkedCard.combo?.period)} combo unlock`}
              </span>
            </div>
          )}

          {desc && (
            <div
              style={{
                fontSize: 11,
                color: "#6b7280",
                marginTop: 6,
                lineHeight: "1.3em",
              }}
            >
              {desc}
            </div>
          )}
        </div>
      </div>

      <div>
        {!evoUnlocked ? (
          <button
            type="button"
            className="btn"
            disabled
            style={{
              width: "100%",
              padding: "8px 12px",
              fontSize: 12,
              fontWeight: 700,
              background: "#f5f3ff",
              color: "#6d28d9",
              borderColor: "#ddd6fe",
              cursor: "not-allowed",
            }}
          >
            🔒 Evolution locked
          </button>
        ) : !comboUnlocked ? (
          <button
            type="button"
            className="btn"
            disabled
            style={{
              width: "100%",
              padding: "8px 12px",
              fontSize: 12,
              fontWeight: 700,
              background: "#f0fdfa",
              color: "#0f766e",
              borderColor: "#99f6e4",
              cursor: "not-allowed",
            }}
          >
            ⏱️ Locked · Complete {getComboPeriodShortLabel(linkedCard.combo?.period).toLowerCase()} combo
          </button>
        ) : isGroupOnly ? (
          <button
            type="button"
            className="btn"
            disabled
            style={{
              width: "100%",
              padding: "8px 12px",
              fontSize: 12,
              fontWeight: 700,
              background: "#fff7ed",
              color: "#c2410c",
              borderColor: "#fed7aa",
              cursor: "not-allowed",
            }}
          >
            🤝 Group reward (redeem as a class)
          </button>
        ) : insufficientPoints ? (
          <button
            type="button"
            className="btn"
            disabled
            style={{
              width: "100%",
              padding: "8px 12px",
              fontSize: 12,
              fontWeight: 700,
              background: "#f3f4f6",
              color: "#6b7280",
              borderColor: "#e5e7eb",
              cursor: "not-allowed",
            }}
          >
            Not enough points (need {missingPoints} more)
          </button>
        ) : (
          <button
            type="button"
            className={goesNegative ? "btn" : "btn primary"}
            style={{
              width: "100%",
              padding: "8px 12px",
              fontSize: 13,
              fontWeight: 700,
              ...(goesNegative
                ? {
                    background: "#fef2f2",
                    color: "#b91c1c",
                    borderColor: "#fecaca",
                  }
                : {}),
            }}
            onClick={() => onRedeemReward && onRedeemReward(r.id)}
          >
            {goesNegative
              ? `Admin redeem for ${cost} pts (→ ${projectedBalance} pts)`
              : `Redeem for ${cost} pts`}
          </button>
        )}
      </div>
    </div>
  );
}

export default function ProfileRewardsTab({
  mode,
  student,
  rewards = [],
  allCards = [],
  cardsMap,
  currentPoints,
  classTotalPoints = 0,
  displayFlagValue,
  onRedeemReward,
}) {
  return (
    <div>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: 14,
        }}
      >
        <div>
          <div
            style={{
              fontSize: 12,
              textTransform: "uppercase",
              letterSpacing: "0.5px",
              color: "#6b7280",
              fontWeight: 700,
            }}
          >
            Available Rewards
          </div>
          <div className="muted" style={{ fontSize: 12 }}>
            Redeem directly using your points (instant unlock)
          </div>
        </div>
        <div
          style={{
            background: currentPoints < 0 ? "#fef2f2" : "#ecfdf5",
            color: currentPoints < 0 ? "#b91c1c" : "#065f46",
            padding: "4px 12px",
            borderRadius: 999,
            fontWeight: 700,
            fontSize: 13,
            border: currentPoints < 0 ? "1px solid #fecaca" : "1px solid #a7f3d0",
          }}
        >
          Balance: {currentPoints} pts
        </div>
      </div>

      {(!rewards || rewards.length === 0) ? (
        <div style={{ textAlign: "center", padding: "30px", color: "#9ca3af", fontStyle: "italic" }}>
          No rewards created for this class yet.
        </div>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))", gap: 12 }}>
          {rewards.map((r) => (
            <RewardShopCard
              key={r.id}
              r={r}
              mode={mode}
              student={student}
              allCards={allCards}
              cardsMap={cardsMap}
              currentPoints={currentPoints}
              classTotalPoints={classTotalPoints}
              displayFlagValue={displayFlagValue}
              onRedeemReward={onRedeemReward}
            />
          ))}
        </div>
      )}
    </div>
  );
}
