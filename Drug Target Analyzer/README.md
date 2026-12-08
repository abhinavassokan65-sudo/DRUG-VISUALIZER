# Drug Target Visualizer — Structural Biology & Medicinal Chemistry

> **Educational Disclaimer:** For education and research use only. This application is not medical advice.

An open-access, static-first **Drug Target Visualizer** crafted for **B.Sc. Chemistry** students at **JAIN (Deemed-to-be University), School of Sciences, Bengaluru**. Engineered to deploy directly on **GitHub Pages** with zero server or build tools required.

## Key Features

1. **Interactive 3D Macromolecular Viewer (`3Dmol.js`)**
   - Renders experimental X-ray / Cryo-EM structures (`mmCIF`) from RCSB PDB (sorted best resolution first, crystallization solvents `HOH`/`SO4`/`GOL`/`PEG` filtered out) and **AlphaFold DB** full-length predictions.
   - Highlights protein polymer (`#8FA3BF`), **5 Å ligand-binding pocket residues** (`#F2A93B`), and bound small-molecule drugs (`#E4572E`).
   - Supports Cartoon, Surface, Ball-and-Stick styles, Residue Chemistry & AlphaFold pLDDT coloring, pocket focus, PNG snapshot export, and `.cif` download for **Avogadro2 / AutoDockTools (MGLTools)**.
2. **2D Chemical Depiction & Lipinski's Rule of Five (`RDKit.js` WebAssembly)**
   - Browser-native SMILES → crisp SVG 2D depictions, Molecular Weight, LogP, H-Bond Donors/Acceptors, TPSA, Rotatable Bonds, Lipinski's Rule of Five, and Veber Oral Bioavailability checks.
3. **Sortable Known Drugs & Bioactives Table**
   - Clinical phase sorting (`Phase IV` Approved → Preclinical), filter chips, instant text search, shareable `?drug=...` URLs, and CSV export.
4. **Linked Diseases & Protein-Protein Interaction Network (`Cytoscape.js`)**
   - Top 15 Open Targets disease association rankings + deterministic STRING PPI network with confidence threshold slider (`0.40–0.90`) and partner navigation.
5. **Compare Targets & Medicinal Chemistry Study Lab**
   - Side-by-side target comparison (`#/compare?a=P00533&b=P15056`), live SMILES sandbox (`#/chemistry`), and `pChEMBL ↔ IC50/Ki` affinity converter.

## Host Free on GitHub Pages (60 Seconds)

1. Create a new public repository on [github.com/new](https://github.com/new) (e.g., `drug-target-visualizer`).
2. Upload the entire contents of this folder (`index.html`, `.nojekyll`, `404.html`, `styles/`, `js/`, `data/`, `vendor/`).
3. Go to **Settings → Pages → Build and deployment → Source: Deploy from a branch**.
4. Select branch `main` and folder `/ (root)`, then click **Save**.
5. Your live site will be available at `https://<your-username>.github.io/<repo-name>/`.

## Run Locally (Zero Dependencies)

```bash
python -m http.server 8000
```

Then open `http://localhost:8000` in your browser.

To refresh the bundled offline datasets in `data/`:

```bash
python scripts/build_demo_data.py
```
