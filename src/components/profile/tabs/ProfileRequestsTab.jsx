import React from "react";
import { formatWeekdayMonthDayTime } from "../../../utils/dateUtils";
import { getCardDisplayImage } from "../../../utils/cardImageUtils";
import {
  isEvolutionCard,
  isCardUnlockedForStudent,
} from "../../../services/cardEvolutionService";

export default function ProfileRequestsTab({
  student,
  giveableCards = [],
  myPendingRequests = [],
  displayFlagValue,
  requestCardId,
  setRequestCardId,
  selectedCard,
  requestAmount,
  setRequestAmount,
  requestNote,
  setRequestNote,
  onCreateRequest,
  onCancelRequest,
  onValidationError,
}) {
  return (
    <div>
      {/* Existing Pending Requests */}
      {myPendingRequests.length > 0 && (
        <div style={{ marginBottom: 20 }}>
          <div
            style={{
              fontSize: 12,
              textTransform: "uppercase",
              letterSpacing: "0.5px",
              color: "#6b7280",
              fontWeight: 700,
              marginBottom: 8,
            }}
          >
            Your Pending Requests ({myPendingRequests.length}/3)
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {myPendingRequests.map((r) => {
              const dateLabel = formatWeekdayMonthDayTime(r.createdAt);
              return (
              <div
                key={r.id}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 12,
                  background: "#f9fafb",
                  border: "1px solid #e5e7eb",
                  borderRadius: 10,
                  padding: "10px 14px",
                }}
              >
                <div style={{ flex: 1 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <span style={{ fontWeight: 700, fontSize: 14 }}>
                      {r.type === "both" || (r.cardId && r.amount)
                        ? `🃏 ${r.cardTitle || r.cardId} + ⭐ ${r.amount} pts`
                        : r.cardId || r.type === "card"
                          ? `🃏 ${r.cardTitle || r.cardId}`
                          : `⭐ ${r.amount} pts`}
                    </span>
                    <span
                      style={{
                        background: "#fef3c7",
                        color: "#92400e",
                        fontSize: 11,
                        padding: "2px 8px",
                        borderRadius: 999,
                        fontWeight: 600,
                      }}
                    >
                      Pending teacher approval
                    </span>
                    {dateLabel && (
                      <span style={{ fontSize: 11, color: "#64748b", fontWeight: 600 }}>
                        {dateLabel}
                      </span>
                    )}
                  </div>
                  {r.note && (
                    <div style={{ fontSize: 12, color: "#6b7280", marginTop: 4, fontStyle: "italic" }}>
                      "{r.note}"
                    </div>
                  )}
                </div>
                {onCancelRequest && (
                  <button
                    type="button"
                    className="btn"
                    style={{ fontSize: 12, color: "#b91c1c", borderColor: "#fecaca" }}
                    onClick={() => onCancelRequest(r)}
                  >
                    Cancel
                  </button>
                )}
              </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Request Form */}
      {myPendingRequests.length >= 3 ? (
        <div
          style={{
            background: "#fef2f2",
            border: "1px solid #fecaca",
            color: "#991b1b",
            padding: 14,
            borderRadius: 10,
            fontSize: 13,
            textAlign: "center",
          }}
        >
          You already have 3 pending requests. Please wait for your teacher to review them.
        </div>
      ) : onCreateRequest ? (
        <div>
          <div
            style={{
              fontSize: 12,
              textTransform: "uppercase",
              letterSpacing: "0.5px",
              color: "#6b7280",
              fontWeight: 700,
              marginBottom: 10,
            }}
          >
            Request a Card, Points, or Both
          </div>

          {/* Section 1: Card Selection */}
          <div style={{ marginBottom: 14, border: "1px solid #e5e7eb", borderRadius: 12, padding: 12, background: "#ffffff" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
              <div>
                <span style={{ fontWeight: 800, fontSize: 13, color: "#1f2937" }}>
                  🃏 Request a Card
                </span>
                <span className="muted" style={{ fontSize: 12, marginLeft: 6 }}>
                  (optional)
                </span>
              </div>
              {requestCardId && (
                <button
                  type="button"
                  className="btn"
                  onClick={() => setRequestCardId("")}
                  style={{ padding: "2px 8px", fontSize: 11, color: "#dc2626" }}
                >
                  ✕ Remove card
                </button>
              )}
            </div>

            {selectedCard && (
              <div
                style={{
                  marginBottom: 10,
                  padding: "8px 12px",
                  borderRadius: 8,
                  background: "#eff6ff",
                  border: "1px solid #bfdbfe",
                  fontSize: 12,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 8,
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span>Selected card:</span>
                  <strong>{selectedCard.title}</strong>
                  <span className="pill">+{selectedCard.points || 0} pts</span>
                </div>
              </div>
            )}

            {giveableCards.length === 0 ? (
              <div className="muted" style={{ padding: 10, textAlign: "center", fontSize: 12 }}>
                No point cards available to request.
              </div>
            ) : (
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))",
                  gap: 10,
                  maxHeight: 180,
                  overflowY: "auto",
                  padding: 4,
                  border: "1px solid #f1f5f9",
                  borderRadius: 8,
                  background: "#f8fafc",
                }}
              >
                {giveableCards.map((c) => {
                  const isEvo = isEvolutionCard(c);
                  const isUnlocked = isCardUnlockedForStudent(student, c);
                  const isSelected = isUnlocked && requestCardId === c.id;
                  const img = getCardDisplayImage(c, displayFlagValue, isEvo ? !isUnlocked : true);
                  return (
                    <div
                      key={c.id}
                      onClick={() => {
                        if (!isUnlocked) {
                          if (onValidationError) {
                            onValidationError("This evolution card is locked. Evolve it first!");
                          }
                          return;
                        }
                        setRequestCardId((prev) => (prev === c.id ? "" : c.id));
                      }}
                      style={{
                        border: isSelected ? "2px solid #2563eb" : "1px solid #e5e7eb",
                        background: isSelected ? "#eff6ff" : "#ffffff",
                        borderRadius: 8,
                        padding: 6,
                        cursor: isUnlocked ? "pointer" : "not-allowed",
                        opacity: isUnlocked ? 1 : 0.6,
                        display: "flex",
                        flexDirection: "column",
                        gap: 4,
                        transition: "all 0.15s ease",
                        position: "relative",
                      }}
                    >
                      <div
                        style={{
                          width: "100%",
                          height: 70,
                          borderRadius: 6,
                          background: "#f3f4f6",
                          overflow: "hidden",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          position: "relative",
                        }}
                      >
                        {img ? (
                          <img
                            src={img}
                            alt={c.title}
                            style={{
                              width: "100%",
                              height: "100%",
                              objectFit: "cover",
                              filter: isUnlocked ? "none" : "grayscale(0.7)",
                            }}
                          />
                        ) : (
                          <span style={{ fontSize: 24 }}>🃏</span>
                        )}
                        {!isUnlocked && (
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
                        <div style={{ fontWeight: 700, fontSize: 12, lineHeight: "1.2em", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {c.title}
                        </div>
                        <div style={{ marginTop: 2, display: "flex", gap: 4, flexWrap: "wrap", alignItems: "center" }}>
                          <span
                            className="pill"
                            style={{
                              fontSize: 10,
                              background: isUnlocked ? "#dbeafe" : "#fee2e2",
                              color: isUnlocked ? "#1e40af" : "#b91c1c",
                              fontWeight: 700,
                              padding: "1px 5px",
                            }}
                          >
                            {isUnlocked ? `+${c.points || 0} pts` : "🔒 Evolution"}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Section 2: Points Request */}
          <div style={{ marginBottom: 14, border: "1px solid #e5e7eb", borderRadius: 12, padding: 12, background: "#ffffff" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
              <div>
                <span style={{ fontWeight: 800, fontSize: 13, color: "#1f2937" }}>
                  ⭐ Request Points
                </span>
                <span className="muted" style={{ fontSize: 12, marginLeft: 6 }}>
                  (optional)
                </span>
              </div>
              {requestAmount && (
                <button
                  type="button"
                  className="btn"
                  onClick={() => setRequestAmount("")}
                  style={{ padding: "2px 8px", fontSize: 11, color: "#dc2626" }}
                >
                  ✕ Clear points
                </button>
              )}
            </div>
            <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <input
                type="number"
                min="1"
                max="1000"
                placeholder="Points amount (e.g. 5)"
                value={requestAmount}
                onChange={(e) => setRequestAmount(e.target.value)}
                style={{
                  flex: 1,
                  padding: 10,
                  borderRadius: 8,
                  border: "1px solid #ddd",
                  fontSize: 14,
                }}
              />
              <button
                type="button"
                className="btn"
                onClick={() => setRequestAmount(String((Number(requestAmount) || 0) + 1))}
              >
                +1
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => setRequestAmount(String((Number(requestAmount) || 0) + 5))}
              >
                +5
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => setRequestAmount(String((Number(requestAmount) || 0) + 10))}
              >
                +10
              </button>
            </div>
          </div>

          {/* Optional Note */}
          <div style={{ marginBottom: 14 }}>
            <div className="muted" style={{ fontSize: 12, marginBottom: 6 }}>
              Reason or comment (optional):
            </div>
            <textarea
              placeholder="Explain why you are requesting this..."
              value={requestNote}
              onChange={(e) => setRequestNote(e.target.value)}
              rows={2}
              style={{
                width: "100%",
                padding: 10,
                borderRadius: 10,
                border: "1px solid #ddd",
                resize: "vertical",
                fontSize: 13,
              }}
            />
          </div>

          {/* Submit Button */}
          {(() => {
            const parsedAmt = Number(requestAmount);
            const hasValidPoints = parsedAmt > 0;
            const hasCard = Boolean(requestCardId && selectedCard);

            let label = "Send Request to Teacher";
            if (hasCard && hasValidPoints) {
              label = `Send Request (🃏 ${selectedCard.title} + ⭐ ${parsedAmt} pts)`;
            } else if (hasCard) {
              label = `Send Request (🃏 ${selectedCard.title})`;
            } else if (hasValidPoints) {
              label = `Send Request (⭐ ${parsedAmt} pts)`;
            }

            return (
              <button
                type="button"
                className="btn primary"
                style={{ width: "100%", padding: 12, fontSize: 14, fontWeight: 700 }}
                onClick={async () => {
                  const amt = Number(requestAmount);
                  const hasPts = amt > 0;
                  const hasCd = Boolean(requestCardId && selectedCard);

                  if (!hasCd && !hasPts) {
                    if (onValidationError) {
                      onValidationError("Please select a card, enter points, or both.");
                    }
                    return;
                  }

                  if (requestAmount && amt <= 0) {
                    if (onValidationError) {
                      onValidationError("Please enter a valid amount of points (greater than 0).");
                    }
                    return;
                  }

                  const finalType = hasCd && hasPts ? "both" : hasCd ? "card" : "points";

                  const ok = await onCreateRequest({
                    type: finalType,
                    amount: hasPts ? amt : undefined,
                    cardId: hasCd ? requestCardId : undefined,
                    cardTitle: hasCd ? selectedCard?.title : undefined,
                    note: requestNote,
                  });

                  if (ok) {
                    setRequestAmount("");
                    setRequestCardId("");
                    setRequestNote("");
                  }
                }}
              >
                {label}
              </button>
            );
          })()}
        </div>
      ) : null}
    </div>
  );
}
