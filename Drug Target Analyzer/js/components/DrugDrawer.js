/**
 * Drug Detail Slide-Over Drawer + Lipinski's Rule of Five + Veber's Rule Panel
 */
import { escapeHtml, evaluateLipinski, formatPhaseLabel, pchemblToAffinity } from "../lipinski.js";
import { renderMolecule2D } from "./MoleculeDrawing.js";
import { Icons } from "./Icons.js";

export function openDrugDrawer(drug, options = {}) {
  const { onClose, inLoadedPdb = false, onFocus3D } = options;
  if (!drug) return;

  const existing = document.getElementById("drug-drawer-root");
  if (existing) existing.remove();

  const lip = evaluateLipinski(drug);
  const root = document.createElement("div");
  root.id = "drug-drawer-root";
  root.className = "drawer-backdrop";
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-modal", "true");
  root.setAttribute("aria-label", `Drug details for ${drug.name}`);

  root.innerHTML = `
    <div class="drawer-panel">
      <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;">
        <div>
          <span class="section-kicker">${escapeHtml(drug.molecule_type || "Small molecule")} • ${escapeHtml(drug.chembl_id)}</span>
          <h2 class="font-serif" style="font-size:1.75rem;">${escapeHtml(drug.name)}</h2>
          <div style="margin-top:6px;display:flex;flex-wrap:wrap;gap:6px;">
            <span class="badge ${(drug.max_phase || 0) >= 4 ? "badge-approved" : "badge-trial"}">${escapeHtml(formatPhaseLabel(drug.max_phase))}</span>
            ${drug.first_approval ? `<span class="badge badge-protein">Approved ${drug.first_approval}</span>` : ""}
            ${inLoadedPdb ? `<button type="button" class="btn btn-sm btn-primary" data-focus-3d>Focus in 3D Viewer</button>` : ""}
          </div>
        </div>
        <button type="button" class="icon-btn" data-close aria-label="Close drug drawer">${Icons.close}</button>
      </div>

      <div class="mol-svg-box" data-mol-2d></div>

      <div>
        <div style="font-weight:600;font-size:0.88rem;margin-bottom:4px;">Mechanism & Pharmacology</div>
        <div style="font-size:0.9rem;color:var(--text-secondary);">${escapeHtml(drug.mechanism || "Target modulator")} (${escapeHtml(drug.action_type || "MODULATOR")})</div>
        ${drug.pchembl ? `<div class="mono" style="margin-top:4px;font-size:0.82rem;color:var(--info-ligand);">pChEMBL = ${drug.pchembl} (Estimated IC50/Ki ≈ ${pchemblToAffinity(drug.pchembl)})</div>` : ""}
      </div>

      <div>
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
          <span style="font-weight:600;font-size:0.9rem;">Physicochemical Descriptors</span>
          ${drug.formula ? `<span class="mono badge badge-protein">${escapeHtml(drug.formula)}</span>` : ""}
        </div>
        <div class="prop-grid">
          <div class="prop-card"><span class="prop-label">Molecular Weight</span><span class="prop-value">${drug.mw != null ? `${Number(drug.mw).toFixed(2)} Da` : "—"}</span></div>
          <div class="prop-card"><span class="prop-label">Calculated LogP</span><span class="prop-value">${drug.alogp != null ? Number(drug.alogp).toFixed(2) : "—"}</span></div>
          <div class="prop-card"><span class="prop-label">H-Bond Donors (HBD)</span><span class="prop-value">${drug.hbd ?? "—"}</span></div>
          <div class="prop-card"><span class="prop-label">H-Bond Acceptors (HBA)</span><span class="prop-value">${drug.hba ?? "—"}</span></div>
          <div class="prop-card"><span class="prop-label">TPSA (Polar Surface Area)</span><span class="prop-value">${drug.psa != null ? `${Number(drug.psa).toFixed(1)} Å²` : "—"}</span></div>
          <div class="prop-card"><span class="prop-label">Rotatable Bonds</span><span class="prop-value">${drug.rtb ?? "—"}</span></div>
        </div>
      </div>

      <div class="panel" style="padding:14px;background:var(--bg-subtle);">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
          <strong style="font-size:0.9rem;">Lipinski's Rule of Five (Oral Drug-Likeness)</strong>
          ${
            lip.passes === true
              ? `<span class="badge badge-pass">PASS (${lip.violations} violations)</span>`
              : lip.passes === false
              ? `<span class="badge badge-fail">FAIL (${lip.violations} violations)</span>`
              : `<span class="badge badge-protein">Incomplete Data</span>`
          }
        </div>
        <div style="display:flex;flex-direction:column;gap:6px;font-size:0.83rem;">
          ${lip.checks
            .map(
              (c) => `
            <div style="display:flex;justify-content:space-between;align-items:center;">
              <span>${escapeHtml(c.rule)}</span>
              <span class="mono" style="color:${c.pass === true ? "var(--info-approved)" : c.pass === false ? "var(--info-ligand)" : "var(--text-muted)"};font-weight:600;">
                ${c.val != null ? `${c.val} ${c.unit}` : "—"} ${c.pass === true ? "✓" : c.pass === false ? "✗" : ""}
              </span>
            </div>`
            )
            .join("")}
        </div>
        ${
          lip.veber && lip.veber.passes !== null
            ? `<div style="margin-top:10px;padding-top:8px;border-top:1px solid var(--border-subtle);font-size:0.8rem;display:flex;justify-content:space-between;">
                <span>Veber Oral Bioavailability (TPSA &le; 140 Å², RotB &le; 10)</span>
                <strong style="color:${lip.veber.passes ? "var(--info-approved)" : "var(--info-ligand)"};">${lip.veber.passes ? "PASS ✓" : "FAIL ✗"}</strong>
              </div>`
            : ""
        }
      </div>

      ${
        drug.smiles
          ? `
        <div>
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;">
            <span style="font-size:0.84rem;font-weight:600;">Canonical SMILES</span>
            <button type="button" class="btn btn-sm" data-copy-smiles>Copy SMILES</button>
          </div>
          <code class="mono" style="display:block;padding:8px 10px;background:var(--bg-subtle);border:1px solid var(--border-subtle);border-radius:6px;word-break:break-all;font-size:0.76rem;">${escapeHtml(drug.smiles)}</code>
          <div style="margin-top:8px;display:flex;gap:8px;flex-wrap:wrap;">
            <a class="btn btn-sm" href="#/chemistry?smiles=${encodeURIComponent(drug.smiles)}&name=${encodeURIComponent(drug.name)}">${Icons.flask} Open in Chemistry Lab</a>
            ${drug.inchikey ? `<span class="mono" style="font-size:0.74rem;color:var(--text-muted);align-self:center;">InChIKey: ${escapeHtml(drug.inchikey)}</span>` : ""}
          </div>
        </div>`
          : ""
      }
    </div>
  `;

  document.body.appendChild(root);

  const molBox = root.querySelector("[data-mol-2d]");
  renderMolecule2D(molBox, drug.smiles, drug.name, 340, 200);

  const close = () => {
    root.remove();
    document.removeEventListener("keydown", onEsc);
    if (onClose) onClose();
  };

  const onEsc = (e) => {
    if (e.key === "Escape") close();
  };
  document.addEventListener("keydown", onEsc);

  root.querySelector("[data-close]").addEventListener("click", close);
  root.addEventListener("click", (e) => {
    if (e.target === root) close();
  });

  const focusBtn = root.querySelector("[data-focus-3d]");
  if (focusBtn && onFocus3D) {
    focusBtn.addEventListener("click", () => {
      onFocus3D();
      close();
    });
  }

  const copyBtn = root.querySelector("[data-copy-smiles]");
  if (copyBtn && drug.smiles) {
    copyBtn.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(drug.smiles);
        copyBtn.textContent = "Copied!";
        setTimeout(() => (copyBtn.textContent = "Copy SMILES"), 1400);
      } catch {}
    });
  }
}
