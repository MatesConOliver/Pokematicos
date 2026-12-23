import React from "react";
import { PREDEFINED_ACTIVITY_PACKS } from "../../../constants/activityPacks.js";

export function CatalogueBulkUploadPanel({
  bulkRows,
  selectedBulkRows,
  selectedBulkTotalPoints,
  jsonImportOpen,
  jsonImportText,
  cards,
  isSaving,
  onToggleJsonImport,
  onChangeJsonImportText,
  onLoadPack,
  onLoadJsonPack,
  onSelectAll,
  onSelectNone,
  onRowChange,
  onSubmit,
}) {
  return (
    <div
      style={{
        border: "2px solid #0f766e",
        borderRadius: 14,
        padding: 16,
        background: "#f8fafc",
        display: "flex",
        flexDirection: "column",
        gap: 12,
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
        <div>
          <h4 style={{ margin: 0, fontSize: 15, fontWeight: 800, color: "#0f172a" }}>
            📦 Bulk Upload Activities to Selected Class
          </h4>
          <div style={{ fontSize: 12, color: "#475569" }}>
            Paste JSON, adjust points/cards if needed, and upload in one batch.
          </div>
        </div>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {Object.values(PREDEFINED_ACTIVITY_PACKS).map((pack) => (
            <button
              key={pack.id}
              type="button"
              onClick={() => onLoadPack([pack.id])}
              style={{
                padding: "7px 12px",
                background: "#eff6ff",
                color: "#1d4ed8",
                border: "1px solid #bfdbfe",
                borderRadius: 6,
                cursor: "pointer",
                fontSize: 12,
                fontWeight: 700,
              }}
            >
              {pack.label || pack.id}
            </button>
          ))}
          <button
            type="button"
            onClick={onToggleJsonImport}
            style={{
              padding: "7px 12px",
              background: "#ffffff",
              color: "#334155",
              border: "1px solid #cbd5e1",
              borderRadius: 6,
              cursor: "pointer",
              fontSize: 12,
              fontWeight: 700,
            }}
          >
            {jsonImportOpen ? "Hide JSON" : "Paste JSON"}
          </button>
        </div>
      </div>

      {jsonImportOpen && (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <textarea
            value={jsonImportText}
            onChange={(e) => onChangeJsonImportText(e.target.value)}
            placeholder='[{"sourceId":"Estadi","activityId":"expMue","name":"...","pointsAwarded":1,"rewardType":"points"}]'
            style={{
              width: "100%",
              minHeight: 88,
              padding: 10,
              borderRadius: 6,
              border: "1px solid #cbd5e1",
              fontFamily: "monospace",
              fontSize: 12,
              background: "#ffffff",
            }}
          />
          <div>
            <button
              type="button"
              onClick={onLoadJsonPack}
              style={{
                padding: "7px 14px",
                background: "#334155",
                color: "#ffffff",
                border: "none",
                borderRadius: 6,
                cursor: "pointer",
                fontSize: 12,
                fontWeight: 700,
              }}
            >
              Parse JSON into Preview
            </button>
          </div>
        </div>
      )}

      {bulkRows.length > 0 && (
        <>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
            <div style={{ display: "flex", gap: 10, alignItems: "center", fontSize: 12 }}>
              <button
                type="button"
                onClick={onSelectAll}
                style={{ background: "none", border: "none", color: "#2563eb", cursor: "pointer", fontWeight: 700, padding: 0 }}
              >
                Select all
              </button>
              <button
                type="button"
                onClick={onSelectNone}
                style={{ background: "none", border: "none", color: "#64748b", cursor: "pointer", fontWeight: 700, padding: 0 }}
              >
                Select none
              </button>
              <span style={{ color: "#334155", fontWeight: 700 }}>
                {selectedBulkRows.length}/{bulkRows.length} selected · Total: {selectedBulkTotalPoints} pts
              </span>
            </div>
            <button
              type="button"
              disabled={isSaving || selectedBulkRows.length === 0}
              onClick={onSubmit}
              style={{
                padding: "8px 16px",
                background: "#10b981",
                color: "#ffffff",
                border: "none",
                borderRadius: 6,
                cursor: isSaving || selectedBulkRows.length === 0 ? "not-allowed" : "pointer",
                fontSize: 13,
                fontWeight: 700,
                opacity: isSaving || selectedBulkRows.length === 0 ? 0.65 : 1,
              }}
            >
              {isSaving ? "Uploading..." : `Upload ${selectedBulkRows.length} Activities to Class`}
            </button>
          </div>

          <div style={{ maxHeight: 380, overflow: "auto", border: "1px solid #e2e8f0", borderRadius: 8, background: "#ffffff" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
              <thead>
                <tr style={{ background: "#f1f5f9", textAlign: "left", color: "#334155" }}>
                  <th style={{ padding: "8px 6px" }}>Use</th>
                  <th style={{ padding: "8px 6px" }}>ID</th>
                  <th style={{ padding: "8px 6px" }}>Name</th>
                  <th style={{ padding: "8px 6px", width: 72 }}>Pts</th>
                  <th style={{ padding: "8px 6px", width: 112 }}>Reward</th>
                  <th style={{ padding: "8px 6px" }}>Card</th>
                  <th style={{ padding: "8px 6px" }}>Active</th>
                </tr>
              </thead>
              <tbody>
                {bulkRows.map((row, idx) => (
                  <tr key={`${row.sourceId}_${row.activityId}_${idx}`} style={{ borderTop: "1px solid #e2e8f0" }}>
                    <td style={{ padding: "6px" }}>
                      <input
                        type="checkbox"
                        checked={row.selected}
                        onChange={(e) => onRowChange(idx, { selected: e.target.checked })}
                      />
                    </td>
                    <td style={{ padding: "6px", fontFamily: "monospace", whiteSpace: "nowrap" }}>
                      {row.sourceId}/{row.activityId}
                      {row.existsInClass && (
                        <span
                          title="Already exists in this class and will be updated"
                          style={{
                            marginLeft: 4,
                            fontSize: 10,
                            background: "#fef3c7",
                            color: "#92400e",
                            padding: "1px 4px",
                            borderRadius: 4,
                            fontFamily: "sans-serif",
                          }}
                        >
                          update
                        </span>
                      )}
                    </td>
                    <td style={{ padding: "6px" }}>
                      <input
                        type="text"
                        value={row.name}
                        onChange={(e) => onRowChange(idx, { name: e.target.value })}
                        style={{ width: "100%", minWidth: 160, padding: "4px 6px", border: "1px solid #cbd5e1", borderRadius: 4, fontSize: 12 }}
                      />
                    </td>
                    <td style={{ padding: "6px" }}>
                      <input
                        type="number"
                        min="0"
                        value={row.pointsAwarded}
                        onChange={(e) => onRowChange(idx, { pointsAwarded: Math.max(0, Number(e.target.value) || 0) })}
                        style={{ width: 62, padding: "4px 6px", border: "1px solid #cbd5e1", borderRadius: 4, fontSize: 12 }}
                      />
                    </td>
                    <td style={{ padding: "6px" }}>
                      <select
                        value={row.rewardType}
                        onChange={(e) =>
                          onRowChange(idx, {
                            rewardType: e.target.value,
                            cardId: e.target.value === "points" ? "" : row.cardId,
                          })
                        }
                        style={{ width: "100%", padding: "4px 6px", border: "1px solid #cbd5e1", borderRadius: 4, fontSize: 12 }}
                      >
                        <option value="points">Points</option>
                        <option value="card">Card</option>
                        <option value="both">Both</option>
                      </select>
                    </td>
                    <td style={{ padding: "6px" }}>
                      {row.rewardType === "points" ? (
                        <span style={{ color: "#94a3b8" }}>—</span>
                      ) : (
                        <select
                          value={row.cardId}
                          onChange={(e) => onRowChange(idx, { cardId: e.target.value })}
                          style={{
                            width: "100%",
                            minWidth: 120,
                            padding: "4px 6px",
                            border: !row.cardId ? "1px solid #ef4444" : "1px solid #cbd5e1",
                            borderRadius: 4,
                            fontSize: 12,
                          }}
                        >
                          <option value="">-- Choose card --</option>
                          {cards.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.title || c.name}
                            </option>
                          ))}
                        </select>
                      )}
                    </td>
                    <td style={{ padding: "6px", textAlign: "center" }}>
                      <input
                        type="checkbox"
                        checked={row.isActive}
                        onChange={(e) => onRowChange(idx, { isActive: e.target.checked })}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
