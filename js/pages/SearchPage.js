/**
 * Search Results Page (#/search?q=...&mode=target|disease)
 */
import { searchTargets, searchDiseases } from "../api.js";
import { escapeHtml } from "../lipinski.js";
import { mountSearchBox } from "../components/SearchBox.js";

export async function renderSearchPage(container, { queryParams, onNavigate }) {
  const q = queryParams.get("q") || "";
  const mode = queryParams.get("mode") === "disease" ? "disease" : "target";

  container.innerHTML = `
    <div style="margin-bottom:20px;">
      <span class="section-kicker">Database Query</span>
      <h1 class="font-serif" style="font-size:2.1rem;margin-bottom:14px;">Search Human Targets &amp; Diseases</h1>
      <div id="search-page-box"></div>
    </div>
    <div id="search-results-area">
      <div class="panel" style="padding:28px;text-align:center;color:var(--text-muted);">
        ${q ? `Searching ${mode === "disease" ? "Open Targets diseases" : "UniProt reviewed human proteins"} for <strong>${escapeHtml(q)}</strong>…` : "Enter a protein name (e.g., EGFR, TP53) or disease (e.g., Alzheimer's disease) above."}
      </div>
    </div>
  `;

  mountSearchBox(container.querySelector("#search-page-box"), {
    initialQuery: q,
    initialMode: mode,
    onNavigate,
  });

  if (!q.trim()) return;

  const out = container.querySelector("#search-results-area");
  try {
    if (mode === "target") {
      const { results, warnings } = await searchTargets(q);
      out.innerHTML = `
        ${warnings.map((w) => `<div class="warning-banner">${escapeHtml(w)}</div>`).join("")}
        <div class="panel">
          <div class="panel-header">
            <h2 class="section-title">Human Protein Matches (${results.length})</h2>
            <span style="font-size:0.82rem;color:var(--text-muted);">Reviewed Swiss-Prot + Curated Bundles</span>
          </div>
          ${
            results.length === 0
              ? `<p style="color:var(--text-muted);">No reviewed human targets matched "${escapeHtml(q)}". Try a gene symbol like EGFR, BRAF, TP53, ACHE, or HMGCR.</p>`
              : `<div style="display:flex;flex-direction:column;gap:10px;">
                  ${results
                    .map(
                      (r) => `
                    <a href="#/target/${encodeURIComponent(r.uniprot_id)}" style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px;padding:12px 14px;border:1px solid var(--border-subtle);border-radius:var(--radius-sm);color:inherit;text-decoration:none;">
                      <div>
                        <div style="font-size:1.05rem;font-weight:700;">
                          <span class="font-serif" style="font-size:1.25rem;">${escapeHtml(r.symbol)}</span>
                          <span class="mono" style="font-size:0.82rem;color:var(--accent-primary);margin-left:8px;">${escapeHtml(r.uniprot_id)}</span>
                        </div>
                        <div style="font-size:0.88rem;color:var(--text-secondary);">${escapeHtml(r.name || "")}</div>
                      </div>
                      <div style="display:flex;gap:8px;align-items:center;">
                        ${r.length ? `<span class="badge badge-protein">${r.length} aa</span>` : ""}
                        <span class="badge ${r.curated ? "badge-approved" : "badge-protein"}">${r.curated ? "Instant Bundle" : `${r.pdb_count || 0} PDBs`}</span>
                      </div>
                    </a>`
                    )
                    .join("")}
                </div>`
          }
        </div>
      `;
    } else {
      const { diseases, warnings } = await searchDiseases(q);
      const dis = diseases?.[0];
      out.innerHTML = `
        ${warnings.map((w) => `<div class="warning-banner">${escapeHtml(w)}</div>`).join("")}
        ${
          !dis
            ? `<div class="panel"><p style="color:var(--text-muted);margin:0;">No disease matches found for "${escapeHtml(q)}".</p></div>`
            : `
            <div class="panel">
              <div class="panel-header">
                <div>
                  <span class="section-kicker">Open Targets Disease-to-Target Ranking</span>
                  <h2 class="section-title">${escapeHtml(dis.name)} <span class="mono" style="font-size:0.85rem;color:var(--text-muted);">(${escapeHtml(dis.disease_id)})</span></h2>
                </div>
              </div>
              ${dis.description ? `<p class="prose-measure" style="font-size:0.9rem;color:var(--text-secondary);margin-top:0;">${escapeHtml(dis.description)}</p>` : ""}
              <div style="display:flex;flex-direction:column;gap:10px;">
                ${(dis.targets || [])
                  .map(
                    (t) => `
                  <div style="padding:12px;border:1px solid var(--border-subtle);border-radius:var(--radius-sm);display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px;">
                    <div style="flex:1;min-width:240px;">
                      <div style="display:flex;align-items:baseline;gap:8px;">
                        <strong class="font-serif" style="font-size:1.25rem;">${escapeHtml(t.symbol)}</strong>
                        ${t.uniprot_id ? `<span class="mono" style="font-size:0.8rem;color:var(--text-muted);">${escapeHtml(t.uniprot_id)}</span>` : ""}
                        <span class="mono" style="font-size:0.8rem;color:var(--accent-primary);font-weight:700;">Score: ${t.score}</span>
                      </div>
                      <div style="font-size:0.86rem;color:var(--text-secondary);">${escapeHtml(t.name || "")}</div>
                    </div>
                    ${
                      t.uniprot_id
                        ? `<a class="btn btn-sm btn-primary" href="#/target/${encodeURIComponent(t.uniprot_id)}">Inspect Target &rarr;</a>`
                        : `<a class="btn btn-sm" href="#/search?q=${encodeURIComponent(t.symbol)}&mode=target">Lookup ${escapeHtml(t.symbol)}</a>`
                    }
                  </div>`
                  )
                  .join("")}
              </div>
            </div>`
        }
      `;
    }
  } catch (err) {
    out.innerHTML = `<div class="warning-banner">Search failed: ${escapeHtml(err.message)}</div>`;
  }
}
