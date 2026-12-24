import {
  addDoc,
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  runTransaction,
  updateDoc,
  writeBatch,
} from "firebase/firestore";
import {
  getDownloadURL,
  ref as storageRef,
  uploadBytes,
} from "firebase/storage";

import { uid, round2 } from "../utils/helpers";
import { todayISODate, addDaysISO } from "../utils/dateUtils";
import {
  parseFloatScheduleInput,
  normalizeFloatWindows,
  computeEffectiveMultiplier,
} from "../utils/floatWindowUtils";
import { grantStreakMaxRewardCards } from "./rewardService";
import {
  incrementLinkedStreakIfNeeded,
  incrementStreaksNoFloatWindows,
} from "./streakService";
import { isCardUnlockedForStudent } from "./cardEvolutionService";
import { normalizeComboConfig, applyComboCardGrants, isComboEligibleCategory } from "./cardComboService";
import { normalizeRewardScope } from "../utils/rewardScopeUtils";

export function normalizeRewardMessageConfig({
  category = "points",
  allowRedeemMessage = false,
  redeemMessagePrompt = "",
} = {}) {
  if ((category || "points") !== "rewards" || !allowRedeemMessage) {
    return {
      allowRedeemMessage: false,
      redeemMessagePrompt: "",
    };
  }
  return {
    allowRedeemMessage: true,
    redeemMessagePrompt: String(redeemMessagePrompt || "").trim().slice(0, 200),
  };
}

export async function updateCard({
  db,
  storage,
  classId,
  cardId,
  updates,
  alertFn = typeof window !== "undefined" ? window.alert.bind(window) : null,
}) {
  if (!classId) return;

  try {
    const cardRef = doc(db, `classes/${classId}/cards/${cardId}`);
    const snap = await getDoc(cardRef);
    if (!snap.exists()) return alertFn ? alertFn("Card not found") : undefined;

    const prev = snap.data();
    const {
      title,
      description,
      points,
      category,
      linkedStreakIds,
      lockedFile,
      unlockedFile,
    } = updates || {};

    const nextCategory = category || prev.category || "points";
    const isExtra = nextCategory === "extra";

    let lockedImageURL = isExtra ? "" : prev.lockedImageURL || "";
    let unlockedImageURL = prev.imageURL || "";
    let lockedImageURL_B = isExtra ? "" : prev.lockedImageURL_B || "";
    let unlockedImageURL_B = prev.imageURL_B || "";

    const baseKey = uid(`cardedit_${cardId}`);

    if (!isExtra && lockedFile) {
      const keyLocked = `${baseKey}_locked_${lockedFile.name.replace(/\s+/g, "_")}`;
      const refLocked = storageRef(storage, `classes/${classId}/cards/${keyLocked}`);
      const up = await uploadBytes(refLocked, lockedFile);
      lockedImageURL = await getDownloadURL(up.ref);
    }

    if (unlockedFile) {
      const keyUnlocked = `${baseKey}_unlocked_${unlockedFile.name.replace(/\s+/g, "_")}`;
      const refUnlocked = storageRef(storage, `classes/${classId}/cards/${keyUnlocked}`);
      const up = await uploadBytes(refUnlocked, unlockedFile);
      unlockedImageURL = await getDownloadURL(up.ref);
    }

    if (!isExtra && updates.lockedFile_B) {
      const keyLockedB = `${baseKey}_lockedB_${updates.lockedFile_B.name.replace(/\s+/g, "_")}`;
      const refLockedB = storageRef(storage, `classes/${classId}/cards/${keyLockedB}`);
      const upB = await uploadBytes(refLockedB, updates.lockedFile_B);
      lockedImageURL_B = await getDownloadURL(upB.ref);
    }

    if (updates.unlockedFile_B) {
      const keyUnlockedB = `${baseKey}_unlockedB_${updates.unlockedFile_B.name.replace(/\s+/g, "_")}`;
      const refUnlockedB = storageRef(storage, `classes/${classId}/cards/${keyUnlockedB}`);
      const upB = await uploadBytes(refUnlockedB, updates.unlockedFile_B);
      unlockedImageURL_B = await getDownloadURL(upB.ref);
    }

    if (isExtra) {
      if (!unlockedImageURL && prev.lockedImageURL) unlockedImageURL = prev.lockedImageURL;
      if (!unlockedImageURL_B && prev.lockedImageURL_B) unlockedImageURL_B = prev.lockedImageURL_B;
    } else {
      if (!unlockedImageURL && lockedImageURL) unlockedImageURL = lockedImageURL;
      if (!lockedImageURL && unlockedImageURL) lockedImageURL = unlockedImageURL;
    }

    const cleanIds =
      nextCategory === "points"
        ? Array.from(
            new Set(
              (Array.isArray(linkedStreakIds) ? linkedStreakIds : [])
                .filter(Boolean)
                .map(String)
            )
          )
        : [];

    const nextMultiplierBonus =
      nextCategory === "experience"
        ? Number.isFinite(Number(updates?.multiplierBonus))
          ? Number(updates.multiplierBonus)
          : Number(prev.multiplierBonus || 0)
        : 0;

    const updatePayload = {
      title: (title || "").trim(),
      description: description || "",
      points: isExtra ? 0 : Number(points) || 0,
      category: nextCategory,
      linkedStreakIds: cleanIds,
      multiplierBonus: nextMultiplierBonus,
      imageURL: unlockedImageURL,
      imageURL_B: unlockedImageURL_B,
      lockedImageURL: isExtra ? deleteField() : lockedImageURL,
      lockedImageURL_B: isExtra ? deleteField() : lockedImageURL_B,
      updatedAt: Date.now(),
    };

    if (updates.evolution !== undefined) {
      updatePayload.evolution = updates.evolution;
    }

    if (updates.combo !== undefined) {
      updatePayload.combo = normalizeComboConfig(updates.combo, {
        category: nextCategory,
        excludeCardId: cardId,
      });
    } else if (!isComboEligibleCategory(nextCategory)) {
      updatePayload.combo = null;
    }

    if (
      updates?.allowRedeemMessage !== undefined ||
      updates?.redeemMessagePrompt !== undefined ||
      nextCategory !== "rewards" ||
      prev.allowRedeemMessage
    ) {
      const msgCfg = normalizeRewardMessageConfig({
        category: nextCategory,
        allowRedeemMessage:
          updates?.allowRedeemMessage !== undefined
            ? updates.allowRedeemMessage
            : prev.allowRedeemMessage,
        redeemMessagePrompt:
          updates?.redeemMessagePrompt !== undefined
            ? updates.redeemMessagePrompt
            : prev.redeemMessagePrompt,
      });
      updatePayload.allowRedeemMessage = msgCfg.allowRedeemMessage;
      updatePayload.redeemMessagePrompt = msgCfg.redeemMessagePrompt;
    }

    if (nextCategory === "rewards") {
      if (updates?.rewardScope !== undefined || prev.rewardScope !== undefined) {
        updatePayload.rewardScope = normalizeRewardScope(
          updates?.rewardScope !== undefined ? updates.rewardScope : prev.rewardScope
        );
      }
    } else if (prev.rewardScope !== undefined) {
      updatePayload.rewardScope = deleteField();
    }

    await updateDoc(cardRef, updatePayload);
  } catch (err) {
    console.error("updateCard error", err);
    if (alertFn) alertFn("Failed to update card. See console.");
  }
}

export async function createCard({
  db,
  storage,
  classId,
  title,
  description,
  points = 0,
  category = "points",
  linkedStreakIds = [],
  lockedFile,
  unlockedFile,
  lockedFile_B,
  unlockedFile_B,
  lockedFileInputRef,
  unlockedFileInputRef,
  lockedFileBInputRef,
  unlockedFileBInputRef,
  evolution = null,
  combo = null,
  multiplierBonus = 0,
  allowRedeemMessage = false,
  redeemMessagePrompt = "",
  rewardScope = "individual",
  alertFn = typeof window !== "undefined" ? window.alert.bind(window) : null,
}) {
  if (!classId) return;
  if (!title?.trim()) {
    if (alertFn) alertFn("Card title required");
    return;
  }

  try {
    const nextCategory = category || "points";
    const isExtra = nextCategory === "extra";
    const baseKey = uid("card");
    let lockedImageURL = "";
    let unlockedImageURL = "";
    let lockedImageURL_B = "";
    let unlockedImageURL_B = "";

    if (!isExtra && lockedFile) {
      const keyLocked = `${baseKey}_locked_${lockedFile.name.replace(/\s+/g, "_")}`;
      const refLocked = storageRef(storage, `classes/${classId}/cards/${keyLocked}`);
      const snapLocked = await uploadBytes(refLocked, lockedFile);
      lockedImageURL = await getDownloadURL(snapLocked.ref);
    }

    if (unlockedFile) {
      const keyUnlocked = `${baseKey}_unlocked_${unlockedFile.name.replace(/\s+/g, "_")}`;
      const refUnlocked = storageRef(storage, `classes/${classId}/cards/${keyUnlocked}`);
      const snapUnlocked = await uploadBytes(refUnlocked, unlockedFile);
      unlockedImageURL = await getDownloadURL(snapUnlocked.ref);
    }

    if (!isExtra && lockedFile_B) {
      const keyLockedB = `${baseKey}_lockedB_${lockedFile_B.name.replace(/\s+/g, "_")}`;
      const refLockedB = storageRef(storage, `classes/${classId}/cards/${keyLockedB}`);
      const snapLockedB = await uploadBytes(refLockedB, lockedFile_B);
      lockedImageURL_B = await getDownloadURL(snapLockedB.ref);
    }

    if (unlockedFile_B) {
      const keyUnlockedB = `${baseKey}_unlockedB_${unlockedFile_B.name.replace(/\s+/g, "_")}`;
      const refUnlockedB = storageRef(storage, `classes/${classId}/cards/${keyUnlockedB}`);
      const snapUnlockedB = await uploadBytes(refUnlockedB, unlockedFile_B);
      unlockedImageURL_B = await getDownloadURL(snapUnlockedB.ref);
    }

    if (!isExtra) {
      if (!unlockedImageURL && lockedImageURL) unlockedImageURL = lockedImageURL;
      if (!lockedImageURL && unlockedImageURL) lockedImageURL = unlockedImageURL;
    }

    const cleanLinked = Array.isArray(linkedStreakIds) ? linkedStreakIds.filter(Boolean) : [];
    const safeMultiplierBonus =
      nextCategory === "experience" && Number.isFinite(Number(multiplierBonus))
        ? Number(multiplierBonus)
        : 0;

    const msgCfg = normalizeRewardMessageConfig({
      category: nextCategory,
      allowRedeemMessage,
      redeemMessagePrompt,
    });

    const payload = {
      title: title.trim(),
      description: description || "",
      points: isExtra ? 0 : Number(points) || 0,
      category: nextCategory,
      linkedStreakIds: nextCategory === "points" ? cleanLinked : [],
      multiplierBonus: safeMultiplierBonus,
      imageURL: unlockedImageURL,
      imageURL_B: unlockedImageURL_B,
      ...(isExtra
        ? {}
        : {
            lockedImageURL,
            lockedImageURL_B,
          }),
      evolution: evolution || null,
      combo: normalizeComboConfig(combo, { category: nextCategory }),
      ...(nextCategory === "rewards"
        ? {
            allowRedeemMessage: msgCfg.allowRedeemMessage,
            redeemMessagePrompt: msgCfg.redeemMessagePrompt,
            rewardScope: normalizeRewardScope(rewardScope),
          }
        : {}),
      createdAt: Date.now(),
    };

    await addDoc(collection(db, `classes/${classId}/cards`), payload);

    if (lockedFileInputRef?.current) lockedFileInputRef.current.value = "";
    if (unlockedFileInputRef?.current) unlockedFileInputRef.current.value = "";
    if (lockedFileBInputRef?.current) lockedFileBInputRef.current.value = "";
    if (unlockedFileBInputRef?.current) unlockedFileBInputRef.current.value = "";
  } catch (err) {
    console.error("createCard err:", err);
    if (alertFn) alertFn("Failed to add card. Check Storage permissions or console.");
  }
}

export async function deleteCard({
  db,
  classId,
  cardId,
  alertFn = typeof window !== "undefined" ? window.alert.bind(window) : null,
  confirmFn = typeof window !== "undefined" ? window.confirm.bind(window) : null,
}) {
  if (confirmFn && !(await confirmFn("Delete this library card?"))) return;
  try {
    await deleteDoc(doc(db, `classes/${classId}/cards/${cardId}`));
  } catch (err) {
    console.error(err);
    if (alertFn) alertFn("Failed to delete card.");
  }
}

export async function giveCardToStudent({
  db,
  classId,
  studentId,
  cardId,
  activeClass,
  allCards = null,
  alertFn = typeof window !== "undefined" ? window.alert.bind(window) : null,
  getCardDataFast,
  scheduleFn,
}) {
  try {
    const cardSnap = await getDoc(doc(db, `classes/${classId}/cards/${cardId}`));
    if (!cardSnap.exists()) return alertFn ? alertFn("Card not found") : undefined;
    const cardData = cardSnap.data();

    const category = cardData.category || "points";
    if (category === "rewards") return;

    const studentRef = doc(db, `classes/${classId}/students/${studentId}`);
    const studentSnap = await getDoc(studentRef);
    if (!studentSnap.exists()) return alertFn ? alertFn("Student not found") : undefined;
    const sdata = studentSnap.data();

    if (!isCardUnlockedForStudent(sdata, { id: cardId, ...cardData })) {
      return alertFn
        ? alertFn("This evolution card is locked for this student. They must evolve it first.")
        : undefined;
    }

    let cardLibrary = Array.isArray(allCards) ? allCards : null;
    if (!cardLibrary) {
      const cardsSnap = await getDocs(collection(db, `classes/${classId}/cards`));
      cardLibrary = cardsSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
    }

    const today = todayISODate();
    const multiplier = computeEffectiveMultiplier(sdata, today, cardLibrary || []);

    let basePoints = 0;
    if (category === "points") basePoints = Number(cardData.points || 0);

    // Compute only the NEW card entries / points delta here. The final merge
    // happens inside a transaction against the freshest server state, so a
    // concurrent grant to the same student (e.g. two approved requests in a
    // row) can never silently overwrite/lose the other one's card.
    const effectivePoints = round2(basePoints * multiplier);
    const newEntries = [
      {
        id: uid("owned"),
        cardId,
        title: cardData.title,
        imageURL: cardData.imageURL || "",
        grantedAt: new Date().toISOString(),
        pointsGranted: effectivePoints,
      },
    ];

    let pointsDelta = effectivePoints;
    const linkedIds =
      category === "points"
        ? (Array.isArray(cardData.linkedStreakIds) ? cardData.linkedStreakIds : [])
        : [];

    const res = await incrementLinkedStreakIfNeeded(sdata, linkedIds, {
      allowPrompts: true,
      studentName: sdata.name || "",
      scheduleFn,
    }, activeClass);

    const nextStreaks = res?.nextStreaks || null;
    const crossedMaxIds = Array.isArray(res?.crossedMaxIds) ? res.crossedMaxIds : [];

    if (crossedMaxIds.length) {
      const streakConfigs = activeClass?.streakConfigs || [];
      const givenRewardCardIds = new Set();
      // Use the post-increment streaks so a window that just started today (delay 0) already counts.
      const postMultiplier = nextStreaks
        ? computeEffectiveMultiplier({ ...sdata, streaks: nextStreaks }, today, cardLibrary || [])
        : multiplier;

      for (const streakId of crossedMaxIds) {
        const cfg = streakConfigs.find((c) => c.id === streakId);
        const rewardIds = Array.isArray(cfg?.rewardCardIds) ? cfg.rewardCardIds : [];
        pointsDelta = await grantStreakMaxRewardCards({
          rewardCardIds: rewardIds,
          cardsArr: newEntries,
          currentPoints: pointsDelta,
          multiplier: postMultiplier,
          streakId,
          classId,
          getCardDataFast,
          givenRewardCardIds,
        });
      }
    }

    await runTransaction(db, async (tx) => {
      const freshSnap = await tx.get(studentRef);
      if (!freshSnap.exists()) return;
      const freshData = freshSnap.data();
      const freshCards = Array.isArray(freshData.cards) ? freshData.cards : [];
      const combinedCards = [...freshCards, ...newEntries];
      const basePtsAfterGrant = round2((freshData.currentPoints || 0) + pointsDelta);

      const postGrantMult = computeEffectiveMultiplier(
        {
          ...freshData,
          streaks: nextStreaks || freshData.streaks,
          cards: combinedCards,
        },
        today,
        cardLibrary || []
      );
      const comboRes = applyComboCardGrants({
        cardsArr: combinedCards,
        currentPoints: basePtsAfterGrant,
        multiplier: postGrantMult,
        allCards: cardLibrary || [],
        student: freshData,
      });

      const payload = {
        cards: combinedCards,
        currentPoints: comboRes.currentPoints,
      };
      if (comboRes?.hasNewClaims) payload.comboClaims = comboRes.comboClaims;
      if (nextStreaks) payload.streaks = nextStreaks;

      tx.update(studentRef, payload);
    });
  } catch (err) {
    console.error(err);
    if (alertFn) alertFn("Failed to give card.");
    throw err;
  }
}

export async function giveCardToStudentsBulk({
  db,
  classId,
  cardId,
  studentIds,
  activeClass,
  allCards = null,
  alertFn = typeof window !== "undefined" ? window.alert.bind(window) : null,
  getCardDataFast,
  scheduleFn,
}) {
  if (!classId) return;
  if (!Array.isArray(studentIds) || studentIds.length === 0) return;

  const floatHitsByStreak = new Map();

  try {
    const cardSnap = await getDoc(doc(db, `classes/${classId}/cards/${cardId}`));
    if (!cardSnap.exists()) return alertFn ? alertFn("Card not found") : undefined;
    const cardData = cardSnap.data();

    const category = cardData.category || "points";
    if (category === "rewards") return alertFn ? alertFn("Rewards cards can't be given directly.") : undefined;

    let cardLibrary = Array.isArray(allCards) ? allCards : null;
    if (!cardLibrary) {
      const cardsSnap = await getDocs(collection(db, `classes/${classId}/cards`));
      cardLibrary = cardsSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
    }

    const basePoints = category === "points" ? Number(cardData.points || 0) : 0;
    const linkedIds =
      category === "points"
        ? (Array.isArray(cardData.linkedStreakIds) ? cardData.linkedStreakIds : [])
        : [];

    const streakConfigs = activeClass?.streakConfigs || [];
    const today = todayISODate();
    const pending = [];
    const maxHitsByStreak = new Map();

    let skippedLocked = 0;

    for (let i = 0; i < studentIds.length; i++) {
      const studentId = studentIds[i];
      const studentRef = doc(db, `classes/${classId}/students/${studentId}`);
      const studentSnap = await getDoc(studentRef);
      if (!studentSnap.exists()) continue;
      const sdata = studentSnap.data();

      if (!isCardUnlockedForStudent(sdata, { id: cardId, ...cardData })) {
        skippedLocked += 1;
        continue;
      }

      const baseMultiplier = typeof sdata.multiplier === "number" ? sdata.multiplier : 1;
      const effectivePoints = round2(basePoints * computeEffectiveMultiplier(sdata, today, cardLibrary));

      const cardsArr = Array.isArray(sdata.cards) ? [...sdata.cards] : [];
      cardsArr.push({
        id: uid("owned"),
        cardId,
        title: cardData.title,
        imageURL: cardData.imageURL || "",
        grantedAt: new Date().toISOString(),
        pointsGranted: effectivePoints,
      });

      const currentPoints = round2((sdata.currentPoints || 0) + effectivePoints);

      let nextStreaks = null;
      let crossedFloatIds = [];
      let crossedMaxIds = [];

      if (linkedIds.length > 0) {
        const res = incrementStreaksNoFloatWindows(sdata, linkedIds, streakConfigs);
        nextStreaks = res.nextStreaks;
        crossedFloatIds = res.crossedFloatIds;
        crossedMaxIds = Array.isArray(res.crossedMaxIds) ? res.crossedMaxIds : [];
      }

      const idx = pending.length;
      pending.push({
        studentRef,
        studentName: sdata.name || studentId,
        baseMultiplier,
        streaks: sdata.streaks || {},
        unlockedEvolutionIds: Array.isArray(sdata.unlockedEvolutionIds) ? sdata.unlockedEvolutionIds : [],
        comboClaims: sdata.comboClaims && typeof sdata.comboClaims === "object" ? sdata.comboClaims : {},
        cardsArr,
        currentPoints,
        nextStreaks,
      });

      for (const streakId of crossedFloatIds) {
        if (!floatHitsByStreak.has(streakId)) floatHitsByStreak.set(streakId, []);
        floatHitsByStreak.get(streakId).push({ idx, name: sdata.name || studentId });
      }

      for (const streakId of crossedMaxIds) {
        if (!maxHitsByStreak.has(streakId)) maxHitsByStreak.set(streakId, []);
        maxHitsByStreak.get(streakId).push({ idx, name: sdata.name || studentId });
      }
    }

    const defaultDelay = 7;
    const defaultDur = 7;

    for (const [streakId, hits] of maxHitsByStreak.entries()) {
      const cfg = streakConfigs.find((c) => c.id === streakId) || null;
      const emoji = cfg?.emoji || "⭐";
      const names = hits.map((h) => h.name);
      const preview = names.slice(0, 12).join(", ");
      const more = names.length > 12 ? ` (+${names.length - 12} more)` : "";

      const schedule = scheduleFn
        ? await scheduleFn({
            delayDays: defaultDelay,
            durationDays: defaultDur,
            message: `🎉 ${emoji} streak reached its maximum today for ${names.length} students: ${preview}${more}. This schedule applies to all of them.`,
          })
        : parseFloatScheduleInput(null, { delayDays: defaultDelay, durationDays: defaultDur });
      if (!schedule) continue;

      const { delayDays, durationDays } = schedule;
      const multiplierBonus = Number(schedule.multiplierBonus || 0);

      const start = addDaysISO(today, delayDays);
      const end = addDaysISO(start, durationDays - 1);

      for (const h of hits) {
        const item = pending[h.idx];
        if (!item?.nextStreaks) continue;

        const prevEntry = item.nextStreaks[streakId] || {
          value: 0,
          lastUpdated: today,
          maxAchievedOn: today,
          floatWindows: [],
        };
        let floatWindows = Array.isArray(prevEntry.floatWindows) ? prevEntry.floatWindows : [];
        floatWindows = normalizeFloatWindows([...floatWindows, { start, end, multiplierBonus }], today);

        item.nextStreaks = {
          ...item.nextStreaks,
          [streakId]: { ...prevEntry, floatWindows },
        };
      }
    }

    const rewardCache = new Map();

    for (const [streakId, hits] of maxHitsByStreak.entries()) {
      const cfg = streakConfigs.find((c) => c.id === streakId) || null;
      const rewardIds = Array.isArray(cfg?.rewardCardIds) ? cfg.rewardCardIds : [];
      if (rewardIds.length === 0) continue;

      for (const rewardCardId of rewardIds) {
        if (!rewardCardId) continue;
        if (!rewardCache.has(rewardCardId)) {
          const cd = await getCardDataFast(classId, rewardCardId);
          rewardCache.set(rewardCardId, cd || null);
        }
      }

      for (const h of hits) {
        const item = pending[h.idx];
        if (!item) continue;

        item._rewardDone = item._rewardDone || new Set();

        // Use post-increment streaks so a window starting today (delay 0) already counts.
        const mult = computeEffectiveMultiplier(
          { multiplier: item.baseMultiplier, streaks: item.nextStreaks || {}, cards: item.cardsArr },
          today,
          cardLibrary
        );
        item.currentPoints = await grantStreakMaxRewardCards({
          rewardCardIds: rewardIds,
          cardsArr: item.cardsArr,
          currentPoints: item.currentPoints,
          multiplier: mult,
          streakId,
          classId,
          getCardDataFast: async (cId, cardId) => rewardCache.get(cardId) || null,
          givenRewardCardIds: item._rewardDone,
        });
      }
    }

    let batch = writeBatch(db);
    let writes = 0;
    let given = 0;

    for (const item of pending) {
      const postComboMult = computeEffectiveMultiplier(
        {
          multiplier: item.baseMultiplier,
          streaks: item.nextStreaks || item.streaks || {},
          cards: item.cardsArr,
        },
        today,
        cardLibrary
      );
      const comboRes = applyComboCardGrants({
        cardsArr: item.cardsArr,
        currentPoints: item.currentPoints,
        multiplier: postComboMult,
        allCards: cardLibrary,
        student: {
          unlockedEvolutionIds: item.unlockedEvolutionIds,
          comboClaims: item.comboClaims,
        },
      });
      item.currentPoints = comboRes.currentPoints;

      const payload = { cards: item.cardsArr, currentPoints: item.currentPoints };
      if (comboRes?.hasNewClaims) payload.comboClaims = comboRes.comboClaims;
      if (item.nextStreaks) payload.streaks = item.nextStreaks;

      batch.update(item.studentRef, payload);
      writes += 1;
      given += 1;

      if (writes >= 450) {
        await batch.commit();
        batch = writeBatch(db);
        writes = 0;
      }
    }

    if (writes > 0) await batch.commit();
    if (alertFn) {
      if (given === 0 && skippedLocked > 0) {
        alertFn("None of the selected students have unlocked this evolution yet.");
      } else {
        const extra = skippedLocked > 0 ? ` (${skippedLocked} skipped — evolution locked)` : "";
        alertFn(`Card given to ${given} student${given === 1 ? "" : "s"}${extra}.`);
      }
    }
  } catch (err) {
    console.error("giveCardToStudentsBulk error", err);
    if (alertFn) alertFn("Failed to give card to students. See console.");
  }
}
