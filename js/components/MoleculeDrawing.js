/**
 * 2D Chemical Structure Renderer + Live RDKit.js WebAssembly Descriptor Calculator
 * Lazily loads RDKit_minimal.js & WASM once, generates crisp inline SVGs,
 * and falls back cleanly to PubChem PNG or SMILES readout if offline/invalid.
 */
import { escapeHtml } from "../lipinski.js";

let rdkitPromise = null;
let rdkitInstance = null;

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${src}"]`);
    if (existing && window.initRDKitModule) {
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

export async function getRDKit() {
  if (rdkitInstance) return rdkitInstance;
  if (!rdkitPromise) {
    rdkitPromise = (async () => {
      const cdnBase = "https://cdn.jsdelivr.net/npm/@rdkit/rdkit@2024.3.5-1.0.0/dist";
      const localBase = "./vendor/rdkit";
      let baseUsed = localBase;
      try {
        await loadScript(`${localBase}/RDKit_minimal.js`);
      } catch {
        baseUsed = cdnBase;
        await loadScript(`${cdnBase}/RDKit_minimal.js`);
      }
      if (typeof window.initRDKitModule !== "function") {
        throw new Error("RDKit initializer missing");
      }
      const mod = await window.initRDKitModule({
        locateFile: (file) => `${baseUsed}/${file}`,
      });
      rdkitInstance = mod;
      return mod;
    })().catch((err) => {
      rdkitPromise = null;
      throw err;
    });
  }
  return rdkitPromise;
}

export async function computeSmilesSvgAndDescriptors(smiles, width = 320, height = 220) {
  const s = (smiles || "").trim();
  if (!s) return null;
  const RDKit = await getRDKit();
  const mol = RDKit.get_mol(s);
  if (!mol || !mol.is_valid()) {
    if (mol) mol.delete();
    throw new Error("Invalid SMILES string");
  }
  try {
    const svg = mol.get_svg(width, height);
    let descriptors = null;
    try {
      descriptors = JSON.parse(mol.get_descriptors());
    } catch {
      descriptors = null;
    }
    const canonicalSmiles = typeof mol.get_smiles === "function" ? mol.get_smiles() : s;
    const inchi = typeof mol.get_inchi === "function" ? mol.get_inchi() : null;
    return { svg, descriptors, canonicalSmiles, inchi };
  } finally {
    mol.delete();
  }
}

export async function renderMolecule2D(container, smiles, name = "Molecule", width = 320, height = 210) {
  if (!container) return;
  const s = (smiles || "").trim();
  if (!s) {
    container.innerHTML = `<div style="text-align:center;color:#556274;font-size:0.85rem;padding:16px;">No SMILES structure available for ${escapeHtml(name)} (likely a biologic/monoclonal antibody).</div>`;
    return;
  }

  container.innerHTML = `<div style="color:#64748b;font-size:0.84rem;">Rendering 2D structure via RDKit WASM…</div>`;
  try {
    const res = await computeSmilesSvgAndDescriptors(s, width, height);
    if (res && res.svg) {
      container.innerHTML = res.svg;
      return res;
    }
  } catch {
    // Fallback to PubChem 2D depiction PNG
    const pubchemUrl = `https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/smiles/${encodeURIComponent(
      s
    )}/PNG?image_size=${width}x${height}`;
    container.innerHTML = `
      <div style="text-align:center;">
        <img src="${pubchemUrl}" alt="2D chemical structure of ${escapeHtml(name)}" style="max-width:100%;max-height:${height}px;border-radius:6px;"
          onerror="this.replaceWith(Object.assign(document.createElement('div'),{textContent:'Offline 2D render unavailable — inspect SMILES below',style:'color:#64748b;font-size:0.82rem;padding:18px;'}))"/>
      </div>
    `;
  }
  return null;
}
