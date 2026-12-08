/**
 * Linked Diseases Component
 * Ranks up to 15 conditions by Open Targets association score (0.00-1.00)
 * with horizontal progress bars and top evidence categories.
 */
import { escapeHtml } from "../lipinski.js";

const EVIDENCE_LABELS = {
  known_drug: "Clinical Drugs",
  genetic_association: "Human Genetics",
  literature: "Literature",
  somatic_mutation: "Somatic Mutations",
  rna_expression: "RNA Expression",
  affected_pathway: "Pathways",
  animal_model: "Animal Models",
};

export function mountDiseaseList(container, diseases = []) {
  if (!diseases || diseases.length === 0) {
    container.innerHTML = `<div style="padding:18px;color:var(--text-muted);font-size:0.88rem;border:1px dashed var(--border-subtle);border-radius:var(--radius-sm);">No Open Targets disease associations found for this target.</div>`;
    return;
  }

  container.innerHTML = diseases
    .slice(0, 15)
    .map((d) => {
      const pct = Math.max(2, Math.min(100, Math.round((d.score || 0) * 100)));
      return `
        <div class="disease-row">
          <div style="display:flex;justify-content:space-between;align-items:baseline;gap:12px;">
            <div>
              <strong style="font-size:0.94rem;">${escapeHtml(d.name)}</strong>
              ${
                d.therapeutic_areas?.length
                  ? `<span style="font-size:0.76rem;color:var(--text-muted);margin-left:8px;">${escapeHtml(
                      d.therapeutic_areas.join(" • ")
                    )}</span>`
                  : ""
              }
            </div>
            <span class="mono" style="font-weight:700;font-size:0.86rem;color:var(--accent-primary);">${Number(
              d.score || 0
            ).toFixed(2)}</span>
          </div>
          <div class="disease-bar-track" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100" aria-label="${escapeHtml(
            d.name
          )} association score ${d.score}">
            <div class="disease-bar-fill" style="width:${pct}%"></div>
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:6px;">
            ${(d.evidence || [])
              .map(
                (ev) =>
                  `<span class="badge badge-protein" style="font-size:0.72rem;">${escapeHtml(
                    EVIDENCE_LABELS[ev.type] || ev.type
                  )}: <span class="mono">${Number(ev.score).toFixed(2)}</span></span>`
              )
              .join("")}
          </div>
        </div>
      `;
    })
    .join("");
}
