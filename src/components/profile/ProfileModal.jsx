import React, { useEffect, useMemo, useState } from "react";
import { todayISODate } from "../../utils/dateUtils";
import { computeEffectiveMultiplier } from "../../utils/floatWindowUtils";
import { RewardCodeRedemption } from "./RewardCodeRedemption";
import ProfileRequestsTab from "./tabs/ProfileRequestsTab";
import ProfileRewardsTab from "./tabs/ProfileRewardsTab";
import ProfileSpecialCardsTab from "./tabs/ProfileSpecialCardsTab";
import ProfileSettingsTab from "./tabs/ProfileSettingsTab";
import { formatPoints } from "../../utils/helpers";
import {
  isEvolutionCard,
  checkEvolutionEligibility,
} from "../../services/cardEvolutionService";
import { isTrackableComboCard } from "../../services/cardComboService";

export default function ProfileModal({
  mode,
  student,
  onClose,
  onSave,
  flagConfig,
  onChangeFlagValue,
  onChangePin,
  onValidationError,
  db,
  classId,
  pastelColors = [],
  giveableCards = [],
  allCards = [],
  rewards = [],
  classTotalPoints = 0,
  defaultCatalystCardId = "",
  onEvolve,
  onRedeemReward,
  myPendingRequests = [],
  onCreateRequest,
  onCancelRequest,
}) {
  const [activeTab, setActiveTab] = useState("requests"); // "requests" | "rewards" | "special" | "settings" | "redeem"

  // Profile customization state
  const [emojis, setEmojis] = useState(student.nameEmojis || "");
  const [color, setColor] = useState(student.profileColor || "");
  const [flagValue, setFlagValue] = useState(student.flagValue === "B" ? "B" : "A");
  const [savingFlagValue, setSavingFlagValue] = useState(false);

  useEffect(() => {
    setFlagValue(student.flagValue === "B" ? "B" : "A");
  }, [student.flagValue]);

  // PIN change state
  const [currentPin, setCurrentPin] = useState("");
  const [newPin, setNewPin] = useState("");
  const [newPinConfirm, setNewPinConfirm] = useState("");

  // Request creation state
  const [requestCardId, setRequestCardId] = useState("");
  const [requestAmount, setRequestAmount] = useState("");
  const [requestNote, setRequestNote] = useState("");

  const displayName = `${student.name}${emojis ? " " + emojis : ""}`;
  const displayFlagValue = flagConfig ? flagValue : "A";
  const currentPoints = formatPoints(student.currentPoints);
  const effectiveMultiplier = computeEffectiveMultiplier(student, todayISODate(), allCards);

  // Cards indexed for quick reward thumbnail/description lookup
  const cardsMap = useMemo(() => {
    const map = new Map();
    (allCards || []).forEach((c) => map.set(c.id, c));
    (student.cards || []).forEach((c) => {
      const id = c.cardId || c.id;
      if (id && !map.has(id)) {
        map.set(id, c);
      }
    });
    return map;
  }, [allCards, student.cards]);

  const selectedCard = useMemo(
    () => giveableCards.find((c) => c.id === requestCardId) || null,
    [giveableCards, requestCardId]
  );

  useEffect(() => {
    if (requestCardId && !giveableCards.some((c) => c.id === requestCardId)) {
      setRequestCardId("");
    }
  }, [giveableCards, requestCardId]);

  const pointsLibraryCards = useMemo(
    () => (allCards || []).filter((c) => (c.category || "points") === "points"),
    [allCards]
  );

  const evolutionCards = useMemo(
    () => pointsLibraryCards.filter((c) => isEvolutionCard(c)),
    [pointsLibraryCards]
  );

  const comboCards = useMemo(
    () => (allCards || []).filter((c) => isTrackableComboCard(c)),
    [allCards]
  );

  const hasSpecialCards = evolutionCards.length > 0 || comboCards.length > 0;

  useEffect(() => {
    if (!hasSpecialCards && activeTab === "special") {
      setActiveTab("requests");
    }
  }, [hasSpecialCards, activeTab]);

  const readyToEvolveCount = useMemo(
    () =>
      evolutionCards.filter(
        (c) =>
          checkEvolutionEligibility({
            student,
            evolutionCard: c,
            catalystCardId: defaultCatalystCardId,
          }).canEvolve
      ).length,
    [evolutionCards, student, defaultCatalystCardId]
  );

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal"
        onClick={(e) => e.stopPropagation()}
        style={{
          maxWidth: 640,
          width: "95%",
          height: 620,
          maxHeight: "90vh",
          display: "flex",
          flexDirection: "column",
          padding: 0,
          overflow: "hidden",
        }}
      >
        {/* Header */}
        <div
          style={{
            padding: "16px 20px",
            borderBottom: "1px solid rgba(255, 255, 255, 0.6)",
            background: color
              ? (color.startsWith("#") && color.length === 7
                  ? `${color}cc`
                  : `color-mix(in srgb, ${color} 75%, rgba(255, 255, 255, 0.7))`)
              : "rgba(248, 250, 252, 0.8)",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 12,
            flexShrink: 0,
          }}
        >
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <h3 style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>{displayName}</h3>
              <span
                className="pill"
                style={{
                  background: currentPoints < 0 ? "rgba(254, 226, 226, 0.9)" : "rgba(224, 242, 254, 0.85)",
                  color: currentPoints < 0 ? "#b91c1c" : "#0369a1",
                  fontWeight: 700,
                }}
              >
                ⭐ {currentPoints} pts
              </span>
              <span className="pill" style={{ background: "rgba(254, 243, 199, 0.85)", color: "#92400e", fontWeight: 700 }}>
                ✨ {formatPoints(student.xp || 0)} XP
              </span>
              {effectiveMultiplier !== 1 && (
                <span className="pill" style={{ background: "rgba(237, 233, 254, 0.85)", color: "#6d28d9", fontWeight: 700 }}>
                  ⚡ x{effectiveMultiplier}
                </span>
              )}
            </div>
            <div className="muted" style={{ fontSize: 12, marginTop: 2 }}>Student Profile</div>
          </div>
          <button className="btn" onClick={onClose} style={{ padding: "6px 12px", fontSize: 13 }}>
            Close
          </button>
        </div>

        {/* Tab Navigation */}
        <div
          style={{
            display: "flex",
            borderBottom: "1px solid rgba(255, 255, 255, 0.6)",
            background: "rgba(255, 255, 255, 0.65)",
            padding: "8px 16px 0 16px",
            gap: 6,
            overflowX: "auto",
            flexShrink: 0,
          }}
        >
          <button
            type="button"
            className="btn"
            onClick={() => setActiveTab("requests")}
            style={{
              borderBottomLeftRadius: 0,
              borderBottomRightRadius: 0,
              borderBottom: activeTab === "requests" ? "3px solid #2563eb" : "3px solid transparent",
              background: activeTab === "requests" ? "#eff6ff" : "transparent",
              color: activeTab === "requests" ? "#1d4ed8" : "#4b5563",
              fontWeight: activeTab === "requests" ? 700 : 500,
              padding: "8px 14px",
              fontSize: 13,
              display: "flex",
              alignItems: "center",
              gap: 6,
            }}
          >
            ✉️ Requests
            {myPendingRequests.length > 0 && (
              <span
                style={{
                  background: "#2563eb",
                  color: "#fff",
                  fontSize: 10,
                  borderRadius: 999,
                  padding: "1px 6px",
                  fontWeight: 700,
                }}
              >
                {myPendingRequests.length}
              </span>
            )}
          </button>

          <button
            type="button"
            className="btn"
            onClick={() => setActiveTab("rewards")}
            style={{
              borderBottomLeftRadius: 0,
              borderBottomRightRadius: 0,
              borderBottom: activeTab === "rewards" ? "3px solid #2563eb" : "3px solid transparent",
              background: activeTab === "rewards" ? "#eff6ff" : "transparent",
              color: activeTab === "rewards" ? "#1d4ed8" : "#4b5563",
              fontWeight: activeTab === "rewards" ? 700 : 500,
              padding: "8px 14px",
              fontSize: 13,
            }}
          >
            🎁 Rewards
          </button>

          <button
            type="button"
            className="btn"
            onClick={() => setActiveTab("settings")}
            style={{
              borderBottomLeftRadius: 0,
              borderBottomRightRadius: 0,
              borderBottom: activeTab === "settings" ? "3px solid #2563eb" : "3px solid transparent",
              background: activeTab === "settings" ? "#eff6ff" : "transparent",
              color: activeTab === "settings" ? "#1d4ed8" : "#4b5563",
              fontWeight: activeTab === "settings" ? 700 : 500,
              padding: "8px 14px",
              fontSize: 13,
            }}
          >
            ⚙️ Settings & PIN
          </button>

          {hasSpecialCards && (
            <button
              type="button"
              className="btn"
              onClick={() => setActiveTab("special")}
              style={{
                borderBottomLeftRadius: 0,
                borderBottomRightRadius: 0,
                borderBottom: activeTab === "special" ? "3px solid #7c3aed" : "3px solid transparent",
                background: activeTab === "special" ? "#f5f3ff" : "transparent",
                color: activeTab === "special" ? "#6d28d9" : "#4b5563",
                fontWeight: activeTab === "special" ? 700 : 500,
                padding: "8px 14px",
                fontSize: 13,
                display: "flex",
                alignItems: "center",
                gap: 6,
                whiteSpace: "nowrap",
              }}
            >
              ✨ Cartas especiales
              {readyToEvolveCount > 0 && (
                <span
                  style={{
                    background: "#7c3aed",
                    color: "#fff",
                    fontSize: 10,
                    borderRadius: 999,
                    padding: "1px 6px",
                    fontWeight: 800,
                  }}
                >
                  {readyToEvolveCount}
                </span>
              )}
            </button>
          )}

          <button
            type="button"
            className="btn"
            onClick={() => setActiveTab("redeem")}
            style={{
              borderBottomLeftRadius: 0,
              borderBottomRightRadius: 0,
              borderBottom: activeTab === "redeem" ? "3px solid #2563eb" : "3px solid transparent",
              background: activeTab === "redeem" ? "#eff6ff" : "transparent",
              color: activeTab === "redeem" ? "#1d4ed8" : "#4b5563",
              fontWeight: activeTab === "redeem" ? 700 : 500,
              padding: "8px 14px",
              fontSize: 13,
            }}
          >
            🏆 Redeem Code
          </button>
        </div>

        {/* Tab Content Body */}
        <div style={{ padding: 20, overflowY: "auto", flex: 1 }}>
          {/* ================= TAB 1: REQUESTS ================= */}
          {activeTab === "requests" && (
            <ProfileRequestsTab
              student={student}
              giveableCards={giveableCards}
              myPendingRequests={myPendingRequests}
              displayFlagValue={displayFlagValue}
              requestCardId={requestCardId}
              setRequestCardId={setRequestCardId}
              selectedCard={selectedCard}
              requestAmount={requestAmount}
              setRequestAmount={setRequestAmount}
              requestNote={requestNote}
              setRequestNote={setRequestNote}
              onCreateRequest={onCreateRequest}
              onCancelRequest={onCancelRequest}
              onValidationError={onValidationError}
            />
          )}

          {/* ================= TAB 2: REWARDS ================= */}
          {activeTab === "rewards" && (
            <ProfileRewardsTab
              mode={mode}
              student={student}
              rewards={rewards}
              allCards={allCards}
              cardsMap={cardsMap}
              currentPoints={currentPoints}
              classTotalPoints={classTotalPoints}
              displayFlagValue={displayFlagValue}
              onRedeemReward={onRedeemReward}
            />
          )}

          {/* ================= TAB: CARTAS ESPECIALES (COMBOS + EVOLUTIONS) ================= */}
          {activeTab === "special" && hasSpecialCards && (
            <ProfileSpecialCardsTab
              mode={mode}
              student={student}
              allCards={allCards}
              cardsMap={cardsMap}
              comboCards={comboCards}
              evolutionCards={evolutionCards}
              defaultCatalystCardId={defaultCatalystCardId}
              displayFlagValue={displayFlagValue}
              effectiveMultiplier={effectiveMultiplier}
              onEvolve={onEvolve}
            />
          )}

          {/* ================= TAB 3: SETTINGS & PIN ================= */}
          {activeTab === "settings" && (
            <ProfileSettingsTab
              student={student}
              flagConfig={flagConfig}
              flagValue={flagValue}
              setFlagValue={setFlagValue}
              savingFlagValue={savingFlagValue}
              setSavingFlagValue={setSavingFlagValue}
              onChangeFlagValue={onChangeFlagValue}
              pastelColors={pastelColors}
              emojis={emojis}
              setEmojis={setEmojis}
              color={color}
              setColor={setColor}
              onSave={onSave}
              onChangePin={onChangePin}
              currentPin={currentPin}
              setCurrentPin={setCurrentPin}
              newPin={newPin}
              setNewPin={setNewPin}
              newPinConfirm={newPinConfirm}
              setNewPinConfirm={setNewPinConfirm}
              onValidationError={onValidationError}
            />
          )}

          {activeTab === "redeem" && (
            <div>
              <RewardCodeRedemption
                db={db}
                classId={classId}
                studentId={student.id}
                allCards={allCards}
                onSuccess={(achievement) => {
                  const comboNames = Array.isArray(achievement?.comboCards) && achievement.comboCards.length > 0
                    ? achievement.comboCards.map((c) => `"${c.title}"`).join(", ")
                    : "";
                  onValidationError(
                    comboNames
                      ? `Achievement redeemed + Combo unlocked: ${comboNames}! ✨`
                      : "Achievement redeemed successfully! ✨"
                  );
                }}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
