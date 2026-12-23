/**
 * PKM Reward Code Service - Backend redemption and validation
 *
 * Handles code redemption, activity catalogue management, and achievement recording
 */

import {
  doc,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  collection,
  getDocs,
  writeBatch,
  serverTimestamp,
} from "firebase/firestore";

import { decodeRewardCode, getStudentHash } from "../utils/rewardCodeUtils.js";
import { computeEffectiveMultiplier } from "../utils/floatWindowUtils";
import { todayISODate } from "../utils/dateUtils";
import { uid, round2 } from "../utils/helpers";
import { applyComboCardGrants } from "./cardComboService";

/**
 * Redeem a reward code for the current student
 *
 * Validates code format, student match, activity existence, and prevents duplicates.
 *
 * @param {Object} params
 * @param {*} params.db - Firestore instance
 * @param {string} params.classId - Class ID
 * @param {string} params.studentId - Student's Firestore UID
 * @param {string} params.codeString - Code to redeem (user input)
 * @param {Function} params.alertFn - Alert callback
 * @returns {Promise<{success: boolean, message: string, achievement?: Object}>}
 */
export async function redeemRewardCode({
  db,
  classId,
  studentId,
  codeString,
  allCards = null,
  alertFn = null,
}) {
  if (!db || !classId || !studentId || !codeString) {
    return {
      success: false,
      message: "Missing required parameters",
    };
  }

  try {
    // Step 1: Decode and validate code format
    const decoded = decodeRewardCode(codeString);
    if (!decoded.success) {
      return {
        success: false,
        message: "This code is invalid or incomplete.",
        error: decoded.error,
      };
    }

    // Step 2: Verify student hash matches current student
    const currentStudentHash = getStudentHash(studentId);
    if (decoded.studentHash !== currentStudentHash) {
      return {
        success: false,
        message: "This code belongs to another student.",
      };
    }

    // Step 3: Check if activity exists in catalogue
    const activity = await getActivityFromCatalogue({
      db,
      classId,
      sourceId: decoded.sourceId,
      activityId: decoded.activityId,
    });

    if (!activity) {
      return {
        success: false,
        message: "This activity is not registered.",
      };
    }

    // Step 4: Check if activity is active
    if (!activity.isActive) {
      return {
        success: false,
        message: "This activity is no longer available.",
      };
    }

    // Step 5: Check if student already redeemed this activity
    const alreadyRedeemed = await hasStudentRedeemedActivity({
      db,
      classId,
      studentId,
      sourceId: decoded.sourceId,
      activityId: decoded.activityId,
    });

    if (alreadyRedeemed) {
      // Check if this activity awards a card that wasn't delivered to the student's cards album
      const cardIdToGive = activity.cardId || activity.linkedCardId || activity.rewardCardId;
      const givesCard = Boolean(
        cardIdToGive &&
        (activity.rewardType === "card" || activity.rewardType === "both" || activity.rewardType !== "points")
      );

      if (givesCard) {
        const studentRef = doc(db, `classes/${classId}/students/${studentId}`);
        const studentSnap = await getDoc(studentRef);
        if (studentSnap.exists()) {
          const studentData = studentSnap.data();
          const currentCards = Array.isArray(studentData.cards) ? [...studentData.cards] : [];
          const hasCard = currentCards.some(
            (c) => c.cardId === cardIdToGive
          );

          if (!hasCard) {
            // Recover and deliver the missing card!
            const cardRef = doc(db, `classes/${classId}/cards/${cardIdToGive}`);
            const cardSnap = await getDoc(cardRef);
            if (cardSnap.exists()) {
              const cardData = cardSnap.data() || {};
              const cardTitle = cardData.title || cardData.name || cardIdToGive;

              currentCards.push({
                id: uid("owned"),
                cardId: cardIdToGive,
                title: cardTitle,
                imageURL: cardData.imageURL || "",
                imageURL2: cardData.imageURL2 || "",
                grantedAt: new Date().toISOString(),
                pointsGranted: 0,
                obtainedFrom: `activity_${decoded.sourceId}_${decoded.activityId}`,
              });

              const history = Array.isArray(studentData.rewardsHistory) ? [...studentData.rewardsHistory] : [];
              const histIdx = history.findIndex(
                (h) => (h.activityId === decoded.activityId && h.sourceId === decoded.sourceId) ||
                       (h.name === activity.name) ||
                       (h.activityName === activity.name)
              );
              if (histIdx >= 0) {
                history[histIdx] = {
                  ...history[histIdx],
                  cardId: cardIdToGive,
                  cardTitle: cardTitle,
                  source: decoded.sourceId,
                  sourceId: decoded.sourceId,
                  activityId: decoded.activityId,
                  activityName: activity.name,
                  isCodeRedemption: true,
                };
              }

              let cardLibrary = Array.isArray(allCards) ? allCards : null;
              if (!cardLibrary) {
                const cardsSnap = await getDocs(collection(db, `classes/${classId}/cards`));
                cardLibrary = cardsSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
              }
              const recoveryMult = computeEffectiveMultiplier(
                { ...studentData, cards: currentCards },
                todayISODate(),
                cardLibrary || []
              );
              const comboRes = applyComboCardGrants({
                cardsArr: currentCards,
                currentPoints: Number(studentData.currentPoints || 0),
                multiplier: recoveryMult,
                allCards: cardLibrary || [],
                student: studentData,
              });

              const updatePayload = { cards: currentCards, rewardsHistory: history };
              if (comboRes.grantedComboCards.length > 0) {
                updatePayload.currentPoints = comboRes.currentPoints;
              }
              if (comboRes?.hasNewClaims) {
                updatePayload.comboClaims = comboRes.comboClaims;
              }
              await updateDoc(studentRef, updatePayload);

              const comboNames = comboRes.grantedComboCards.map((c) => `"${c.title}"`).join(", ");
              const unlockedRewardNames = (comboRes.unlockedComboRewards || []).map((c) => `"${c.title}"`).join(", ");
              const extras = [];
              if (comboNames) extras.push(`combo unlocked: ${comboNames}`);
              if (unlockedRewardNames) extras.push(`reward unlocked: ${unlockedRewardNames}`);
              return {
                success: true,
                message: extras.length > 0
                  ? `Reward card "${cardTitle}" added and ${extras.join("; ")}!`
                  : `Reward card "${cardTitle}" added to your collection!`,
                achievement: {
                  cardId: cardIdToGive,
                  cardName: cardTitle,
                  activityName: activity.name,
                  effectivePointsAwarded: comboRes.grantedComboCards.reduce(
                    (sum, c) => round2(sum + (c.pointsGranted || 0)),
                    0
                  ),
                  comboCards: comboRes.grantedComboCards,
                  unlockedComboRewards: comboRes.unlockedComboRewards || [],
                },
              };
            }
          }
        }
      }

      return {
        success: false,
        message: "You have already completed this activity and claimed its reward.",
      };
    }

    // Step 6: Record achievement and award points
    const achievement = await recordAndAwardAchievement({
      db,
      classId,
      studentId,
      sourceId: decoded.sourceId,
      activityId: decoded.activityId,
      activity,
      allCards,
    });

    const comboNames = Array.isArray(achievement.comboCards) && achievement.comboCards.length > 0
      ? achievement.comboCards.map((c) => `"${c.title}"`).join(", ")
      : "";
    const unlockedRewardNames =
      Array.isArray(achievement.unlockedComboRewards) && achievement.unlockedComboRewards.length > 0
        ? achievement.unlockedComboRewards.map((c) => `"${c.title}"`).join(", ")
        : "";
    const comboParts = [];
    if (comboNames) comboParts.push(`combo unlocked: ${comboNames}`);
    if (unlockedRewardNames) comboParts.push(`reward unlocked: ${unlockedRewardNames}`);

    return {
      success: true,
      message: achievement.cardName
        ? comboParts.length > 0
          ? `Achievement redeemed! Card "${achievement.cardName}" added and ${comboParts.join("; ")}!`
          : `Achievement redeemed! Card "${achievement.cardName}" added to your collection.`
        : "Achievement successfully redeemed!",
      achievement,
    };
  } catch (err) {
    console.error("redeemRewardCode error:", err);
    return {
      success: false,
      message: "An error occurred while redeeming the code.",
      error: err.message,
    };
  }
}

/**
 * Get an activity from the activity catalogue
 *
 * @param {Object} params
 * @param {*} params.db - Firestore instance
 * @param {string} params.classId - Class ID
 * @param {string} params.sourceId - Application identifier
 * @param {string} params.activityId - Activity identifier
 * @returns {Promise<Object|null>} Activity object or null if not found
 */
export async function getActivityFromCatalogue({ db, classId, sourceId, activityId }) {
  if (!db || !classId || !sourceId || !activityId) return null;

  try {
    // The activity ID is sourceId_activityId to ensure uniqueness per class
    const activityRef = doc(
      db,
      `classes/${classId}/activityCatalogue/${sourceId}_${activityId}`
    );
    const snap = await getDoc(activityRef);
    return snap.exists() ? snap.data() : null;
  } catch (err) {
    console.error("getActivityFromCatalogue error:", err);
    return null;
  }
}

/**
 * Check if student has already redeemed an activity
 *
 * @param {Object} params
 * @param {*} params.db - Firestore instance
 * @param {string} params.classId - Class ID
 * @param {string} params.studentId - Student's Firestore UID
 * @param {string} params.sourceId - Application identifier
 * @param {string} params.activityId - Activity identifier
 * @returns {Promise<boolean>} True if already redeemed, false if missing or required parameters are absent
 * @throws {Error} Propagates the original Firestore error if the achievement read fails
 */
export async function hasStudentRedeemedActivity({
  db,
  classId,
  studentId,
  sourceId,
  activityId,
}) {
  if (!db || !classId || !studentId || !sourceId || !activityId) return false;

  try {
    // Check if achievement record exists
    const achievementRef = doc(
      db,
      `classes/${classId}/students/${studentId}/achievements/${sourceId}_${activityId}`
    );
    const snap = await getDoc(achievementRef);
    return snap.exists();
  } catch (err) {
    console.error("hasStudentRedeemedActivity error:", err);
    throw err;
  }
}

/**
 * Record achievement and award points to student
 *
 * Uses batch write for atomicity.
 *
 * @param {Object} params
 * @param {*} params.db - Firestore instance
 * @param {string} params.classId - Class ID
 * @param {string} params.studentId - Student's Firestore UID
 * @param {string} params.sourceId - Application identifier
 * @param {string} params.activityId - Activity identifier
 * @param {Object} params.activity - Activity object from catalogue
 * @returns {Promise<Object>} Achievement record
 */
const NON_NEGATIVE_DECIMAL_RE = /^(?:\d+(?:\.\d+)?|\.\d+)$/;

function normalizeActivityBasePoints(activity, cardIdHint) {
  if (!activity || typeof activity !== "object") {
    throw new Error("Invalid activity configuration: activity object is required.");
  }

  const rawPoints = activity.pointsAwarded;
  const isMissing =
    !Object.prototype.hasOwnProperty.call(activity, "pointsAwarded") ||
    rawPoints === undefined ||
    rawPoints === null ||
    (typeof rawPoints === "string" && rawPoints.trim() === "");

  const isCardOnlyWithValidCard =
    activity.rewardType === "card" &&
    typeof cardIdHint === "string" &&
    cardIdHint.trim().length > 0;

  if (isMissing) {
    if (isCardOnlyWithValidCard) {
      return 0;
    }
    throw new Error(
      "Invalid activity configuration: pointsAwarded is required and must be a finite non-negative number."
    );
  }

  if (typeof rawPoints === "number") {
    if (!Number.isFinite(rawPoints) || rawPoints < 0) {
      throw new Error(
        "Invalid activity configuration: pointsAwarded must be a finite non-negative number."
      );
    }
    return rawPoints === 0 ? 0 : rawPoints;
  }

  if (typeof rawPoints === "string") {
    const trimmed = rawPoints.trim();
    if (!NON_NEGATIVE_DECIMAL_RE.test(trimmed)) {
      throw new Error(
        "Invalid activity configuration: pointsAwarded must be a finite non-negative decimal value."
      );
    }
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed) || parsed < 0) {
      throw new Error(
        "Invalid activity configuration: pointsAwarded must be a finite non-negative number."
      );
    }
    return parsed === 0 ? 0 : parsed;
  }

  throw new Error(
    "Invalid activity configuration: pointsAwarded must be a finite non-negative number."
  );
}

function resolveExistingStudentPoints(studentData) {
  const rawBalance = studentData?.currentPoints;
  if (rawBalance === undefined || rawBalance === null) {
    return 0;
  }
  if (typeof rawBalance !== "number" || !Number.isFinite(rawBalance)) {
    throw new Error("Invalid student point balance: currentPoints must be a finite number.");
  }
  return rawBalance;
}

export async function recordAndAwardAchievement({
  db,
  classId,
  studentId,
  sourceId,
  activityId,
  activity,
  allCards = null,
}) {
  const cardIdHint = activity?.cardId || activity?.linkedCardId || activity?.rewardCardId;
  const basePoints = normalizeActivityBasePoints(activity, cardIdHint);
  const batch = writeBatch(db);

  try {
    // Get current student data for multiplier
    const studentRef = doc(db, `classes/${classId}/students/${studentId}`);
    const studentSnap = await getDoc(studentRef);
    if (!studentSnap.exists()) {
      throw new Error("Student not found");
    }

    const studentData = studentSnap.data();
    const existingPoints = resolveExistingStudentPoints(studentData);
    const expectsCard = Boolean(
      cardIdHint &&
      (activity.rewardType === "card" || activity.rewardType === "both" || activity.rewardType !== "points")
    );
    let cardLibrary = Array.isArray(allCards) ? allCards : null;
    if (!cardLibrary && (expectsCard || (Array.isArray(studentData.cards) && studentData.cards.length > 0))) {
      const cardsSnap = await getDocs(collection(db, `classes/${classId}/cards`));
      cardLibrary = cardsSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
    }
    const mult = computeEffectiveMultiplier(studentData, todayISODate(), cardLibrary || []);
    if (!Number.isFinite(mult) || mult < 0) {
      throw new Error("Invalid effective multiplier.");
    }
    const rawEffectivePoints = basePoints * mult;
    if (!Number.isFinite(rawEffectivePoints) || rawEffectivePoints < 0) {
      throw new Error("Invalid effective points calculation.");
    }
    const effectivePoints = Number(rawEffectivePoints.toFixed(2));
    if (!Number.isFinite(effectivePoints) || effectivePoints < 0) {
      throw new Error("Invalid effective points calculation.");
    }
    const rawBaseNextPoints = existingPoints + effectivePoints;
    if (!Number.isFinite(rawBaseNextPoints)) {
      throw new Error("Invalid student point balance calculation.");
    }
    const baseNextPoints = round2(rawBaseNextPoints);
    if (!Number.isFinite(baseNextPoints)) {
      throw new Error("Invalid student point balance calculation.");
    }

    // Create achievement record
    const achievement = {
      sourceId,
      activityId,
      redeemedAt: serverTimestamp(),
      pointsAwarded: basePoints,
      effectivePointsAwarded: effectivePoints,
      rewardType: activity.rewardType || "points",
      activityName: String(activity.name || ""),
      activityDescription: String(activity.description || ""),
    };

    // Prepare student document updates
    const currentCards = Array.isArray(studentData.cards) ? [...studentData.cards] : [];
    const history = Array.isArray(studentData.rewardsHistory) ? [...studentData.rewardsHistory] : [];
    const nowIso = new Date().toISOString();
    const nowMs = Date.now();

    const rewardEntry = {
      id: `${nowMs}-${Math.random().toString(16).slice(2)}`,
      type: "achievement",
      name: activity.name || "Activity",
      title: activity.name || "Activity",
      activityName: activity.name || "Activity",
      activityDescription: activity.description || "",
      source: sourceId,
      sourceId: sourceId,
      activityId: activityId,
      pointsAwarded: effectivePoints,
      date: nowIso,
      redeemedAt: nowMs,
      isCodeRedemption: true,
    };

    // Handle card reward if applicable (for 'card', 'both', or any activity configured with a card)
    const cardIdToGive = activity.cardId || activity.linkedCardId || activity.rewardCardId;
    const shouldAwardCard = Boolean(
      cardIdToGive &&
      (activity.rewardType === "card" || activity.rewardType === "both" || activity.rewardType !== "points")
    );

    if (shouldAwardCard && cardIdToGive) {
      // Get the card to ensure it exists
      const cardRef = doc(db, `classes/${classId}/cards/${cardIdToGive}`);
      const cardSnap = await getDoc(cardRef);
      if (!cardSnap.exists()) {
        throw new Error(`Card not found: ${cardIdToGive}`);
      }

      const cardData = cardSnap.data() || {};
      const cardTitle = cardData.title || cardData.name || cardIdToGive;

      // Add to student's native cards array so it shows in the UI deck
      currentCards.push({
        id: uid("owned"),
        cardId: cardIdToGive,
        title: cardTitle,
        imageURL: cardData.imageURL || "",
        imageURL2: cardData.imageURL2 || "",
        grantedAt: nowIso,
        pointsGranted: effectivePoints,
        obtainedFrom: `activity_${sourceId}_${activityId}`,
      });

      // Also set the subcollection for backward-compatibility
      const studentCardsRef = doc(
        db,
        `classes/${classId}/students/${studentId}/cards/${cardIdToGive}`
      );
      batch.set(
        studentCardsRef,
        {
          cardId: cardIdToGive,
          obtainedAt: serverTimestamp(),
          obtainedFrom: `activity_${sourceId}_${activityId}`,
          ...cardData,
        },
        { merge: true }
      );

      // Update achievement record and reward entry to include card details
      achievement.cardId = cardIdToGive;
      achievement.cardName = cardTitle;
      rewardEntry.cardId = cardIdToGive;
      rewardEntry.cardTitle = cardTitle;
      rewardEntry.type = activity.rewardType === "card" ? "card" : "achievement_card";
    }

    history.push(rewardEntry);

    // Update student document in one single batch operation
    let finalPoints = baseNextPoints;
    let grantedComboCards = [];

    let hasNewComboClaims = false;
    let nextComboClaims = null;

    if (shouldAwardCard && cardIdToGive) {
      const postCardMult = computeEffectiveMultiplier(
        { ...studentData, cards: currentCards },
        todayISODate(),
        cardLibrary || []
      );
      const comboRes = applyComboCardGrants({
        cardsArr: currentCards,
        currentPoints: baseNextPoints,
        multiplier: postCardMult,
        allCards: cardLibrary || [],
        student: studentData,
      });
      if (!Number.isFinite(comboRes.currentPoints)) {
        throw new Error("Invalid student point balance calculation after combo grants.");
      }
      finalPoints = comboRes.currentPoints;
      grantedComboCards = comboRes.grantedComboCards || [];
      if (grantedComboCards.length > 0) {
        achievement.comboCards = grantedComboCards;
      }
      if (comboRes.unlockedComboRewards?.length > 0) {
        achievement.unlockedComboRewards = comboRes.unlockedComboRewards;
      }
      if (comboRes?.hasNewClaims) {
        hasNewComboClaims = true;
        nextComboClaims = comboRes.comboClaims;
      }
    }

    if (!Number.isFinite(finalPoints)) {
      throw new Error("Invalid student point balance.");
    }

    const studentUpdates = {
      currentPoints: finalPoints,
      rewardsHistory: history,
    };
    if ((shouldAwardCard && cardIdToGive) || grantedComboCards.length > 0) {
      studentUpdates.cards = currentCards;
    }
    if (hasNewComboClaims) {
      studentUpdates.comboClaims = nextComboClaims;
    }

    // Update/create achievement document after card, combo, and balance enrichment/validation
    const achievementRef = doc(
      db,
      `classes/${classId}/students/${studentId}/achievements/${sourceId}_${activityId}`
    );
    batch.set(achievementRef, achievement);

    batch.update(studentRef, studentUpdates);

    await batch.commit();

    return achievement;
  } catch (err) {
    console.error("recordAndAwardAchievement error:", err);
    throw err;
  }
}

/**
 * Add a new activity to the catalogue
 *
 * @param {Object} params
 * @param {*} params.db - Firestore instance
 * @param {string} params.classId - Class ID
 * @param {Object} params.activity - Activity object
 * @returns {Promise<void>}
 */
export async function addActivityToCatalogue({ db, classId, activity }) {
  if (!db || !classId || !activity) throw new Error("Missing required parameters");

  const { sourceId, activityId, name, description, pointsAwarded, rewardType, isActive, cardId } =
    activity;

  if (!sourceId || !activityId) {
    throw new Error("sourceId and activityId are required");
  }

  // Validate that card activities have a cardId
  const givesCard = rewardType === "card" || rewardType === "both";
  if (givesCard && !cardId) {
    throw new Error("A card must be selected when reward type gives a card");
  }

  try {
    const activityRef = doc(
      db,
      `classes/${classId}/activityCatalogue/${sourceId}_${activityId}`
    );

    const activityData = {
      sourceId,
      activityId,
      name: name || `${sourceId}/${activityId}`,
      description: description || "",
      pointsAwarded: Number(pointsAwarded) || 0,
      rewardType: rewardType || "points",
      isActive: isActive !== false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    // Include cardId if reward type includes a card or cardId is present
    if (cardId && rewardType !== "points") {
      activityData.cardId = cardId;
    }

    await setDoc(activityRef, activityData, { merge: false });
  } catch (err) {
    console.error("addActivityToCatalogue error:", err);
    throw err;
  }
}

/**
 * Bulk add or update multiple activities in the class's catalogue using writeBatch
 *
 * @param {Object} params
 * @param {*} params.db - Firestore instance
 * @param {string} params.classId - Class ID
 * @param {Array<Object>} params.activities - Array of activity definitions
 * @returns {Promise<{count: number}>} Number of activities written
 */
export async function bulkAddActivitiesToCatalogue({ db, classId, activities }) {
  if (!db || !classId || !Array.isArray(activities) || activities.length === 0) {
    throw new Error("Missing required parameters for bulk upload");
  }

  const normalized = activities.map((act, idx) => {
    const sourceId = String(act?.sourceId || "").trim().slice(0, 6);
    const activityId = String(act?.activityId || "").trim().slice(0, 6);
    if (!sourceId || !activityId) {
      throw new Error(`Row ${idx + 1}: Source ID and Activity ID are required.`);
    }

    const rewardType = ["points", "card", "both"].includes(act?.rewardType)
      ? act.rewardType
      : "points";
    const cardId = String(act?.cardId || "").trim();
    const givesCard = rewardType === "card" || rewardType === "both";
    if (givesCard && !cardId) {
      throw new Error(`Row ${idx + 1} (${sourceId}/${activityId}): Select a card for card rewards.`);
    }

    return {
      sourceId,
      activityId,
      name: String(act?.name || "").trim() || `${sourceId}/${activityId}`,
      description: String(act?.description || "").trim(),
      pointsAwarded: Math.max(0, Number(act?.pointsAwarded) || 0),
      rewardType,
      cardId: givesCard ? cardId : null,
      isActive: act?.isActive !== false,
    };
  });

  try {
    const CHUNK_SIZE = 400;
    for (let i = 0; i < normalized.length; i += CHUNK_SIZE) {
      const batch = writeBatch(db);
      const chunk = normalized.slice(i, i + CHUNK_SIZE);
      for (const act of chunk) {
        const activityRef = doc(
          db,
          `classes/${classId}/activityCatalogue/${act.sourceId}_${act.activityId}`
        );
        const docData = {
          sourceId: act.sourceId,
          activityId: act.activityId,
          name: act.name,
          description: act.description,
          pointsAwarded: act.pointsAwarded,
          rewardType: act.rewardType,
          isActive: act.isActive,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (act.cardId) {
          docData.cardId = act.cardId;
        }
        batch.set(activityRef, docData, { merge: true });
      }
      await batch.commit();
    }
    return { count: normalized.length };
  } catch (err) {
    console.error("bulkAddActivitiesToCatalogue error:", err);
    throw err;
  }
}

/**
 * Update an activity in the catalogue
 *
 * @param {Object} params
 * @param {*} params.db - Firestore instance
 * @param {string} params.classId - Class ID
 * @param {string} params.sourceId - Application identifier
 * @param {string} params.activityId - Activity identifier
 * @param {Object} params.updates - Fields to update
 * @returns {Promise<void>}
 */
export async function updateActivityInCatalogue({
  db,
  classId,
  sourceId,
  activityId,
  updates,
}) {
  if (!db || !classId || !sourceId || !activityId || !updates) {
    throw new Error("Missing required parameters");
  }

  try {
    const activityRef = doc(
      db,
      `classes/${classId}/activityCatalogue/${sourceId}_${activityId}`
    );

    const payload = {
      ...updates,
      updatedAt: serverTimestamp(),
    };

    // If changing to points-only reward, clear cardId
    if (updates.rewardType === "points") {
      payload.cardId = null;
    }

    await updateDoc(activityRef, payload);
  } catch (err) {
    console.error("updateActivityInCatalogue error:", err);
    throw err;
  }
}

/**
 * Get all activities in a class's catalogue
 *
 * @param {Object} params
 * @param {*} params.db - Firestore instance
 * @param {string} params.classId - Class ID
 * @returns {Promise<Array>} Array of activities
 */
export async function getActivityCatalogue({ db, classId }) {
  if (!db || !classId) return [];

  try {
    const catalogueRef = collection(db, `classes/${classId}/activityCatalogue`);
    const snap = await getDocs(catalogueRef);

    return snap.docs.map((doc) => ({
      id: doc.id,
      ...doc.data(),
    }));
  } catch (err) {
    console.error("getActivityCatalogue error:", err);
    return [];
  }
}

/**
 * Delete an activity from the catalogue permanently
 *
 * @param {Object} params
 * @param {*} params.db - Firestore instance
 * @param {string} params.classId - Class ID
 * @param {string} params.sourceId - Application identifier
 * @param {string} params.activityId - Activity identifier
 * @returns {Promise<void>}
 */
export async function deleteActivityFromCatalogue({
  db,
  classId,
  sourceId,
  activityId,
}) {
  if (!db || !classId || !sourceId || !activityId) {
    throw new Error("Missing required parameters");
  }

  try {
    const activityRef = doc(
      db,
      `classes/${classId}/activityCatalogue/${sourceId}_${activityId}`
    );
    await deleteDoc(activityRef);
  } catch (err) {
    console.error("deleteActivityFromCatalogue error:", err);
    throw err;
  }
}

/**
 * Reconcile and enrich a student's rewards history with activity name, source, and points.
 * Ensures retrocompatibility for already-redeemed codes as well as future codes, even if
 * activities are deactivated or deleted from the catalogue later.
 *
 * @param {Object} params
 * @param {*} params.db - Firestore instance
 * @param {string} params.classId - Class ID
 * @param {Object} params.student - Student document object
 * @returns {Promise<Array>} Enriched rewards history array
 */
export async function reconcileAndEnrichStudentHistory({ db, classId, student }) {
  if (!db || !classId || !student || !student.id) {
    return Array.isArray(student?.rewardsHistory) ? student.rewardsHistory : [];
  }

  try {
    // 1. Fetch the student's subcollection of achievements
    const achRef = collection(db, `classes/${classId}/students/${student.id}/achievements`);
    const achSnap = await getDocs(achRef);
    const achievements = achSnap.docs.map((d) => ({
      id: d.id,
      ...d.data(),
    }));

    // 2. Fetch the class's activity catalogue
    const catalogue = await getActivityCatalogue({ db, classId });

    // 3. Build lookup maps
    const getActivityCardId = (item) => {
      if (!item) return null;
      if (item.rewardType === "points") return null;
      return item.cardId || item.linkedCardId || item.rewardCardId || null;
    };

    const achByComposite = new Map();
    const achByCardId = new Map();
    const achByName = new Map();

    achievements.forEach((ach) => {
      const compId = `${ach.sourceId}_${ach.activityId}`;
      achByComposite.set(compId, ach);
      const achCardId = ach.cardId || ach.linkedCardId || ach.rewardCardId || null;
      if (achCardId) achByCardId.set(achCardId, ach);
      const nameKey = (ach.activityName || ach.name || "").trim().toLowerCase();
      if (nameKey) achByName.set(nameKey, ach);
    });

    const catByComposite = new Map();
    const catByCardId = new Map();
    const catByName = new Map();

    catalogue.forEach((act) => {
      const compId = `${act.sourceId}_${act.activityId}`;
      catByComposite.set(compId, act);
      const catCardId = getActivityCardId(act);
      if (catCardId) catByCardId.set(catCardId, act);
      const nameKey = (act.name || "").trim().toLowerCase();
      if (nameKey) catByName.set(nameKey, act);
    });

    const studentCards = Array.isArray(student.cards) ? student.cards : [];
    const cardByCardId = new Map();
    const cardByObtainedFrom = new Map();
    studentCards.forEach((c) => {
      if (c.cardId) cardByCardId.set(c.cardId, c);
      if (c.obtainedFrom) cardByObtainedFrom.set(c.obtainedFrom, c);
    });

    const currentHistory = Array.isArray(student.rewardsHistory) ? [...student.rewardsHistory] : [];
    const matchedAchievementIds = new Set();
    let hasChanges = false;

    // 4. Enrich existing entries in rewardsHistory
    const enrichedHistory = currentHistory.map((h) => {
      // Check if this entry represents a code redemption / activity achievement
      const isAchievementType = h.type === "achievement" || h.type === "achievement_card";
      const isCardFromActivity = h.type === "card" && (h.obtainedFrom || h.pointsAwarded !== undefined || !h.cost);
      const isCode = Boolean(
        h.isCodeRedemption ||
        isAchievementType ||
        isCardFromActivity ||
        (h.obtainedFrom && String(h.obtainedFrom).startsWith("activity_")) ||
        (!h.cost && (h.pointsAwarded !== undefined || h.name || h.activityName))
      );

      if (!isCode) {
        // It's a regular store reward
        return h;
      }

      // Try matching with an achievement AND/OR catalogue activity
      let achMatch = null;
      let catMatch = null;
      let matchedCompId = null;

      // Try 1: By sourceId + activityId if already on entry
      if (h.sourceId && h.activityId) {
        matchedCompId = `${h.sourceId}_${h.activityId}`;
        achMatch = achByComposite.get(matchedCompId) || null;
        catMatch = catByComposite.get(matchedCompId) || null;
      }

      // Try 2: By obtainedFrom string (e.g. "activity_math_quiz1")
      if (!achMatch && !catMatch && h.obtainedFrom && h.obtainedFrom.startsWith("activity_")) {
        const parts = h.obtainedFrom.replace("activity_", "").split("_");
        matchedCompId = `${parts[0]}_${parts.slice(1).join("_")}`;
        achMatch = achByComposite.get(matchedCompId) || null;
        catMatch = catByComposite.get(matchedCompId) || null;
      }

      // Try 3: By cardId
      if (!achMatch && !catMatch && h.cardId) {
        achMatch = achByCardId.get(h.cardId) || null;
        catMatch = catByCardId.get(h.cardId) || null;
        const found = achMatch || catMatch;
        if (found) matchedCompId = `${found.sourceId}_${found.activityId}`;
      }

      // Try 4: Check student's owned cards by cardId for obtainedFrom
      if (!achMatch && !catMatch && h.cardId && cardByCardId.has(h.cardId)) {
        const c = cardByCardId.get(h.cardId);
        if (c.obtainedFrom && c.obtainedFrom.startsWith("activity_")) {
          const parts = c.obtainedFrom.replace("activity_", "").split("_");
          matchedCompId = `${parts[0]}_${parts.slice(1).join("_")}`;
          achMatch = achByComposite.get(matchedCompId) || null;
          catMatch = catByComposite.get(matchedCompId) || null;
        }
      }

      // Try 5: By name match
      if (!achMatch && !catMatch) {
        const searchName = (h.activityName || h.name || h.title || "").trim().toLowerCase();
        if (searchName) {
          achMatch = achByName.get(searchName) || null;
          catMatch = catByName.get(searchName) || null;
          const found = achMatch || catMatch;
          if (found) matchedCompId = `${found.sourceId}_${found.activityId}`;
        }
      }

      if (matchedCompId) {
        if (!achMatch) achMatch = achByComposite.get(matchedCompId) || null;
        if (!catMatch) catMatch = catByComposite.get(matchedCompId) || null;
        matchedAchievementIds.add(matchedCompId);
      }

      const match = achMatch || catMatch;
      const obtainedCard =
        (matchedCompId && cardByObtainedFrom.get(`activity_${matchedCompId}`)) ||
        (h.obtainedFrom && cardByObtainedFrom.get(h.obtainedFrom)) ||
        null;

      const resolvedActivityName =
        h.activityName ||
        achMatch?.activityName ||
        catMatch?.name ||
        h.name ||
        h.title ||
        "Activity";
      const resolvedSource = h.source || achMatch?.sourceId || catMatch?.sourceId || h.sourceId || "Code";
      const resolvedSourceId = h.sourceId || achMatch?.sourceId || catMatch?.sourceId || "";
      const resolvedActivityId = h.activityId || achMatch?.activityId || catMatch?.activityId || "";
      const resolvedPoints = Number(
        h.pointsAwarded !== undefined
          ? h.pointsAwarded
          : achMatch?.effectivePointsAwarded !== undefined
          ? achMatch.effectivePointsAwarded
          : catMatch?.pointsAwarded !== undefined
          ? catMatch.pointsAwarded
          : 0
      );
      const resolvedCardId =
        h.cardId ||
        achMatch?.cardId ||
        achMatch?.linkedCardId ||
        achMatch?.rewardCardId ||
        getActivityCardId(catMatch) ||
        obtainedCard?.cardId ||
        null;
      const resolvedCardTitle =
        h.cardTitle ||
        achMatch?.cardName ||
        (resolvedCardId && cardByCardId.get(resolvedCardId)?.title) ||
        obtainedCard?.title ||
        null;

      const dateVal =
        h.date ||
        (h.redeemedAt ? new Date(h.redeemedAt).toISOString() : null) ||
        (match?.redeemedAt?.toDate ? match.redeemedAt.toDate().toISOString() : null) ||
        new Date().toISOString();

      const updated = {
        ...h,
        id: h.id || `${Date.now()}-${Math.random().toString(16).slice(2)}`,
        isCodeRedemption: true,
        type: resolvedCardId ? "achievement_card" : "achievement",
        activityName: resolvedActivityName,
        title: resolvedActivityName,
        name: resolvedActivityName,
        source: resolvedSource,
        sourceId: resolvedSourceId,
        activityId: resolvedActivityId,
        pointsAwarded: resolvedPoints,
        cardId: resolvedCardId,
        cardTitle: resolvedCardTitle,
        date: dateVal,
      };

      if (
        h.source !== updated.source ||
        h.activityName !== updated.activityName ||
        h.pointsAwarded !== updated.pointsAwarded ||
        !h.isCodeRedemption ||
        (h.cardId || null) !== (updated.cardId || null)
      ) {
        hasChanges = true;
      }

      return updated;
    });

    // 5. Retrocompatibility: if student has achievements in subcollection not in rewardsHistory
    achievements.forEach((ach) => {
      const compId = `${ach.sourceId}_${ach.activityId}`;
      if (!matchedAchievementIds.has(compId)) {
        const catItem = catByComposite.get(compId) || null;
        const obtainedCard = cardByObtainedFrom.get(`activity_${compId}`) || null;
        const resolvedAchCardId =
          ach.cardId ||
          ach.linkedCardId ||
          ach.rewardCardId ||
          getActivityCardId(catItem) ||
          obtainedCard?.cardId ||
          null;
        const achDate = ach.redeemedAt?.toDate
          ? ach.redeemedAt.toDate().toISOString()
          : ach.redeemedAt
          ? new Date(ach.redeemedAt).toISOString()
          : new Date().toISOString();

        enrichedHistory.push({
          id: `ach_${compId}`,
          isCodeRedemption: true,
          type: resolvedAchCardId ? "achievement_card" : "achievement",
          activityName: ach.activityName || ach.name || catItem?.name || ach.activityId || "Activity",
          title: ach.activityName || ach.name || catItem?.name || ach.activityId || "Activity",
          name: ach.activityName || ach.name || catItem?.name || ach.activityId || "Activity",
          source: ach.sourceId || "Code",
          sourceId: ach.sourceId || "",
          activityId: ach.activityId || "",
          pointsAwarded: Number(ach.effectivePointsAwarded ?? ach.pointsAwarded ?? 0),
          cardId: resolvedAchCardId,
          cardTitle:
            ach.cardName ||
            (resolvedAchCardId && cardByCardId.get(resolvedAchCardId)?.title) ||
            obtainedCard?.title ||
            null,
          date: achDate,
          redeemedAt: ach.redeemedAt?.toMillis ? ach.redeemedAt.toMillis() : Date.now(),
        });
        matchedAchievementIds.add(compId);
        hasChanges = true;
      }
    });

    // 6. Retrocompatibility: check student's cards for activity cards not in rewardsHistory
    studentCards.forEach((card) => {
      if (card.obtainedFrom && card.obtainedFrom.startsWith("activity_")) {
        const parts = card.obtainedFrom.replace("activity_", "").split("_");
        const sId = parts[0];
        const aId = parts.slice(1).join("_");
        const compId = `${sId}_${aId}`;
        if (!matchedAchievementIds.has(compId)) {
          const catItem = catByComposite.get(compId) || catByCardId.get(card.cardId);
          enrichedHistory.push({
            id: `card_${card.id || card.cardId}`,
            isCodeRedemption: true,
            type: "achievement_card",
            activityName: catItem?.name || card.title || "Activity",
            title: catItem?.name || card.title || "Activity",
            name: catItem?.name || card.title || "Activity",
            source: sId || "Code",
            sourceId: sId || "",
            activityId: aId || "",
            pointsAwarded: Number(card.pointsGranted ?? catItem?.pointsAwarded ?? 0),
            cardId: card.cardId,
            cardTitle: card.title,
            date: card.grantedAt || new Date().toISOString(),
          });
          matchedAchievementIds.add(compId);
          hasChanges = true;
        }
      }
    });

    // 7. If anything was enriched or added, persist back to Firestore so it's permanent
    if (hasChanges) {
      try {
        const studentRef = doc(db, `classes/${classId}/students/${student.id}`);
        await updateDoc(studentRef, { rewardsHistory: enrichedHistory });
      } catch (saveErr) {
        console.warn("Could not backfill enriched rewardsHistory to Firestore:", saveErr);
      }
    }

    return enrichedHistory;
  } catch (err) {
    console.error("reconcileAndEnrichStudentHistory error:", err);
    return Array.isArray(student?.rewardsHistory) ? student.rewardsHistory : [];
  }
}

