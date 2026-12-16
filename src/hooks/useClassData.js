import { useEffect, useState } from "react";
import {
  collection,
  onSnapshot,
  orderBy,
  query,
} from "firebase/firestore";

const studentNameCollator = new Intl.Collator("es", { sensitivity: "base" });

export default function useClassData({ db, activeClassId }) {
  const [classesList, setClassesList] = useState([]);
  const [students, setStudents] = useState([]);
  const [cards, setCards] = useState([]);
  const [rewards, setRewards] = useState([]);

  const [loadingClasses, setLoadingClasses] = useState(true);
  const [loadingStudents, setLoadingStudents] = useState(false);
  const [loadingCards, setLoadingCards] = useState(false);
  const [loadingRewards, setLoadingRewards] = useState(false);

  const [loadedStudentsClassId, setLoadedStudentsClassId] = useState(null);
  const [loadedCardsClassId, setLoadedCardsClassId] = useState(null);
  const [loadedRewardsClassId, setLoadedRewardsClassId] = useState(null);

  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    setLoadingClasses(true);
    const q = query(collection(db, "classes"), orderBy("createdAt", "desc"));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const arr = [];
        snap.forEach((d) => arr.push({ id: d.id, ...d.data() }));
        setClassesList(arr);
        setLoadingClasses(false);
      },
      (err) => {
        console.error("Failed loading classes:", err);
        setErrorMsg("Failed to load classes. Check console.");
        setLoadingClasses(false);
      }
    );
    return () => unsub();
  }, [db]);

  const activeClass = classesList.find((item) => item.id === activeClassId);
  const isArchivedClass = Boolean(activeClass?.archivedUrl);

  useEffect(() => {
    if (!activeClassId || isArchivedClass) {
      setStudents([]);
      setCards([]);
      setRewards([]);
      setLoadingStudents(false);
      setLoadingCards(false);
      setLoadingRewards(false);
      setLoadedStudentsClassId(null);
      setLoadedCardsClassId(null);
      setLoadedRewardsClassId(null);
      return;
    }

    setErrorMsg("");

    setLoadingStudents(true);
    const unsubStudents = onSnapshot(
      query(collection(db, `classes/${activeClassId}/students`), orderBy("name")),
      (snap) => {
        const arr = [];
        snap.forEach((d) => arr.push({ id: d.id, ...d.data() }));
        arr.sort((a, b) =>
          studentNameCollator.compare(String(a.name || ""), String(b.name || ""))
        );
        setStudents(arr);
        setLoadedStudentsClassId(activeClassId);
        setLoadingStudents(false);
      },
      (err) => {
        console.error("students snapshot err", err);
        setErrorMsg("Error loading students.");
        setLoadedStudentsClassId(activeClassId);
        setLoadingStudents(false);
      }
    );

    setLoadingCards(true);
    const unsubCards = onSnapshot(
      query(collection(db, `classes/${activeClassId}/cards`), orderBy("createdAt", "asc")),
      (snap) => {
        const arr = [];
        snap.forEach((d) => arr.push({ id: d.id, ...d.data() }));
        setCards(arr);
        setLoadedCardsClassId(activeClassId);
        setLoadingCards(false);
      },
      (err) => {
        console.error("cards snapshot err", err);
        setErrorMsg("Error loading cards.");
        setLoadedCardsClassId(activeClassId);
        setLoadingCards(false);
      }
    );

    setLoadingRewards(true);
    const unsubRewards = onSnapshot(
      query(collection(db, `classes/${activeClassId}/rewards`), orderBy("title")),
      (snap) => {
        const arr = [];
        snap.forEach((d) => arr.push({ id: d.id, ...d.data() }));
        setRewards(arr);
        setLoadedRewardsClassId(activeClassId);
        setLoadingRewards(false);
      },
      (err) => {
        console.error("rewards snapshot err", err);
        setErrorMsg("Error loading rewards.");
        setLoadedRewardsClassId(activeClassId);
        setLoadingRewards(false);
      }
    );

    return () => {
      unsubStudents();
      unsubCards();
      unsubRewards();
    };
  }, [activeClassId, isArchivedClass, db]);

  const hasActiveSubcollections = Boolean(activeClassId && !isArchivedClass);

  return {
    classesList,
    students: hasActiveSubcollections ? students : [],
    cards: hasActiveSubcollections ? cards : [],
    rewards: hasActiveSubcollections ? rewards : [],
    loadingClasses,
    loadingStudents: hasActiveSubcollections
      ? loadingStudents || loadedStudentsClassId !== activeClassId
      : false,
    loadingCards: hasActiveSubcollections
      ? loadingCards || loadedCardsClassId !== activeClassId
      : false,
    loadingRewards: hasActiveSubcollections
      ? loadingRewards || loadedRewardsClassId !== activeClassId
      : false,
    errorMsg,
  };
}