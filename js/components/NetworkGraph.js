/**
 * Protein-Protein Interaction Network Component
 * Lazy-loads Cytoscape.js using a deterministic non-animated cose layout.
 * Supports confidence slider (0.40-0.90), partner count (10/25/50), and
 * clicking any partner node to inspect or jump to that target's page.
 */
import { resolveSymbolToUniProt } from "../api.js";
import { escapeHtml } from "../lipinski.js";

let cyPromise = null;

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${src}"]`);
    if (existing && window.cytoscape) {
      resolve();
      return;
    }
    const s = document.createElement("script");
    s.src = src;
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error(`Failed to load ${src}`));
    document.head.appendChild(s);
  });
}

async function ensureCytoscape() {
  if (window.cytoscape) return window.cytoscape;
  if (!cyPromise) {
    cyPromise = (async () => {
      try {
        await loadScript("./vendor/cytoscape/cytoscape.min.js");
      } catch {
        await loadScript("https://cdn.jsdelivr.net/npm/cytoscape@3.35.0/dist/cytoscape.min.js");
      }
      if (!window.cytoscape) throw new Error("Cytoscape failed to load");
      return window.cytoscape;
    })().catch((err) => {
      cyPromise = null;
      throw err;
    });
  }
  return cyPromise;
}

export function mountNetworkGraph(container, networkData, options = {}) {
  const { onNavigate } = options;
  const centerSymbol = networkData?.center || "TARGET";
  const allPartners = networkData?.partners || [];

  let minScore = 0.40;
  let maxPartners = 25;
  let cy = null;

  container.innerHTML = `
    <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px;margin-bottom:12px;">
      <div style="display:flex;flex-wrap:wrap;gap:14px;align-items:center;">
        <label style="font-size:0.84rem;display:flex;align-items:center;gap:8px;">
          <span>Min STRING Confidence: <strong class="mono" data-score-val>0.40</strong></span>
          <input type="range" min="0.40" max="0.90" step="0.05" value="0.40" data-score-slider />
        </label>
        <label style="font-size:0.84rem;display:flex;align-items:center;gap:6px;">
          <span>Partners:</span>
          <select data-limit-sel style="padding:4px 8px;border:1px solid var(--border-strong);border-radius:6px;background:var(--bg-surface);">
            <option value="10">10</option>
            <option value="25" selected>25</option>
            <option value="50">50</option>
          </select>
        </label>
      </div>
      <div style="font-size:0.78rem;color:var(--text-muted);" data-edge-count></div>
    </div>
    <div class="network-canvas" data-cy-host></div>
    <div data-node-inspector style="margin-top:10px;font-size:0.84rem;color:var(--text-secondary);">
      Click any interacting partner node to inspect evidence scores and open its Target Page.
    </div>
  `;

  const host = container.querySelector("[data-cy-host]");
  const slider = container.querySelector("[data-score-slider]");
  const scoreVal = container.querySelector("[data-score-val]");
  const limitSel = container.querySelector("[data-limit-sel]");
  const countLabel = container.querySelector("[data-edge-count]");
  const inspector = container.querySelector("[data-node-inspector]");

  async function renderGraph() {
    const filtered = allPartners
      .filter((p) => (p.score || 0) >= minScore)
      .slice(0, maxPartners);

    countLabel.textContent = `Showing ${filtered.length} of ${allPartners.length} STRING human interactions`;

    if (filtered.length === 0) {
      if (cy) {
        cy.destroy();
        cy = null;
      }
      host.innerHTML = `<div style="display:grid;place-items:center;height:100%;color:var(--text-muted);font-size:0.88rem;padding:20px;text-align:center;">No interactions meet confidence &ge; ${minScore.toFixed(2)}. Lower the confidence slider to view partners.</div>`;
      return;
    }

    try {
      const cytoscape = await ensureCytoscape();
      host.innerHTML = "";
      if (cy) cy.destroy();

      const elements = [
        {
          data: {
            id: centerSymbol,
            label: centerSymbol,
            isCenter: true,
            score: 1.0,
          },
        },
        ...filtered.map((p) => ({
          data: {
            id: p.symbol,
            label: p.symbol,
            isCenter: false,
            score: p.score,
            escore: p.escore || 0,
            dscore: p.dscore || 0,
            tscore: p.tscore || 0,
            uniprot_id: p.uniprot_id,
          },
        })),
        ...filtered.map((p) => ({
          data: {
            id: `${centerSymbol}-${p.symbol}`,
            source: centerSymbol,
            target: p.symbol,
            score: p.score,
          },
        })),
      ];

      const isDark = document.documentElement.getAttribute("data-theme") === "dark";

      cy = cytoscape({
        container: host,
        elements,
        style: [
          {
            selector: "node",
            style: {
              label: "data(label)",
              "text-valign": "center",
              "text-halign": "center",
              "font-family": "Public Sans, sans-serif",
              "font-size": "11px",
              "font-weight": "600",
              color: isDark ? "#eef2f7" : "#141923",
              "background-color": "#8FA3BF",
              "border-width": 2,
              "border-color": isDark ? "#233046" : "#ffffff",
              width: "mapData(score, 0.4, 1.0, 32, 46)",
              height: "mapData(score, 0.4, 1.0, 32, 46)",
            },
          },
          {
            selector: "node[?isCenter]",
            style: {
              "background-color": "#E4572E",
              color: "#ffffff",
              "font-size": "13px",
              width: 56,
              height: 56,
              "border-color": "#F2A93B",
              "border-width": 3,
            },
          },
          {
            selector: "edge",
            style: {
              width: "mapData(score, 0.4, 1.0, 1.5, 5)",
              "line-color": isDark ? "#3b5070" : "#b5c2d4",
              opacity: 0.85,
              "curve-style": "bezier",
            },
          },
          {
            selector: "node:selected",
            style: {
              "border-color": "#F2A93B",
              "border-width": 4,
            },
          },
        ],
        layout: {
          name: "cose",
          animate: false, // Deterministic non-animated cose layout
          randomize: false,
          idealEdgeLength: 105,
          nodeRepulsion: 5500,
          padding: 28,
        },
        wheelSensitivity: 0.25,
      });

      cy.on("tap", "node", async (evt) => {
        const d = evt.target.data();
        if (d.isCenter) return;

        let uid = d.uniprot_id;
        inspector.innerHTML = `
          <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;padding:10px 12px;background:var(--bg-subtle);border:1px solid var(--border-subtle);border-radius:var(--radius-sm);">
            <div>
              <strong>${escapeHtml(d.label)}</strong>
              <span class="mono" style="margin-left:8px;color:var(--accent-primary);">Combined score: ${Number(d.score).toFixed(3)}</span>
              <span style="margin-left:8px;font-size:0.78rem;color:var(--text-muted);">Exp: ${d.escore} • DB: ${d.dscore} • Text: ${d.tscore}</span>
            </div>
            <button type="button" class="btn btn-sm btn-primary" data-jump-partner>${uid ? `Open ${escapeHtml(d.label)} (${uid})` : `Lookup ${escapeHtml(d.label)}`}</button>
          </div>
        `;
        const jumpBtn = inspector.querySelector("[data-jump-partner]");
        jumpBtn.addEventListener("click", async () => {
          jumpBtn.disabled = true;
          jumpBtn.textContent = "Resolving UniProt…";
          if (!uid) {
            uid = await resolveSymbolToUniProt(d.label);
          }
          if (uid && onNavigate) {
            onNavigate(`#/target/${encodeURIComponent(uid)}`);
          } else if (onNavigate) {
            onNavigate(`#/search?q=${encodeURIComponent(d.label)}&mode=target`);
          }
        });
      });
    } catch {
      host.innerHTML = `<div style="padding:20px;color:var(--text-muted);">Cytoscape network could not render.</div>`;
    }
  }

  slider.addEventListener("input", () => {
    minScore = Number(slider.value);
    scoreVal.textContent = minScore.toFixed(2);
    renderGraph();
  });

  limitSel.addEventListener("change", () => {
    maxPartners = Number(limitSel.value);
    renderGraph();
  });

  renderGraph();
}
