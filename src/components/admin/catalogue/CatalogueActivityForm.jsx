import React from "react";

export function CatalogueActivityForm({
  mode,
  activity,
  formData,
  setFormData,
  cards,
  isSaving,
  onSubmit,
  onCancel,
}) {
  const isEdit = mode === "edit";
  const borderColor = isEdit ? "#cbd5e1" : "#d1d5db";
  const labelStyle = isEdit
    ? { display: "block", fontSize: 12, fontWeight: 700, color: "#1e293b", marginBottom: 4 }
    : { display: "block", fontSize: 12, fontWeight: 600, marginBottom: 4 };
  const inputStyle = {
    width: "100%",
    padding: "8px 12px",
    border: `1px solid ${borderColor}`,
    borderRadius: 6,
    fontSize: 13,
    background: "#ffffff",
  };

  const fields = (
    <>
      {!isEdit && (
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
          <div>
            <label style={labelStyle}>Source ID *</label>
            <input
              type="text"
              placeholder="e.g., mathquest"
              value={formData.sourceId}
              onChange={(e) => setFormData({ ...formData, sourceId: e.target.value })}
              maxLength={6}
              style={inputStyle}
            />
          </div>
          <div>
            <label style={labelStyle}>Activity ID *</label>
            <input
              type="text"
              placeholder="e.g., algebra_01"
              value={formData.activityId}
              onChange={(e) => setFormData({ ...formData, activityId: e.target.value })}
              maxLength={6}
              style={inputStyle}
            />
          </div>
        </div>
      )}

      <div>
        <label style={labelStyle}>Display Name</label>
        <input
          type="text"
          placeholder="e.g., Algebra Challenge 1"
          value={formData.name}
          onChange={(e) => setFormData({ ...formData, name: e.target.value })}
          style={inputStyle}
        />
      </div>

      <div>
        <label style={labelStyle}>Description</label>
        <textarea
          placeholder="Brief description of the activity"
          value={formData.description}
          onChange={(e) => setFormData({ ...formData, description: e.target.value })}
          style={{
            ...inputStyle,
            minHeight: 50,
            fontFamily: "inherit",
          }}
        />
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        <div>
          <label style={labelStyle}>Points Awarded</label>
          <input
            type="number"
            min="0"
            value={formData.pointsAwarded}
            onChange={(e) => setFormData({ ...formData, pointsAwarded: Number(e.target.value) })}
            style={inputStyle}
          />
        </div>

        <div>
          <label style={labelStyle}>Reward Type</label>
          <select
            value={formData.rewardType}
            onChange={(e) =>
              setFormData({
                ...formData,
                rewardType: e.target.value,
                cardId: e.target.value === "points" ? "" : formData.cardId,
              })
            }
            style={inputStyle}
          >
            <option value="points">Points Only</option>
            <option value="card">Card Only</option>
            <option value="both">Points & Card</option>
          </select>
        </div>
      </div>

      {(formData.rewardType === "card" || formData.rewardType === "both") && (
        <div>
          <label style={labelStyle}>Select Reward Card *</label>
          <select
            value={formData.cardId}
            onChange={(e) => setFormData({ ...formData, cardId: e.target.value })}
            style={{
              width: "100%",
              padding: "8px 12px",
              border: !formData.cardId ? "2px solid #ef4444" : `1px solid ${borderColor}`,
              borderRadius: 6,
              fontSize: 13,
              backgroundColor: "#ffffff",
            }}
          >
            <option value="">-- Choose a card --</option>
            {cards.length === 0 ? (
              <option disabled>No cards available in this class</option>
            ) : (
              cards.map((card) => (
                <option key={card.id} value={card.id}>
                  {card.title || card.name}
                </option>
              ))
            )}
          </select>
          {cards.length === 0 && (
            <div style={{ fontSize: 12, color: "#dc2626", marginTop: 4 }}>
              ⚠️ No cards found. Create cards in the Card Library first.
            </div>
          )}
        </div>
      )}
    </>
  );

  if (isEdit) {
    return (
      <div
        style={{
          border: "2px solid #3b82f6",
          borderRadius: 14,
          padding: 18,
          background: "#eff6ff",
          boxShadow: "0 10px 25px -5px rgba(59, 130, 246, 0.15)",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
          <div>
            <span style={{ fontSize: 11, fontWeight: 700, textTransform: "uppercase", color: "#2563eb", letterSpacing: "0.05em" }}>
              Editing Activity
            </span>
            <h4 style={{ margin: "2px 0 0", fontSize: 16, fontWeight: 800, color: "#1e3a8a" }}>
              {activity.name || `${activity.sourceId}/${activity.activityId}`}
            </h4>
            <span style={{ fontSize: 12, color: "#64748b", fontFamily: "monospace" }}>
              {activity.sourceId} → {activity.activityId}
            </span>
          </div>
          <button
            type="button"
            onClick={onCancel}
            style={{
              background: "#ffffff",
              border: "1px solid #cbd5e1",
              borderRadius: 6,
              padding: "4px 10px",
              cursor: "pointer",
              fontSize: 12,
              fontWeight: 600,
              color: "#475569",
            }}
          >
            Cancel
          </button>
        </div>

        <form onSubmit={onSubmit} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {fields}

          <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 4 }}>
            <input
              type="checkbox"
              id="editIsActive"
              checked={formData.isActive}
              onChange={(e) => setFormData({ ...formData, isActive: e.target.checked })}
              style={{ accentColor: "#2563eb", width: 16, height: 16 }}
            />
            <label htmlFor="editIsActive" style={{ fontSize: 13, fontWeight: 600, color: "#1e293b", cursor: "pointer" }}>
              Active (available for redemption)
            </label>
          </div>

          <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", marginTop: 8 }}>
            <button
              type="button"
              onClick={onCancel}
              style={{
                padding: "9px 16px",
                background: "#ffffff",
                color: "#475569",
                border: "1px solid #cbd5e1",
                borderRadius: 6,
                cursor: "pointer",
                fontSize: 13,
                fontWeight: 600,
              }}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              style={{
                padding: "9px 20px",
                background: "#2563eb",
                color: "#ffffff",
                border: "none",
                borderRadius: 6,
                cursor: isSaving ? "not-allowed" : "pointer",
                fontSize: 13,
                fontWeight: 700,
                opacity: isSaving ? 0.7 : 1,
              }}
            >
              {isSaving ? "Saving..." : "Save Changes"}
            </button>
          </div>
        </form>
      </div>
    );
  }

  return (
    <form
      onSubmit={onSubmit}
      style={{
        border: "1px solid #e5e7eb",
        borderRadius: 12,
        padding: 16,
        background: "#f9fafb",
        display: "flex",
        flexDirection: "column",
        gap: 12,
      }}
    >
      <h4 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: "#1f2937" }}>
        Add New Activity
      </h4>

      {fields}

      <button
        type="submit"
        disabled={isSaving}
        style={{
          padding: "10px 16px",
          background: "#10b981",
          color: "#ffffff",
          border: "none",
          borderRadius: 6,
          cursor: isSaving ? "not-allowed" : "pointer",
          fontSize: 13,
          fontWeight: 700,
          opacity: isSaving ? 0.7 : 1,
        }}
      >
        {isSaving ? "Saving..." : "Add Activity"}
      </button>
    </form>
  );
}
