/**
 * Activity Catalogue Management Component
 *
 * Admin interface for adding, editing, disabling, and deleting activities
 */

import React, { useState, useEffect, useCallback, useMemo } from "react";
import { collection, getDocs } from "firebase/firestore";
import {
  getActivityCatalogue,
  addActivityToCatalogue,
  bulkAddActivitiesToCatalogue,
  updateActivityInCatalogue,
  deleteActivityFromCatalogue,
} from "../../services/rewardCodeService.js";
import { generateRewardCode } from "../../utils/rewardCodeUtils.js";
import { PREDEFINED_ACTIVITY_PACKS } from "../../constants/activityPacks.js";
import { CatalogueCodeGeneratorModal } from "./catalogue/CatalogueCodeGeneratorModal.jsx";
import { CatalogueBulkUploadPanel } from "./catalogue/CatalogueBulkUploadPanel.jsx";
import { CatalogueActivityForm } from "./catalogue/CatalogueActivityForm.jsx";

export function ActivityCatalogueManager({ db, classId, alertFn }) {
  const [activities, setActivities] = useState([]);
  const [cards, setCards] = useState([]);
  const [students, setStudents] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isAdding, setIsAdding] = useState(false);
  const [isBulkOpen, setIsBulkOpen] = useState(false);
  const [bulkRows, setBulkRows] = useState([]);
  const [jsonImportOpen, setJsonImportOpen] = useState(false);
  const [jsonImportText, setJsonImportText] = useState("");
  const [codeTargetActivity, setCodeTargetActivity] = useState(null);
  const [selectedStudentId, setSelectedStudentId] = useState("");
  const [copiedStudentCode, setCopiedStudentCode] = useState(false);
  const [editingActivity, setEditingActivity] = useState(null);
  const [selectedSourceFilter, setSelectedSourceFilter] = useState("ALL");
  const [message, setMessage] = useState(null);
  const [isSaving, setIsSaving] = useState(false);

  // Form state for new activity
  const [newFormData, setNewFormData] = useState({
    sourceId: "",
    activityId: "",
    name: "",
    description: "",
    pointsAwarded: 10,
    rewardType: "points",
    cardId: "",
    isActive: true,
  });

  // Form state for editing existing activity
  const [editFormData, setEditFormData] = useState({
    name: "",
    description: "",
    pointsAwarded: 10,
    rewardType: "points",
    cardId: "",
    isActive: true,
  });

  // Load activities from catalogue
  const loadActivities = useCallback(async () => {
    setIsLoading(true);
    try {
      const data = await getActivityCatalogue({ db, classId });
      setActivities(data);
    } catch (err) {
      console.error("Failed to load activities:", err);
      setMessage({ type: "error", text: "Failed to load activities." });
    } finally {
      setIsLoading(false);
    }
  }, [db, classId]);

  // Load available cards
  const loadCards = useCallback(async () => {
    try {
      const cardsRef = collection(db, `classes/${classId}/cards`);
      const snapshot = await getDocs(cardsRef);
      const cardsData = snapshot.docs.map((doc) => {
        const d = doc.data();
        return {
          id: doc.id,
          name: d.title || d.name || doc.id,
          title: d.title || d.name || doc.id,
          imageURL: d.imageURL || "",
          ...d,
        };
      });
      setCards(cardsData);
    } catch (err) {
      console.error("Failed to load cards:", err);
    }
  }, [db, classId]);

  // Load available students for teacher code issuance (e.g., Probab/selJus)
  const loadStudents = useCallback(async () => {
    try {
      const studentsRef = collection(db, `classes/${classId}/students`);
      const snapshot = await getDocs(studentsRef);
      const list = snapshot.docs
        .map((doc) => {
          const d = doc.data() || {};
          return {
            id: doc.id,
            name: d.name || doc.id,
          };
        })
        .sort((a, b) => a.name.localeCompare(b.name));
      setStudents(list);
    } catch (err) {
      console.error("Failed to load students:", err);
    }
  }, [db, classId]);

  useEffect(() => {
    loadActivities();
    loadCards();
    loadStudents();
  }, [loadActivities, loadCards, loadStudents]);

  // Card lookup map
  const cardsMap = useMemo(() => {
    const map = new Map();
    cards.forEach((c) => map.set(c.id, c));
    return map;
  }, [cards]);

  const resetNewForm = () => {
    setNewFormData({
      sourceId: "",
      activityId: "",
      name: "",
      description: "",
      pointsAwarded: 10,
      rewardType: "points",
      cardId: "",
      isActive: true,
    });
  };

  // Add new activity
  const handleAddActivity = async (e) => {
    e.preventDefault();

    if (!newFormData.sourceId.trim() || !newFormData.activityId.trim()) {
      setMessage({ type: "error", text: "Source ID and Activity ID are required." });
      return;
    }

    if (
      (newFormData.rewardType === "card" || newFormData.rewardType === "both") &&
      !newFormData.cardId.trim()
    ) {
      setMessage({ type: "error", text: "Please select a card for card rewards." });
      return;
    }

    setIsSaving(true);
    try {
      await addActivityToCatalogue({
        db,
        classId,
        activity: {
          ...newFormData,
          pointsAwarded: Number(newFormData.pointsAwarded) || 0,
        },
      });

      setMessage({ type: "success", text: "Activity added successfully!" });
      resetNewForm();
      setIsAdding(false);
      await loadActivities();
    } catch (err) {
      console.error("Failed to add activity:", err);
      setMessage({
        type: "error",
        text: `Failed to add activity: ${err.message || "Unknown error"}`,
      });
    } finally {
      setIsSaving(false);
    }
  };

  // Open edit modal for an activity
  const handleStartEdit = (activity) => {
    setEditingActivity(activity);
    setEditFormData({
      name: activity.name || "",
      description: activity.description || "",
      pointsAwarded: Number(activity.pointsAwarded) || 0,
      rewardType: activity.rewardType || "points",
      cardId: activity.cardId || "",
      isActive: activity.isActive !== false,
    });
    setMessage(null);
  };

  // Save edits to existing activity
  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!editingActivity) return;

    if (
      (editFormData.rewardType === "card" || editFormData.rewardType === "both") &&
      !editFormData.cardId?.trim()
    ) {
      setMessage({ type: "error", text: "Please select a card for card rewards." });
      return;
    }

    setIsSaving(true);
    try {
      await updateActivityInCatalogue({
        db,
        classId,
        sourceId: editingActivity.sourceId,
        activityId: editingActivity.activityId,
        updates: {
          name: editFormData.name.trim() || `${editingActivity.sourceId}/${editingActivity.activityId}`,
          description: editFormData.description.trim(),
          pointsAwarded: Number(editFormData.pointsAwarded) || 0,
          rewardType: editFormData.rewardType,
          cardId:
            editFormData.rewardType === "points" ? null : editFormData.cardId,
          isActive: editFormData.isActive,
        },
      });

      setMessage({ type: "success", text: `Activity "${editFormData.name || editingActivity.activityId}" updated successfully!` });
      setEditingActivity(null);
      await loadActivities();
    } catch (err) {
      console.error("Failed to update activity:", err);
      setMessage({
        type: "error",
        text: `Failed to update activity: ${err.message || "Unknown error"}`,
      });
    } finally {
      setIsSaving(false);
    }
  };

  // Delete activity permanently
  const handleDeleteActivity = async (activity) => {
    const activityName = activity.name || `${activity.sourceId}/${activity.activityId}`;
    const confirmed = window.confirm(
      `Are you sure you want to permanently delete the activity "${activityName}"?\n\nStudents will no longer be able to redeem this code.`
    );
    if (!confirmed) return;

    setIsSaving(true);
    try {
      await deleteActivityFromCatalogue({
        db,
        classId,
        sourceId: activity.sourceId,
        activityId: activity.activityId,
      });

      setMessage({
        type: "success",
        text: `Activity "${activityName}" deleted successfully!`,
      });
      if (editingActivity?.id === activity.id) {
        setEditingActivity(null);
      }
      await loadActivities();
    } catch (err) {
      console.error("Failed to delete activity:", err);
      setMessage({
        type: "error",
        text: `Failed to delete activity: ${err.message || "Unknown error"}`,
      });
    } finally {
      setIsSaving(false);
    }
  };

  // Toggle active status
  const handleToggleActive = async (activity) => {
    try {
      await updateActivityInCatalogue({
        db,
        classId,
        sourceId: activity.sourceId,
        activityId: activity.activityId,
        updates: { isActive: !activity.isActive },
      });

      setMessage({
        type: "success",
        text: `Activity ${!activity.isActive ? "enabled" : "disabled"}.`,
      });
      await loadActivities();
    } catch (err) {
      console.error("Failed to toggle activity:", err);
      setMessage({
        type: "error",
        text: `Failed to update activity: ${err.message || "Unknown error"}`,
      });
    }
  };

  // Load predefined activity pack into editable bulk table
  const handleLoadPack = (packKeys) => {
    const existingKeys = new Set(activities.map((a) => `${a.sourceId}_${a.activityId}`));
    const merged = [];
    for (const key of packKeys) {
      const pack = PREDEFINED_ACTIVITY_PACKS[key];
      if (!pack) continue;
      for (const act of pack.activities) {
        merged.push({
          ...act,
          selected: true,
          existsInClass: existingKeys.has(`${act.sourceId}_${act.activityId}`),
        });
      }
    }
    setBulkRows(merged);
    setJsonImportOpen(false);
    setMessage(null);
  };

  const handleLoadJsonPack = () => {
    try {
      const parsed = JSON.parse(jsonImportText);
      const arr = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.activities) ? parsed.activities : null;
      if (!arr || arr.length === 0) {
        setMessage({ type: "error", text: "JSON must be a non-empty array of activities (or { activities: [...] })." });
        return;
      }
      const existingKeys = new Set(activities.map((a) => `${a.sourceId}_${a.activityId}`));
      const mapped = arr.map((item) => {
        const sourceId = String(item.sourceId || "").trim().slice(0, 6);
        const activityId = String(item.activityId || "").trim().slice(0, 6);
        return {
          sourceId,
          activityId,
          name: String(item.name || "").trim() || `${sourceId}/${activityId}`,
          description: String(item.description || "").trim(),
          pointsAwarded: Math.max(0, Number(item.pointsAwarded) || 0),
          rewardType: ["points", "card", "both"].includes(item.rewardType) ? item.rewardType : "points",
          cardId: String(item.cardId || "").trim(),
          isActive: item.isActive !== false,
          selected: true,
          existsInClass: existingKeys.has(`${sourceId}_${activityId}`),
        };
      });
      setBulkRows(mapped);
      setJsonImportOpen(false);
      setMessage(null);
    } catch (err) {
      setMessage({ type: "error", text: `Invalid JSON: ${err.message}` });
    }
  };

  const handleBulkRowChange = (idx, patch) => {
    setBulkRows((prev) =>
      prev.map((row, i) => (i === idx ? { ...row, ...patch } : row))
    );
  };

  const handleBulkSubmit = async () => {
    const selected = bulkRows.filter((r) => r.selected);
    if (selected.length === 0) {
      setMessage({ type: "error", text: "Select at least one activity to upload." });
      return;
    }

    setIsSaving(true);
    try {
      const { count } = await bulkAddActivitiesToCatalogue({
        db,
        classId,
        activities: selected,
      });
      setMessage({
        type: "success",
        text: `Uploaded ${count} activities to this class successfully!`,
      });
      setIsBulkOpen(false);
      setBulkRows([]);
      await loadActivities();
    } catch (err) {
      console.error("Bulk upload failed:", err);
      setMessage({
        type: "error",
        text: `Bulk upload failed: ${err.message || "Unknown error"}`,
      });
    } finally {
      setIsSaving(false);
    }
  };

  const selectedBulkRows = useMemo(() => bulkRows.filter((r) => r.selected), [bulkRows]);
  const selectedBulkTotalPoints = useMemo(
    () => selectedBulkRows.reduce((sum, r) => sum + (Number(r.pointsAwarded) || 0), 0),
    [selectedBulkRows]
  );

  const generatedStudentCode = useMemo(() => {
    if (!codeTargetActivity || !selectedStudentId) return "";
    try {
      return generateRewardCode(
        selectedStudentId,
        codeTargetActivity.sourceId,
        codeTargetActivity.activityId
      );
    } catch {
      return "";
    }
  }, [codeTargetActivity, selectedStudentId]);

  // Distinct Source IDs with counts & total points for filtering
  const sourceOptions = useMemo(() => {
    const map = new Map();
    for (const act of activities) {
      const src = act.sourceId || "(no source)";
      const cur = map.get(src) || { sourceId: src, count: 0, totalPoints: 0 };
      cur.count += 1;
      cur.totalPoints += Number(act.pointsAwarded) || 0;
      map.set(src, cur);
    }
    return Array.from(map.values()).sort((a, b) => a.sourceId.localeCompare(b.sourceId));
  }, [activities]);

  // Keep filter valid if all activities of a source are deleted
  const effectiveSourceFilter =
    selectedSourceFilter !== "ALL" && !sourceOptions.some((s) => s.sourceId === selectedSourceFilter)
      ? "ALL"
      : selectedSourceFilter;

  const filteredActivities = useMemo(() => {
    if (effectiveSourceFilter === "ALL") return activities;
    return activities.filter((a) => (a.sourceId || "(no source)") === effectiveSourceFilter);
  }, [activities, effectiveSourceFilter]);

  const filteredTotalPoints = useMemo(
    () => filteredActivities.reduce((sum, a) => sum + (Number(a.pointsAwarded) || 0), 0),
    [filteredActivities]
  );

  if (isLoading) {
    return (
      <div style={{ padding: 16, textAlign: "center", color: "#6b7280" }}>
        Loading activity catalogue...
      </div>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
        <div>
          <h3 style={{ margin: 0, fontSize: 18, fontWeight: 700, color: "#1f2937" }}>
            Activity Catalogue
          </h3>
          <p style={{ margin: "2px 0 0", fontSize: 13, color: "#6b7280" }}>
            Manage activities, points, and card rewards claimable with codes.
          </p>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button
            type="button"
            onClick={() => {
              const next = !isBulkOpen;
              setIsBulkOpen(next);
              if (next) {
                setIsAdding(false);
                setEditingActivity(null);
              }
            }}
            style={{
              padding: "8px 14px",
              background: isBulkOpen ? "#64748b" : "#0f766e",
              color: "#ffffff",
              border: "none",
              borderRadius: 8,
              cursor: "pointer",
              fontSize: 13,
              fontWeight: 700,
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
            }}
          >
            {isBulkOpen ? "✕ Close Bulk" : "📦 Bulk Upload / Presets"}
          </button>
          <button
            type="button"
            onClick={() => {
              const next = !isAdding;
              setIsAdding(next);
              if (next) {
                setEditingActivity(null);
                setIsBulkOpen(false);
              }
            }}
            style={{
              padding: "8px 16px",
              background: isAdding ? "#64748b" : "#2563eb",
              color: "#ffffff",
              border: "none",
              borderRadius: 8,
              cursor: "pointer",
              fontSize: 13,
              fontWeight: 700,
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
            }}
          >
            {isAdding ? "✕ Cancel" : "+ Add Activity"}
          </button>
        </div>
      </div>

      {/* Message Banner */}
      {message && (
        <div
          style={{
            padding: "10px 14px",
            borderRadius: 8,
            fontSize: 13,
            fontWeight: 600,
            background:
              message.type === "success"
                ? "#dcfce7"
                : message.type === "error"
                  ? "#fee2e2"
                  : "#dbeafe",
            color:
              message.type === "success"
                ? "#166534"
                : message.type === "error"
                  ? "#991b1b"
                  : "#1e40af",
            border: `1px solid ${
              message.type === "success"
                ? "#bbf7d0"
                : message.type === "error"
                  ? "#fecaca"
                  : "#93c5fd"
            }`,
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <span>{message.text}</span>
          <button
            type="button"
            onClick={() => setMessage(null)}
            style={{
              background: "transparent",
              border: "none",
              color: "inherit",
              cursor: "pointer",
              fontWeight: 800,
            }}
          >
            ✕
          </button>
        </div>
      )}

      {/* Teacher Student Code Modal / Overlay */}
      <CatalogueCodeGeneratorModal
        activity={codeTargetActivity}
        students={students}
        selectedStudentId={selectedStudentId}
        onSelectStudent={(nextId) => {
          setSelectedStudentId(nextId);
          setCopiedStudentCode(false);
        }}
        generatedCode={generatedStudentCode}
        copied={copiedStudentCode}
        onCopy={() => {
          if (navigator.clipboard?.writeText) {
            navigator.clipboard.writeText(generatedStudentCode).then(() => setCopiedStudentCode(true));
          }
        }}
        onClose={() => {
          setCodeTargetActivity(null);
          setCopiedStudentCode(false);
        }}
      />

      {/* Bulk Upload Panel */}
      {isBulkOpen && (
        <CatalogueBulkUploadPanel
          bulkRows={bulkRows}
          selectedBulkRows={selectedBulkRows}
          selectedBulkTotalPoints={selectedBulkTotalPoints}
          jsonImportOpen={jsonImportOpen}
          jsonImportText={jsonImportText}
          cards={cards}
          isSaving={isSaving}
          onToggleJsonImport={() => setJsonImportOpen((v) => !v)}
          onChangeJsonImportText={setJsonImportText}
          onLoadPack={handleLoadPack}
          onLoadJsonPack={handleLoadJsonPack}
          onSelectAll={() => setBulkRows((prev) => prev.map((r) => ({ ...r, selected: true })))}
          onSelectNone={() => setBulkRows((prev) => prev.map((r) => ({ ...r, selected: false })))}
          onRowChange={handleBulkRowChange}
          onSubmit={handleBulkSubmit}
        />
      )}

      {/* Edit Activity Modal / Overlay */}
      {editingActivity && (
        <CatalogueActivityForm
          mode="edit"
          activity={editingActivity}
          formData={editFormData}
          setFormData={setEditFormData}
          cards={cards}
          isSaving={isSaving}
          onSubmit={handleSaveEdit}
          onCancel={() => setEditingActivity(null)}
        />
      )}

      {/* Add New Activity Form */}
      {isAdding && (
        <CatalogueActivityForm
          mode="create"
          formData={newFormData}
          setFormData={setNewFormData}
          cards={cards}
          isSaving={isSaving}
          onSubmit={handleAddActivity}
        />
      )}

      {/* Source Filter Bar */}
      {activities.length > 0 && (
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: 10,
            padding: "10px 14px",
            background: "#f8fafc",
            border: "1px solid #e2e8f0",
            borderRadius: 10,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <label
              htmlFor="activitySourceFilter"
              style={{ fontSize: 13, fontWeight: 700, color: "#1e293b" }}
            >
              Source:
            </label>
            <select
              id="activitySourceFilter"
              value={effectiveSourceFilter}
              onChange={(e) => setSelectedSourceFilter(e.target.value)}
              style={{
                padding: "6px 10px",
                border: "1px solid #cbd5e1",
                borderRadius: 6,
                fontSize: 13,
                fontWeight: 600,
                background: "#ffffff",
                color: "#0f172a",
                minWidth: 190,
              }}
            >
              <option value="ALL">
                All sources ({activities.length})
              </option>
              {sourceOptions.map((opt) => (
                <option key={opt.sourceId} value={opt.sourceId}>
                  {opt.sourceId} ({opt.count} · {opt.totalPoints} pts)
                </option>
              ))}
            </select>
          </div>
          <div style={{ fontSize: 12, fontWeight: 600, color: "#475569" }}>
            Showing <strong>{filteredActivities.length}</strong> of {activities.length} activities ·{" "}
            <strong>{filteredTotalPoints} pts</strong>
          </div>
        </div>
      )}

      {/* Activities List */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fill, minmax(320px, 1fr))",
          gap: 14,
        }}
      >
        {filteredActivities.length === 0 ? (
          <div
            style={{
              gridColumn: "1 / -1",
              textAlign: "center",
              color: "#9ca3af",
              padding: "36px 16px",
              background: "#f9fafb",
              borderRadius: 12,
              border: "1px dashed #d1d5db",
            }}
          >
            {activities.length === 0
              ? 'No activities created yet. Click "+ Add Activity" above to register an activity.'
              : "No activities match the selected source."}
          </div>
        ) : (
          filteredActivities.map((activity) => {
            const linkedCard = activity.cardId ? cardsMap.get(activity.cardId) : null;
            const cardDisplayName = linkedCard
              ? linkedCard.title || linkedCard.name
              : activity.cardId || null;

            return (
              <div
                key={activity.id}
                style={{
                  border: `1px solid ${activity.isActive ? "#e2e8f0" : "#f1f5f9"}`,
                  borderRadius: 12,
                  padding: 14,
                  background: activity.isActive ? "#ffffff" : "#f8fafc",
                  boxShadow: activity.isActive ? "0 2px 6px rgba(0,0,0,0.04)" : "none",
                  opacity: activity.isActive ? 1 : 0.65,
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "space-between",
                  gap: 12,
                }}
              >
                <div>
                  {/* Top Bar: Title & Status Badge */}
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
                    <div style={{ fontSize: 15, fontWeight: 700, color: "#0f172a", lineHeight: 1.3 }}>
                      {activity.name || `${activity.sourceId}/${activity.activityId}`}
                    </div>
                    <span
                      style={{
                        padding: "2px 8px",
                        borderRadius: 12,
                        fontSize: 11,
                        fontWeight: 700,
                        background: activity.isActive ? "#dcfce7" : "#f1f5f9",
                        color: activity.isActive ? "#166534" : "#64748b",
                        border: `1px solid ${activity.isActive ? "#bbf7d0" : "#e2e8f0"}`,
                        whiteSpace: "nowrap",
                      }}
                    >
                      {activity.isActive ? "Active" : "Disabled"}
                    </span>
                  </div>

                  {/* Source and Activity ID Code */}
                  <div
                    style={{
                      fontSize: 11,
                      color: "#64748b",
                      marginTop: 4,
                      fontFamily: "monospace",
                      background: "#f1f5f9",
                      display: "inline-block",
                      padding: "2px 6px",
                      borderRadius: 4,
                    }}
                  >
                    {activity.sourceId} → {activity.activityId}
                  </div>

                  {/* Description */}
                  {activity.description && (
                    <div
                      style={{
                        fontSize: 12,
                        color: "#475569",
                        marginTop: 8,
                        lineHeight: 1.45,
                      }}
                    >
                      {activity.description}
                    </div>
                  )}

                  {/* Rewards Breakdown */}
                  <div
                    style={{
                      marginTop: 10,
                      padding: "8px 10px",
                      background: "#f8fafc",
                      borderRadius: 8,
                      border: "1px solid #e2e8f0",
                      fontSize: 12,
                      display: "flex",
                      flexDirection: "column",
                      gap: 4,
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <span style={{ color: "#64748b", fontWeight: 600 }}>Points:</span>
                      <strong style={{ color: "#0f172a" }}>+{activity.pointsAwarded || 0} pts</strong>
                    </div>

                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <span style={{ color: "#64748b", fontWeight: 600 }}>Reward Type:</span>
                      <span
                        style={{
                          textTransform: "capitalize",
                          fontWeight: 700,
                          color:
                            activity.rewardType === "card"
                              ? "#7c3aed"
                              : activity.rewardType === "both"
                                ? "#0284c7"
                                : "#059669",
                        }}
                      >
                        {activity.rewardType || "points"}
                      </span>
                    </div>

                    {(activity.rewardType === "card" || activity.rewardType === "both") && (
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 6,
                          paddingTop: 4,
                          borderTop: "1px dashed #e2e8f0",
                          color: "#6b21a8",
                          fontWeight: 600,
                        }}
                      >
                        <span>🃏</span>
                        <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          Card: <strong>{cardDisplayName || "No card linked"}</strong>
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Action Buttons */}
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr", gap: 6, marginTop: 4 }}>
                  {/* Issue Code button */}
                  <button
                    type="button"
                    onClick={() => {
                      setCodeTargetActivity(activity);
                      setCopiedStudentCode(false);
                    }}
                    style={{
                      padding: "6px 6px",
                      background: "#f0fdfa",
                      color: "#0f766e",
                      border: "1px solid #99f6e4",
                      borderRadius: 6,
                      cursor: "pointer",
                      fontSize: 12,
                      fontWeight: 700,
                    }}
                    title="Generate redeemable code for a specific student"
                  >
                    🔑 Code
                  </button>

                  {/* Edit button */}
                  <button
                    type="button"
                    onClick={() => handleStartEdit(activity)}
                    style={{
                      padding: "6px 8px",
                      background: "#eff6ff",
                      color: "#1d4ed8",
                      border: "1px solid #bfdbfe",
                      borderRadius: 6,
                      cursor: "pointer",
                      fontSize: 12,
                      fontWeight: 700,
                    }}
                    title="Edit activity points, reward type, card or description"
                  >
                    ✏️ Edit
                  </button>

                  {/* Enable / Disable toggle button */}
                  <button
                    type="button"
                    onClick={() => handleToggleActive(activity)}
                    style={{
                      padding: "6px 8px",
                      background: activity.isActive ? "#fef2f2" : "#f0fdf4",
                      color: activity.isActive ? "#b91c1c" : "#15803d",
                      border: `1px solid ${activity.isActive ? "#fecaca" : "#bbf7d0"}`,
                      borderRadius: 6,
                      cursor: "pointer",
                      fontSize: 12,
                      fontWeight: 700,
                    }}
                    title={activity.isActive ? "Disable code redemption" : "Enable code redemption"}
                  >
                    {activity.isActive ? "Disable" : "Enable"}
                  </button>

                  {/* Delete button */}
                  <button
                    type="button"
                    onClick={() => handleDeleteActivity(activity)}
                    style={{
                      padding: "6px 8px",
                      background: "#ffffff",
                      color: "#dc2626",
                      border: "1px solid #fca5a5",
                      borderRadius: 6,
                      cursor: "pointer",
                      fontSize: 12,
                      fontWeight: 700,
                    }}
                    title="Permanently delete this activity"
                  >
                    🗑️ Delete
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
