/**
 * B.Sc. Chemistry Study Lab (#/chemistry)
 * Crafted for Jain University School of Sciences B.Sc. Chemistry students:
 *  - Live SMILES -> RDKit WebAssembly 2D SVG + live Molecular Descriptors
 *  - Interactive Lipinski's Rule of Five & Veber Oral Bioavailability Evaluator
 *  - pChEMBL <-> IC50 / Ki Molar Affinity Converter
 *  - Avogadro2 / AutoDock MGLTools & PDB/AlphaFold Concept Guide
 */
import { fetchPubChemPropertiesBySmiles } from "../api.js";
import { computeSmilesSvgAndDescriptors } from "../components/MoleculeDrawing.js";
import { escapeHtml, evaluateLipinski, pchemblToAffinity } from "../lipinski.js";
import { getSavedMolecules, saveLabMolecule } from "../storage.js";

const PRESETS = [
  { name: "Aspirin (COX inhibitor)", smiles: "CC(=O)Oc1ccccc1C(=O)O" },
  { name: "Paracetamol (Acetaminophen)", smiles: "CC(=O)Nc1ccc(O)cc1" },
  { name: "Ibuprofen (NSAID)", smiles: "CC(C)Cc1ccc(C(C)C(=O)O)cc1" },
  { name: "Caffeine (Alkaloid)", smiles: "Cn1cnc2c1c(=O)n(C)c(=O)n2C" },
  { name: "Erlotinib (EGFR TKI)", smiles: "COCCOc1cc2ncnc(Nc3cccc(C#C)c3)c2cc1OCCOC" },
  { name: "Tamoxifen (ESR1 SERM)", smiles: "CC/C(=C(\\c1ccccc1)c1ccc(OCCN(C)C)cc1)c1ccccc1" },
  { name: "Donepezil (ACHE / Alzheimer's)", smiles: "COc1cc2c(cc1OC)C(=O)C(CC1CCN(Cc3ccccc3)CC1)C2" },
  { name: "Imatinib (ABL1 Kinase)", smiles: "Cc1ccc(NC(=O)c2ccc(CN3CCN(C)CC3)cc2)cc1Nc1nccc(-c2cccnc2)n1" },
  { name: "Atorvastatin (HMGCR Statin)", smiles: "CC(C)c1c(C(=O)Nc2ccccc2)c(-c2ccccc2)c(-c2ccc(F)cc2)n1CC[C@@H](O)C[C@@H](O)CC(=O)O" },
  { name: "Penicillin G (Beta-lactam)", smiles: "CC1(C)S[C@@H]2[C@H](NC(=O)Cc3ccccc3)C(=O)N2[C@H]1C(=O)O" },
];

export async function renderChemistryLabPage(container, { queryParams }) {
  const initialSmiles = queryParams.get("smiles") || PRESETS[0].smiles;
  const initialName = queryParams.get("name") || PRESETS[0].name;

  container.innerHTML = `
    <div style="margin-bottom:20px;">
      <span class="section-kicker">JAIN (Deemed-to-be University) • School of Sciences • B.Sc. Chemistry</span>
      <h1 class="font-serif" style="font-size:2.3rem;margin-bottom:8px;">Medicinal Chemistry &amp; SMILES Lab</h1>
      <p class="prose-measure" style="margin:0;color:var(--text-secondary);">
        Test any organic drug molecule using <strong>RDKit WebAssembly</strong> directly in your browser. Inspect 2D skeletal structures,
        compute Lipinski &amp; Veber descriptors, convert pChEMBL values to nanomolar IC<sub>50</sub>, and connect 3D crystal pockets to Avogadro2 / AutoDock workflows.
      </p>
    </div>

    <div style="display:grid;grid-template-columns:1.1fr 0.9fr;gap:22px;align-items:start;" class="lab-grid">
      <!-- Left: Interactive SMILES & RDKit Desk -->
      <section class="panel">
        <div class="panel-header">
          <div>
            <span class="section-kicker">Cheminformatics Sandbox</span>
            <h2 class="section-title">Live SMILES &rarr; 2D Structure &amp; Lipinski Evaluator</h2>
          </div>
        </div>

        <div style="margin-bottom:12px;">
          <div style="font-size:0.78rem;font-weight:600;color:var(--text-muted);margin-bottom:6px;">SYLLABUS &amp; CLASSIC DRUG PRESETS</div>
          <div class="chip-group" style="margin-top:0;">
            ${PRESETS.map(
              (p) =>
                `<button type="button" class="chip-btn" data-preset-smiles="${escapeHtml(p.smiles)}" data-preset-name="${escapeHtml(p.name)}">${escapeHtml(p.name)}</button>`
            ).join("")}
          </div>
        </div>

        <form id="smiles-lab-form" style="display:flex;flex-direction:column;gap:10px;margin-bottom:14px;">
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <input type="text" id="lab-mol-name" value="${escapeHtml(initialName)}" placeholder="Molecule label"
              aria-label="Molecule name"
              style="flex:0.45;min-width:160px;padding:8px 10px;border:1px solid var(--border-strong);border-radius:var(--radius-sm);background:var(--bg-surface);"/>
            <input type="text" id="lab-smiles-input" value="${escapeHtml(initialSmiles)}" placeholder="Enter canonical SMILES…"
              aria-label="SMILES string"
              style="flex:1;min-width:240px;padding:8px 10px;border:1px solid var(--border-strong);border-radius:var(--radius-sm);background:var(--bg-surface);font-family:var(--font-mono);font-size:0.86rem;"/>
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:8px;">
            <button type="submit" class="btn btn-primary btn-sm">Analyze with RDKit WASM</button>
            <button type="button" class="btn btn-sm" id="lab-pubchem-btn">Lookup IUPAC &amp; CID (PubChem)</button>
            <button type="button" class="btn btn-sm" id="lab-save-btn">Save to Lab Notebook</button>
          </div>
        </form>

        <div class="mol-svg-box" id="lab-svg-box" style="margin-bottom:14px;"></div>
        <div id="lab-pubchem-meta" style="margin-bottom:12px;"></div>
        <div id="lab-descriptors"></div>
      </section>

      <!-- Right: pChEMBL Calculator + Study Notes + Saved Notebook -->
      <div style="display:flex;flex-direction:column;gap:20px;">
        <section class="panel">
          <div class="panel-header">
            <div>
              <span class="section-kicker">Enzyme Kinetics &amp; Potency</span>
              <h2 class="section-title">pChEMBL &harr; IC<sub>50</sub> / K<sub>i</sub> Converter</h2>
            </div>
          </div>
          <p style="margin-top:0;font-size:0.86rem;color:var(--text-secondary);">
            In medicinal chemistry, potency spans orders of magnitude, so databases use the logarithmic scale
            <span class="mono">pChEMBL = &minus;log<sub>10</sub>(IC<sub>50</sub> in M)</span>.
          </p>
          <div style="display:flex;flex-wrap:wrap;gap:12px;align-items:center;">
            <label style="font-size:0.84rem;font-weight:600;">
              pChEMBL Value:
              <input type="number" id="pchembl-input" step="0.1" min="3" max="12" value="8.2"
                style="width:90px;margin-left:6px;padding:6px 8px;border:1px solid var(--border-strong);border-radius:6px;background:var(--bg-surface);font-family:var(--font-mono);"/>
            </label>
            <div style="padding:8px 12px;background:var(--bg-subtle);border-radius:6px;border:1px solid var(--border-subtle);">
              <span style="font-size:0.78rem;color:var(--text-muted);">Molar Potency:</span>
              <strong class="mono" id="pchembl-out" style="margin-left:6px;color:var(--info-ligand);">${pchemblToAffinity(8.2)}</strong>
            </div>
          </div>
          <div style="margin-top:10px;font-size:0.8rem;color:var(--text-muted);">
            Rule of thumb: <strong>pChEMBL = 6.0</strong> is 1 &mu;M; <strong>pChEMBL = 7.0</strong> is 100 nM (hit threshold); <strong>pChEMBL = 9.0</strong> is 1 nM (lead/drug potency).
          </div>
        </section>

        <section class="panel">
          <div class="panel-header">
            <div>
              <span class="section-kicker">Molecular Modeling &amp; Docking Guide</span>
              <h2 class="section-title">Connecting Web Targets to Avogadro2 &amp; AutoDock</h2>
            </div>
          </div>
          <ul style="margin:0;padding-left:18px;font-size:0.87rem;color:var(--text-secondary);display:flex;flex-direction:column;gap:8px;">
            <li><strong>Step 1 — Pick a High-Resolution Crystal Structure:</strong> Look for X-ray structures with resolution &le; 2.0 &Aring; (e.g., <span class="mono">1M17</span> or <span class="mono">4EY7</span>) and verify bound organic ligands in coral (<span class="mono">#E4572E</span>).</li>
            <li><strong>Step 2 — Export Coordinates:</strong> Click <strong>.cif</strong> in any 3D Viewer toolbar to download the structure locally, then open it in <strong>Avogadro2</strong> or <strong>AutoDockTools (MGLTools)</strong> to remove crystallographic waters (<span class="mono">HOH</span>) and add polar hydrogens.</li>
            <li><strong>Step 3 — Interpret AlphaFold pLDDT:</strong> Regions with <span class="mono">pLDDT &ge; 90</span> (dark blue) have side-chain accuracy suitable for docking; loops <span class="mono">&lt; 50</span> (orange) are disordered.</li>
            <li><strong>Step 4 — Check Oral Drug-Likeness:</strong> Lipinski&rsquo;s Rule of 5 predicts passive membrane permeability, while Veber&rsquo;s rule (<span class="mono">TPSA &le; 140 &Aring;&sup2;</span>, <span class="mono">RotB &le; 10</span>) assesses conformational entropy upon binding.</li>
          </ul>
        </section>

        <section class="panel">
          <div class="panel-header">
            <h2 class="section-title" style="font-size:1.25rem;">Saved Lab Notebook</h2>
          </div>
          <div id="lab-notebook-list"></div>
        </section>
      </div>
    </div>
  `;

  // Responsive adjustment for lab-grid on tablets/mobile
  const labGrid = container.querySelector(".lab-grid");
  const mq = window.matchMedia("(max-width: 980px)");
  const syncGrid = () => {
    labGrid.style.gridTemplateColumns = mq.matches ? "1fr" : "1.1fr 0.9fr";
  };
  syncGrid();
  mq.addEventListener("change", syncGrid);

  const nameInput = container.querySelector("#lab-mol-name");
  const smilesInput = container.querySelector("#lab-smiles-input");
  const svgBox = container.querySelector("#lab-svg-box");
  const descBox = container.querySelector("#lab-descriptors");
  const pubchemMeta = container.querySelector("#lab-pubchem-meta");
  const notebookList = container.querySelector("#lab-notebook-list");

  function renderNotebook() {
    const saved = getSavedMolecules();
    if (saved.length === 0) {
      notebookList.innerHTML = `<p style="margin:0;font-size:0.85rem;color:var(--text-muted);">Click <strong>Save to Lab Notebook</strong> to bookmark molecules you analyze here.</p>`;
      return;
    }
    notebookList.innerHTML = `<div class="chip-group" style="margin-top:0;">
      ${saved
        .map(
          (m) =>
            `<button type="button" class="chip-btn" data-load-saved="${escapeHtml(m.smiles)}" data-load-name="${escapeHtml(m.name)}">${escapeHtml(m.name)}</button>`
        )
        .join("")}
    </div>`;
    notebookList.querySelectorAll("[data-load-saved]").forEach((btn) =>
      btn.addEventListener("click", () => {
        nameInput.value = btn.dataset.loadName;
        smilesInput.value = btn.dataset.loadSaved;
        analyzeSmiles();
      })
    );
  }

  let analysisNonce = 0;

  async function analyzeSmiles() {
    const myNonce = ++analysisNonce;
    const smi = smilesInput.value.trim();
    const label = nameInput.value.trim() || "Custom Compound";
    pubchemMeta.innerHTML = "";
    if (!smi) return;

    svgBox.innerHTML = `<div style="color:#64748b;font-size:0.86rem;">Compiling RDKit WebAssembly &amp; computing molecular graph…</div>`;
    try {
      const res = await computeSmilesSvgAndDescriptors(smi, 380, 220);
      if (myNonce !== analysisNonce) return;
      svgBox.innerHTML = res.svg;
      const d = res.descriptors || {};
      const mw = d.amw ?? d.exactmw;
      const alogp = d.CrippenClogP;
      const hbd = d.lipinskiHBD ?? d.NumHBD;
      const hba = d.lipinskiHBA ?? d.NumHBA;
      const psa = d.tpsa;
      const rtb = d.NumRotatableBonds;

      const lip = evaluateLipinski({ mw, alogp, hbd, hba, psa, rtb });

      descBox.innerHTML = `
        <div class="prop-grid" style="margin-bottom:14px;">
          <div class="prop-card"><span class="prop-label">Average MW / Exact Mass</span><span class="prop-value">${mw != null ? `${Number(mw).toFixed(2)} Da` : "—"}</span></div>
          <div class="prop-card"><span class="prop-label">Crippen cLogP</span><span class="prop-value">${alogp != null ? Number(alogp).toFixed(2) : "—"}</span></div>
          <div class="prop-card"><span class="prop-label">H-Bond Donors / Acceptors</span><span class="prop-value">${hbd ?? "—"} / ${hba ?? "—"}</span></div>
          <div class="prop-card"><span class="prop-label">TPSA</span><span class="prop-value">${psa != null ? `${Number(psa).toFixed(1)} Å²` : "—"}</span></div>
          <div class="prop-card"><span class="prop-label">Rotatable Bonds</span><span class="prop-value">${rtb ?? "—"}</span></div>
          <div class="prop-card"><span class="prop-label">Aromatic Rings / Fsp³</span><span class="prop-value">${d.NumAromaticRings ?? "—"} / ${d.FractionCSP3 != null ? Number(d.FractionCSP3).toFixed(2) : "—"}</span></div>
        </div>
        <div class="panel" style="padding:12px 14px;background:var(--bg-subtle);">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
            <strong style="font-size:0.88rem;">${escapeHtml(label)} — Lipinski &amp; Veber Summary</strong>
            <span class="badge ${lip.passes ? "badge-pass" : "badge-fail"}">
              ${lip.passes ? `Lipinski PASS (${lip.violations} viol.)` : `Lipinski FAIL (${lip.violations} viol.)`}
            </span>
          </div>
          <div style="font-size:0.82rem;color:var(--text-secondary);">
            Veber Oral Bioavailability (TPSA &le; 140 Å², RotB &le; 10):
            <strong style="color:${lip.veber?.passes ? "var(--info-approved)" : "var(--info-ligand)"};">${lip.veber?.passes ? "PASS ✓" : "FAIL ✗"}</strong>
          </div>
          ${res.canonicalSmiles ? `<div class="mono" style="margin-top:6px;font-size:0.75rem;color:var(--text-muted);word-break:break-all;">Canonical SMILES: ${escapeHtml(res.canonicalSmiles)}</div>` : ""}
        </div>
      `;
    } catch (err) {
      if (myNonce !== analysisNonce) return;
      svgBox.innerHTML = `<div style="color:#b91c1c;font-size:0.86rem;padding:16px;">Could not parse SMILES (${escapeHtml(err.message)}). Check ring closures and parentheses.</div>`;
      descBox.innerHTML = "";
    }
  }

  container.querySelectorAll("[data-preset-smiles]").forEach((btn) =>
    btn.addEventListener("click", () => {
      smilesInput.value = btn.dataset.presetSmiles;
      nameInput.value = btn.dataset.presetName;
      analyzeSmiles();
    })
  );

  container.querySelector("#smiles-lab-form").addEventListener("submit", (e) => {
    e.preventDefault();
    analyzeSmiles();
  });

  container.querySelector("#lab-pubchem-btn").addEventListener("click", async () => {
    const smi = smilesInput.value.trim();
    if (!smi) return;
    pubchemMeta.innerHTML = `<div style="font-size:0.82rem;color:var(--text-muted);">Querying PubChem PUG REST…</div>`;
    try {
      const pc = await fetchPubChemPropertiesBySmiles(smi);
      if (!pc) throw new Error("Compound not found in PubChem");
      pubchemMeta.innerHTML = `
        <div class="panel" style="padding:10px 12px;background:var(--accent-primary-soft);font-size:0.82rem;">
          <div><strong>PubChem CID:</strong> <span class="mono">${escapeHtml(pc.cid)}</span> • <strong>Formula:</strong> <span class="mono">${escapeHtml(pc.formula)}</span></div>
          ${pc.iupac ? `<div style="margin-top:3px;"><strong>IUPAC:</strong> ${escapeHtml(pc.iupac)}</div>` : ""}
          ${pc.inchikey ? `<div class="mono" style="margin-top:3px;font-size:0.74rem;color:var(--text-muted);">InChIKey: ${escapeHtml(pc.inchikey)}</div>` : ""}
        </div>`;
    } catch (err) {
      pubchemMeta.innerHTML = `<div class="warning-banner">PubChem lookup unavailable: ${escapeHtml(err.message)}</div>`;
    }
  });

  container.querySelector("#lab-save-btn").addEventListener("click", () => {
    const smi = smilesInput.value.trim();
    const nm = nameInput.value.trim() || "Custom Compound";
    if (!smi) return;
    saveLabMolecule({ name: nm, smiles: smi });
    renderNotebook();
  });

  const pInput = container.querySelector("#pchembl-input");
  const pOut = container.querySelector("#pchembl-out");
  pInput.addEventListener("input", () => {
    pOut.textContent = pchemblToAffinity(pInput.value);
  });

  renderNotebook();
  analyzeSmiles();
}
