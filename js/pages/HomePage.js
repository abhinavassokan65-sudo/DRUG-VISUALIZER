/**
 * Home Page (/)
 * Hero search, rotating live 3D EGFR (1M17) structure, quick target/disease chips,
 * bookmarks & history, and curated target gallery.
 */
import { loadCuratedIndex } from "../api.js";
import { getBookmarks, getHistory } from "../storage.js";
import { escapeHtml } from "../lipinski.js";
import { mountSearchBox } from "../components/SearchBox.js";
import { mountStructureViewer } from "../components/StructureViewer.js";
import { Icons } from "../components/Icons.js";

export async function renderHomePage(container, { onNavigate }) {
  const index = await loadCuratedIndex();
  const targets = index.targets || [];
  const bookmarks = getBookmarks();
  const history = getHistory();

  container.innerHTML = `
    <section class="home-hero">
      <div>
        <span class="section-kicker">B.Sc. Chemistry • Molecular Modeling &amp; Drug Discovery</span>
        <h1 class="hero-display">Inspect protein drug targets in 3D, chemistry &amp; clinical evidence.</h1>
        <p class="hero-lead prose-measure">
          Search any human protein or disease to explore X-ray &amp; AlphaFold structures, highlight 5 Å drug-binding pockets,
          draw 2D chemical ligands with Lipinski&rsquo;s Rule of Five checks, and trace protein interaction networks.
        </p>

        <div id="hero-search-mount"></div>

        <div style="margin-top:16px;">
          <div style="font-size:0.78rem;color:var(--text-muted);font-weight:600;margin-bottom:6px;">CLASSIC DRUG TARGETS</div>
          <div class="chip-group" style="margin-top:0;">
            ${targets
              .map(
                (t) =>
                  `<a class="chip-btn" href="#/target/${encodeURIComponent(t.uniprot_id)}"><strong>${escapeHtml(
                    t.symbol
                  )}</strong> <span class="mono" style="font-size:0.74rem;color:var(--text-muted);">${escapeHtml(
                    t.uniprot_id
                  )}</span></a>`
              )
              .join("")}
          </div>
        </div>

        <div style="margin-top:12px;">
          <div style="font-size:0.78rem;color:var(--text-muted);font-weight:600;margin-bottom:6px;">SEARCH BY DISEASE</div>
          <div class="chip-group" style="margin-top:0;">
            <a class="chip-btn" href="#/search?q=${encodeURIComponent("Alzheimer disease")}&mode=disease">Alzheimer&rsquo;s disease</a>
            <a class="chip-btn" href="#/search?q=${encodeURIComponent("melanoma")}&mode=disease">Melanoma</a>
            <a class="chip-btn" href="#/search?q=${encodeURIComponent("non-small cell lung carcinoma")}&mode=disease">Lung carcinoma</a>
            <a class="chip-btn" href="#/search?q=${encodeURIComponent("rheumatoid arthritis")}&mode=disease">Rheumatoid arthritis</a>
          </div>
        </div>

        <div style="margin-top:18px;display:flex;flex-wrap:wrap;gap:10px;">
          <a class="btn btn-primary" href="#/chemistry">${Icons.flask} Open Chemistry Study Lab</a>
          <a class="btn" href="#/compare?a=P00533&b=P15056">${Icons.compare} Compare EGFR vs BRAF</a>
        </div>
      </div>

      <div>
        <div id="hero-3d-mount"></div>
        <div class="legend-row" style="margin-top:10px;justify-content:center;">
          <span class="legend-item"><span class="dot dot-protein"></span> Protein polymer (<span class="mono">#8FA3BF</span>)</span>
          <span class="legend-item"><span class="dot dot-ligand"></span> Bound Erlotinib (<span class="mono">#E4572E</span>)</span>
          <span class="legend-item"><span class="dot dot-site"></span> 5 Å pocket (<span class="mono">#F2A93B</span>)</span>
        </div>
      </div>
    </section>

    ${
      bookmarks.length > 0 || history.length > 0
        ? `
      <section class="panel" style="margin-bottom:24px;">
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:20px;">
          <div>
            <span class="section-kicker">Saved</span>
            <h2 class="section-title" style="font-size:1.2rem;margin-bottom:10px;">Bookmarked Targets</h2>
            ${
              bookmarks.length === 0
                ? `<p style="font-size:0.86rem;color:var(--text-muted);margin:0;">Click the bookmark icon on any Target page to save it here.</p>`
                : `<div class="chip-group" style="margin-top:0;">
                    ${bookmarks
                      .map(
                        (b) =>
                          `<a class="chip-btn" href="#/target/${encodeURIComponent(b.uniprot_id)}"><strong>${escapeHtml(
                            b.symbol
                          )}</strong> <span class="mono" style="font-size:0.74rem;color:var(--text-muted);">${escapeHtml(
                            b.uniprot_id
                          )}</span></a>`
                      )
                      .join("")}
                  </div>`
            }
          </div>
          <div>
            <span class="section-kicker">History</span>
            <h2 class="section-title" style="font-size:1.2rem;margin-bottom:10px;">Recently Viewed</h2>
            ${
              history.length === 0
                ? `<p style="font-size:0.86rem;color:var(--text-muted);margin:0;">Your recent target explorations appear here automatically.</p>`
                : `<div class="chip-group" style="margin-top:0;">
                    ${history
                      .map(
                        (h) =>
                          `<a class="chip-btn" href="#/target/${encodeURIComponent(h.uniprot_id)}">${escapeHtml(
                            h.symbol
                          )} <span class="mono" style="font-size:0.74rem;color:var(--text-muted);">${escapeHtml(
                            h.uniprot_id
                          )}</span></a>`
                      )
                      .join("")}
                  </div>`
            }
          </div>
        </div>
      </section>`
        : ""
    }

    <section style="margin-top:8px;">
      <div class="panel-header">
        <div>
          <span class="section-kicker">Offline-Ready Verified Bundles</span>
          <h2 class="section-title">Featured Medicinal Chemistry &amp; Pharmacology Targets</h2>
        </div>
        <a href="#/about" style="font-size:0.85rem;">How data &amp; GitHub hosting work &rarr;</a>
      </div>

      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(290px,1fr));gap:16px;">
        ${targets
          .map(
            (t) => `
          <a href="#/target/${encodeURIComponent(t.uniprot_id)}" class="panel" style="display:flex;flex-direction:column;gap:8px;color:inherit;text-decoration:none;">
            <div style="display:flex;justify-content:space-between;align-items:baseline;">
              <span class="font-serif" style="font-size:1.55rem;font-weight:700;">${escapeHtml(t.symbol)}</span>
              <span class="mono badge badge-protein">${escapeHtml(t.uniprot_id)}</span>
            </div>
            <div style="font-size:0.9rem;font-weight:600;color:var(--text-primary);">${escapeHtml(t.name)}</div>
            <div style="font-size:0.8rem;color:var(--text-secondary);">${escapeHtml(t.tag || "")}</div>
            <div style="margin-top:auto;padding-top:8px;border-top:1px solid var(--border-subtle);display:flex;flex-wrap:wrap;gap:6px;font-size:0.75rem;">
              ${t.preferred_pdb ? `<span class="badge badge-ligand">PDB ${escapeHtml(t.preferred_pdb)}</span>` : ""}
              <span class="badge ${t.approved_drugs > 0 ? "badge-approved" : "badge-protein"}">${t.approved_drugs || 0} Approved / ${t.total_drugs || 0} Drugs</span>
              ${t.length ? `<span class="badge badge-protein">${t.length} aa</span>` : ""}
            </div>
          </a>`
          )
          .join("")}
      </div>
    </section>
  `;

  mountSearchBox(container.querySelector("#hero-search-mount"), {
    hero: true,
    onNavigate,
  });

  const viewer = mountStructureViewer(container.querySelector("#hero-3d-mount"), {
    compact: true,
    autoRotate: true,
    ariaLabel: "Rotating 3D structure of EGFR kinase domain (PDB 1M17) bound to Erlotinib",
  });

  viewer.loadStructure({
    pdb_id: "1M17",
    label: "EGFR Kinase + Erlotinib (1M17)",
    local_url: "./data/structures/1M17.cif",
    cif_url: "https://files.rcsb.org/download/1M17.cif",
    isHomeHero: true,
  });
}
