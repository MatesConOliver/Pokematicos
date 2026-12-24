import {
  collection,
  doc,
  getDoc,
  getDocs,
  updateDoc,
  writeBatch,
  increment,
} from "firebase/firestore";

import { pushOwnedCard, getNewExperienceCards } from "./rewardService";
import { todayISODate } from "../utils/dateUtils";
import { computeEffectiveMultiplier } from "../utils/floatWindowUtils";
import { round2 } from "../utils/helpers";
import { isCardUnlockedForStudent } from "./cardEvolutionService";
import {
  applyComboCardGrants,
  isComboCard,
  isRewardComboUnlocked,
  getComboPeriodShortLabel,
} from "./cardComboService";
import {
  isIndividualAllowed,
  isGroupAllowed,
} from "../utils/rewardScopeUtils";

export const MAX_REDEEM_MESSAGE_LENGTH = 300;

export function calculateGroupSharesTotal(shares) {
  if (!shares || typeof shares !== "object") return 0;
  return round2(
    Object.values(shares).reduce((acc, value) => acc + (Number(value) || 0), 0)
  );
}

export function normalizeRedeemMessage(message) {
  if (typeof message !== "string") return "";
  return message.trim().slice(0, MAX_REDEEM_MESSAGE_LENGTH);
}

function resolveRewardMessageConfig(reward, cards = []) {
  const linkedCard =
    reward?.cardId && Array.isArray(cards)
      ? cards.find((c) => c?.id === reward.cardId)
      : null;
  const allowRedeemMessage = Boolean(
    reward?.allowRedeemMessage || linkedCard?.allowRedeemMessage
  );
  const redeemMessagePrompt = allowRedeemMessage
    ? String(reward?.redeemMessagePrompt || linkedCard?.redeemMessagePrompt || "").trim()
    : "";
  return { allowRedeemMessage, redeemMessagePrompt };
}

function parseConfirmationResponse(response) {
  if (response && typeof response === "object") {
    return {
      confirmed: Boolean(response.confirmed),
      message: normalizeRedeemMessage(response.message),
    };
  }
  return {
    confirmed: Boolean(response),
    message: "",
  };
}

export async function quickAddPoints({
  db,
  classId,
  studentId,
  amount,
  allCards = null,
  alertFn = typeof window !== "undefined" ? window.alert.bind(window) : null,
}) {
  const rawAmount = Number(amount || 0);
  if (!Number.isFinite(rawAmount) || rawAmount === 0) return;

  try {
    const studentRef = doc(db, `classes/${classId}/students/${studentId}`);
    const snap = await getDoc(studentRef);
    if (!snap.exists()) return;
    const sdata = snap.data();

    let cardLibrary = Array.isArray(allCards) ? allCards : null;
    if (!cardLibrary && Array.isArray(sdata.cards) && sdata.cards.length > 0) {
      const cardsSnap = await getDocs(collection(db, `classes/${classId}/cards`));
      cardLibrary = cardsSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
    }

    const mult = computeEffectiveMultiplier(sdata, todayISODate(), cardLibrary || []);
    const effective = Number((rawAmount * mult).toFixed(2));
    const nextPoints = round2(Number(sdata.currentPoints || 0) + effective);
    await updateDoc(studentRef, { currentPoints: nextPoints });
  } catch (err) {
    console.error("quickAddPoints error", err);
    if (alertFn) alertFn("Could not add points.");
    throw err;
  }
}

export async function removeOwnedCardsBulk({
  db,
  classId,
  studentId,
  ownedIds,
  alertFn = typeof window !== "undefined" ? window.alert.bind(window) : null,
}) {
  if (!ownedIds?.length) return;
  try {
    const studentRef = doc(db, `classes/${classId}/students/${studentId}`);
    const snap = await getDoc(studentRef);
    if (!snap.exists()) return;
    const sdata = snap.data();
    const nextCards = (sdata.cards || []).filter((c) => !ownedIds.includes(c.id));
    await updateDoc(studentRef, { cards: nextCards });
  } catch (err) {
    console.error(err);
    if (alertFn) alertFn("Failed to remove cards.");
  }
}

export async function redeemIndividual({
  db,
  classId,
  studentId,
  rewardId,
  rewards,
  students,
  cards,
  allowNegative = true,
  redeemMessage = "",
  alertFn = typeof window !== "undefined" ? window.alert.bind(window) : null,
  confirmFn = typeof window !== "undefined" ? window.confirm.bind(window) : null,
}) {
  if (!classId || !studentId || !rewardId) return;
  const r = rewards.find((x) => x.id === rewardId);
  if (!r) return alertFn ? alertFn("Reward not found") : undefined;

  const linkedCardForScope = r.cardId ? cards.find((c) => c.id === r.cardId) : null;
  const effectiveScope = r.rewardScope ?? linkedCardForScope?.rewardScope;
  if (!isIndividualAllowed(effectiveScope)) {
    if (alertFn) {
      alertFn(`"${r.title}" is a group-only reward and must be redeemed as a group.`);
    }
    return false;
  }

  const cost = round2(Number(r.cost || 0));
  const s = students.find((x) => x.id === studentId);
  if (!s) return;

  if (r.cardId) {
    const linkedCard = cards.find((c) => c.id === r.cardId);
    if (linkedCard && !isCardUnlockedForStudent(s, linkedCard)) {
      return alertFn
        ? alertFn("This reward grants an evolution card that is still locked for this student.")
        : undefined;
    }
    if (linkedCard && isComboCard(linkedCard) && !isRewardComboUnlocked(s, linkedCard, { allCards: cards })) {
      const periodLabel = getComboPeriodShortLabel(linkedCard.combo?.period).toLowerCase();
      if (alertFn) {
        alertFn(`This reward is locked until its ${periodLabel} combo "${linkedCard.title}" is completed.`);
      }
      return false;
    }
  }

  const currentPoints = round2(Number(s.currentPoints || 0));
  const nextPoints = round2(currentPoints - cost);
  if (!allowNegative && nextPoints < 0) {
    if (alertFn) {
      alertFn(
        `Not enough points to redeem "${r.title}" (need ${cost} pts, current balance: ${currentPoints} pts).`
      );
    }
    return false;
  }

  const { allowRedeemMessage, redeemMessagePrompt } = resolveRewardMessageConfig(r, cards);
  const confirmMsg =
    nextPoints < 0
      ? `Redeem "${r.title}" for ${cost} points? Balance will become ${nextPoints} pts.`
      : `Redeem "${r.title}" for ${cost} points?`;

  let submittedMessage = normalizeRedeemMessage(redeemMessage);
  if (confirmFn) {
    const confirmPayload = allowRedeemMessage
      ? {
          title: `Redeem "${r.title}"`,
          message: confirmMsg,
          allowMessage: true,
          messagePrompt: redeemMessagePrompt,
          messageMaxLength: MAX_REDEEM_MESSAGE_LENGTH,
          confirmTone: nextPoints < 0 ? "danger" : "primary",
        }
      : confirmMsg;
    const parsed = parseConfirmationResponse(await confirmFn(confirmPayload));
    if (!parsed.confirmed) return false;
    if (allowRedeemMessage && parsed.message) {
      submittedMessage = parsed.message;
    }
  }

  try {
    const studentRef = doc(db, `classes/${classId}/students/${studentId}`);
    const nowMs = Date.now();
    const now = new Date(nowMs).toISOString();
    const oldXp = round2(Number(s.xp || 0));
    const newXp = round2(oldXp + cost);

    const historyEntry = {
      id: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
      rewardId,
      title: r.title,
      cost,
      date: now,
      type: "individual",
      ...(r.cardId ? { cardId: r.cardId } : {}),
      ...(submittedMessage ? { studentMessage: submittedMessage } : {}),
    };

    let newCards = [...(s.cards || [])];

    if (r.cardId) {
      const linkedCard = cards.find((c) => c.id === r.cardId);
      if (linkedCard) {
        pushOwnedCard({
          cardsArr: newCards,
          cardId: r.cardId,
          cardData: linkedCard,
          pointsGranted: 0,
          streakId: "reward",
        });
      }
    }

    const unlockedXpCards = getNewExperienceCards(newCards, newXp, cards)
      .slice()
      .sort((a, b) => Number(a.points ?? 0) - Number(b.points ?? 0));
    unlockedXpCards.forEach((c, idx) => {
      pushOwnedCard({
        cardsArr: newCards,
        cardId: c.id,
        cardData: c,
        pointsGranted: 0,
        streakId: "xp_unlock",
        grantedAt: new Date(Math.max(Date.now(), nowMs + 1 + idx)).toISOString(),
      });
    });

    const postMultiplier = computeEffectiveMultiplier(
      { ...s, xp: newXp, cards: newCards },
      todayISODate(),
      cards || []
    );
    const comboRes = applyComboCardGrants({
      cardsArr: newCards,
      currentPoints: nextPoints,
      multiplier: postMultiplier,
      allCards: cards || [],
      student: s,
    });

    const updatePayload = {
      currentPoints: comboRes.currentPoints,
      xp: newXp,
      rewardsHistory: [...(s.rewardsHistory || []), historyEntry],
      cards: newCards,
    };
    if (comboRes?.hasNewClaims) {
      updatePayload.comboClaims = comboRes.comboClaims;
    }

    await updateDoc(studentRef, updatePayload);

    if (unlockedXpCards.length > 0 && alertFn) {
      alertFn({
        message: `Unlocked ${unlockedXpCards.length} new Experience Card(s)!`,
        cards: unlockedXpCards,
      });
    }
    if (comboRes.grantedComboCards?.length > 0 && alertFn) {
      const names = comboRes.grantedComboCards.map((c) => `"${c.title}"`).join(", ");
      alertFn(`⏱️ Combo unlocked: ${names}!`);
    }
    if (comboRes.unlockedComboRewards?.length > 0 && alertFn) {
      const names = comboRes.unlockedComboRewards.map((c) => `"${c.title}"`).join(", ");
      alertFn(`🔓 Reward unlocked via combo: ${names}!`);
    }

    return true;
  } catch (err) {
    console.error(err);
    if (alertFn) alertFn("Failed to redeem.");
    return false;
  }
}

export async function redeemGroup({
  db,
  classId,
  rewardId,
  participants,
  rewards,
  students,
  cards,
  redeemMessage = "",
  alertFn = typeof window !== "undefined" ? window.alert.bind(window) : null,
  confirmFn = typeof window !== "undefined" ? window.confirm.bind(window) : null,
}) {
  if (!participants || participants.length === 0) return;
  const r = rewards.find((x) => x.id === rewardId);
  if (!r) return;

  const linkedCardForGroupScope = r.cardId ? cards.find((c) => c.id === r.cardId) : null;
  const effectiveGroupScope = r.rewardScope ?? linkedCardForGroupScope?.rewardScope;
  if (!isGroupAllowed(effectiveGroupScope)) {
    if (alertFn) {
      alertFn(`"${r.title}" is an individual-only reward and cannot be redeemed as a group.`);
    }
    return false;
  }

  if (r.cardId) {
    const linkedCard = cards.find((c) => c.id === r.cardId);
    if (linkedCard) {
      const blockedNames = participants
        .map(([sid]) => students.find((s) => s.id === sid))
        .filter((st) => st && !isCardUnlockedForStudent(st, linkedCard))
        .map((st) => st.name);
      if (blockedNames.length > 0) {
        return alertFn
          ? alertFn(
              `Cannot redeem: ${blockedNames.join(", ")} ${blockedNames.length === 1 ? "has" : "have"} not unlocked the evolution "${linkedCard.title}" yet.`
            )
          : undefined;
      }
      if (isComboCard(linkedCard)) {
        const comboBlockedNames = participants
          .map(([sid]) => students.find((s) => s.id === sid))
          .filter((st) => st && !isRewardComboUnlocked(st, linkedCard, { allCards: cards }))
          .map((st) => st.name);
        if (comboBlockedNames.length > 0) {
          if (alertFn) {
            alertFn(
              `Cannot redeem: ${comboBlockedNames.join(", ")} ${comboBlockedNames.length === 1 ? "has" : "have"} not unlocked the combo reward "${linkedCard.title}" for this period yet.`
            );
          }
          return false;
        }
      }
    }
  }

  const negativeAfter = participants
    .map(([sid, share]) => {
      const st = students.find((s) => s.id === sid);
      if (!st) return null;
      const costNum = round2(Number(share || 0));
      const after = round2(Number(st.currentPoints || 0) - costNum);
      return after < 0 ? `${st.name} (${after} pts)` : null;
    })
    .filter(Boolean);
  const groupConfirmMsg =
    negativeAfter.length > 0
      ? `Redeem "${r.title}" for group? Negative balance after redeem: ${negativeAfter.join(", ")}.`
      : `Redeem "${r.title}" for group?`;

  const { allowRedeemMessage, redeemMessagePrompt } = resolveRewardMessageConfig(r, cards);
  let submittedMessage = normalizeRedeemMessage(redeemMessage);
  if (confirmFn) {
    const confirmPayload = allowRedeemMessage
      ? {
          title: `Redeem "${r.title}" for group`,
          message: groupConfirmMsg,
          allowMessage: true,
          messagePrompt: redeemMessagePrompt,
          messageMaxLength: MAX_REDEEM_MESSAGE_LENGTH,
          confirmTone: negativeAfter.length > 0 ? "danger" : "primary",
        }
      : groupConfirmMsg;
    const parsed = parseConfirmationResponse(await confirmFn(confirmPayload));
    if (!parsed.confirmed) return false;
    if (allowRedeemMessage && parsed.message) {
      submittedMessage = parsed.message;
    }
  }

  try {
    const batch = writeBatch(db);
    const nowMs = Date.now();
    const now = new Date(nowMs).toISOString();
    const contributors = participants.map(([sid, share]) => {
      const sName = students.find((s) => s.id === sid)?.name || "Unknown";
      return { name: sName, cost: round2(Number(share || 0)) };
    });

    let anyoneLeveledUp = false;

    for (const [sid, share] of participants) {
      const st = students.find((s) => s.id === sid);
      if (!st) continue;

      const studentRef = doc(db, `classes/${classId}/students/${sid}`);
      const costNum = round2(Number(share || 0));
      const oldXp = round2(Number(st.xp || 0));
      const newXp = round2(oldXp + costNum);

      const historyEntry = {
        id: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
        rewardId,
        title: r.title,
        cost: costNum,
        date: now,
        type: "group",
        contributors,
        ...(r.cardId ? { cardId: r.cardId } : {}),
        ...(submittedMessage ? { studentMessage: submittedMessage } : {}),
      };

      let newCards = [...(st.cards || [])];

      if (r.cardId) {
        const linkedCard = cards.find((c) => c.id === r.cardId);
        if (linkedCard) {
          pushOwnedCard({
            cardsArr: newCards,
            cardId: r.cardId,
            cardData: linkedCard,
            pointsGranted: 0,
            streakId: "reward_group",
          });
        }
      }

      const unlockedXpCards = getNewExperienceCards(newCards, newXp, cards)
        .slice()
        .sort((a, b) => Number(a.points ?? 0) - Number(b.points ?? 0));
      if (unlockedXpCards.length > 0) anyoneLeveledUp = true;

      unlockedXpCards.forEach((c, idx) => {
        pushOwnedCard({
          cardsArr: newCards,
          cardId: c.id,
          cardData: c,
          pointsGranted: 0,
          streakId: "xp_unlock",
          grantedAt: new Date(Math.max(Date.now(), nowMs + 1 + idx)).toISOString(),
        });
      });

      const nextHistory = [...(st.rewardsHistory || []), historyEntry];
      const baseNextPoints = round2(Number(st.currentPoints || 0) - costNum);
      const postMultiplier = computeEffectiveMultiplier(
        { ...st, xp: newXp, cards: newCards },
        todayISODate(),
        cards || []
      );
      const comboRes = applyComboCardGrants({
        cardsArr: newCards,
        currentPoints: baseNextPoints,
        multiplier: postMultiplier,
        allCards: cards || [],
        student: st,
      });

      const batchPayload = {
        currentPoints: comboRes.currentPoints,
        xp: increment(costNum),
        rewardsHistory: nextHistory,
        cards: newCards,
      };
      if (comboRes?.hasNewClaims) {
        batchPayload.comboClaims = comboRes.comboClaims;
      }
      batch.update(studentRef, batchPayload);
    }

    await batch.commit();

    if (anyoneLeveledUp && alertFn) {
      alertFn("🎉 Some students leveled up and unlocked Experience Cards!");
    }

    return true;
  } catch (err) {
    console.error(err);
    if (alertFn) alertFn("Failed group redeem.");
    return false;
  }
}
