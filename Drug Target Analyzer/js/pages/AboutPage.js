/**
 * About, Architecture & GitHub Pages Hosting Guide (#/about)
 */
import { apiCache } from "../cache.js";

export function renderAboutPage(container) {
  const stats = apiCache.stats();

  container.innerHTML = `
    <div style="max-width:880px;margin:0 auto;display:flex;flex-direction:column;gap:22px;">
      <div>
        <span class="section-kicker">Academic Architecture &amp; Deployment</span>
        <h1 class="font-serif" style="font-size:2.4rem;margin-bottom:8px;">About Drug Target Visualizer</h1>
        <p class="prose-measure" style="margin:0;color:var(--text-secondary);">
          Built as a zero-backend, GitHub Pages&ndash;ready structural bioinformatics and medicinal chemistry workbench for
          <strong>B.Sc. Chemistry</strong> students at <strong>JAIN (Deemed-to-be University), School of Sciences, Bengaluru</strong>.
        </p>
      </div>

      <div class="warning-banner" style="margin-bottom:0;">
        <strong>Educational Disclaimer:</strong> For education and research use only. This application is not medical advice and must not be used for clinical diagnosis or treatment decisions.
      </div>

      <section class="panel">
        <div class="panel-header">
          <div>
            <span class="section-kicker">Static-First Design</span>
            <h2 class="section-title">How It Runs Completely on GitHub Pages</h2>
          </div>
        </div>
        <p class="prose-measure" style="margin-top:0;font-size:0.92rem;color:var(--text-secondary);">
          GitHub Pages serves static HTML, CSS, JavaScript, WebAssembly, and JSON bundles without a Python server.
          This app translates identifiers and normalizes schemas directly inside your browser using CORS-enabled public scientific APIs,
          paired with a 24-hour <strong>Two-Tier Browser Cache</strong> (<span class="mono">Map</span> L1 + <span class="mono">localStorage</span> L2)
          and pre-fetched real target bundles in <span class="mono">./data/</span> so classroom demos work smoothly even on slow campus Wi-Fi.
        </p>

        <div class="table-scroll">
          <table class="data-table">
            <thead>
              <tr>
                <th>Database / Engine</th>
                <th>Role in Visualizer</th>
                <th>Execution Mode</th>
              </tr>
            </thead>
            <tbody>
              <tr style="cursor:default;"><td><strong>UniProtKB / EBI Proteins</strong></td><td>Human reviewed protein sequence, family, active &amp; binding sites, cross-references</td><td>Live CORS REST + Curated JSON</td></tr>
              <tr style="cursor:default;"><td><strong>RCSB PDB GraphQL &amp; Files</strong></td><td>X-ray / Cryo-EM structures sorted by resolution (&Aring;), solvents filtered</td><td>Live CORS GraphQL + Local <span class="mono">.cif</span></td></tr>
              <tr style="cursor:default;"><td><strong>AlphaFold DB</strong></td><td>Full-length predicted structure &amp; per-residue pLDDT confidence scores</td><td>Live CORS REST + 3Dmol coloring</td></tr>
              <tr style="cursor:default;"><td><strong>ChEMBL / Open Targets / PubChem</strong></td><td>Clinical trial phases (0&ndash;4), mechanisms, pChEMBL bioactivities, SMILES &amp; properties</td><td>Live CORS + Curated Fallback</td></tr>
              <tr style="cursor:default;"><td><strong>STRING DB + Cytoscape.js</strong></td><td>Human protein-protein interaction network with confidence threshold slider</td><td>In-browser <span class="mono">cose</span> graph</td></tr>
              <tr style="cursor:default;"><td><strong>RDKit.js (WebAssembly)</strong></td><td>Browser-native 2D SVG chemical drawing &amp; exact Lipinski / Veber descriptors</td><td>Local WASM (<span class="mono">./vendor/rdkit/</span>)</td></tr>
            </tbody>
          </table>
        </div>
      </section>

      <section class="panel">
        <div class="panel-header">
          <div>
            <span class="section-kicker">Deploy in 60 Seconds</span>
            <h2 class="section-title">Hosting This Site on GitHub Pages</h2>
          </div>
        </div>
        <ol style="margin:0;padding-left:20px;font-size:0.92rem;color:var(--text-secondary);display:flex;flex-direction:column;gap:8px;">
          <li>Create a new public repository on <a href="https://github.com/new" target="_blank" rel="noopener">github.com/new</a> (for example, <span class="mono">drug-target-visualizer</span>).</li>
          <li>Upload all files inside this project folder (keeping <span class="mono">index.html</span>, <span class="mono">.nojekyll</span>, <span class="mono">styles/</span>, <span class="mono">js/</span>, <span class="mono">data/</span>, and <span class="mono">vendor/</span> at the repository root).</li>
          <li>Open your repository <strong>Settings &rarr; Pages</strong>.</li>
          <li>Under <strong>Build and deployment &rarr; Source</strong>, select <strong>Deploy from a branch</strong>, choose branch <span class="mono">main</span> and folder <span class="mono">/ (root)</span>, and click <strong>Save</strong>.</li>
          <li>Within ~1 minute, GitHub publishes your live URL at <span class="mono">https://&lt;your-username&gt;.github.io/drug-target-visualizer/</span>!</li>
        </ol>
      </section>

      <section class="panel" style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px;">
        <div>
          <strong>Browser Two-Tier Cache Status</strong>
          <div style="font-size:0.84rem;color:var(--text-secondary);">
            L1 Memory entries: <span class="mono">${stats.l1Count}</span> &bull; L2 Persistent (<span class="mono">localStorage</span>) entries: <span class="mono">${stats.l2Count}</span>
          </div>
        </div>
        <button type="button" class="btn btn-sm" id="clear-cache-btn">Clear 24h Cache</button>
      </section>
    </div>
  `;

  container.querySelector("#clear-cache-btn").addEventListener("click", () => {
    apiCache.clearAll();
    renderAboutPage(container);
  });
}
