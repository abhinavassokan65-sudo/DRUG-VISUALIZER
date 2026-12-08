/**
 * Target Page (#/target/:uniprotId?drug=...)
 * Sticky interactive 3D structure viewer + PDB/AlphaFold switcher + UniProt function & binding sites +
 * Sortable Known Drugs table + Drug Detail Drawer + Linked Diseases + STRING PPI Network.
 */
import { getTargetBundle } from "../api.js";
import { isBookmarked, toggleBookmark, pushHistory } from "../storage.js";
import { escapeHtml, jargonTooltip } from "../lipinski.js";
import { mountStructureViewer } from "../components/StructureViewer.js";
import { mountDrugsTable } from "../components/DrugsTable.js";
import { openDrugDrawer } from "../components/DrugDrawer.js";
import { mountDiseaseList } from "../components/DiseaseList.js";
import { mountNetworkGraph } from "../components/NetworkGraph.js";
import { Icons } from "../components/Icons.js";

export async function renderTargetPage(container, { uniprotId, queryParams, onNavigate }) {
  container.innerHTML = `
    <div class="panel" style="padding:36px;text-align:center;">
      <div class="spinner" style="margin:0 auto 12px;border-color:var(--border-strong);border-top-color:var(--info-ligand);"></div>
      <div style="font-size:0.96rem;color:var(--text-secondary);">Fetching UniProt, RCSB PDB, AlphaFold, ChEMBL/Open Targets, and STRING data for <strong class="mono">${escapeHtml(uniprotId)}</strong>…</div>
    </div>
  `;

  let bundle;
  try {
    bundle = await getTargetBundle(uniprotId);
  } catch (err) {
    container.innerHTML = `
      <div class="panel">
        <h1 class="font-serif" style="font-size:1.8rem;margin-bottom:8px;">Could not load target ${escapeHtml(uniprotId)}</h1>
        <p style="color:var(--text-secondary);">${escapeHtml(err.message)}</p>
        <a class="btn btn-primary" href="#/">Return Home</a>
      </div>
    `;
    return;
  }

  const ov = bundle.overview || {};
  const structures = bundle.structures || [];
  const af = bundle.alphafold;
  const drugs = bundle.drugs || [];
  const diseases = bundle.diseases || [];
  const network = bundle.network || { center: ov.symbol, partners: [] };

  pushHistory({ uniprot_id: ov.uniprot_id, symbol: ov.symbol, name: ov.name });
  let saved = isBookmarked(ov.uniprot_id);

  // Build structure choices (PDBs sorted best resolution first + AlphaFold predicted)
  const structureChoices = [
    ...structures.map((s) => ({
      key: `pdb:${s.pdb_id}`,
      pdb_id: s.pdb_id,
      isAlphaFold: false,
      label: `PDB ${s.pdb_id} • ${s.resolution ? `${s.resolution} Å` : s.method}${s.ligands?.length ? ` • Bound: ${s.ligands.map((l) => l.comp_id).slice(0, 2).join(", ")}` : ""}`,
      local_url: `./data/structures/${s.pdb_id}.cif`,
      cif_url: s.cif_url,
      meta: s,
    })),
    ...(af?.cif_url
      ? [
          {
            key: `af:${ov.uniprot_id}`,
            pdb_id: af.entry_id || `AF-${ov.uniprot_id}`,
            isAlphaFold: true,
            label: `AlphaFold DB v${af.latest_version || "?"} (Full-length • mean pLDDT ${af.global_plddt || "—"})`,
            cif_url: af.cif_url,
            pdb_url: af.pdb_url,
            meta: af,
          },
        ]
      : []),
  ];

  let selectedChoiceIdx = 0;

  container.innerHTML = `
    <div class="target-hero">
      ${(bundle.warnings || []).map((w) => `<div class="warning-banner">${escapeHtml(w)}</div>`).join("")}

      <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-start;gap:16px;">
        <div>
          <span class="section-kicker">${escapeHtml(ov.organism || "Homo sapiens")} • ${escapeHtml(bundle.sourceMode === "curated" ? "Curated Real Dataset" : "Live Multi-Database Sync")}</span>
          <div style="display:flex;flex-wrap:wrap;align-items:baseline;gap:14px;">
            <h1 class="target-symbol">${escapeHtml(ov.symbol || ov.uniprot_id)}</h1>
            <span class="mono badge badge-protein" style="font-size:0.85rem;">UniProt ${escapeHtml(ov.uniprot_id)}</span>
          </div>
          <div style="font-size:1.12rem;color:var(--text-secondary);margin-top:4px;">${escapeHtml(ov.name || "")}</div>
        </div>

        <div style="display:flex;flex-wrap:wrap;gap:8px;">
          <button type="button" class="btn" data-bookmark>${Icons.bookmark(saved)} <span>${saved ? "Bookmarked" : "Bookmark"}</span></button>
          <a class="btn" href="#/compare?a=${encodeURIComponent(ov.uniprot_id)}&b=${ov.uniprot_id === "P00533" ? "P15056" : "P00533"}">${Icons.compare} Compare</a>
        </div>
      </div>

      <div class="target-meta-grid">
        ${ov.length ? `<span>Length: <strong class="mono">${ov.length} aa</strong> (${ov.mass_da ? `${(ov.mass_da / 1000).toFixed(1)} kDa` : ""})</span>` : ""}
        ${ov.ensembl_id ? `<span>Ensembl: <strong class="mono">${escapeHtml(ov.ensembl_id)}</strong></span>` : ""}
        ${ov.chembl_id ? `<span>ChEMBL Target: <strong class="mono">${escapeHtml(ov.chembl_id)}</strong></span>` : ""}
        <span>Experimental Structures: <strong>${ov.pdb_count || structures.length}</strong></span>
        <span>${jargonTooltip("pLDDT", "AlphaFold per-residue structural confidence score (0-100; >90 is very high accuracy)")}: <strong>${af?.global_plddt ?? "—"}</strong></span>
      </div>
      ${ov.family ? `<div style="margin-top:6px;font-size:0.84rem;color:var(--text-muted);">${escapeHtml(ov.family)}</div>` : ""}
    </div>

    <div class="target-grid">
      <!-- Left Sticky Column: 3D Structure Viewer -->
      <aside class="sticky-viewer-col">
        <div class="panel" style="padding:12px 14px;">
          <label for="structure-select" style="display:block;font-size:0.75rem;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;color:var(--text-muted);margin-bottom:6px;">
            3D Coordinate Source (${structureChoices.length} available)
          </label>
          <select id="structure-select" style="width:100%;padding:8px 10px;border-radius:var(--radius-sm);border:1px solid var(--border-strong);background:var(--bg-surface);font-size:0.84rem;">
            ${structureChoices.map((c, idx) => `<option value="${idx}">${escapeHtml(c.label)}</option>`).join("")}
          </select>
          <div id="structure-ligands-info" style="margin-top:8px;display:flex;flex-wrap:wrap;gap:6px;"></div>
        </div>

        <div id="target-3d-mount"></div>

        <div class="legend-row" style="padding:0 4px;">
          <span class="legend-item"><span class="dot dot-protein"></span> Polymer (<span class="mono">#8FA3BF</span>)</span>
          <span class="legend-item"><span class="dot dot-site"></span> 5 Å Binding Site (<span class="mono">#F2A93B</span>)</span>
          <span class="legend-item"><span class="dot dot-ligand"></span> Bound Ligand (<span class="mono">#E4572E</span>)</span>
        </div>

        <div class="panel" style="padding:14px;font-size:0.8rem;color:var(--text-secondary);">
          <strong>B.Sc. Chemistry Tip:</strong> Hover over any atom in the 3D canvas to read its amino acid residue number &amp; chain, or click <strong>.cif</strong> in the toolbar to download coordinates for <strong>Avogadro2</strong> or <strong>AutoDock MGLTools</strong>.
        </div>
      </aside>

      <!-- Right Content Column -->
      <div class="target-content-col">
        <!-- Biological Function & Catalytic Sites -->
        <section class="panel">
          <div class="panel-header">
            <div>
              <span class="section-kicker">UniProtKB Annotation</span>
              <h2 class="section-title">Biological Function &amp; Active / Binding Sites</h2>
            </div>
            <div style="display:flex;flex-wrap:wrap;gap:6px;">
              ${(ov.subcellular_locations || []).slice(0, 3).map((l) => `<span class="badge badge-protein">${escapeHtml(l)}</span>`).join("")}
            </div>
          </div>
          <p class="prose-measure" style="margin-top:0;font-size:0.94rem;color:var(--text-secondary);">
            ${escapeHtml(ov.function || "No functional narrative available in UniProt summary.")}
          </p>
          ${
            ov.sites?.length
              ? `
            <div style="margin-top:14px;">
              <div style="font-size:0.82rem;font-weight:700;margin-bottom:8px;">Annotated Catalytic &amp; Ligand-Binding Residues</div>
              <div style="display:flex;flex-wrap:wrap;gap:7px;">
                ${ov.sites
                  .slice(0, 14)
                  .map(
                    (s) =>
                      `<span class="badge badge-trial" title="${escapeHtml(s.description || "")}">
                        ${escapeHtml(s.type)} <span class="mono">${s.start}${s.end && s.end !== s.start ? `–${s.end}` : ""}</span>${s.ligand ? ` (${escapeHtml(s.ligand)})` : ""}
                      </span>`
                  )
                  .join("")}
              </div>
            </div>`
              : ""
          }
        </section>

        <!-- Known Drugs Table -->
        <section class="panel">
          <div class="panel-header">
            <div>
              <span class="section-kicker">ChEMBL / Open Targets / PubChem</span>
              <h2 class="section-title">Known Medicines, Trials &amp; ${jargonTooltip("Lipinski Rule of 5", "Oral drug-likeness rules: MW <= 500, LogP <= 5, HBD <= 5, HBA <= 10 (at most 1 violation)")}</h2>
            </div>
            <span style="font-size:0.82rem;color:var(--text-muted);">Click any row to inspect 2D ${jargonTooltip("SMILES", "Simplified Molecular-Input Line-Entry System — standard 1D ASCII text encoding of a chemical structure")} &amp; properties</span>
          </div>
          <div id="drugs-table-mount"></div>
        </section>

        <!-- Linked Diseases -->
        <section class="panel">
          <div class="panel-header">
            <div>
              <span class="section-kicker">Open Targets Platform</span>
              <h2 class="section-title">Linked Diseases (Top 15 Associations)</h2>
            </div>
            <span style="font-size:0.8rem;color:var(--text-muted);">Score 0.00 – 1.00</span>
          </div>
          <div id="diseases-mount"></div>
        </section>

        <!-- STRING PPI Network -->
        <section class="panel">
          <div class="panel-header">
            <div>
              <span class="section-kicker">STRING Human Interactome</span>
              <h2 class="section-title">Protein-Protein Interaction Network</h2>
            </div>
            <span style="font-size:0.8rem;color:var(--text-muted);">Deterministic ${jargonTooltip("STRING confidence", "Combined probability score (0.40 medium to 0.90 highest confidence) across experimental, curated database, and literature evidence")}</span>
          </div>
          <div id="network-mount"></div>
        </section>
      </div>
    </div>
  `;

  // Bookmark listener
  const bmBtn = container.querySelector("[data-bookmark]");
  bmBtn.addEventListener("click", () => {
    saved = toggleBookmark({ uniprot_id: ov.uniprot_id, symbol: ov.symbol, name: ov.name });
    bmBtn.innerHTML = `${Icons.bookmark(saved)} <span>${saved ? "Bookmarked" : "Bookmark"}</span>`;
  });

  // 3D Viewer initialization
  const viewer = mountStructureViewer(container.querySelector("#target-3d-mount"), {
    ariaLabel: `Interactive 3D molecular structure of ${ov.symbol}`,
  });

  const ligBox = container.querySelector("#structure-ligands-info");
  const structSelect = container.querySelector("#structure-select");

  function loadSelectedStructure(idx) {
    const choice = structureChoices[idx];
    if (!choice) return;
    selectedChoiceIdx = idx;
    viewer.loadStructure(choice);

    const ligs = choice.meta?.ligands || [];
    if (choice.isAlphaFold) {
      ligBox.innerHTML = `<span class="badge badge-protein">AlphaFold predicted full-length model (pLDDT colored)</span>`;
    } else if (ligs.length > 0) {
      ligBox.innerHTML = ligs
        .map(
          (l) =>
            `<button type="button" class="chip-btn" data-focus-comp="${escapeHtml(l.comp_id)}" title="Focus 3D pocket on ${escapeHtml(l.name)}">
              <span class="dot dot-ligand"></span> <strong class="mono">${escapeHtml(l.comp_id)}</strong> ${escapeHtml((l.name || "").slice(0, 26))}
            </button>`
        )
        .join("");
      ligBox.querySelectorAll("[data-focus-comp]").forEach((b) =>
        b.addEventListener("click", () => viewer.focusPocket(b.dataset.focusComp))
      );
    } else {
      ligBox.innerHTML = `<span style="font-size:0.78rem;color:var(--text-muted);">Apo structure (no drug-like organic ligand after filtering crystallization solvents).</span>`;
    }
  }

  if (structureChoices.length > 0) {
    loadSelectedStructure(0);
    structSelect.addEventListener("change", () => loadSelectedStructure(Number(structSelect.value)));
  }

  // Drug Selection & Shareable ?drug= URL Parameter
  let selectedDrugId = queryParams.get("drug") || null;

  function openDrug(drug) {
    if (!drug) return;
    selectedDrugId = drug.chembl_id;
    const baseHash = `#/target/${encodeURIComponent(ov.uniprot_id)}?drug=${encodeURIComponent(drug.chembl_id)}`;
    historyReplace(baseHash);

    // Check if drug matches any co-crystallized ligand in loaded PDB
    const loadedLigs = structureChoices[selectedChoiceIdx]?.meta?.ligands || [];
    const matchedLig = loadedLigs.find(
      (l) =>
        (drug.inchikey && l.inchikey && drug.inchikey.slice(0, 14) === l.inchikey.slice(0, 14)) ||
        (drug.name && l.name && l.name.toUpperCase().includes(drug.name.toUpperCase()))
    );

    openDrugDrawer(drug, {
      inLoadedPdb: !!matchedLig && viewer.hasLigand(matchedLig.comp_id),
      onFocus3D: matchedLig ? () => viewer.focusPocket(matchedLig.comp_id) : null,
      onClose: () => {
        historyReplace(`#/target/${encodeURIComponent(ov.uniprot_id)}`);
      },
    });
  }

  function historyReplace(newHash) {
    if (window.location.hash !== newHash) {
      window.history.replaceState(null, "", newHash);
    }
  }

  mountDrugsTable(container.querySelector("#drugs-table-mount"), drugs, {
    selectedDrugId,
    sourceMode: bundle.drug_source_mode,
    onSelectDrug: openDrug,
  });

  if (selectedDrugId) {
    const initialDrug = drugs.find((d) => d.chembl_id === selectedDrugId);
    if (initialDrug) openDrug(initialDrug);
  }

  mountDiseaseList(container.querySelector("#diseases-mount"), diseases);
  mountNetworkGraph(container.querySelector("#network-mount"), network, { onNavigate });
}
