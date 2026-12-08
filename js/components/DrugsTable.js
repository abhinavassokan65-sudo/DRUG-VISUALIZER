/**
 * Known Drugs & Bioactives Table
 * Supports multi-column sorting (defaults Approved first, phase descending),
 * filter chips (All, Approved, In trials, Inhibitors, Agonists, Lipinski Pass),
 * instant text search, and one-click CSV export.
 */
import { escapeHtml, pchemblToAffinity } from "../lipinski.js";
import { Icons } from "./Icons.js";

export function mountDrugsTable(container, drugs = [], options = {}) {
  const { selectedDrugId = null, sourceMode = "mechanisms", onSelectDrug } = options;

  let filterChip = "all";
  let searchText = "";
  let sortCol = "max_phase";
  let sortDir = "desc";

  function getFilteredSorted() {
    const q = searchText.trim().toLowerCase();
    const filtered = drugs.filter((d) => {
      if (filterChip === "approved" && (d.max_phase || 0) < 4) return false;
      if (filterChip === "trials" && !((d.max_phase || 0) > 0 && (d.max_phase || 0) < 4)) return false;
      if (filterChip === "inhibitor" && !(d.action_type || "").toUpperCase().includes("INHIB") && !(d.action_type || "").toUpperCase().includes("ANTAG") && !(d.action_type || "").toUpperCase().includes("BLOCK")) return false;
      if (filterChip === "agonist" && !(d.action_type || "").toUpperCase().includes("AGON") && !(d.action_type || "").toUpperCase().includes("ACTIV")) return false;
      if (filterChip === "lipinski" && d.lipinski?.passes !== true) return false;

      if (q) {
        const hay = `${d.name || ""} ${d.chembl_id || ""} ${d.mechanism || ""} ${d.action_type || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    filtered.sort((a, b) => {
      let va = a[sortCol];
      let vb = b[sortCol];
      if (sortCol === "lipinski") {
        va = a.lipinski?.passes === true ? 2 : a.lipinski?.passes === false ? 1 : 0;
        vb = b.lipinski?.passes === true ? 2 : b.lipinski?.passes === false ? 1 : 0;
      }
      if (va == null && vb == null) return 0;
      if (va == null) return 1;
      if (vb == null) return -1;
      if (typeof va === "string") {
        return sortDir === "asc" ? va.localeCompare(vb) : vb.localeCompare(va);
      }
      const diff = Number(va) - Number(vb);
      if (diff !== 0) return sortDir === "asc" ? diff : -diff;
      return (b.pchembl || 0) - (a.pchembl || 0);
    });

    return filtered;
  }

  function exportCsv(rows) {
    const cols = ["Name", "ChEMBL_ID", "Max_Phase", "Action_Type", "Mechanism", "pChEMBL", "MW", "ALogP", "HBD", "HBA", "TPSA", "Lipinski_Pass", "SMILES"];
    const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const lines = [
      cols.join(","),
      ...rows.map((d) =>
        [
          d.name,
          d.chembl_id,
          d.max_phase ?? 0,
          d.action_type,
          d.mechanism,
          d.pchembl ?? "",
          d.mw ?? "",
          d.alogp ?? "",
          d.hbd ?? "",
          d.hba ?? "",
          d.psa ?? "",
          d.lipinski?.passes ?? "",
          d.smiles ?? "",
        ]
          .map(esc)
          .join(",")
      ),
    ];
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "known_drugs_export.csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1500);
  }

  function phaseBadge(d) {
    const p = Number(d.max_phase || 0);
    if (p >= 4) return `<span class="badge badge-approved">Approved</span>`;
    if (p >= 1) return `<span class="badge badge-trial">Phase ${p}</span>`;
    if (d.pchembl) return `<span class="badge badge-ligand">pChEMBL ${d.pchembl}</span>`;
    return `<span class="badge badge-protein">Preclinical</span>`;
  }

  function render() {
    const rows = getFilteredSorted();
    const chips = [
      ["all", `All (${drugs.length})`],
      ["approved", `Approved (${drugs.filter((d) => (d.max_phase || 0) >= 4).length})`],
      ["trials", "In Trials"],
      ["inhibitor", "Inhibitors / Blockers"],
      ["agonist", "Agonists / Activators"],
      ["lipinski", "Lipinski Pass"],
    ];

    container.innerHTML = `
      <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;margin-bottom:12px;">
        <div class="chip-group" style="margin-top:0;">
          ${chips
            .map(
              ([id, label]) =>
                `<button type="button" class="chip-btn ${filterChip === id ? "active" : ""}" data-chip="${id}">${label}</button>`
            )
            .join("")}
        </div>
        <div style="display:flex;gap:8px;align-items:center;">
          <input type="search" data-drug-search value="${escapeHtml(searchText)}" placeholder="Filter drugs or mechanism…"
            aria-label="Filter drugs table"
            style="padding:6px 10px;border:1px solid var(--border-strong);border-radius:var(--radius-sm);background:var(--bg-surface);font-size:0.84rem;min-width:200px;"/>
          <button type="button" class="btn btn-sm" data-export-csv>${Icons.download} CSV</button>
        </div>
      </div>
      ${
        sourceMode === "bioactivities"
          ? `<div class="warning-banner">No clinical mechanism records found for this target; displaying potent ChEMBL bioactivities (pChEMBL &ge; 7.0, i.e., &le; 100 nM).</div>`
          : ""
      }
      ${
        rows.length === 0
          ? `<div style="padding:24px;text-align:center;color:var(--text-muted);border:1px dashed var(--border-subtle);border-radius:var(--radius-sm);">No matching drugs or ligands for the current filter.</div>`
          : `
          <div class="table-scroll">
            <table class="data-table">
              <thead>
                <tr>
                  <th data-sort="name">Compound ${sortCol === "name" ? (sortDir === "asc" ? "▲" : "▼") : ""}</th>
                  <th data-sort="max_phase">Status / Phase ${sortCol === "max_phase" ? (sortDir === "asc" ? "▲" : "▼") : ""}</th>
                  <th data-sort="action_type">Mechanism / Action ${sortCol === "action_type" ? (sortDir === "asc" ? "▲" : "▼") : ""}</th>
                  <th data-sort="mw">MW (Da) ${sortCol === "mw" ? (sortDir === "asc" ? "▲" : "▼") : ""}</th>
                  <th data-sort="alogp">LogP ${sortCol === "alogp" ? (sortDir === "asc" ? "▲" : "▼") : ""}</th>
                  <th data-sort="lipinski">Rule of 5 ${sortCol === "lipinski" ? (sortDir === "asc" ? "▲" : "▼") : ""}</th>
                </tr>
              </thead>
              <tbody>
                ${rows
                  .map(
                    (d) => `
                  <tr data-drug-id="${escapeHtml(d.chembl_id)}" class="${selectedDrugId === d.chembl_id ? "selected-row" : ""}" tabindex="0">
                    <td>
                      <div style="font-weight:600;">${escapeHtml(d.name)}</div>
                      <div class="mono" style="color:var(--text-muted);font-size:0.75rem;">${escapeHtml(d.chembl_id)}${d.pchembl ? ` • ~${pchemblToAffinity(d.pchembl)}` : ""}</div>
                    </td>
                    <td>${phaseBadge(d)}</td>
                    <td>
                      <div style="font-size:0.82rem;font-weight:600;">${escapeHtml(d.action_type || "MODULATOR")}</div>
                      <div style="font-size:0.78rem;color:var(--text-secondary);max-width:250px;">${escapeHtml(d.mechanism || "")}</div>
                    </td>
                    <td class="mono">${d.mw != null ? Number(d.mw).toFixed(1) : "—"}</td>
                    <td class="mono">${d.alogp != null ? Number(d.alogp).toFixed(2) : "—"}</td>
                    <td>
                      ${
                        d.lipinski?.passes === true
                          ? `<span class="badge badge-pass">Pass (${d.lipinski.violations} viol.)</span>`
                          : d.lipinski?.passes === false
                          ? `<span class="badge badge-fail">Fail (${d.lipinski.violations} viol.)</span>`
                          : `<span class="badge badge-protein">N/A</span>`
                      }
                    </td>
                  </tr>`
                  )
                  .join("")}
              </tbody>
            </table>
          </div>`
      }
    `;

    container.querySelectorAll("[data-chip]").forEach((b) =>
      b.addEventListener("click", () => {
        filterChip = b.dataset.chip;
        render();
      })
    );

    const searchInput = container.querySelector("[data-drug-search]");
    searchInput.addEventListener("input", () => {
      searchText = searchInput.value;
      render();
      const el = container.querySelector("[data-drug-search]");
      el.focus();
      el.setSelectionRange(searchText.length, searchText.length);
    });

    container.querySelector("[data-export-csv]").addEventListener("click", () => exportCsv(rows));

    container.querySelectorAll("th[data-sort]").forEach((th) => {
      th.addEventListener("click", () => {
        const col = th.dataset.sort;
        if (sortCol === col) {
          sortDir = sortDir === "asc" ? "desc" : "asc";
        } else {
          sortCol = col;
          sortDir = col === "name" || col === "action_type" ? "asc" : "desc";
        }
        render();
      });
    });

    container.querySelectorAll("tbody tr").forEach((tr) => {
      const open = () => {
        const id = tr.dataset.drugId;
        const found = drugs.find((d) => d.chembl_id === id);
        if (found && onSelectDrug) onSelectDrug(found);
      };
      tr.addEventListener("click", open);
      tr.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          open();
        }
      });
    });
  }

  render();
}
