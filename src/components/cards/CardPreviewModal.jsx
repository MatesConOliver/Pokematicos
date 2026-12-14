import React, { useEffect } from "react";
import { isEvolutionCard, checkEvolutionEligibility } from "../../services/cardEvolutionService";
import {
  isComboCard,
  evaluateComboProgress,
  getComboPeriodLabel,
  getComboPeriodShortLabel,
} from "../../services/cardComboService";

export default function CardPreviewModal({
  cardPreview,
  mode,
  onClose,
  onNavigate,
  cardsById,
  activeStudent,
  defaultCatalystCardId,
  onEvolve,
}) {
  useEffect(() => {
    if (!cardPreview) return;

    function handleKeyDown(event) {
      if (event.target && (event.target.tagName === "INPUT" || event.target.tagName === "TEXTAREA")) return;

      if (event.key === "ArrowLeft") {
        event.preventDefault();
        onNavigate?.(-1);
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        onNavigate?.(1);
      } else if (event.key === "Escape") {
        event.preventDefault();
        onClose?.();
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [cardPreview, onNavigate, onClose]);

  if (!cardPreview) return null;

  const isEvo = cardPreview.isLibraryCard && isEvolutionCard(cardPreview);
  const baseCard = isEvo && cardsById ? cardsById.get(cardPreview.evolution?.baseCardId) : null;
  const catalystCard =
    isEvo && cardsById && cardPreview.evolution?.catalystCardId
      ? cardsById.get(cardPreview.evolution.catalystCardId)
      : defaultCatalystCardId && cardsById
      ? cardsById.get(defaultCatalystCardId)
      : null;

  const isCombo = cardPreview.isLibraryCard && isComboCard(cardPreview);
  const allCardsList = cardsById ? Array.from(cardsById.values()) : [];
  const comboProgress = isCombo
    ? evaluateComboProgress({
        student: activeStudent || { cards: [] },
        comboCard: cardPreview,
        allCards: allCardsList,
      })
    : null;

  const eligibility =
    isEvo && activeStudent
      ? checkEvolutionEligibility({
          student: activeStudent,
          evolutionCard: cardPreview,
          catalystCardId: defaultCatalystCardId,
        })
      : null;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      {cardPreview.isLibraryCard ? (
        <div className="modal" onClick={(event) => event.stopPropagation()} style={{ maxWidth: 640 }}>
          <div style={{ display: "flex", gap: 16, flexWrap: "wrap" }}>
            <div
              style={{
                width: 320,
                maxWidth: "100%",
                height: 440,
                maxHeight: "65vh",
                background: "#f6f6f6",
                borderRadius: 14,
                overflow: "hidden",
                boxShadow: "0 4px 12px rgba(0,0,0,0.1)",
              }}
            >
              {cardPreview.imageURL ? (
                <img
                  src={cardPreview.imageURL}
                  alt={cardPreview.title}
                  style={{ width: "100%", height: "100%", objectFit: "contain" }}
                />
              ) : (
                <div style={{ padding: 12 }}>{cardPreview.title}</div>
              )}
            </div>

            <div style={{ flex: 1, minWidth: 240, display: "flex", flexDirection: "column" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <h3 style={{ margin: 0, fontSize: 20 }}>{cardPreview.title}</h3>
                {isEvo && (
                  <span
                    style={{
                      fontSize: 11,
                      padding: "3px 8px",
                      borderRadius: 999,
                      background: eligibility?.isAlreadyUnlocked ? "#dcfce7" : "#ede9fe",
                      color: eligibility?.isAlreadyUnlocked ? "#166534" : "#6d28d9",
                      fontWeight: 800,
                    }}
                  >
                    🧬 {eligibility?.isAlreadyUnlocked ? "Evolution Unlocked" : "Evolution Card"}
                  </span>
                )}
                {isCombo && comboProgress && (
                  <span
                    style={{
                      fontSize: 11,
                      padding: "3px 8px",
                      borderRadius: 999,
                      background: comboProgress.isAlreadyClaimed ? "#dcfce7" : "#ccfbf1",
                      color: comboProgress.isAlreadyClaimed ? "#166534" : "#0f766e",
                      fontWeight: 800,
                    }}
                  >
                    {(cardPreview.category || "points") === "rewards"
                      ? `⏱️ Combo unlock · ${getComboPeriodShortLabel(comboProgress.period)}${activeStudent && comboProgress.isAlreadyClaimed ? " 🔓" : ""}`
                      : (cardPreview.category || "points") === "extra"
                      ? `⏱️ Surprise combo · ${getComboPeriodShortLabel(comboProgress.period)}${activeStudent && comboProgress.isAlreadyClaimed ? " ✓" : ""}`
                      : `⏱️ Combo · ${getComboPeriodShortLabel(comboProgress.period)}${activeStudent && comboProgress.isAlreadyClaimed ? " ✓" : ""}`}
                  </span>
                )}
              </div>

              {(!isEvo || eligibility?.isAlreadyUnlocked || mode === "admin") && (
                <div className="muted" style={{ marginTop: 6, fontSize: 13 }}>{cardPreview.description}</div>
              )}
              {(cardPreview.category || "points") !== "extra" && (
                <div style={{ marginTop: 8, fontWeight: 800, fontSize: 14, color: "#0f172a", display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <span>
                    {(cardPreview.category || "points") === "rewards"
                      ? `Cost: ${cardPreview.points || 0} pts`
                      : `${cardPreview.points || 0} ${(cardPreview.category || "points") === "experience" ? "XP" : "pts"}`}
                  </span>
                  {(cardPreview.category || "points") === "experience" && Number(cardPreview.multiplierBonus || 0) !== 0 && (
                    <span
                      style={{
                        fontSize: 12,
                        padding: "2px 8px",
                        borderRadius: 999,
                        background: "#f5f3ff",
                        color: "#6d28d9",
                        border: "1px solid #ddd6fe",
                        fontWeight: 800,
                      }}
                    >
                      {Number(cardPreview.multiplierBonus) > 0 ? "+" : ""}{Number(cardPreview.multiplierBonus)}x points
                    </span>
                  )}
                </div>
              )}

              {/* Evolution requirement details */}
              {isEvo && (
                <div
                  style={{
                    marginTop: 14,
                    padding: 12,
                    borderRadius: 12,
                    background: "#f8faff",
                    border: "1px solid #c7d2fe",
                  }}
                >
                  <div style={{ fontWeight: 800, fontSize: 13, color: "#4338ca", marginBottom: 6 }}>
                    Evolution Requirements:
                  </div>

                  <div style={{ fontSize: 12, display: "grid", gap: 6, color: "#334155" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <span>
                        🃏 Base card: <b>{baseCard?.title || "Base Card"}</b>
                      </span>
                      <span
                        style={{
                          padding: "2px 8px",
                          borderRadius: 999,
                          fontWeight: 700,
                          fontSize: 11,
                          background: eligibility?.hasCopies ? "#dcfce7" : "#f1f5f9",
                          color: eligibility?.hasCopies ? "#166534" : "#475569",
                        }}
                      >
                        {eligibility ? `${eligibility.currentCopies} / ${cardPreview.evolution?.requiredCopies || 1}` : `${cardPreview.evolution?.requiredCopies || 1} required`}
                      </span>
                    </div>

                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <span>
                        🔮 Catalyst: <b>{catalystCard?.title || "Stone / Item"}</b>
                      </span>
                      <span
                        style={{
                          padding: "2px 8px",
                          borderRadius: 999,
                          fontWeight: 700,
                          fontSize: 11,
                          background: eligibility?.hasCatalyst ? "#e0e7ff" : "#fee2e2",
                          color: eligibility?.hasCatalyst ? "#4338ca" : "#991b1b",
                        }}
                      >
                        {!catalystCard
                          ? "Not configured"
                          : eligibility?.hasCatalyst
                          ? "Available ✓"
                          : "1 Required"}
                      </span>
                    </div>
                  </div>

                  {activeStudent && (
                    <div style={{ marginTop: 8, fontSize: 11, color: "#64748b" }}>
                      Progress for: <b>{activeStudent.name}</b>
                    </div>
                  )}

                  {eligibility?.canEvolve && (
                    <button
                      className="btn"
                      onClick={() => {
                        onClose?.();
                        onEvolve?.(cardPreview);
                      }}
                      style={{
                        width: "100%",
                        marginTop: 10,
                        padding: "8px 14px",
                        fontSize: 13,
                        fontWeight: 800,
                        background: "linear-gradient(135deg, #8b5cf6, #ec4899)",
                        color: "#ffffff",
                        border: "none",
                        borderRadius: 10,
                        boxShadow: "0 3px 10px rgba(139, 92, 246, 0.4)",
                        cursor: "pointer",
                      }}
                    >
                      ✨ Evolve now!
                    </button>
                  )}
                </div>
              )}

              {/* Combo requirement details */}
              {isCombo && comboProgress && (
                <div
                  style={{
                    marginTop: 14,
                    padding: 12,
                    borderRadius: 12,
                    background: "#f0fdfa",
                    border: "1px solid #99f6e4",
                  }}
                >
                  <div style={{ fontWeight: 800, fontSize: 13, color: "#0f766e", marginBottom: 4 }}>
                    Combo Requirements ({getComboPeriodLabel(comboProgress.period)}):
                  </div>
                  <div style={{ fontSize: 11, color: "#115e59", marginBottom: 8 }}>
                    {(cardPreview.category || "points") === "rewards"
                      ? comboProgress.repeatMode === "once"
                        ? "Unlocks this reward permanently once completed."
                        : "Unlocks this reward during the period once completed."
                      : (cardPreview.category || "points") === "extra"
                      ? `Surprise auto-award (0 pts, hidden from student combo tracker)${comboProgress.repeatMode === "once" ? " · One-time." : " · Repeatable once per period."}`
                      : comboProgress.repeatMode === "once"
                      ? "Can be earned once."
                      : "Repeatable once per period."}
                  </div>

                  <div style={{ fontSize: 12, display: "grid", gap: 6, color: "#334155" }}>
                    {comboProgress.requirementsProgress.map((req) => (
                      <div key={req.cardId} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                        <span>
                          🃏 <b>{req.title}</b>
                        </span>
                        <span
                          style={{
                            padding: "2px 8px",
                            borderRadius: 999,
                            fontWeight: 700,
                            fontSize: 11,
                            background: req.met ? "#dcfce7" : "#f1f5f9",
                            color: req.met ? "#166534" : "#475569",
                          }}
                        >
                          {`${req.currentCount}/${req.requiredCount}`}
                        </span>
                      </div>
                    ))}
                  </div>

                  {activeStudent && comboProgress.evolutionLocked && (
                    <div
                      style={{
                        marginTop: 8,
                        padding: "6px 8px",
                        borderRadius: 8,
                        background: "#ede9fe",
                        color: "#5b21b6",
                        fontSize: 11,
                        fontWeight: 700,
                      }}
                    >
                      🔒 Unlock this evolution first to earn this combo automatically.
                    </div>
                  )}

                  {activeStudent && (
                    <div style={{ marginTop: 8, fontSize: 11, color: comboProgress.isAlreadyClaimed ? "#15803d" : "#64748b", fontWeight: comboProgress.isAlreadyClaimed ? 700 : 400 }}>
                      {comboProgress.isAlreadyClaimed
                        ? (cardPreview.category || "points") === "rewards"
                          ? `🔓 Reward unlocked${comboProgress.repeatMode === "once" ? "" : " for this period"} for ${activeStudent.name}`
                          : `✅ Already earned${comboProgress.repeatMode === "once" ? "" : " in this period"} by ${activeStudent.name}`
                        : `Progress for: ${activeStudent.name}`}
                    </div>
                  )}
                </div>
              )}

              {mode === "admin" &&
                (cardPreview.category || "points") === "rewards" &&
                cardPreview.allowRedeemMessage && (
                  <div
                    style={{
                      marginTop: 14,
                      padding: 12,
                      borderRadius: 12,
                      background: "#fffbeb",
                      border: "1px solid #fde68a",
                    }}
                  >
                    <div style={{ fontWeight: 800, fontSize: 13, color: "#b45309", marginBottom: 4 }}>
                      💬 Optional redemption message enabled
                    </div>
                    <div style={{ fontSize: 12, color: "#78350f", wordBreak: "break-word" }}>
                      {cardPreview.redeemMessagePrompt
                        ? `Prompt: "${cardPreview.redeemMessagePrompt}"`
                        : "Students can write an optional note when confirming redemption (visible only to admins)."}
                    </div>
                  </div>
                )}

              <div style={{ marginTop: "auto", paddingTop: 16, display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button className="btn" onClick={onClose}>
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <OwnedCardViewer
          cardPreview={cardPreview}
          onClose={onClose}
          onNavigate={onNavigate}
        />
      )}
    </div>
  );
}

function OwnedCardViewer({ cardPreview, onClose, onNavigate }) {
  const ownedList = cardPreview.ownedList || null;
  const ownedIndex = Number.isFinite(cardPreview.ownedIndex) ? cardPreview.ownedIndex : 0;
  const currentOwned = ownedList ? ownedList[ownedIndex] : cardPreview;

  return (
    <div
      className="ownedCardModal"
      onClick={(event) => event.stopPropagation()}
      style={{
        maxWidth: "min(85vw, 720px)",
        width: "85vw",
        height: "min(70vh, 520px)",
        maxHeight: "70vh",
        borderRadius: 16,
        overflow: "hidden",
        background: "transparent",
        position: "relative",
        boxShadow: "0 12px 30px rgba(0,0,0,0.5)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      {currentOwned?.imageURL ? (
        <>
          <img
            src={currentOwned.imageURL}
            alt=""
            style={{ width: "100%", height: "100%", objectFit: "contain", display: "block" }}
          />

          <button
            type="button"
            className="cardNavBtn cardNavLeft"
            disabled={!ownedList || ownedIndex <= 0}
            onClick={(event) => {
              event.stopPropagation();
              onNavigate(-1);
            }}
            aria-label="Previous card"
          >
            <span className="cardNavIcon" aria-hidden="true">‹</span>
          </button>

          <button
            type="button"
            className="cardNavBtn cardNavRight"
            disabled={!ownedList || ownedIndex >= ownedList.length - 1}
            onClick={(event) => {
              event.stopPropagation();
              onNavigate(1);
            }}
            aria-label="Next card"
          >
            <span className="cardNavIcon" aria-hidden="true">›</span>
          </button>

          {ownedList && ownedList.length > 0 && (
            <div className="cardNavCounter">
              {ownedIndex + 1} / {ownedList.length}
            </div>
          )}
        </>
      ) : (
        <div style={{ padding: 16, color: "white", textAlign: "center" }}>
          {cardPreview.title || "Card"}
        </div>
      )}

      <button
        type="button"
        onClick={onClose}
        aria-label="Close card preview"
        style={{
          position: "absolute",
          top: 8,
          right: 8,
          borderRadius: "999px",
          border: "none",
          padding: "4px 8px",
          fontSize: 14,
          cursor: "pointer",
          background: "rgba(0,0,0,0.6)",
          color: "white",
        }}
      >
        ✕
      </button>
    </div>
  );
}
