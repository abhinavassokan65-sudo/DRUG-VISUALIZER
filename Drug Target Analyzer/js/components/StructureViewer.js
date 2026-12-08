/**
 * Interactive 3D Structure Viewer Component
 * Uses 3Dmol.js (local vendor with jsDelivr CDN fallback) to render RCSB mmCIF & AlphaFold structures
 * with explicit biochemical layers:
 *   1. Protein polymer (#8FA3BF)
 *   2. Binding-site residues within 5 A of ligands (#F2A93B amber)
 *   3. Bound small-molecule ligands (#E4572E coral ball-and-stick)
 *   4. Optional AlphaFold pLDDT confidence color mode + Surface + Spin + PNG + CIF export
 */
import { SOLVENT_IDS } from "../api.js";
import { escapeHtml } from "../lipinski.js";

let threeDmolPromise = null;

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${src}"]`);
    if (existing && window.$3Dmol) {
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

async function ensure3Dmol() {
  if (window.$3Dmol) return window.$3Dmol;
  if (!threeDmolPromise) {
    threeDmolPromise = (async () => {
      try {
        await loadScript("./vendor/3dmol/3Dmol-min.js");
      } catch {
        await loadScript("https://cdn.jsdelivr.net/npm/3dmol@2.5.5/build/3Dmol-min.js");
      }
      if (!window.$3Dmol) throw new Error("3Dmol.js failed to initialize");
      return window.$3Dmol;
    })().catch((err) => {
      threeDmolPromise = null;
      throw err;
    });
  }
  return threeDmolPromise;
}

const plddtColor = (atom) => {
  const b = atom.b || 0;
  if (b >= 90) return "#0053D6"; // Very high confidence
  if (b >= 70) return "#65CBF3"; // Confident
  if (b >= 50) return "#FFDB13"; // Low
  return "#FF7D45";              // Very low
};

const HYDROPHOBIC = new Set(["ALA", "VAL", "ILE", "LEU", "MET", "PHE", "TRP", "PRO"]);
const POLAR = new Set(["SER", "THR", "ASN", "GLN", "TYR", "CYS"]);
const POSITIVE = new Set(["LYS", "ARG", "HIS"]);
const NEGATIVE = new Set(["ASP", "GLU"]);

const hydroColor = (atom) => {
  const r = atom.resn || "";
  if (HYDROPHOBIC.has(r)) return "#D97706";
  if (POSITIVE.has(r)) return "#2563EB";
  if (NEGATIVE.has(r)) return "#DC2626";
  if (POLAR.has(r)) return "#10B981";
  return "#8FA3BF";
};

export function mountStructureViewer(container, options = {}) {
  const {
    compact = false,
    autoRotate = false,
    ariaLabel = "Interactive 3D molecular structure viewer",
  } = options;

  const prefersReduced =
    window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  let viewer = null;
  let currentDataText = "";
  let currentFormat = "cif";
  let currentMeta = null;
  let styleMode = "cartoon";
  let colorMode = "component";
  let showLigands = true;
  let showBindingSite = true;
  let spinning = autoRotate && !prefersReduced;
  let ligandResns = [];
  let surfaceId = null;

  container.innerHTML = `
    <div class="viewer-card">
      <div class="viewer-toolbar">
        <div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;">
          <label class="sr-only" for="sv-style">Style</label>
          <select data-style title="Protein representation style">
            <option value="cartoon">Cartoon</option>
            <option value="surface">Cartoon + Surface</option>
            <option value="stick">Ball & Stick</option>
          </select>
          <label class="sr-only" for="sv-color">Color by</label>
          <select data-color title="Color scheme">
            <option value="component">Component (Journal)</option>
            <option value="chain">Chain Spectrum</option>
            <option value="hydrophobicity">Residue Chemistry</option>
            <option value="plddt">AlphaFold pLDDT</option>
          </select>
          <button type="button" data-toggle-lig class="active" title="Toggle bound drug/ligand">Ligands</button>
          <button type="button" data-toggle-site class="active" title="Toggle 5 Å binding-site residues">5 Å Pocket</button>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;">
          <button type="button" data-spin class="${spinning ? "active" : ""}" title="Toggle gentle rotation">${spinning ? "Spin: On" : "Spin"}</button>
          <button type="button" data-focus-lig title="Focus camera on ligand pocket">Focus Pocket</button>
          <button type="button" data-reset title="Reset camera view">Reset</button>
          <button type="button" data-png title="Export PNG snapshot">PNG</button>
          <button type="button" data-cif title="Download mmCIF for Avogadro2 / AutoDockTools / PyMOL">.cif</button>
          <button type="button" data-fullscreen title="Fullscreen">⛶</button>
        </div>
      </div>
      <div class="viewer-canvas-wrap ${compact ? "compact" : ""}" role="img" aria-label="${escapeHtml(ariaLabel)}">
        <div class="viewer-host" style="width:100%;height:100%;position:relative;"></div>
        <div class="viewer-overlay-badge" data-caption>Ready</div>
        <div class="viewer-status-overlay" data-status>
          <div class="spinner"></div>
          <div style="font-size:0.86rem;">Initializing 3D WebGL engine…</div>
        </div>
      </div>
    </div>
  `;

  const cardEl = container.querySelector(".viewer-card");
  const hostEl = container.querySelector(".viewer-host");
  const statusEl = container.querySelector("[data-status]");
  const captionEl = container.querySelector("[data-caption]");
  const styleSel = container.querySelector("[data-style]");
  const colorSel = container.querySelector("[data-color]");
  const ligBtn = container.querySelector("[data-toggle-lig]");
  const siteBtn = container.querySelector("[data-toggle-site]");
  const spinBtn = container.querySelector("[data-spin]");

  function setStatus(html, visible = true) {
    statusEl.innerHTML = html;
    statusEl.style.display = visible ? "flex" : "none";
  }

  function applyStyles() {
    if (!viewer) return;
    if (surfaceId !== null) {
      try {
        viewer.removeSurface(surfaceId);
      } catch {}
      surfaceId = null;
    }

    viewer.setStyle({}, {}); // clear

    const proteinSel = { hetflag: false };
    let proteinStyleObj = {};
    if (colorMode === "component") {
      proteinStyleObj = { color: "#8FA3BF" };
    } else if (colorMode === "chain") {
      proteinStyleObj = { colorscheme: "chain" };
    } else if (colorMode === "hydrophobicity") {
      proteinStyleObj = { colorfunc: hydroColor };
    } else if (colorMode === "plddt") {
      proteinStyleObj = { colorfunc: plddtColor };
    }

    if (styleMode === "stick") {
      viewer.setStyle(proteinSel, { stick: { ...proteinStyleObj, radius: 0.14 } });
    } else {
      viewer.setStyle(proteinSel, { cartoon: proteinStyleObj });
    }

    if (styleMode === "surface") {
      surfaceId = viewer.addSurface(
        window.$3Dmol.SurfaceType.VDW,
        { opacity: 0.58, color: "#8FA3BF" },
        proteinSel
      );
    }

    if (ligandResns.length > 0) {
      const ligSel = { resn: ligandResns };
      if (showBindingSite) {
        const pocketSel = {
          hetflag: false,
          within: { distance: 5.0, sel: ligSel },
        };
        viewer.setStyle(pocketSel, {
          cartoon: proteinStyleObj,
          stick: { color: "#F2A93B", radius: 0.17 },
        });
      }
      if (showLigands) {
        viewer.setStyle(ligSel, {
          stick: { color: "#E4572E", radius: 0.24 },
          sphere: { color: "#E4572E", scale: 0.27 },
        });
      }
    }

    viewer.render();
  }

  function detectLigandResns() {
    if (!viewer) return [];
    const atoms = viewer.selectedAtoms({ hetflag: true });
    const found = new Set();
    for (const a of atoms) {
      const rn = (a.resn || "").toUpperCase();
      if (rn && !SOLVENT_IDS.has(rn)) {
        found.add(rn);
      }
    }
    return [...found];
  }

  function focusPocket(targetResn = null) {
    if (!viewer) return;
    if (targetResn && ligandResns.includes(targetResn.toUpperCase())) {
      viewer.zoomTo({ resn: [targetResn.toUpperCase()] }, 600);
      viewer.zoom(0.75);
      viewer.render();
      return;
    }
    if (ligandResns.length > 0) {
      viewer.zoomTo({ resn: ligandResns }, 600);
      viewer.zoom(0.72);
    } else {
      viewer.zoomTo({}, 500);
    }
    viewer.render();
  }

  async function loadStructure(meta) {
    currentMeta = meta;
    setStatus(`<div class="spinner"></div><div style="font-size:0.86rem;">Loading ${escapeHtml(meta.label || meta.pdb_id || "structure")}…</div>`, true);

    try {
      const $3Dmol = await ensure3Dmol();
      if (!viewer) {
        viewer = $3Dmol.createViewer(hostEl, {
          backgroundColor: "#0F1724",
          antialias: true,
        });
        viewer.setHoverable(
          {},
          true,
          (atom, _viewer) => {
            if (!atom._label) {
              const info = atom.hetflag
                ? `Ligand ${atom.resn} (${atom.elem})`
                : `${atom.resn} ${atom.resi} • Chain ${atom.chain}${
                    meta.isAlphaFold ? ` • pLDDT ${(atom.b || 0).toFixed(1)}` : ""
                  }`;
              atom._label = _viewer.addLabel(info, {
                position: atom,
                backgroundColor: "rgba(15,23,36,0.92)",
                fontColor: "#F8FAFC",
                fontSize: 12,
                borderThickness: 1,
                borderColor: "#E4572E",
                inFront: true,
              });
            }
          },
          (atom, _viewer) => {
            if (atom._label) {
              _viewer.removeLabel(atom._label);
              delete atom._label;
            }
          }
        );
      }

      let cifText = null;
      const urlsToTry = [];
      if (meta.local_url) urlsToTry.push(meta.local_url);
      if (meta.cif_url) urlsToTry.push(meta.cif_url);
      if (meta.pdb_url) urlsToTry.push(meta.pdb_url);

      let usedFmt = "cif";
      for (const u of urlsToTry) {
        try {
          const resp = await fetch(u);
          if (resp.ok) {
            cifText = await resp.text();
            usedFmt = u.toLowerCase().endsWith(".pdb") ? "pdb" : "cif";
            break;
          }
        } catch {
          // Try next URL
        }
      }
      if (!cifText) throw new Error("Unable to fetch 3D coordinates file");

      currentDataText = cifText;
      currentFormat = usedFmt;

      viewer.clear();
      viewer.addModel(cifText, usedFmt);

      ligandResns = detectLigandResns();
      if (meta.isAlphaFold) {
        colorMode = "plddt";
        colorSel.value = "plddt";
      } else if (colorMode === "plddt") {
        colorMode = "component";
        colorSel.value = "component";
      }

      applyStyles();
      if (ligandResns.length > 0 && !meta.isHomeHero) {
        focusPocket();
      } else {
        viewer.zoomTo({}, 400);
      }

      if (spinning && !prefersReduced) {
        viewer.spin("y", 0.35);
      } else {
        viewer.spin(false);
      }

      const ligInfo = ligandResns.length > 0 ? ` • Bound: ${ligandResns.slice(0, 3).join(", ")}` : "";
      captionEl.textContent = `${meta.label || meta.pdb_id}${ligInfo}`;
      setStatus("", false);
    } catch (err) {
      setStatus(
        `<div style="max-width:300px;font-size:0.86rem;color:#fca5a5;">3D structure could not load (${escapeHtml(
          err.message
        )}). Try another PDB entry or check network access.</div>`,
        true
      );
    }
  }

  styleSel.addEventListener("change", () => {
    styleMode = styleSel.value;
    applyStyles();
  });

  colorSel.addEventListener("change", () => {
    colorMode = colorSel.value;
    applyStyles();
  });

  ligBtn.addEventListener("click", () => {
    showLigands = !showLigands;
    ligBtn.classList.toggle("active", showLigands);
    applyStyles();
  });

  siteBtn.addEventListener("click", () => {
    showBindingSite = !showBindingSite;
    siteBtn.classList.toggle("active", showBindingSite);
    applyStyles();
  });

  spinBtn.addEventListener("click", () => {
    spinning = !spinning;
    spinBtn.classList.toggle("active", spinning);
    spinBtn.textContent = spinning ? "Spin: On" : "Spin";
    if (viewer) {
      viewer.spin(spinning ? "y" : false, 0.35);
    }
  });

  container.querySelector("[data-focus-lig]").addEventListener("click", () => focusPocket());
  container.querySelector("[data-reset]").addEventListener("click", () => {
    if (viewer) {
      viewer.zoomTo({}, 500);
      viewer.render();
    }
  });

  container.querySelector("[data-png]").addEventListener("click", () => {
    if (!viewer) return;
    const uri = viewer.pngURI();
    const a = document.createElement("a");
    a.href = uri;
    a.download = `${currentMeta?.pdb_id || "structure"}.png`;
    a.click();
  });

  container.querySelector("[data-cif]").addEventListener("click", () => {
    if (!currentDataText) return;
    const blob = new Blob([currentDataText], { type: "text/plain;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${currentMeta?.pdb_id || "structure"}.${currentFormat}`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1500);
  });

  container.querySelector("[data-fullscreen]").addEventListener("click", () => {
    if (!document.fullscreenElement) {
      cardEl.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.();
    }
  });

  return {
    loadStructure,
    focusPocket,
    hasLigand: (code) => !!code && ligandResns.includes(code.toUpperCase()),
  };
}
