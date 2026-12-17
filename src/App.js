import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { doc, updateDoc, getDoc } from "firebase/firestore";
import { db, storage, auth } from "./firebase";
import LibrarySection from "./components/cards/LibrarySection";
import CardEditModal from "./components/cards/CardEditModal";
import CardPreviewModal from "./components/cards/CardPreviewModal";
import EvolutionModal from "./components/cards/EvolutionModal";
import BulkGiveModal from "./components/cards/BulkGiveModal";
import FeedbackDialog from "./components/common/FeedbackDialog";
import StreakFormModal from "./components/classes/StreakFormModal";
import ClassFlagModal from "./components/classes/ClassFlagModal";
import RewardCardPickerModal from "./components/classes/RewardCardPickerModal";
import FloatScheduleModal from "./components/classes/FloatScheduleModal";
import FloatWindowEditModal from "./components/classes/FloatWindowEditModal";
import ProfileModal from "./components/profile/ProfileModal";
import StudentHistoryModal from "./components/profile/StudentHistoryModal";
import PinGateModal from "./components/profile/PinGateModal";
import ManageStudentModal from "./components/students/ManageStudentModal";
import BulkStreakModal from "./components/classes/BulkStreakModal";
import EyeToggleButton from "./components/common/EyeToggleButton";
import RequestsPanel from "./components/requests/RequestsPanel";
import StudentReportModal from "./components/admin/StudentReportModal";
import LoginScreen from "./components/auth/LoginScreen";
import ClassesPanel from "./components/classes/ClassesPanel";
import StudentsPanel from "./components/students/StudentsPanel";
import { addStudent, editStudent, deleteStudent } from "./services/studentService";
import { verifyPin, changePin, resetPin } from "./services/studentAuthService";
import {
  createRequest as createRequestService,
  cancelRequest as cancelRequestService,
  rejectRequest as rejectRequestService,
  resolveRequestApproved,
  prepareBatchFloatSchedules,
  getRequestableCards,
} from "./services/requestService";
import {
  addStreakTypeForClass,
  editStreakTypeForClass,
  syncAutoResetStreaksForClass,
  changeStudentStreakValue,
  deleteStreakTypeForClass,
  resetStudentStreak,
  setStreakRewardCardsForClass,
  bulkChangeStreakValue,
  bulkResetStreak,
  editStudentFloatWindow,
  pickEditableFloatWindow,
} from "./services/streakService";
import {
  buildUnifiedRewards,
  deleteReward as deleteRewardService,
} from "./services/rewardService";
import {
  quickAddPoints as quickAddPointsService,
  removeOwnedCardsBulk as removeOwnedCardsBulkService,
  redeemIndividual as redeemIndividualService,
  redeemGroup as redeemGroupService,
} from "./services/studentRewardService";
import {
  createCard as createCardService,
  updateCard as updateCardService,
  deleteCard as deleteCardService,
  giveCardToStudent as giveCardToStudentService,
  giveCardToStudentsBulk as giveCardToStudentsBulkService,
} from "./services/cardService";
import {
  executeEvolution,
  isEvolutionCard,
  checkEvolutionEligibility,
  isCardUnlockedForStudent,
} from "./services/cardEvolutionService";
import { getCardDisplayImage } from "./utils/cardImageUtils";
import { safeLower, round2, PASTEL_COLORS } from "./utils/helpers";
import {
  computeAutoResetUpdatesForStudents,
  getMadridISODate,
} from "./utils/streakResetUtils";
import {
  editClassName,
  endClassActivity,
  setDefaultCatalystForClass,
  saveClassNewsMessages,
  saveClassStudyPosts,
} from "./services/classService";
import useBackgroundManager from "./hooks/useBackgroundManager";
import useClassData from "./hooks/useClassData";
import useAuthMode from "./hooks/useAuthMode";
import useActionFeedback from "./hooks/useActionFeedback";
import useStudentRequests from "./hooks/useStudentRequests";
/**
 * Pokemáticos — Firestore + Storage (main application shell)
 *
 * What this version adds back (from your old localStorage version) + fixes:
 * - Guest vs Admin mode (guests cannot Manage; they can only view cards and open a Profile modal)
 * - Student filter
 * - Rewards redeem: choose Individual or Group BEFORE redeeming
 *   - Group redeem lets you assign shares across students that MUST sum exactly to reward cost
 * - Owned cards are grouped (×N). Remove all uses ONE confirm and ONE database update (no spam)
 * - Library shows LOCKED card image; when you give a card to a student they receive UNLOCKED image
 * - Giving a card is silent (no success alert)
 *
 * IMPORTANT SECURITY NOTE (guest profile customisation):
 * Guests can edit profile emojis/background color without login in this UI.
 * That requires Firestore rules to allow updating ONLY those fields,
 * otherwise saving will fail. See rule note at the bottom.
 */

export default function App() {
  // ----- Mode -----
  const {
    mode,
    setMode,
    authUser,
    authChecked,
    showAdminForm,
    setShowAdminForm,
    adminEmail,
    setAdminEmail,
    adminPass,
    setAdminPass,
    adminError,
    setAdminError,
    checkingAdmin,
    enterReader,
    loginAdminEmailPassword,
    logout,
  } = useAuthMode({ auth, db });

  // ----- Data -----
  const [activeClassId, setActiveClassId] = useState(null);

  const {
    classesList,
    students,
    cards,
    rewards,
    loadingClasses,
    loadingStudents,
    loadingCards,
    loadingRewards,
    errorMsg,
  } = useClassData({ db, activeClassId });

  // ----- UI -----
  const [studentFilter, setStudentFilter] = useState("");
  const [cardPreview, setCardPreview] = useState(null);
  const [streakFormRequest, setStreakFormRequest] = useState(null);
  const [rewardPickerRequest, setRewardPickerRequest] = useState(null);
  const [scheduleRequest, setScheduleRequest] = useState(null);
  const [floatWindowEditRequest, setFloatWindowEditRequest] = useState(null);
  const [classRenameRequest, setClassRenameRequest] = useState(null);
  const [classArchiveRequest, setClassArchiveRequest] = useState(null);
  const [showClassFlagModal, setShowClassFlagModal] = useState(false);
  const [viewFlag, setViewFlag] = useState("A");
  const appliedFlagClassRef = useRef(null);
  const autoResetSyncInFlightRef = useRef(new Set());
  const {
    notice,
    levelUpNotice,
    confirmation,
    pendingAction,
    notify,
    notifyLevelUp,
    askConfirmation,
    resolveConfirmation,
    runAction,
  } = useActionFeedback();

  
  const [bulkGiveCard, setBulkGiveCard] = useState(null); // card object
  const [bulkGiveSelectedIds, setBulkGiveSelectedIds] = useState([]);
  // Admin manage modal selection (admin-only)
  const [selectedStudentId, setSelectedStudentId] = useState(null);

  // Profile modal selection (guest + admin)
  const [profileStudentId, setProfileStudentId] = useState(null);
  // Public student history modal selection (no PIN required)
  const [historyStudentId, setHistoryStudentId] = useState(null);
  // Only the last PIN-verified student in THIS browser tab stays unlocked.
  // Opening/verifying another profile forgets the previous one.
  const [unlockedProfileList, setUnlockedProfileList] = useState(() => {
    try {
      const activeId = sessionStorage.getItem("activeUnlockedProfileId");
      return activeId ? [activeId] : [];
    } catch {
      return [];
    }
  });
  const unlockedProfileIds = useMemo(() => new Set(unlockedProfileList), [unlockedProfileList]);
  const rememberUnlockedProfile = useCallback((id) => {
    const next = id ? [id] : [];
    setUnlockedProfileList(next);
    try {
      if (id) {
        sessionStorage.setItem("activeUnlockedProfileId", id);
      } else {
        sessionStorage.removeItem("activeUnlockedProfileId");
      }
    } catch {}
  }, []);
  const [showRequestsPanel, setShowRequestsPanel] = useState(false);
  const [showReportPanel, setShowReportPanel] = useState(false);
  const [focusMode, setFocusMode] = useState(false);
  const [showBulkStreaks, setShowBulkStreaks] = useState(false);
  const [evolutionModalData, setEvolutionModalData] = useState(null);
  const [evolutionChoiceModal, setEvolutionChoiceModal] = useState(null);

  const { pendingRequests, pendingCount } = useStudentRequests({ db });

  const newClassNameRef = useRef(null);
  const newStudentRef = useRef(null);

  // two file inputs for cards
  const lockedFileInputRef = useRef(null);
  const unlockedFileInputRef = useRef(null);
  const lockedFileBInputRef = useRef(null);
  const unlockedFileBInputRef = useRef(null);

  const activeClass = useMemo(
    () => classesList.find((c) => c.id === activeClassId) || null,
    [classesList, activeClassId]
  );

  const selectedStudent = useMemo(
    () => students.find((s) => s.id === selectedStudentId) || null,
    [students, selectedStudentId]
  );

  const profileStudent = useMemo(
    () => students.find((s) => s.id === profileStudentId) || null,
    [students, profileStudentId]
  );

  const historyStudent = useMemo(
    () => students.find((s) => s.id === historyStudentId) || null,
    [students, historyStudentId]
  );

  const profileNeedsPin =
    !!profileStudent && mode !== "admin" && !unlockedProfileIds.has(profileStudent.id);

  // Entering a class: guests start on the option of the most recently opened remembered profile.
  useEffect(() => {
    if (!activeClassId) {
      appliedFlagClassRef.current = null;
      return;
    }
    if (loadingStudents || appliedFlagClassRef.current === activeClassId) return;
    appliedFlagClassRef.current = activeClassId;
    let next = "A";
    if (mode !== "admin") {
      for (let i = unlockedProfileList.length - 1; i >= 0; i--) {
        const s = students.find((st) => st.id === unlockedProfileList[i]);
        if (s) {
          next = s.flagValue === "B" ? "B" : "A";
          break;
        }
      }
    }
    setViewFlag(next);
  }, [activeClassId, loadingStudents, students, mode, unlockedProfileList]);

  // Opening (or changing the option of) an unlocked profile points the view at its option.
  const openProfileFlag = profileStudent && !profileNeedsPin ? (profileStudent.flagValue === "B" ? "B" : "A") : null;
  useEffect(() => {
    if (openProfileFlag && mode !== "admin") setViewFlag(openProfileFlag);
  }, [openProfileFlag, profileStudentId, mode]);

  // Persist any newly expired auto-reset streaks to Firestore when an admin views a class.
  useEffect(() => {
    if (mode !== "admin" || !activeClassId || loadingStudents) return;
    const streakConfigs = activeClass?.streakConfigs;
    if (!Array.isArray(streakConfigs) || streakConfigs.length === 0) return;
    if (!Array.isArray(students) || students.length === 0) return;

    const todayISO = getMadridISODate();
    const updates = computeAutoResetUpdatesForStudents({
      students,
      streakConfigs,
      todayISO,
    });
    if (updates.length === 0) return;

    const syncKey = `${activeClassId}:${todayISO}:${updates.map((u) => u.studentId).sort().join(",")}`;
    if (autoResetSyncInFlightRef.current.has(syncKey)) return;
    autoResetSyncInFlightRef.current.add(syncKey);

    syncAutoResetStreaksForClass({
      db,
      classId: activeClassId,
      students,
      streakConfigs,
      todayISO,
    }).catch((err) => {
      console.error("syncAutoResetStreaksForClass error", err);
      autoResetSyncInFlightRef.current.delete(syncKey);
    });
  }, [mode, activeClassId, loadingStudents, activeClass, students]);

  const giveableCardsForProfile = useMemo(
    () => getRequestableCards(cards, activeClass?.streakConfigs),
    [cards, activeClass?.streakConfigs]
  );

  const cardsById = useMemo(
    () => new Map((cards || []).map((c) => [c.id, c])),
    [cards]
  );

  const unifiedRewards = useMemo(
    () => buildUnifiedRewards(cards, rewards),
    [cards, rewards]
  );

  const activeStudentForLibrary = useMemo(() => {
    if (profileStudentId && (mode === "admin" || unlockedProfileIds.has(profileStudentId))) {
      return students.find((s) => s.id === profileStudentId) || null;
    }
    if (mode === "admin" && selectedStudentId) {
      return students.find((s) => s.id === selectedStudentId) || null;
    }
    if (unlockedProfileList && unlockedProfileList.length > 0) {
      const lastId = unlockedProfileList[unlockedProfileList.length - 1];
      return students.find((s) => s.id === lastId) || null;
    }
    return null;
  }, [profileStudentId, selectedStudentId, mode, unlockedProfileIds, unlockedProfileList, students]);

  const myPendingRequests = useMemo(
    () => pendingRequests.filter((r) => r.studentId === profileStudentId),
    [pendingRequests, profileStudentId]
  );

  const {
    stickyBackground,
    globalBackgroundUrl,
    bgInputRef,
    uploadBackgroundImage,
    clearBackgroundImage,
  } = useBackgroundManager({
    db,
    storage,
    activeClassId,
    activeClass,
    backgroundFlagValue: activeClass?.flagConfig ? viewFlag : "A",
    notify,
  });

  const [editCard, setEditCard] = useState(null);

  const runMutation = useCallback(
    async ({ action, loadingMessage, successMessage, errorMessage, confirmMessage }) => {
      return runAction({
        action,
        message: loadingMessage || "Working...",
        successMessage,
        errorMessage: errorMessage || "Something went wrong.",
        confirmMessage,
      });
    },
    [runAction]
  );

  function requestStreakForm(initial = {}) {
    return new Promise((resolve) => {
      setStreakFormRequest({
        initial,
        rewardCardIds: Array.isArray(initial.rewardCardIds) ? initial.rewardCardIds : [],
        resolve,
        title: initial.id ? "Edit streak" : "Create streak",
        toggleRewardCard: (cardId) => {
          setStreakFormRequest((current) => {
            if (!current) return current;
            const rewardCardIds = current.rewardCardIds.includes(cardId)
              ? current.rewardCardIds.filter((id) => id !== cardId)
              : [...current.rewardCardIds, cardId];
            return { ...current, rewardCardIds };
          });
        },
      });
    });
  }

  function resolveStreakForm(value) {
    streakFormRequest?.resolve(value);
    setStreakFormRequest(null);
  }

  function requestRewardCardSelection(defaultIds = []) {
    return new Promise((resolve) => {
      setRewardPickerRequest({
        selectedIds: [...defaultIds],
        resolve,
        toggleCard: (cardId) => {
          setRewardPickerRequest((current) => {
            if (!current) return current;
            const selectedIds = current.selectedIds.includes(cardId)
              ? current.selectedIds.filter((id) => id !== cardId)
              : [...current.selectedIds, cardId];
            return { ...current, selectedIds };
          });
        },
      });
    });
  }

  function resolveRewardCardSelection(value) {
    rewardPickerRequest?.resolve(value);
    setRewardPickerRequest(null);
  }

  function requestFloatSchedule(initial) {
    return new Promise((resolve) => {
      setScheduleRequest({ ...initial, resolve });
    });
  }

  function resolveFloatSchedule(value) {
    scheduleRequest?.resolve(value);
    setScheduleRequest(null);
  }

  function openFloatWindowEdit(cfg, student, editableWindow) {
    const window =
      editableWindow ||
      pickEditableFloatWindow((student.streaks?.[cfg.id] || {}).floatWindows, getMadridISODate());
    if (!window) return;

    setFloatWindowEditRequest({
      streakId: cfg.id,
      studentId: student.id,
      initial: { start: window.start, end: window.end, multiplierBonus: window.multiplierBonus || 0 },
      message: `Edit the ${cfg.emoji || ""} floating window for ${student.name}.`,
    });
  }

  async function saveFloatWindowEdit(values) {
    const request = floatWindowEditRequest;
    if (!request) return;
    setFloatWindowEditRequest(null);

    return runMutation({
      loadingMessage: "Saving floating window...",
      successMessage: "Floating window updated.",
      errorMessage: "Could not update the floating window.",
      action: async () => {
        await editStudentFloatWindow({
          db,
          classId: activeClassId,
          studentId: request.studentId,
          streakId: request.streakId,
          start: values.start,
          end: values.end,
          multiplierBonus: values.multiplierBonus,
          alertFn: notify,
        });
      },
    });
  }

  function requestClassRename(currentName = "") {
    return new Promise((resolve) => {
      setClassRenameRequest({ currentName, resolve });
    });
  }

  function resolveClassRename(value) {
    classRenameRequest?.resolve(value);
    setClassRenameRequest(null);
  }

  function requestClassArchiveUrl(className = "") {
    return new Promise((resolve) => {
      setClassArchiveRequest({ className, resolve });
    });
  }

  function resolveClassArchiveUrl(value) {
    classArchiveRequest?.resolve(value);
    setClassArchiveRequest(null);
  }

  // ----- Guards -----
  function ensureClassSelected() {
    if (!activeClassId) {
      notify("Please select or create a class first.");
      return false;
    }
    return true;
  }

  // ----- Class actions (extracted to services/classService.js) -----

  // Navigate through owned cards
  function ownedNav(delta) {
    setCardPreview((prev) => {
      if (!prev?.ownedList || prev.ownedList.length === 0) return prev;

      const max = prev.ownedList.length - 1;
      const currentIndex = Number.isFinite(prev.ownedIndex) ? prev.ownedIndex : 0;
      const nextIndex = Math.min(max, Math.max(0, currentIndex + delta));

      return { ...prev, ownedIndex: nextIndex };
    });
  }

  async function updateCard(cardId, updates) {
    return runMutation({
      loadingMessage: "Updating card...",
      successMessage: "Card updated.",
      errorMessage: "Could not update card.",
      action: () => updateCardService({
        db,
        storage,
        classId: activeClassId,
        cardId,
        updates,
      }),
    });
  }


  // --- CLASS STREAK TYPES (per class) ---

  async function getCardDataFast(classId, cardId) {
    const local = (Array.isArray(cards) ? cards : []).find((c) => c.id === cardId);
    if (local) return local;

    const snap = await getDoc(doc(db, `classes/${classId}/cards/${cardId}`));
    if (!snap.exists()) return null;
    return { id: cardId, ...snap.data() };
  }

  async function quickAddPoints(classId, studentId, amount) {
    return runMutation({
      loadingMessage: "Adding points...",
      successMessage: "Points added.",
      errorMessage: "Could not add points.",
      action: async () => {
        await quickAddPointsService({
          db,
          classId,
          studentId,
          amount,
          allCards: cards,
          alertFn: notify,
        });
      },
    });
  }

  // Profile cosmetics (guest allowed if rules permit)
  async function saveStudentProfileCosmetics(
    classId,
    studentId,
    { nameEmojis, profileColor }
  ) {
    return runMutation({
      loadingMessage: "Saving profile...",
      successMessage: "Profile saved.",
      errorMessage: "Could not save profile. (Check Firestore rules)",
      action: async () => {
        const safeEmojis = (nameEmojis || "").toString().slice(0, 2);
        const safeColor = (profileColor || "").toString();
        await updateDoc(doc(db, `classes/${classId}/students/${studentId}`), {
          nameEmojis: safeEmojis,
          profileColor: safeColor,
        });
      },
    });
  }

  async function saveStudentFlagPreference(flagValue) {
    return runMutation({
      loadingMessage: "Saving preference...",
      successMessage: "Preference updated.",
      errorMessage: "Could not save your preference. (Check Firestore rules)",
      action: async () => {
        await updateDoc(doc(db, `classes/${activeClassId}/students/${profileStudent.id}`), {
          flagValue,
        });
      },
    });
  }

  async function saveClassFlag(flagConfig) {
    if (!activeClassId) return false;
    const result = await runMutation({
      loadingMessage: "Saving class flag...",
      successMessage: "Class flag saved.",
      errorMessage: "Could not save class flag.",
      action: () =>
        updateDoc(doc(db, `classes/${activeClassId}`), { flagConfig }),
    });
    if (result !== false) setShowClassFlagModal(false);
    return result;
  }

  async function deleteClassFlag() {
    if (!activeClassId) return false;
    const result = await runAction({
      action: () => updateDoc(doc(db, `classes/${activeClassId}`), { flagConfig: null }),
      message: "Deleting class flag...",
      successMessage: "Class flag deleted.",
      errorMessage: "Could not delete class flag.",
      confirmMessage: "Delete this class flag? Card artwork and student records will remain unchanged.",
    });
    if (result !== false) setShowClassFlagModal(false);
    return result;
  }

  // ----- Student requests (card / points, pending professor approval) -----
  async function createStudentRequest(classId, student, payload) {
    return runMutation({
      loadingMessage: "Sending request...",
      successMessage: "Request sent.",
      errorMessage: "Could not send request.",
      action: async () => {
        return createRequestService(
          db,
          classId,
          {
            studentId: student.id,
            studentName: student.name,
            className: activeClass?.name || "",
            streakConfigs: activeClass?.streakConfigs || [],
            cards,
            ...payload,
          },
          notify
        );
      },
    });
  }

  async function cancelStudentRequest(request) {
    return runMutation({
      loadingMessage: "Cancelling...",
      successMessage: "Request cancelled.",
      errorMessage: "Could not cancel request.",
      action: async () => cancelRequestService(db, request.classId, request.id, notify),
    });
  }

  async function approveStudentRequest(request) {
    return runMutation({
      loadingMessage: "Approving request...",
      successMessage: "Request approved.",
      errorMessage: "Could not approve request.",
      action: async () => {
        const requestCards = request.classId === activeClassId ? cards : null;
        if (request.amount && (request.type === "points" || request.type === "both" || request.cardId)) {
          await quickAddPointsService({
            db,
            classId: request.classId,
            studentId: request.studentId,
            amount: request.amount,
            allCards: requestCards,
            alertFn: notify,
          });
        }
        if (request.cardId && (request.type === "card" || request.type === "both" || request.cardTitle)) {
          const classSnap = await getDoc(doc(db, `classes/${request.classId}`));
          const requestClass = classSnap.exists() ? { id: request.classId, ...classSnap.data() } : null;
          await giveCardToStudentService({
            db,
            classId: request.classId,
            studentId: request.studentId,
            cardId: request.cardId,
            activeClass: requestClass,
            allCards: requestCards,
            getCardDataFast,
            alertFn: notify,
            scheduleFn: requestFloatSchedule,
          });
        }
        await resolveRequestApproved(db, request.classId, request.id, notify);
      },
    });
  }

  async function approveStudentRequestsBulk(requests) {
    if (!Array.isArray(requests) || requests.length === 0) return;
    if (requests.length === 1) return approveStudentRequest(requests[0]);

    return runMutation({
      loadingMessage: `Approving ${requests.length} requests...`,
      successMessage: `${requests.length} requests approved.`,
      errorMessage: "Could not approve selected requests.",
      action: async () => {
        const { classById, batchScheduleFn } = await prepareBatchFloatSchedules({
          db,
          requests,
          scheduleFn: requestFloatSchedule,
          getCardDataFast,
        });

        for (const request of requests) {
          const requestCards = request.classId === activeClassId ? cards : null;
          if (request.amount && (request.type === "points" || request.type === "both" || request.cardId)) {
            await quickAddPointsService({
              db,
              classId: request.classId,
              studentId: request.studentId,
              amount: request.amount,
              allCards: requestCards,
              alertFn: notify,
            });
          }
          if (request.cardId && (request.type === "card" || request.type === "both" || request.cardTitle)) {
            let requestClass = classById.get(request.classId) || null;
            if (!requestClass) {
              const classSnap = await getDoc(doc(db, `classes/${request.classId}`));
              requestClass = classSnap.exists() ? { id: request.classId, ...classSnap.data() } : null;
              if (requestClass) classById.set(request.classId, requestClass);
            }
            await giveCardToStudentService({
              db,
              classId: request.classId,
              studentId: request.studentId,
              cardId: request.cardId,
              activeClass: requestClass,
              allCards: requestCards,
              getCardDataFast,
              alertFn: notify,
              scheduleFn: batchScheduleFn,
            });
          }
          await resolveRequestApproved(db, request.classId, request.id, notify);
        }
      },
    });
  }

  async function rejectStudentRequest(request) {
    return runMutation({
      loadingMessage: "Rejecting...",
      successMessage: "Request rejected.",
      errorMessage: "Could not reject request.",
      action: async () => rejectRequestService(db, request.classId, request.id, notify),
    });
  }

  // ----- Cards: locked + unlocked -----
  async function createCard({
    title,
    description,
    points = 0,
    category = "points",
    multiplierBonus = 0,
    linkedStreakIds = [],
    lockedFile,
    unlockedFile,
    lockedFile_B,
    unlockedFile_B,
    evolution = null,
    combo = null,
    allowRedeemMessage = false,
    redeemMessagePrompt = "",
  }) {
    if (!ensureClassSelected()) return;

    return runMutation({
      loadingMessage: "Saving card...",
      successMessage: "Card saved.",
      errorMessage: "Could not save card.",
      action: async () => {
        await createCardService({
          db,
          storage,
          classId: activeClassId,
          title,
          description,
          points,
          category,
          multiplierBonus,
          linkedStreakIds,
          lockedFile,
          unlockedFile,
          lockedFile_B,
          unlockedFile_B,
          lockedFileInputRef,
          unlockedFileInputRef,
          lockedFileBInputRef,
          unlockedFileBInputRef,
          evolution,
          combo,
          allowRedeemMessage,
          redeemMessagePrompt,
        });
      },
    });
  }

  async function deleteCard(cardId) {
    return runMutation({
      loadingMessage: "Deleting card...",
      successMessage: "Card deleted.",
      errorMessage: "Could not delete card.",
      confirmMessage: "Delete this card?",
      action: async () => {
        await deleteCardService({
          db,
          classId: activeClassId,
          cardId,
          alertFn: notify,
          confirmFn: askConfirmation,
        });
      },
    });
  }

  // Give card (silent success, no alert). Hard rule: don't give rewards-category cards here.
  async function giveCardToStudent(classId, studentId, cardId) {
    try {
      await giveCardToStudentService({
        db,
        classId,
        studentId,
        cardId,
        activeClass,
        allCards: cards,
        getCardDataFast,
        alertFn: notify,
        scheduleFn: requestFloatSchedule,
      });
    } catch (err) {
      // already reported to the user via alertFn inside the service
    }
  }

  // Bulk give: give ONE library card to MANY students (points are multiplied by each student's multiplier).
  // Uses per-student reads to keep it correct even if points/cards changed elsewhere.
  async function giveCardToStudentsBulk(classId, cardId, studentIds) {
    await giveCardToStudentsBulkService({
      db,
      classId,
      cardId,
      studentIds,
      activeClass,
      allCards: cards,
      getCardDataFast,
      alertFn: notify,
      scheduleFn: requestFloatSchedule,
    });
  }

  function openBulkGive(card) {
    setBulkGiveCard(card);
    setBulkGiveSelectedIds([]);
  }

  function toggleBulkGiveStudent(studentId) {
    setBulkGiveSelectedIds((prev) =>
      prev.includes(studentId) ? prev.filter((id) => id !== studentId) : [...prev, studentId]
    );
  }

  function toggleBulkGiveSelectAll(eligibleIds) {
    const targetIds = Array.isArray(eligibleIds)
      ? eligibleIds
      : students.map((s) => s.id);
    setBulkGiveSelectedIds((prev) => {
      const allSelected =
        targetIds.length > 0 && targetIds.every((id) => prev.includes(id));
      return allSelected ? [] : targetIds;
    });
  }
  
  // Owned cards removal (bulk) - ONE updateDoc
  async function removeOwnedCardsBulk(classId, studentId, ownedIds) {
    await removeOwnedCardsBulkService({
      db,
      classId,
      studentId,
      ownedIds,
      alertFn: notify,
    });
  }

  // ----- Rewards -----
  async function deleteReward(rewardId) {
    return runMutation({
      loadingMessage: "Deleting reward...",
      successMessage: "Reward deleted.",
      errorMessage: "Could not delete reward.",
      confirmMessage: "Delete this reward?",
      action: async () => {
        await deleteRewardService({
          db,
          classId: activeClassId,
          rewardId,
          alertFn: notify,
          confirmFn: askConfirmation,
        });
      },
    });
  }

  async function redeemIndividual(classId, studentId, rewardId, { allowNegative = mode === "admin" } = {}) {
    return runMutation({
      loadingMessage: "Redeeming reward...",
      errorMessage: "Could not redeem reward.",
      action: async () => {
        const ok = await redeemIndividualService({
          db,
          classId,
          studentId,
          rewardId,
          rewards: unifiedRewards,
          students,
          cards,
          allowNegative,
          alertFn: (data) => {
            if (typeof data === "object" && data !== null && data.cards) {
              const studentFlagValue =
                activeClass?.flagConfig &&
                students.find((student) => student.id === studentId)?.flagValue === "B"
                  ? "B"
                  : "A";
              notifyLevelUp({ ...data, flagValue: studentFlagValue });
            } else {
              notify(data);
            }
          },
          confirmFn: askConfirmation,
        });
        if (ok) {
          notify("Reward redeemed.");
        }
        return ok;
      },
    });
  }

  async function redeemGroup(classId, rewardId, participants) {
    return runMutation({
      loadingMessage: "Redeeming group reward...",
      errorMessage: "Could not redeem group reward.",
      action: async () => {
        const ok = await redeemGroupService({
          db,
          classId,
          rewardId,
          participants,
          rewards: unifiedRewards,
          students,
          cards,
          alertFn: notify,
          confirmFn: askConfirmation,
        });
        if (ok) {
          notify("Group reward redeemed.");
        }
        return ok;
      },
    });
  }

  // ----- IMPROVED LOGIN SCREEN -----
  if (!mode) {
    return <LoginScreen
      authChecked={authChecked}
      checkingAdmin={checkingAdmin}
      showAdminForm={showAdminForm}
      setShowAdminForm={setShowAdminForm}
      adminEmail={adminEmail}
      setAdminEmail={setAdminEmail}
      adminPass={adminPass}
      setAdminPass={setAdminPass}
      adminError={adminError}
      setAdminError={setAdminError}
      enterReader={enterReader}
      loginAdminEmailPassword={loginAdminEmailPassword}
      focusMode={focusMode}
      onToggleFocus={() => setFocusMode((v) => !v)}
    />;
  }

  const filteredStudents = (() => {
    const q = safeLower(studentFilter).trim();
    if (!q) return students;
    return students.filter((s) => safeLower(s.name).includes(q));
  })();

  const classTotalPoints = round2(
    students.reduce((sum, s) => sum + round2(s.currentPoints || 0), 0)
  );

  async function handleExecuteEvolution(studentId, evolutionCardId) {
    if (!ensureClassSelected()) return;
    const targetStudent = students.find((s) => s.id === studentId);
    if (!targetStudent) return notify("Student not found");

    const canAct = mode === "admin" || (unlockedProfileIds && unlockedProfileIds.has(studentId));
    if (!canAct) {
      notify("Enter your PIN to evolve.");
      setProfileStudentId(studentId);
      return;
    }

    const evolutionCard = cardsById.get(evolutionCardId);
    if (!evolutionCard || !isEvolutionCard(evolutionCard)) {
      return notify("This card has no evolution configuration.");
    }

    const eligibility = checkEvolutionEligibility({
      student: targetStudent,
      evolutionCard,
      catalystCardId: activeClass?.defaultCatalystCardId,
    });

    if (eligibility.isAlreadyUnlocked) {
      return notify("You have already unlocked this evolution.");
    }
    if (eligibility.missingCatalystConfig) {
      return notify("The teacher hasn't configured the catalyst item for this evolution yet.");
    }
    if (!eligibility.hasCopies) {
      const baseName = cardsById.get(eligibility.baseCardId)?.title || "the base card";
      return notify(
        `You need ${eligibility.requiredCopies} copies of ${baseName} (you have ${eligibility.currentCopies}).`
      );
    }
    if (!eligibility.hasCatalyst) {
      const catalystName = cardsById.get(eligibility.catalystCardId)?.title || "the catalyst";
      return notify(`You need 1 ${catalystName} in your panel to evolve.`);
    }

    const isComboEvo = Boolean(evolutionCard.combo?.isCombo);

    return runMutation({
      loadingMessage: "Awakening evolution...",
      successMessage: isComboEvo
        ? "Evolution unlocked! Combo requirements will now count toward automatic reward."
        : "Evolution unlocked! You can now request this card.",
      errorMessage: "Could not unlock evolution.",
      action: async () => {
        const result = await executeEvolution({
          db,
          classId: activeClassId,
          studentId,
          evolutionCardId,
          classCatalystCardId: activeClass?.defaultCatalystCardId,
          allCards: cards,
        });

        const baseCard = cardsById.get(result.baseCardId) || null;
        setEvolutionModalData({
          baseCard,
          evolvedCard: result.evolvedCard,
        });

        if (result.grantedComboCards && result.grantedComboCards.length > 0) {
          const comboSummary = result.grantedComboCards
            .map((g) =>
              Number(g.pointsGranted || 0) !== 0 ? `${g.title} (+${g.pointsGranted} pts)` : g.title
            )
            .join(", ");
          notify(`⏱️ Combo triggered on unlock: ${comboSummary}!`);
        }
        if (result.unlockedComboRewards && result.unlockedComboRewards.length > 0) {
          const rewardSummary = result.unlockedComboRewards.map((r) => `"${r.title}"`).join(", ");
          notify(`🔓 Reward unlocked via combo: ${rewardSummary}!`);
        }
      },
    });
  }

  function handleDropCatalyst(e, baseCard, childEvolutions = []) {
    e.preventDefault();
    try {
      const raw = e.dataTransfer.getData("application/json");
      if (!raw) return;
      const data = JSON.parse(raw);
      if (data.type !== "student_card" || !data.studentId || !data.cardId) return;

      const canAct = mode === "admin" || (unlockedProfileIds && unlockedProfileIds.has(data.studentId));
      if (!canAct) {
        notify("Enter your PIN to evolve.");
        setProfileStudentId(data.studentId);
        return;
      }

      const targetStudent = students.find((s) => s.id === data.studentId);
      if (!targetStudent) {
        notify("Student not found");
        return;
      }

      const evolutions =
        Array.isArray(childEvolutions) && childEvolutions.length > 0
          ? childEvolutions
          : (cards || []).filter(
              (card) => isEvolutionCard(card) && card.evolution?.baseCardId === baseCard?.id
            );

      if (evolutions.length === 0) return;

      const configuredEvolutions = evolutions.filter(
        (evo) => Boolean(evo.evolution?.catalystCardId || activeClass?.defaultCatalystCardId)
      );
      if (configuredEvolutions.length === 0) {
        notify("The teacher hasn't configured the catalyst item for this evolution yet.");
        return;
      }

      const matchingByCatalyst = configuredEvolutions.filter((evo) => {
        const requiredCatalystId =
          evo.evolution?.catalystCardId || activeClass?.defaultCatalystCardId || "";
        return data.cardId === requiredCatalystId;
      });

      if (matchingByCatalyst.length === 0) {
        const expectedCatalystId =
          configuredEvolutions[0].evolution?.catalystCardId ||
          activeClass?.defaultCatalystCardId ||
          "";
        const catalystName = cardsById.get(expectedCatalystId)?.title || "the catalyst";
        notify(
          `Wrong card: drag the catalyst ("${catalystName}") onto "${baseCard?.title || "the base card"}" to start the evolution.`
        );
        return;
      }

      const pendingEvolutions = matchingByCatalyst.filter(
        (evo) => !isCardUnlockedForStudent(targetStudent, evo)
      );

      if (pendingEvolutions.length === 0) {
        if (matchingByCatalyst.length === 1) {
          handleExecuteEvolution(data.studentId, matchingByCatalyst[0].id);
        } else {
          notify("You have already unlocked all available evolutions for this card.");
        }
        return;
      }

      if (pendingEvolutions.length === 1) {
        handleExecuteEvolution(data.studentId, pendingEvolutions[0].id);
        return;
      }

      setEvolutionChoiceModal({
        student: targetStudent,
        baseCard,
        evolutions: pendingEvolutions,
      });
    } catch (err) {
      console.error("Drop catalyst error:", err);
    }
  }

  const backgroundStyle = {
    fontFamily: "Inter, system-ui, sans-serif",
    minHeight: "100vh",
    height: activeClassId ? "100vh" : "auto",
    overflow: activeClassId ? "hidden" : "visible",
    display: "flex",
    flexDirection: "column",
    boxSizing: "border-box",
    padding: 12,
    backgroundImage: stickyBackground ? `url(${stickyBackground})` : "none",
    backgroundSize: "cover",
    backgroundAttachment: "fixed",
    backgroundPosition: "center",
    backgroundRepeat: "no-repeat",
    transition: "background-image 1s ease-in-out" // Optional: makes the switch smooth
  };

  if (focusMode) {
    return (
      <div style={backgroundStyle}>
        <EyeToggleButton focusMode onToggle={() => setFocusMode(false)} />
      </div>
    );
  }

  return (
    <div style={backgroundStyle}>
      <style>{`
        .card-thumb { transition: transform 160ms ease, box-shadow 160ms ease; transform-origin: center; }
        .card-thumb:hover { transform: scale(1.14); box-shadow: 0 10px 24px rgba(0,0,0,0.25); z-index: 30; }

        /* Contenedor que se mueve por toda la tarjeta */
        .floating-emoji {
          position: absolute;
          top: 0;               /* punto de partida */
          left: 0;
          pointer-events: none;
          animation: drift 16s linear infinite;
        }

        /* Círculo brillante + emoji dentro */
        .floating-emoji-glow {
          width: 90px;
          height: 90px;
          border-radius: 100px;
          display: flex;
          align-items: center;
          justify-content: center;

          /* círculo de luz */
          background: radial-gradient(
            circle,
            rgba(255, 255, 255, 0.98) 0%,
            rgba(255, 255, 255, 0.6) 35%,
            rgba(255, 255, 255, 0.0) 75%
          );

          box-shadow:
            0 0 25px rgba(255, 255, 255, 0.95),
            0 0 55px rgba(255, 255, 255, 0.9),
            0 0 95px rgba(255, 255, 255, 0.8);

          font-size: 60px;     /* tamaño del emoji */
          animation: glowPulse 2.6s ease-in-out infinite;
        }

        /* Movimiento bien grande por toda la tarjeta */
        @keyframes drift {
          0% { transform: translate(-30%, -30%) rotate(0deg); }
          25% { transform: translate(200%, -10%) rotate(8deg); }
          50% { transform: translate(250%, 80%) rotate(16deg); }
          75% { transform: translate(-10%, 70%) rotate(8deg); }
          100% { transform: translate(-30%, -30%) rotate(0deg); }
        }

        /* Soft breathing glow */
        @keyframes glowPulse {
          0% { transform: scale(0.95); opacity: 0.55; }
          50% { transform: scale(1.05); opacity: 1; }
          100% { transform: scale(0.95); opacity: 0.55; }
        }

        /* Emoji party for reaching maximum streak */
        .emoji-party-layer{
          position:absolute;
          inset:0;
          pointer-events:none;
          z-index: 20;
        }

        .emoji-party-particle{
          position:absolute;
          bottom:-24px;
          will-change: transform, opacity;
          animation-name: partyUp;
          animation-timing-function: ease-out;
          animation-iteration-count: infinite;
        }

        @keyframes partyUp{
          0%   { transform: translate(-50%, 0) scale(0.85); opacity: 0; }
          12%  { opacity: 1; }
          70%  { opacity: 0.9; }
          100% { transform: translate(-50%, -160px) scale(1.15); opacity: 0; }
        }

        .modal-backdrop {
          position: fixed;
          inset: 0;
          background: rgba(15, 23, 42, 0.38);
          backdrop-filter: blur(6px);
          -webkit-backdrop-filter: blur(6px);
          display: flex;
          align-items: center;
          justify-content: center;
          z-index: 1000;
        }
        .modal {
          background: rgba(255, 255, 255, 0.84);
          backdrop-filter: blur(20px) saturate(180%);
          -webkit-backdrop-filter: blur(20px) saturate(180%);
          border: 1px solid rgba(255, 255, 255, 0.75);
          border-radius: 18px;
          padding: 18px;
          max-width: 980px;
          width: 92%;
          max-height: 90vh;
          overflow: auto;
          box-shadow: 0 24px 60px rgba(0, 0, 0, 0.18), inset 0 1px 0 rgba(255, 255, 255, 0.9);
        }

        .muted { color:#6b7280; font-size:13px; }

        .btn{
          padding: 8px 14px;
          border-radius: 12px;
          border: 1px solid rgba(226, 232, 240, 0.95);
          background: #ffffff;
          cursor: pointer;
          font-weight: 600;
          color: #1e293b;
          box-shadow: 0 1px 3px rgba(15, 23, 42, 0.05);
          transition: transform 140ms ease, background 140ms ease, box-shadow 140ms ease;
        }
        .btn:hover{
          background: #f8fafc;
          border-color: #cbd5e1;
          box-shadow: 0 4px 12px rgba(15, 23, 42, 0.08);
          transform: translateY(-1px);
        }
        .btn:active{
          transform: translateY(0);
          box-shadow: 0 1px 2px rgba(15, 23, 42, 0.05);
        }
        .btn.primary{
          background: #2563eb;
          color: white;
          border: 1px solid #1d4ed8;
          box-shadow: 0 2px 8px rgba(37, 99, 235, 0.3);
        }
        .btn.primary:hover{
          background: #1d4ed8;
          border-color: #1e40af;
          box-shadow: 0 4px 14px rgba(37, 99, 235, 0.4);
          transform: translateY(-1px);
        }
        .btn.danger{
          background: #dc2626;
          color: white;
          border: 1px solid #b91c1c;
          box-shadow: 0 2px 8px rgba(220, 38, 38, 0.28);
        }
        .btn.danger:hover{
          background: #b91c1c;
          transform: translateY(-1px);
        }
        .btn-glass {
          padding: 8px 14px;
          border-radius: 12px;
          border: 1px solid rgba(255, 255, 255, 0.75);
          background: rgba(255, 255, 255, 0.78);
          backdrop-filter: blur(12px) saturate(160%);
          -webkit-backdrop-filter: blur(12px) saturate(160%);
          cursor: pointer;
          font-weight: 600;
          color: #1e293b;
          box-shadow: 0 4px 14px rgba(15, 23, 42, 0.08), inset 0 1px 0 rgba(255, 255, 255, 0.95);
          transition: all 160ms cubic-bezier(0.16, 1, 0.3, 1);
        }
        .btn-glass:hover {
          background: rgba(255, 255, 255, 0.92);
          transform: translateY(-1px);
          box-shadow: 0 6px 18px rgba(15, 23, 42, 0.12), inset 0 1px 0 rgba(255, 255, 255, 1);
        }
        .btn-glass:active {
          transform: translateY(0);
          box-shadow: 0 2px 6px rgba(15, 23, 42, 0.06);
        }

        .pill {
          font-size: 12px;
          padding: 3px 10px;
          border-radius: 999px;
          background: #f1f5f9;
          border: 1px solid #e2e8f0;
          box-shadow: 0 1px 2px rgba(0, 0, 0, 0.04);
          color: #334155;
          font-weight: 600;
        }
        .column-title-pill {
          display: inline-block;
          padding: 4px 12px;
          border-radius: 999px;
          background: rgba(255, 255, 255, 0.82);
          backdrop-filter: blur(12px) saturate(160%);
          -webkit-backdrop-filter: blur(12px) saturate(160%);
          border: 1px solid rgba(255, 255, 255, 0.75);
          box-shadow: 0 3px 10px rgba(15, 23, 42, 0.08), inset 0 1px 0 rgba(255, 255, 255, 0.9);
          font-size: 14px;
          font-weight: 700;
          color: #0f172a;
        }

        .input, .select, textarea{
          width: 100%;
          padding: 10px 12px;
          border-radius: 12px;
          border: 1px solid #cbd5e1;
          background: #ffffff;
          outline: none;
          box-shadow: inset 0 1px 2px rgba(0, 0, 0, 0.04);
          color: #0f172a;
          transition: all 150ms ease;
        }
        .input:focus, .select:focus, textarea:focus{
          border-color: #93c5fd;
          background: #ffffff;
          box-shadow: 0 0 0 3px rgba(147, 197, 253, 0.35);
        }

        .panel{
          border: 1px solid rgba(255, 255, 255, 0.65);
          background: rgba(255, 255, 255, 0.72);
          backdrop-filter: blur(16px) saturate(160%);
          -webkit-backdrop-filter: blur(16px) saturate(160%);
          border-radius: 14px;
          padding: 14px;
          box-shadow: 0 10px 30px rgba(0, 0, 0, 0.06), inset 0 1px 0 rgba(255, 255, 255, 0.8);
        }

        .chip{
          display: inline-flex;
          align-items: center;
          gap: 6px;
          padding: 4px 12px;
          border-radius: 999px;
          background: #f8fafc;
          border: 1px solid #e2e8f0;
          box-shadow: 0 1px 2px rgba(0, 0, 0, 0.04);
          font-size: 12px;
          font-weight: 700;
          color: #111827;
        }

        /* Direction 3: Tactile Holo-Foil Card & Sheen Animation */
        .holo-foil-card {
          position: relative;
          overflow: hidden;
          transition: transform 0.24s cubic-bezier(0.16, 1, 0.3, 1), box-shadow 0.24s ease, border-color 0.24s ease;
          will-change: transform;
        }
        .holo-foil-card:hover {
          transform: translateY(-4px) scale(1.04) rotate(0.4deg);
          box-shadow: 0 14px 28px rgba(0, 0, 0, 0.45), 0 0 18px rgba(56, 189, 248, 0.55) !important;
        }
        .holo-foil-card::after {
          content: "";
          position: absolute;
          inset: -60%;
          background: linear-gradient(
            115deg,
            transparent 22%,
            rgba(255, 255, 255, 0.45) 45%,
            rgba(56, 189, 248, 0.55) 50%,
            rgba(236, 72, 153, 0.45) 55%,
            rgba(251, 191, 36, 0.45) 60%,
            transparent 78%
          );
          opacity: 0;
          transform: translateX(-100%) rotate(25deg);
          pointer-events: none;
          transition: opacity 0.2s ease;
        }
        .holo-foil-card:hover::after {
          opacity: 1;
          animation: holoSheen 1.3s ease-in-out infinite alternate;
        }
        @keyframes holoSheen {
          0% { transform: translateX(-50%) translateY(-20%) rotate(25deg); }
          100% { transform: translateX(50%) translateY(20%) rotate(25deg); }
        }

        /* Direction 2: Selective Glass with 1px inner glow */
        .selective-glass {
          background: rgba(255, 255, 255, 0.78);
          backdrop-filter: blur(14px) saturate(160%);
          -webkit-backdrop-filter: blur(14px) saturate(160%);
          border: 1px solid rgba(255, 255, 255, 0.65);
          box-shadow: 0 8px 24px rgba(15, 23, 42, 0.08), inset 0 1px 0 rgba(255, 255, 255, 0.95);
        }

        /* Direction 3: Dark Bento Card */
        .bento-dark-container {
          background: rgba(15, 23, 42, 0.92);
          backdrop-filter: blur(16px);
          -webkit-backdrop-filter: blur(16px);
          border: 1px solid rgba(56, 189, 248, 0.28);
          box-shadow: 0 12px 32px rgba(0, 0, 0, 0.4), inset 0 1px 0 rgba(255, 255, 255, 0.12);
          color: #f8fafc;
        }

        input, textarea, select { font-family: inherit; }
      `}</style>

      <header
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: 14,
          gap: 12,
          flexWrap: "wrap",
          flexShrink: 0,
        }}
      >
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          {mode === "admin" && (
            <>
              <input
                type="file"
                accept="image/*"
                ref={bgInputRef}
                style={{ display: "none" }}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    uploadBackgroundImage(file, activeClass?.flagConfig ? viewFlag : "A");
                    e.target.value = "";
                  }
                }}
              />

              <button
                className="btn-glass"
                onClick={() => bgInputRef.current?.click()}
                title={
                  activeClassId
                    ? `Editing Background for: ${activeClass?.name || "selected class"}`
                    : "Editing Global Background"
                }
              >
                {activeClassId
                  ? `Set Class Background (Option ${activeClass?.flagConfig ? viewFlag : "A"})`
                  : "Set Global Background"}
              </button>

              {activeClassId && activeClass?.flagConfig && (
                <div
                  style={{
                    display: "inline-flex",
                    gap: 6,
                    padding: 3,
                    borderRadius: 12,
                    background: "rgba(255, 255, 255, 0.75)",
                    backdropFilter: "blur(12px) saturate(160%)",
                    WebkitBackdropFilter: "blur(12px) saturate(160%)",
                    border: "1px solid rgba(255, 255, 255, 0.75)",
                    boxShadow: "0 4px 14px rgba(15, 23, 42, 0.08), inset 0 1px 0 rgba(255, 255, 255, 0.95)",
                  }}
                  role="group"
                  aria-label="Background option"
                >
                  {[["A", activeClass.flagConfig.optionA], ["B", activeClass.flagConfig.optionB]].map(([value, label]) => (
                    <button
                      key={value}
                      type="button"
                      className="btn"
                      aria-pressed={viewFlag === value}
                      onClick={() => setViewFlag(value)}
                      style={{
                        padding: "5px 12px",
                        fontSize: 13,
                        fontWeight: viewFlag === value ? 700 : 500,
                        background: viewFlag === value ? "#dbeafe" : "transparent",
                        border: viewFlag === value ? "1px solid #93c5fd" : "1px solid transparent",
                        color: viewFlag === value ? "#1d4ed8" : "#334155",
                        boxShadow: viewFlag === value ? "0 1px 3px rgba(15, 23, 42, 0.08)" : "none",
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}

              {/* Show "Remove" if the CURRENT context has a background set */}
              {((activeClassId &&
                ((activeClass?.flagConfig && viewFlag === "B")
                  ? activeClass?.backgroundUrl_B
                  : activeClass?.backgroundUrl)) ||
                (!activeClassId && globalBackgroundUrl)) && (
                <button
                  className="btn-glass"
                  onClick={() => clearBackgroundImage(activeClass?.flagConfig ? viewFlag : "A")}
                >
                  {activeClassId
                    ? `Clear Option ${viewFlag} Background`
                    : "Remove Global Bg"}
                </button>
              )}
            </>
          )}
        </div>

        <div style={{ display: "flex", gap: 8, alignItems: "center", marginLeft: "auto", flexWrap: "wrap" }}>
          {mode === "admin" && (
            <>
              <button className="btn-glass" onClick={() => setShowReportPanel(true)}>
                Report
              </button>
              <button className="btn-glass" onClick={() => setShowRequestsPanel(true)}>
                Requests{pendingCount > 0 ? ` (${pendingCount})` : ""}
              </button>
            </>
          )}
          {authUser ? (
            <button className="btn-glass" onClick={logout}>
              Switch role (now Admin)
            </button>
          ) : (
            <button className="btn-glass" onClick={() => setMode(null)}>
              Switch role (now Guest)
            </button>
          )}
          <EyeToggleButton inline focusMode={false} onToggle={() => setFocusMode(true)} />
        </div>
      </header>

      {errorMsg && (
        <div style={{ marginBottom: 12, color: "crimson" }}>{errorMsg}</div>
      )}

      <div
        style={{
          display: "grid",
          gridTemplateColumns: activeClassId
            ? "1fr 360px"
            : mode === "admin"
            ? "min(600px, 100%)"
            : "min(360px, 100%)",
          gridTemplateRows: activeClassId ? "minmax(0, 1fr)" : "auto",
          gap: 14,
          flex: activeClassId ? "1 1 0" : "none",
          minHeight: 0,
          height: activeClassId ? "100%" : "auto",
        }}
      >
        {/* Classes: only on the main screen */}
        {!activeClassId && <ClassesPanel
          loadingClasses={loadingClasses}
          classesList={classesList}
          activeClassId={activeClassId}
          setActiveClassId={setActiveClassId}
          mode={mode}
          db={db}
          authUser={authUser}
          newClassNameRef={newClassNameRef}
          confirmFn={askConfirmation}
          alertFn={notify}
          onRenameClass={async (classId, currentName) => {
            const nextName = await requestClassRename(currentName);
            if (typeof nextName === "string" && nextName.trim()) {
              await editClassName(db, classId, nextName.trim(), notify);
            }
          }}
          onEndActivity={async (classId, className) => {
            const archiveUrl = await requestClassArchiveUrl(className);
            if (typeof archiveUrl === "string" && archiveUrl.trim()) {
              await endClassActivity(db, classId, archiveUrl, notify);
            }
          }}
        />}

        {/* Only show these if a class is selected */}
        {activeClassId && activeClass?.archivedUrl ? (
          <section className="ended-class-panel" aria-labelledby="ended-class-title">
            <div className="ended-class-icon" aria-hidden="true">✦</div>
            <p className="ended-class-eyebrow">Class archive</p>
            <h2 id="ended-class-title">This class has ended</h2>
            <p>The activity is over, but the memories are still here.</p>
            <div style={{ display: "flex", justifyContent: "center", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              <button
                type="button"
                className="btn"
                onClick={() => setActiveClassId(null)}
              >
                ← Back
              </button>
              <a className="btn primary ended-class-link" href={activeClass.archivedUrl} target="_blank" rel="noreferrer">
                Open class archive
              </a>
            </div>
          </section>
        ) : activeClassId && (
          <>
            <StudentsPanel
              activeClass={activeClass}
              activeClassId={activeClassId}
              cards={cards}
              flagConfig={activeClass?.flagConfig}
              classTotalPoints={classTotalPoints}
              filteredStudents={filteredStudents}
              loadingStudents={loadingStudents}
              mode={mode}
              studentFilter={studentFilter}
              setStudentFilter={setStudentFilter}
              onAddStreak={() => setShowBulkStreaks(true)}
              onManageFlag={() => setShowClassFlagModal(true)}
              onManageStudent={setSelectedStudentId}
              onProfileStudent={setProfileStudentId}
              onHistoryStudent={setHistoryStudentId}
              onChangeStudentStreak={(classId, studentId, streakId, delta, cfg) =>
                changeStudentStreakValue({
                  db,
                  classId,
                  studentId,
                  streakId,
                  delta,
                  maxValueOrCfg: cfg,
                  scheduleFn: requestFloatSchedule,
                  allCards: cards,
                  alertFn: notify,
                  getCardDataFast,
                })
              }
              onQuickAddPoints={quickAddPoints}
              onPreviewCard={setCardPreview}
              onAddStudent={() => {
                const name = newStudentRef.current?.value?.trim();
                if (!name) return notify("Enter name");
                addStudent(db, activeClassId, name, ensureClassSelected, newStudentRef, notify);
                if (newStudentRef.current) newStudentRef.current.value = "";
              }}
              newStudentRef={newStudentRef}
              db={db}
              setActiveClassId={setActiveClassId}
              alertFn={notify}
              unlockedProfileIds={unlockedProfileIds}
              onPromptPin={(st) => setProfileStudentId(st.id)}
            />

            <LibrarySection
              key={activeClassId}
              mode={mode}
              cards={cards}
              students={students}
              rewards={rewards}
              newsMessages={activeClass?.newsMessages || []}
              studyPosts={activeClass?.studyPosts || []}
              loadingStudents={loadingStudents}
              loadingCards={loadingCards}
              loadingRewards={loadingRewards}
              streakConfigs={activeClass?.streakConfigs || []}
              lockedInputRef={lockedFileInputRef}
              unlockedInputRef={unlockedFileInputRef}
              lockedInputBRef={lockedFileBInputRef}
              unlockedInputBRef={unlockedFileBInputRef}
              flagConfig={activeClass?.flagConfig}
              viewFlag={viewFlag}
              onChangeViewFlag={setViewFlag}
              onCreateCard={createCard}
              onPreviewCard={setCardPreview}
              onOpenBulkGive={openBulkGive}
              onEditCard={setEditCard}
              onDeleteCard={deleteCard}
              onDeleteReward={deleteReward}
              onValidationError={notify}
              cardsById={cardsById}
              activeStudent={activeStudentForLibrary}
              defaultCatalystCardId={activeClass?.defaultCatalystCardId || ""}
              onSetDefaultCatalyst={(cardId) =>
                setDefaultCatalystForClass(db, activeClassId, cardId, notify)
              }
              onSaveNewsMessages={(nextMessages) =>
                saveClassNewsMessages(db, activeClassId, nextMessages, notify)
              }
              onSaveStudyPosts={(nextPosts) =>
                saveClassStudyPosts(db, activeClassId, nextPosts, notify)
              }
              confirmFn={askConfirmation}
              onDropCatalyst={handleDropCatalyst}
              onEvolve={(evoCard) => {
                if (activeStudentForLibrary) {
                  handleExecuteEvolution(activeStudentForLibrary.id, evoCard.id);
                } else {
                  notify("Open a student's profile or enter your PIN to evolve.");
                }
              }}
            />
          </>
        )}
      </div>

      <CardPreviewModal
        cardPreview={cardPreview}
        mode={mode}
        onClose={() => setCardPreview(null)}
        onNavigate={ownedNav}
        cardsById={cardsById}
        activeStudent={activeStudentForLibrary}
        defaultCatalystCardId={activeClass?.defaultCatalystCardId || ""}
        onEvolve={(evoCard) => {
          if (activeStudentForLibrary) {
            setCardPreview(null);
            handleExecuteEvolution(activeStudentForLibrary.id, evoCard.id);
          } else {
            notify("Open a student's profile or enter your PIN to evolve.");
          }
        }}
      />

      {evolutionModalData && (
        <EvolutionModal
          baseCard={evolutionModalData.baseCard}
          evolvedCard={evolutionModalData.evolvedCard}
          flagValue={activeClass?.flagConfig ? viewFlag : "A"}
          onClose={() => setEvolutionModalData(null)}
        />
      )}

      {evolutionChoiceModal && (
        <div className="modal-backdrop" onClick={() => setEvolutionChoiceModal(null)}>
          <div
            className="modal"
            onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: 520 }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
              <h3 style={{ margin: 0 }}>🧬 Choose Evolution</h3>
              <button className="btn" onClick={() => setEvolutionChoiceModal(null)}>
                Close
              </button>
            </div>
            <p className="muted" style={{ marginTop: 6, marginBottom: 12 }}>
              <strong>{evolutionChoiceModal.baseCard?.title}</strong> can evolve into multiple cards for{" "}
              <strong>{evolutionChoiceModal.student?.name}</strong>:
            </p>
            <div style={{ display: "grid", gap: 10 }}>
              {evolutionChoiceModal.evolutions.map((evoCard) => {
                const eligibility = checkEvolutionEligibility({
                  student: evolutionChoiceModal.student,
                  evolutionCard: evoCard,
                  catalystCardId: activeClass?.defaultCatalystCardId,
                });
                const flagVal = activeClass?.flagConfig ? viewFlag : "A";
                const thumbUrl = getCardDisplayImage(evoCard, flagVal, true);

                return (
                  <div
                    key={evoCard.id}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 12,
                      padding: 10,
                      borderRadius: 12,
                      border: "1px solid #e2e8f0",
                      background: "#f8fafc",
                    }}
                  >
                    <div
                      style={{
                        width: 52,
                        height: 68,
                        borderRadius: 8,
                        overflow: "hidden",
                        background: "#e2e8f0",
                        flexShrink: 0,
                      }}
                    >
                      {thumbUrl && (
                        <img
                          src={thumbUrl}
                          alt={evoCard.title}
                          style={{ width: "100%", height: "100%", objectFit: "cover", filter: "grayscale(0.4)" }}
                        />
                      )}
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontWeight: 900, fontSize: 15, color: "#0f172a" }}>{evoCard.title}</div>
                      <div style={{ fontSize: 12, color: eligibility.hasCopies ? "#15803d" : "#b91c1c", fontWeight: 700, marginTop: 2 }}>
                        🃏 Owned: {eligibility.currentCopies}/{eligibility.requiredCopies}
                      </div>
                    </div>
                    <button
                      className="btn"
                      onClick={() => {
                        const sid = evolutionChoiceModal.student.id;
                        setEvolutionChoiceModal(null);
                        handleExecuteEvolution(sid, evoCard.id);
                      }}
                      style={{
                        background: eligibility.canEvolve
                          ? "linear-gradient(135deg, #8b5cf6, #ec4899)"
                          : "#e2e8f0",
                        color: eligibility.canEvolve ? "#ffffff" : "#475569",
                        fontWeight: 800,
                        border: "none",
                        borderRadius: 10,
                        padding: "8px 14px",
                      }}
                    >
                      ✨ Evolve
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Card edit modal */}
      {mode === "admin" && editCard && (
        <CardEditModal
          card={editCard}
          cards={cards}
          defaultCatalystCardId={activeClass?.defaultCatalystCardId || ""}
          streakConfigs={activeClass?.streakConfigs || []}
          flagConfig={activeClass?.flagConfig}
          onClose={() => setEditCard(null)}
          onSave={async (updates) => {
            const result = await updateCard(editCard.id, updates);
            if (result !== false) setEditCard(null);
          }}
        />
      )}

      {/* PIN gate before opening a student's profile (guests only) */}
      {profileStudent && profileNeedsPin && (
        <PinGateModal
          student={profileStudent}
          onClose={() => setProfileStudentId(null)}
          onSubmit={(pin) => {
            if (verifyPin(profileStudent, pin)) {
              rememberUnlockedProfile(profileStudent.id);
            } else {
              notify("Incorrect PIN.");
            }
          }}
        />
      )}

      {/* Bulk streak management (admin only, active class) */}
      {mode === "admin" && showBulkStreaks && activeClassId && (
        <BulkStreakModal
          className={activeClass?.name || ""}
          students={students}
          streakConfigs={activeClass?.streakConfigs || []}
          onClose={() => setShowBulkStreaks(false)}
          onBulkChange={(cfg, delta, selectedIds) =>
            runAction({
              action: () =>
                bulkChangeStreakValue({
                  db,
                  classId: activeClassId,
                  studentIds: selectedIds,
                  streakId: cfg.id,
                  delta,
                  cfg,
                  scheduleFn: requestFloatSchedule,
                  allCards: cards,
                  alertFn: notify,
                  getCardDataFast,
                }),
              message: "Updating streaks...",
              confirmMessage: `${delta > 0 ? "Add +1" : "Subtract -1"} to the ${cfg.emoji || ""} streak for ${selectedIds.length} student(s)?`,
              errorMessage: "Could not update streaks.",
            })
          }
          onBulkReset={(cfg, selectedIds) =>
            runAction({
              action: () =>
                bulkResetStreak({
                  db,
                  classId: activeClassId,
                  studentIds: selectedIds,
                  streakId: cfg.id,
                  alertFn: notify,
                }),
              message: "Resetting streaks...",
              confirmMessage: `Reset the ${cfg.emoji || ""} streak to 0 for ${selectedIds.length} student(s)? This cannot be undone.`,
              errorMessage: "Could not reset streaks.",
            })
          }
          onCreateStreakType={() =>
            addStreakTypeForClass({
              db,
              classId: activeClassId,
              classesList,
              cards,
              formFn: requestStreakForm,
              alertFn: notify,
            })
          }
          onEditStreakType={(cfg) =>
            editStreakTypeForClass({
              db,
              classId: activeClassId,
              classesList,
              streakId: cfg.id,
              formFn: requestStreakForm,
              alertFn: notify,
            })
          }
        />
      )}

      {/* Student activity report modal (admin only, global across classes) */}
      {mode === "admin" && showReportPanel && (
        <StudentReportModal
          db={db}
          classesList={classesList}
          activeClassId={activeClassId}
          activeStudents={students}
          activeCards={cards}
          onClose={() => setShowReportPanel(false)}
        />
      )}

      {/* Requests panel (admin only, global across classes) */}
      {mode === "admin" && showRequestsPanel && (
        <RequestsPanel
          pendingRequests={pendingRequests}
          classesList={classesList}
          activeClassId={activeClassId}
          onApprove={approveStudentRequest}
          onApproveBatch={approveStudentRequestsBulk}
          onReject={rejectStudentRequest}
          onClose={() => setShowRequestsPanel(false)}
        />
      )}

      {/* Profile modal */}
      {profileStudent && !profileNeedsPin && (
        <ProfileModal
          mode={mode}
          student={profileStudent}
          onClose={() => setProfileStudentId(null)}
          db={db}
          classId={activeClassId}
          pastelColors={PASTEL_COLORS}
          onSave={(cosmetics) =>
            saveStudentProfileCosmetics(activeClassId, profileStudent.id, cosmetics)
          }
          flagConfig={activeClass?.flagConfig}
          onChangeFlagValue={saveStudentFlagPreference}
          onChangePin={(currentPin, newPin) =>
            changePin(db, activeClassId, profileStudent.id, profileStudent, currentPin, newPin, notify)
          }
          onValidationError={notify}
          giveableCards={giveableCardsForProfile}
          allCards={cards}
          rewards={unifiedRewards}
          defaultCatalystCardId={activeClass?.defaultCatalystCardId || ""}
          onEvolve={(evoCard) => handleExecuteEvolution(profileStudent.id, evoCard.id)}
          onRedeemReward={(rewardId) =>
            redeemIndividual(activeClassId, profileStudent.id, rewardId, {
              allowNegative: mode === "admin",
            })
          }
          myPendingRequests={myPendingRequests}
          onCreateRequest={(payload) => createStudentRequest(activeClassId, profileStudent, payload)}
          onCancelRequest={(request) => cancelStudentRequest(request)}
        />
      )}

      {/* Public student history modal (visible to everyone without PIN; admin-only reward messages gated by mode) */}
      {historyStudent && (
        <StudentHistoryModal
          mode={mode}
          student={historyStudent}
          onClose={() => setHistoryStudentId(null)}
          db={db}
          classId={activeClassId}
          allCards={cards}
          rewards={unifiedRewards}
          flagConfig={activeClass?.flagConfig}
        />
      )}

      {/* Manage student modal (admin only) */}
      {mode === "admin" && selectedStudent && (
        <ManageStudentModal
          student={selectedStudent}
          classId={activeClassId}
          students={students}
          cards={cards}
          flagConfig={activeClass?.flagConfig}
          rewards={unifiedRewards}
          streakConfigs={activeClass?.streakConfigs || []}
          changeStudentStreakValue={(classId, studentId, streakId, delta, cfg) =>
            changeStudentStreakValue({
              db,
              classId,
              studentId,
              streakId,
              delta,
              maxValueOrCfg: cfg,
              scheduleFn: requestFloatSchedule,
              allCards: cards,
              alertFn: notify,
              getCardDataFast,
            })
          }
          resetStudentStreak={(classId, studentId, streakId) =>
            resetStudentStreak({ db, classId, studentId, streakId, alertFn: notify })
          }
          deleteStreakTypeForClass={(classId, streakId) =>
            deleteStreakTypeForClass({ db, classId, streakId, alertFn: notify, confirmFn: askConfirmation })
          }
          setStickyCelebrateForClass={async (classId, streakId, stickyCelebrate) => {
            try {
              const classRef = doc(db, `classes/${classId}`);
              const snap = await getDoc(classRef);
              if (!snap.exists()) return;
              const data = snap.data();
              const list = data.streakConfigs || [];
              const updated = list.map((cfg) =>
                cfg.id === streakId ? { ...cfg, stickyCelebrate: !!stickyCelebrate } : cfg
              );
              await updateDoc(classRef, { streakConfigs: updated });
            } catch (err) {
              console.error("setStickyCelebrateForClass error", err);
              notify("Could not update sticky celebration.");
            }
          }}
          setStreakRewardCardsForClass={(classId, streakId, cfg) =>
            setStreakRewardCardsForClass({
              db,
              classId,
              classesList,
              cards,
              rewardCardPickerFn: requestRewardCardSelection,
              alertFn: notify,
              streakId,
              cfg,
            })
          }
          mode={mode}
          onEditStudent={(updates) =>
            editStudent(
              db,
              activeClassId,
              selectedStudent.id,
              updates,
              (data) => {
                if (data && typeof data === "object" && data.cards) {
                  const studentFlagValue =
                    activeClass?.flagConfig && selectedStudent?.flagValue === "B" ? "B" : "A";
                  notifyLevelUp({ ...data, flagValue: studentFlagValue });
                } else {
                  notify(data);
                }
              },
              cards
            )
          }
          onClose={() => setSelectedStudentId(null)}
          onDeleteStudent={() => deleteStudent(db, activeClassId, selectedStudent.id, setSelectedStudentId, setProfileStudentId, askConfirmation, notify)}
          onResetPin={async () => {
            if (!(await askConfirmation(`Reset PIN for ${selectedStudent.name} to 0000?`))) return;
            const ok = await resetPin(db, activeClassId, selectedStudent.id, notify);
            if (ok) notify("PIN reset to 0000.");
          }}
          onGiveCard={(cardId) => giveCardToStudent(activeClassId, selectedStudent.id, cardId)}
          onRemoveOne={(ownedId) => removeOwnedCardsBulk(activeClassId, selectedStudent.id, [ownedId])}
          onRemoveAll={(ownedIds) => removeOwnedCardsBulk(activeClassId, selectedStudent.id, ownedIds)}
          confirmFn={askConfirmation}
          onRedeemIndividual={(rewardId) => {
            // Pass classId, studentId, rewardId
            redeemIndividual(activeClassId, selectedStudentId, rewardId, {
              allowNegative: true,
            });
          }}
          onRedeemGroup={(rewardId, sharesMap) => {
            // 1. Convert the "Map" {id: 10} into an "Array" [[id, 10]]
            const participants = Object.entries(sharesMap)
              .map(([sid, amount]) => [sid, round2(Number(amount || 0))])
              .filter(([_, amount]) => amount > 0); // Only include those who pay

            // 2. Call the main function with the correct arguments
            redeemGroup(activeClassId, rewardId, participants);
          }}
          setCardPreview={setCardPreview}
          onEditFloatWindow={openFloatWindowEdit}
          onEditStreakType={(cfg) =>
            editStreakTypeForClass({
              db,
              classId: activeClassId,
              classesList,
              streakId: cfg.id,
              formFn: requestStreakForm,
              alertFn: notify,
            })
          }
        />
      )}

      <BulkGiveModal
        card={bulkGiveCard}
        students={students}
        allCards={cards}
        selectedStudentIds={bulkGiveSelectedIds}
        onClose={() => setBulkGiveCard(null)}
        onToggleStudent={toggleBulkGiveStudent}
        onToggleSelectAll={toggleBulkGiveSelectAll}
        onGive={async () => {
          await giveCardToStudentsBulk(activeClassId, bulkGiveCard.id, bulkGiveSelectedIds);
          setBulkGiveCard(null);
        }}
      />

      <FeedbackDialog
        notice={notice}
        levelUpNotice={levelUpNotice}
        confirmation={confirmation}
        pendingAction={pendingAction}
        onDismissNotice={() => notify(null)}
        onDismissLevelUp={() => notifyLevelUp(null)}
        onResolveConfirmation={resolveConfirmation}
      />

      {mode === "admin" && showClassFlagModal && activeClassId && (
        <ClassFlagModal
          flagConfig={activeClass?.flagConfig}
          onClose={() => setShowClassFlagModal(false)}
          onSave={saveClassFlag}
          onDelete={deleteClassFlag}
        />
      )}

      <StreakFormModal
        request={streakFormRequest}
        cards={cards}
        onClose={() => resolveStreakForm(null)}
        onSave={resolveStreakForm}
      />

      <RewardCardPickerModal
        request={rewardPickerRequest}
        cards={cards}
        onClose={() => resolveRewardCardSelection(undefined)}
        onSave={resolveRewardCardSelection}
      />

      <FloatScheduleModal
        request={scheduleRequest}
        onClose={() => resolveFloatSchedule(null)}
        onSave={resolveFloatSchedule}
      />

      <FloatWindowEditModal
        request={floatWindowEditRequest}
        onClose={() => setFloatWindowEditRequest(null)}
        onSave={saveFloatWindowEdit}
      />

      {classRenameRequest && (
        <div className="modal-backdrop" role="presentation">
          <div className="feedback-dialog" role="dialog" aria-modal="true" aria-labelledby="rename-class-title">
            <h3 id="rename-class-title" style={{ marginTop: 0 }}>Rename class</h3>
            <input
              className="input"
              defaultValue={classRenameRequest.currentName}
              autoFocus
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  const nextValue = e.currentTarget.value;
                  resolveClassRename(nextValue);
                }
              }}
            />
            <div className="feedback-dialog-actions" style={{ marginTop: 12 }}>
              <button type="button" className="btn" onClick={() => resolveClassRename(null)}>
                Cancel
              </button>
              <button
                type="button"
                className="btn primary"
                onClick={(e) => {
                  const input = e.currentTarget.parentElement?.previousElementSibling;
                  resolveClassRename(input?.value ?? "");
                }}
              >
                Save
              </button>
            </div>
          </div>
        </div>
      )}

      {classArchiveRequest && (
        <div className="modal-backdrop" role="presentation">
          <div className="feedback-dialog" role="dialog" aria-modal="true" aria-labelledby="archive-class-title">
            <h3 id="archive-class-title" style={{ marginTop: 0 }}>End class activity</h3>
            <p className="muted">Enter the complete archive URL, including <strong>https://</strong>. Leaving it empty cancels the action.</p>
            <input
              className="input"
              type="url"
              placeholder="https://example.com/archive"
              autoFocus
              onKeyDown={(e) => {
                if (e.key === "Enter") resolveClassArchiveUrl(e.currentTarget.value);
              }}
            />
            <div className="feedback-dialog-actions" style={{ marginTop: 12 }}>
              <button type="button" className="btn" onClick={() => resolveClassArchiveUrl(null)}>
                Cancel
              </button>
              <button
                type="button"
                className="btn primary"
                onClick={(e) => {
                  const input = e.currentTarget.parentElement?.previousElementSibling;
                  resolveClassArchiveUrl(input?.value ?? "");
                }}
              >
                End activity
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}




/**
 * Firestore rules note (optional but recommended if you allow guest editing):
 *
 * match /classes/{classId}/students/{studentId} {
 *   allow read: if true;
 *   // only allow updating profile cosmetics for guests
 *   allow update: if request.resource.data.diff(resource.data).changedKeys().hasOnly(['nameEmojis','profileColor','flagValue'])
 *     && (!('flagValue' in request.resource.data) || request.resource.data.flagValue in ['A','B']);
 * }
 *
 * With Auth later, you can lock this down properly per-student.
 */
