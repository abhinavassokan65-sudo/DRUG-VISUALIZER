/**
 * Compare Targets Page (#/compare?a=P00533&b=P15056)
 * Side-by-side 3D viewers, highlighted structural/pharmacological difference matrix,
 * shared drugs, and shared STRING interaction partners.
 */
import { getTargetBundle, loadCuratedIndex } from "../api.js";
import { escapeHtml } from "../lipinski.js";
import { mountStructureViewer } from "../components/StructureViewer.js";

export async function renderComparePage(container, { queryParams, onNavigate }) {
  const index = await loadCuratedIndex();
  const curated = index.targets || [];
  const aId = (queryParams.get("a") || "P00533").toUpperCase();
  const bId = (queryParams.get("b") || "P15056").toUpperCase();

  container.innerHTML = `
    <div style="margin-bottom:18px;">
      <span class="section-kicker">Comparative Structural Pharmacology</span>
      <h1 class="font-serif" style="font-size:2.2rem;margin-bottom:12px;">Compare Two Drug Targets Side by Side</h1>

      <form id="compare-form" class="panel" style="display:flex;flex-wrap:wrap;gap:12px;align-items:flex-end;padding:14px 16px;">
        <label style="flex:1;min-width:210px;font-size:0.82rem;font-weight:600;">
          Target A (UniProt ID)
          <input type="text" name="a" list="curated-targets-list" value="${escapeHtml(aId)}"
            style="width:100%;margin-top:4px;padding:8px 10px;border:1px solid var(--border-strong);border-radius:var(--radius-sm);background:var(--bg-surface);font-family:var(--font-mono);"/>
        </label>
        <label style="flex:1;min-width:210px;font-size:0.82rem;font-weight:600;">
          Target B (UniProt ID)
          <input type="text" name="b" list="curated-targets-list" value="${escapeHtml(bId)}"
            style="width:100%;margin-top:4px;padding:8px 10px;border:1px solid var(--border-strong);border-radius:var(--radius-sm);background:var(--bg-surface);font-family:var(--font-mono);"/>
        </label>
        <datalist id="curated-targets-list">
          ${curated.map((t) => `<option value="${escapeHtml(t.uniprot_id)}">${escapeHtml(t.symbol)} — ${escapeHtml(t.name)}</option>`).join("")}
        </datalist>
        <button type="submit" class="btn btn-primary">Compare Targets</button>
      </form>

      <div class="chip-group">
        <a class="chip-btn" href="#/compare?a=P00533&b=P15056">EGFR vs BRAF</a>
        <a class="chip-btn" href="#/compare?a=P00533&b=P00519">EGFR vs ABL1 (Kinases)</a>
        <a class="chip-btn" href="#/compare?a=P35354&b=Q9BYF1">PTGS2 (COX-2) vs ACE2</a>
        <a class="chip-btn" href="#/compare?a=P22303&b=P03372">ACHE (Alzheimer&rsquo;s) vs ESR1</a>
      </div>
    </div>

    <div id="compare-body">
      <div class="panel" style="padding:30px;text-align:center;color:var(--text-muted);">Loading both target profiles…</div>
    </div>
  `;

  container.querySelector("#compare-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const na = String(fd.get("a") || "").trim().toUpperCase();
    const nb = String(fd.get("b") || "").trim().toUpperCase();
    if (na && nb) onNavigate(`#/compare?a=${encodeURIComponent(na)}&b=${encodeURIComponent(nb)}`);
  });

  const body = container.querySelector("#compare-body");
  let bundleA, bundleB;
  try {
    [bundleA, bundleB] = await Promise.all([getTargetBundle(aId), getTargetBundle(bId)]);
  } catch (err) {
    body.innerHTML = `<div class="warning-banner">Failed to load targets for comparison: ${escapeHtml(err.message)}</div>`;
    return;
  }

  const ovA = bundleA.overview || {};
  const ovB = bundleB.overview || {};
  const appA = (bundleA.drugs || []).filter((d) => (d.max_phase || 0) >= 4).length;
  const appB = (bundleB.drugs || []).filter((d) => (d.max_phase || 0) >= 4).length;
  const resA = bundleA.structures?.[0]?.resolution ? `${bundleA.structures[0].resolution} Å (${bundleA.structures[0].pdb_id})` : "AlphaFold / NMR";
  const resB = bundleB.structures?.[0]?.resolution ? `${bundleB.structures[0].resolution} Å (${bundleB.structures[0].pdb_id})` : "AlphaFold / NMR";

  const partnersA = new Set((bundleA.network?.partners || []).map((p) => p.symbol));
  const sharedPartners = (bundleB.network?.partners || []).filter((p) => partnersA.has(p.symbol));

  const drugMapA = new Map((bundleA.drugs || []).map((d) => [d.chembl_id, d]));
  const sharedDrugs = (bundleB.drugs || []).filter((d) => drugMapA.has(d.chembl_id));

  const rows = [
    ["UniProt Accession", ovA.uniprot_id, ovB.uniprot_id],
    ["Gene Symbol", ovA.symbol, ovB.symbol],
    ["Protein Family", ovA.family, ovB.family],
    ["Sequence Length", `${ovA.length || "—"} aa`, `${ovB.length || "—"} aa`],
    ["PDB Structures Count", String(ovA.pdb_count ?? bundleA.structures?.length ?? 0), String(ovB.pdb_count ?? bundleB.structures?.length ?? 0)],
    ["Best Loaded Resolution", resA, resB],
    ["AlphaFold Mean pLDDT", String(bundleA.alphafold?.global_plddt ?? "—"), String(bundleB.alphafold?.global_plddt ?? "—")],
    ["Approved Drugs", `${appA} (${bundleA.drugs?.length || 0} total)`, `${appB} (${bundleB.drugs?.length || 0} total)`],
    ["Top Linked Disease", bundleA.diseases?.[0]?.name || "—", bundleB.diseases?.[0]?.name || "—"],
    ["STRING Partners Loaded", String(bundleA.network?.partners?.length || 0), String(bundleB.network?.partners?.length || 0)],
  ];

  body.innerHTML = `
    <div class="compare-viewers">
      <div>
        <div style="display:flex;justify-content:space-between;align-items:baseline;margin-bottom:8px;">
          <h2 class="font-serif" style="font-size:1.45rem;">${escapeHtml(ovA.symbol)} <span class="mono" style="font-size:0.85rem;color:var(--text-muted);">(${escapeHtml(ovA.uniprot_id)})</span></h2>
          <a href="#/target/${encodeURIComponent(ovA.uniprot_id)}" style="font-size:0.84rem;">Open Target &rarr;</a>
        </div>
        <div id="cmp-viewer-a"></div>
      </div>
      <div>
        <div style="display:flex;justify-content:space-between;align-items:baseline;margin-bottom:8px;">
          <h2 class="font-serif" style="font-size:1.45rem;">${escapeHtml(ovB.symbol)} <span class="mono" style="font-size:0.85rem;color:var(--text-muted);">(${escapeHtml(ovB.uniprot_id)})</span></h2>
          <a href="#/target/${encodeURIComponent(ovB.uniprot_id)}" style="font-size:0.84rem;">Open Target &rarr;</a>
        </div>
        <div id="cmp-viewer-b"></div>
      </div>
    </div>

    <section class="panel" style="margin-bottom:22px;">
      <div class="panel-header">
        <div>
          <span class="section-kicker">Difference Matrix</span>
          <h2 class="section-title">Structural &amp; Pharmacological Comparison</h2>
        </div>
        <span class="badge badge-trial">Amber rows highlight differences</span>
      </div>
      <div class="table-scroll">
        <table class="data-table">
          <thead>
            <tr>
              <th>Property</th>
              <th>${escapeHtml(ovA.symbol)} (${escapeHtml(ovA.uniprot_id)})</th>
              <th>${escapeHtml(ovB.symbol)} (${escapeHtml(ovB.uniprot_id)})</th>
            </tr>
          </thead>
          <tbody>
            ${rows
              .map(([label, va, vb]) => {
                const differs = String(va) !== String(vb);
                return `
                  <tr class="${differs ? "diff-row" : ""}" style="cursor:default;">
                    <td><strong>${escapeHtml(label)}</strong></td>
                    <td>${escapeHtml(va || "—")}</td>
                    <td>${escapeHtml(vb || "—")}</td>
                  </tr>`;
              })
              .join("")}
          </tbody>
        </table>
      </div>
    </section>

    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:20px;">
      <section class="panel">
        <div class="panel-header">
          <h2 class="section-title" style="font-size:1.25rem;">Shared Drugs (${sharedDrugs.length})</h2>
        </div>
        ${
          sharedDrugs.length === 0
            ? `<p style="color:var(--text-muted);font-size:0.88rem;margin:0;">No overlapping drugs in the top loaded ChEMBL/Open Targets records for ${escapeHtml(ovA.symbol)} and ${escapeHtml(ovB.symbol)}.</p>`
            : `<ul style="margin:0;padding-left:18px;font-size:0.9rem;">
                ${sharedDrugs
                  .map(
                    (d) =>
                      `<li style="margin-bottom:6px;"><strong>${escapeHtml(d.name)}</strong> (<span class="mono">${escapeHtml(d.chembl_id)}</span>) — ${escapeHtml(d.mechanism || "")}</li>`
                  )
                  .join("")}
              </ul>`
        }
      </section>

      <section class="panel">
        <div class="panel-header">
          <h2 class="section-title" style="font-size:1.25rem;">Shared STRING Partners (${sharedPartners.length})</h2>
        </div>
        ${
          sharedPartners.length === 0
            ? `<p style="color:var(--text-muted);font-size:0.88rem;margin:0;">No shared interaction partners among top STRING neighbors.</p>`
            : `<div class="chip-group" style="margin-top:0;">
                ${sharedPartners
                  .slice(0, 20)
                  .map((p) =>
                    p.uniprot_id
                      ? `<a class="chip-btn" href="#/target/${encodeURIComponent(p.uniprot_id)}"><strong>${escapeHtml(p.symbol)}</strong> <span class="mono" style="font-size:0.74rem;">${p.score}</span></a>`
                      : `<a class="chip-btn" href="#/search?q=${encodeURIComponent(p.symbol)}&mode=target">${escapeHtml(p.symbol)}</a>`
                  )
                  .join("")}
              </div>`
        }
      </section>
    </div>
  `;

  const vA = mountStructureViewer(body.querySelector("#cmp-viewer-a"), { compact: true });
  const vB = mountStructureViewer(body.querySelector("#cmp-viewer-b"), { compact: true });

  const sA = bundleA.structures?.[0];
  if (sA) {
    vA.loadStructure({
      pdb_id: sA.pdb_id,
      label: `${ovA.symbol} • PDB ${sA.pdb_id}`,
      local_url: `./data/structures/${sA.pdb_id}.cif`,
      cif_url: sA.cif_url,
    });
  } else if (bundleA.alphafold?.cif_url) {
    vA.loadStructure({
      pdb_id: bundleA.alphafold.entry_id,
      label: `${ovA.symbol} • AlphaFold`,
      cif_url: bundleA.alphafold.cif_url,
      isAlphaFold: true,
    });
  }

  const sB = bundleB.structures?.[0];
  if (sB) {
    vB.loadStructure({
      pdb_id: sB.pdb_id,
      label: `${ovB.symbol} • PDB ${sB.pdb_id}`,
      local_url: `./data/structures/${sB.pdb_id}.cif`,
      cif_url: sB.cif_url,
    });
  } else if (bundleB.alphafold?.cif_url) {
    vB.loadStructure({
      pdb_id: bundleB.alphafold.entry_id,
      label: `${ovB.symbol} • AlphaFold`,
      cif_url: bundleB.alphafold.cif_url,
      isAlphaFold: true,
    });
  }
}
