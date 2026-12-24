import React from "react";
import { computeRewardProgress } from "../../utils/rewardScopeUtils";

const BAR_STYLES = {
  individual: {
    trackBg: "#dcfce7",
    fillBg: "#22c55e",
    completeFillBg: "linear-gradient(90deg, #16a34a 0%, #22c55e 55%, #4ade80 100%)",
    completeBorder: "#16a34a",
    completeGlow: "0 0 8px rgba(34, 197, 94, 0.45)",
    completeColor: "#15803d",
    activePillBg: "#dcfce7",
    activePillBorder: "#86efac",
    activePillColor: "#166534",
  },
  group: {
    trackBg: "#ffedd5",
    fillBg: "#fb923c",
    completeFillBg: "linear-gradient(90deg, #ea580c 0%, #f97316 55%, #fb923c 100%)",
    completeBorder: "#ea580c",
    completeGlow: "0 0 8px rgba(249, 115, 22, 0.45)",
    completeColor: "#c2410c",
    activePillBg: "#fff7ed",
    activePillBorder: "#fdba74",
    activePillColor: "#c2410c",
  },
};

export function getRewardProgressColor(viewType = "individual") {
  return (BAR_STYLES[viewType] || BAR_STYLES.individual).completeColor;
}

export default function RewardProgressBar({
  viewType = "individual",
  currentPoints = 0,
  cost = 0,
  canToggle = false,
  onChangeView,
  label = "",
}) {
  const progress = computeRewardProgress({ currentPoints, cost });
  if (!progress.shouldShowBar) return null;

  const palette = BAR_STYLES[viewType] || BAR_STYLES.individual;
  const isGroup = viewType === "group";

  return (
    <div style={{ marginTop: 6 }}>
      <div
        role="progressbar"
        aria-label={label || (isGroup ? "Group reward progress" : "Individual reward progress")}
        aria-valuemin={0}
        aria-valuemax={progress.needed}
        aria-valuenow={progress.current}
        style={{
          width: "100%",
          height: 8,
          borderRadius: 999,
          background: palette.trackBg,
          border: progress.isComplete
            ? `1px solid ${palette.completeBorder}`
            : "1px solid rgba(15, 23, 42, 0.06)",
          boxShadow: progress.isComplete ? palette.completeGlow : "none",
          overflow: "hidden",
          boxSizing: "border-box",
          transition: "box-shadow 0.2s ease, border-color 0.2s ease",
        }}
      >
        <div
          style={{
            width: `${progress.percent}%`,
            height: "100%",
            borderRadius: 999,
            background: progress.isComplete ? palette.completeFillBg : palette.fillBg,
            transition: "width 0.25s ease, background 0.2s ease",
          }}
        />
      </div>

      {canToggle && (
        <div
          role="group"
          aria-label="Toggle reward progress view"
          style={{
            display: "inline-flex",
            gap: 4,
            marginTop: 6,
            flexWrap: "wrap",
          }}
        >
          {[
            { value: "group", text: "🤝 Group" },
            { value: "individual", text: "👤 Individual" },
          ].map((opt) => {
            const isSelected = viewType === opt.value;
            const optPalette = BAR_STYLES[opt.value];
            return (
              <button
                key={opt.value}
                type="button"
                aria-pressed={isSelected}
                onClick={(e) => {
                  e.stopPropagation();
                  onChangeView?.(opt.value);
                }}
                style={{
                  fontSize: 11,
                  fontWeight: isSelected ? 800 : 600,
                  padding: "2px 8px",
                  borderRadius: 999,
                  cursor: "pointer",
                  border: isSelected
                    ? `1px solid ${optPalette.activePillBorder}`
                    : "1px solid #e2e8f0",
                  background: isSelected ? optPalette.activePillBg : "#f8fafc",
                  color: isSelected ? optPalette.activePillColor : "#64748b",
                  lineHeight: 1.4,
                  transition: "all 0.15s ease",
                }}
              >
                {opt.text}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
