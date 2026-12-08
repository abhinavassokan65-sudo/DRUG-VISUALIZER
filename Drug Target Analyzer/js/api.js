/**
 * Unified Client-Side Scientific Data Orchestrator
 * Combines TwoTierCache + curated real JSON bundles (./data/) + live CORS-enabled public APIs:
 * UniProtKB / EBI Proteins, RCSB PDB GraphQL, AlphaFold DB, ChEMBL, PubChem, Open Targets, STRING.
 */
import { apiCache } from "./cache.js";
import { evaluateLipinski } from "./lipinski.js";

export const SOLVENT_IDS = new Set([
  "HOH", "DOD", "SO4", "PO4", "GOL", "EDO", "PEG", "PGE", "PG4", "MPD",
  "DMS", "BME", "ACT", "ACY", "CL", "NA", "MG", "CA", "ZN", "K", "MN",
  "FE", "CU", "NI", "CO", "BR", "IOD", "TRS", "MES", "HEP", "CIT", "FMT",
  "NO3", "BO3", "UNX", "UNL", "IMD", "EOH", "IPA", "ACE", "NH4", "NAG",
  "MAN", "BMA", "FUC", "GAL", "SIA", "PT", "CD", "HG", "AU", "F", "I",
  "CS", "RB", "SR", "BA", "AZI"
]);

let indexPromise = null;

export function stripEcoTags(text) {
  if (!text) return "";
  return String(text)
    .replace(/\s*\{ECO:[^}]+\}/g, "")
    .replace(/\s+\./g, ".")
    .replace(/\s{2,}/g, " ")
    .trim();
}

async function fetchJsonWithRetry(url, options = {}, timeoutMs = 10000) {
  let lastErr;
  for (let attempt = 0; attempt < 2; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const resp = await fetch(url, { ...options, signal: controller.signal });
      clearTimeout(timer);
      if (!resp.ok) {
        throw new Error(`HTTP ${resp.status} from ${new URL(url).hostname}`);
      }
      return await resp.json();
    } catch (err) {
      clearTimeout(timer);
      lastErr = err;
    }
  }
  throw lastErr;
}

export async function loadCuratedIndex() {
  const cached = apiCache.get("curated_index");
  if (cached) return cached;
  if (!indexPromise) {
    indexPromise = fetch("./data/index.json")
      .then((r) => (r.ok ? r.json() : { targets: [], featured_diseases: [] }))
      .then((data) => {
        apiCache.set("curated_index", data);
        return data;
      })
      .catch(() => ({ targets: [], featured_diseases: [] }));
  }
  return indexPromise;
}

export async function searchTargets(query) {
  const q = (query || "").trim();
  if (q.length < 2) return { results: [], warnings: [] };
  const cacheKey = `search_target:${q.toLowerCase()}`;
  const cached = apiCache.get(cacheKey);
  if (cached) return cached;

  const warnings = [];
  const index = await loadCuratedIndex();
  const qLow = q.toLowerCase();

  // 1. Instant local matches from curated targets
  const localMatches = (index.targets || [])
    .filter(
      (t) =>
        t.symbol?.toLowerCase().includes(qLow) ||
        t.name?.toLowerCase().includes(qLow) ||
        t.uniprot_id?.toLowerCase().includes(qLow) ||
        t.tag?.toLowerCase().includes(qLow)
    )
    .map((t) => ({
      uniprot_id: t.uniprot_id,
      symbol: t.symbol,
      name: t.name,
      length: t.length,
      pdb_count: t.pdb_count,
      curated: true,
    }));

  // 2. Live search via EBI Proteins API (human reviewed first), fallback UniProtKB REST
  let liveMatches = [];
  try {
    const cleanQ = encodeURIComponent(q);
    // Try UniProt REST first (quick 5s timeout) then EBI Proteins API
    try {
      const uData = await fetchJsonWithRetry(
        `https://rest.uniprot.org/uniprotkb/search?query=${encodeURIComponent(
          `(${q}) AND organism_id:9606 AND reviewed:true`
        )}&fields=accession,gene_primary,protein_name,length,xref_pdb&size=12`,
        {},
        5500
      );
      liveMatches = (uData.results || []).map((r) => ({
        uniprot_id: r.primaryAccession,
        symbol: r.genes?.[0]?.geneName?.value || r.primaryAccession,
        name:
          r.proteinDescription?.recommendedName?.fullName?.value ||
          r.proteinDescription?.submissionNames?.[0]?.fullName?.value ||
          "Human Protein",
        length: r.sequence?.length || null,
        pdb_count: (r.uniProtKBCrossReferences || []).filter((x) => x.database === "PDB").length,
        curated: false,
      }));
    } catch {
      const ebiByGene = await fetchJsonWithRetry(
        `https://www.ebi.ac.uk/proteins/api/proteins?gene=${cleanQ}&taxid=9606&reviewed=true&size=10`,
        { headers: { Accept: "application/json" } },
        9000
      );
      let items = Array.isArray(ebiByGene) ? ebiByGene : [];
      if (items.length === 0) {
        const ebiByProtein = await fetchJsonWithRetry(
          `https://www.ebi.ac.uk/proteins/api/proteins?protein=${cleanQ}&taxid=9606&reviewed=true&size=10`,
          { headers: { Accept: "application/json" } },
          9000
        );
        if (Array.isArray(ebiByProtein)) items = ebiByProtein;
      }
      liveMatches = items.map((r) => ({
        uniprot_id: r.accession,
        symbol: r.gene?.[0]?.name?.value || r.accession,
        name: r.protein?.recommendedName?.fullName?.value || r.id || "Human Protein",
        length: r.sequence?.length || null,
        pdb_count: (r.dbReferences || []).filter((x) => x.type === "PDB").length,
        curated: false,
      }));
    }
  } catch {
    warnings.push("Live UniProt/EBI search unavailable; showing curated human targets.");
  }

  const seen = new Set();
  const merged = [];
  for (const item of [...localMatches, ...liveMatches]) {
    if (!item.uniprot_id || seen.has(item.uniprot_id)) continue;
    seen.add(item.uniprot_id);
    merged.push(item);
  }

  const result = { results: merged.slice(0, 15), warnings };
  apiCache.set(cacheKey, result);
  return result;
}

export async function searchDiseases(query) {
  const q = (query || "").trim();
  if (q.length < 2) return { diseases: [], warnings: [] };
  const cacheKey = `search_disease:${q.toLowerCase()}`;
  const cached = apiCache.get(cacheKey);
  if (cached) return cached;

  const warnings = [];
  const index = await loadCuratedIndex();
  const qLow = q.toLowerCase();

  // Check offline featured disease bundle first (e.g., Alzheimer's)
  const localDiseases = (index.featured_diseases || []).filter((d) =>
    d.name?.toLowerCase().includes(qLow)
  );

  let liveDiseases = [];
  try {
    const gql = `
      query($q: String!) {
        search(queryString: $q, entityNames: ["disease"], page: { index: 0, size: 5 }) {
          hits { id name description }
        }
      }
    `;
    const resp = await fetchJsonWithRetry(
      "https://api.platform.opentargets.org/api/v4/graphql",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: gql, variables: { q } }),
      },
      9000
    );
    const hits = resp?.data?.search?.hits || [];
    if (hits.length > 0) {
      const topHit = hits[0];
      const targetsGql = `
        query($efoId: String!) {
          disease(efoId: $efoId) {
            id name description
            associatedTargets(page: { index: 0, size: 15 }) {
              rows {
                score
                target {
                  id approvedSymbol approvedName
                  proteinIds { id source }
                }
                datatypeScores { id score }
              }
            }
          }
        }
      `;
      const dResp = await fetchJsonWithRetry(
        "https://api.platform.opentargets.org/api/v4/graphql",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ query: targetsGql, variables: { efoId: topHit.id } }),
        },
        9000
      );
      const dis = dResp?.data?.disease;
      if (dis) {
        liveDiseases.push({
          disease_id: dis.id,
          name: dis.name,
          description: dis.description || "",
          other_hits: hits.slice(1, 5),
          targets: (dis.associatedTargets?.rows || []).map((row) => {
            const pids = (row.target?.proteinIds || []).filter((p) =>
              (p.source || "").toLowerCase().includes("uniprot")
            );
            return {
              ensembl_id: row.target?.id,
              symbol: row.target?.approvedSymbol,
              name: row.target?.approvedName,
              uniprot_id: pids[0]?.id || null,
              score: Number((row.score || 0).toFixed(3)),
              top_evidence: (row.datatypeScores || [])
                .slice()
                .sort((a, b) => b.score - a.score)
                .slice(0, 3),
            };
          }),
        });
      }
    }
  } catch {
    if (localDiseases.length === 0) {
      warnings.push("Open Targets GraphQL was unreachable; try 'Alzheimer' for offline disease associations.");
    }
  }

  const diseases = liveDiseases.length > 0 ? liveDiseases : localDiseases;
  const out = { diseases, warnings };
  apiCache.set(cacheKey, out);
  return out;
}

async function fetchLiveOverview(uniprotId) {
  // Try EBI Proteins API (reliable CORS & fast) and UniProt REST
  let raw = null;
  let viaEbi = false;
  try {
    raw = await fetchJsonWithRetry(
      `https://www.ebi.ac.uk/proteins/api/proteins/${encodeURIComponent(uniprotId)}`,
      { headers: { Accept: "application/json" } },
      9000
    );
    viaEbi = true;
  } catch {
    raw = await fetchJsonWithRetry(
      `https://rest.uniprot.org/uniprotkb/${encodeURIComponent(uniprotId)}.json`,
      {},
      9000
    );
  }

  if (viaEbi) {
    const genes = raw.gene || [];
    const symbol = genes[0]?.name?.value || uniprotId;
    const synonyms = genes.flatMap((g) => (g.synonyms || []).map((s) => s.value)).filter(Boolean);
    const prot = raw.protein || {};
    const name = prot.recommendedName?.fullName?.value || symbol;
    const functionTexts = [];
    const subcellular = [];
    const familyTexts = [];
    for (const c of raw.comments || []) {
      if (c.type === "FUNCTION") {
        for (const t of c.text || []) functionTexts.push(stripEcoTags(t.value));
      } else if (c.type === "SUBCELLULAR_LOCATION") {
        for (const l of c.locations || []) {
          if (l.location?.value) subcellular.push(l.location.value);
        }
      } else if (c.type === "SIMILARITY") {
        for (const t of c.text || []) familyTexts.push(stripEcoTags(t.value));
      }
    }
    const sites = [];
    const domains = [];
    for (const f of raw.features || []) {
      const ftype = (f.type || "").toUpperCase();
      if (ftype === "ACT_SITE" || ftype === "BINDING") {
        sites.push({
          type: ftype === "ACT_SITE" ? "Active site" : "Binding site",
          start: Number(f.begin) || f.begin,
          end: Number(f.end) || f.end,
          description: stripEcoTags(f.description || ""),
          ligand: typeof f.ligand === "object" ? f.ligand?.name || "" : "",
        });
      } else if (["DOMAIN", "TRANSMEM", "REGION"].includes(ftype) && domains.length < 12) {
        domains.push({
          type: ftype,
          start: Number(f.begin) || f.begin,
          end: Number(f.end) || f.end,
          description: stripEcoTags(f.description || ""),
        });
      }
    }
    let ensemblId = null;
    let chemblId = null;
    let stringId = null;
    const pdbIds = [];
    for (const x of raw.dbReferences || []) {
      if (x.type === "Ensembl" && !ensemblId) {
        const gid = x.properties?.["gene ID"] || "";
        if (gid.startsWith("ENSG")) ensemblId = gid.split(".")[0];
      } else if (x.type === "ChEMBL" && !chemblId) {
        chemblId = x.id;
      } else if (x.type === "PDB") {
        pdbIds.push(x.id);
      } else if (x.type === "STRING" && !stringId) {
        stringId = x.id;
      }
    }
    return {
      uniprot_id: raw.accession || uniprotId,
      entry_id: raw.id,
      symbol,
      synonyms: synonyms.slice(0, 6),
      name,
      organism: raw.organism?.names?.[0]?.value || "Homo sapiens",
      length: raw.sequence?.length || null,
      mass_da: raw.sequence?.mass || null,
      function: functionTexts.slice(0, 2).join(" "),
      family: familyTexts[0] || "Human Protein Target",
      subcellular_locations: [...new Set(subcellular)].slice(0, 6),
      ensembl_id: ensemblId,
      chembl_id: chemblId,
      string_id: stringId,
      pdb_count: pdbIds.length,
      pdb_ids: pdbIds.slice(0, 30),
      sites: sites.slice(0, 30),
      domains,
    };
  }

  // UniProtKB REST format
  const genes = raw.genes || [];
  const symbol = genes[0]?.geneName?.value || uniprotId;
  const functionTexts = [];
  const subcellular = [];
  const familyTexts = [];
  for (const c of raw.comments || []) {
    if (c.commentType === "FUNCTION") {
      for (const t of c.texts || []) functionTexts.push(stripEcoTags(t.value));
    } else if (c.commentType === "SUBCELLULAR LOCATION") {
      for (const sl of c.subcellularLocations || []) {
        if (sl.location?.value) subcellular.push(sl.location.value);
      }
    } else if (c.commentType === "SIMILARITY") {
      for (const t of c.texts || []) familyTexts.push(stripEcoTags(t.value));
    }
  }
  const sites = [];
  for (const f of raw.features || []) {
    if (f.type === "Active site" || f.type === "Binding site") {
      sites.push({
        type: f.type,
        start: f.location?.start?.value,
        end: f.location?.end?.value,
        description: stripEcoTags(f.description || ""),
        ligand: f.ligand?.name || "",
      });
    }
  }
  let ensemblId = null;
  let chemblId = null;
  let stringId = null;
  const pdbIds = [];
  for (const x of raw.uniProtKBCrossReferences || []) {
    if (x.database === "Ensembl" && !ensemblId) {
      const p = (x.properties || []).find((pr) => pr.key === "GeneId" && pr.value?.startsWith("ENSG"));
      if (p) ensemblId = p.value.split(".")[0];
    } else if (x.database === "ChEMBL" && !chemblId) {
      chemblId = x.id;
    } else if (x.database === "PDB") {
      pdbIds.push(x.id);
    } else if (x.database === "STRING" && !stringId) {
      stringId = x.id;
    }
  }
  return {
    uniprot_id: raw.primaryAccession || uniprotId,
    entry_id: raw.uniProtkbId,
    symbol,
    synonyms: [],
    name: raw.proteinDescription?.recommendedName?.fullName?.value || symbol,
    organism: raw.organism?.scientificName || "Homo sapiens",
    length: raw.sequence?.length || null,
    mass_da: raw.sequence?.molWeight || null,
    function: functionTexts.slice(0, 2).join(" "),
    family: familyTexts[0] || "Human Protein Target",
    subcellular_locations: [...new Set(subcellular)].slice(0, 6),
    ensembl_id: ensemblId,
    chembl_id: chemblId,
    string_id: stringId,
    pdb_count: pdbIds.length,
    pdb_ids: pdbIds.slice(0, 30),
    sites: sites.slice(0, 30),
    domains: [],
  };
}

async function fetchLiveStructures(pdbIds) {
  const ids = (pdbIds || []).slice(0, 18);
  if (ids.length === 0) return [];
  const query = `
    query($ids: [String!]!) {
      entries(entry_ids: $ids) {
        rcsb_id
        struct { title }
        rcsb_entry_info { resolution_combined experimental_method }
        rcsb_accession_info { initial_release_date }
        nonpolymer_entities {
          pdbx_entity_nonpoly { comp_id name }
          nonpolymer_comp {
            chem_comp { id name formula formula_weight }
            rcsb_chem_comp_descriptor { SMILES_stereo InChIKey }
          }
        }
      }
    }
  `;
  const resp = await fetchJsonWithRetry("https://data.rcsb.org/graphql", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query, variables: { ids } }),
  });
  const entries = resp?.data?.entries || [];
  const out = entries
    .filter(Boolean)
    .map((e) => {
      const resArr = e.rcsb_entry_info?.resolution_combined || [];
      const res = resArr[0] != null ? Number(Number(resArr[0]).toFixed(2)) : null;
      const ligands = [];
      for (const np of e.nonpolymer_entities || []) {
        const compId = (np.pdbx_entity_nonpoly?.comp_id || "").toUpperCase();
        if (!compId || SOLVENT_IDS.has(compId)) continue;
        const cc = np.nonpolymer_comp?.chem_comp || {};
        const desc = np.nonpolymer_comp?.rcsb_chem_comp_descriptor || {};
        ligands.push({
          comp_id: compId,
          name: cc.name || np.pdbx_entity_nonpoly?.name || compId,
          formula: cc.formula || null,
          mw: cc.formula_weight || null,
          smiles: desc.SMILES_stereo || null,
          inchikey: desc.InChIKey || null,
        });
      }
      return {
        pdb_id: e.rcsb_id,
        title: e.struct?.title || "",
        method: e.rcsb_entry_info?.experimental_method || "X-RAY DIFFRACTION",
        resolution: res,
        release_date: (e.rcsb_accession_info?.initial_release_date || "").slice(0, 10),
        ligands,
        cif_url: `https://files.rcsb.org/download/${e.rcsb_id}.cif`,
      };
    });
  out.sort((a, b) => {
    const ligDiff = (b.ligands.length > 0 ? 1 : 0) - (a.ligands.length > 0 ? 1 : 0);
    if (ligDiff !== 0) return ligDiff;
    return (a.resolution ?? 999) - (b.resolution ?? 999);
  });
  return out;
}

async function fetchLiveAlphaFold(uniprotId) {
  const arr = await fetchJsonWithRetry(
    `https://alphafold.ebi.ac.uk/api/prediction/${encodeURIComponent(uniprotId)}`
  );
  if (!Array.isArray(arr) || !arr[0]) return null;
  const item = arr[0];
  return {
    entry_id: item.entryId,
    latest_version: item.latestVersion,
    cif_url: item.cifUrl,
    pdb_url: item.pdbUrl,
    global_plddt: item.globalMetricValue,
    model_created_date: item.modelCreatedDate,
  };
}

function stageToPhase(stage) {
  const s = (stage || "").toUpperCase();
  if (s === "APPROVAL" || s === "PHASE_4") return 4;
  if (s === "PHASE_3" || s === "PHASE_2_3") return 3;
  if (s === "PHASE_2" || s === "PHASE_1_2") return 2;
  if (s === "PHASE_1") return 1;
  return 0;
}

async function fetchOpenTargetsKnownDrugs(ensemblId) {
  if (!ensemblId) return [];
  const query = `
    query($ensemblId: String!) {
      target(ensemblId: $ensemblId) {
        drugAndClinicalCandidates {
          rows {
            id
            maxClinicalStage
            drug {
              id
              name
              drugType
              maximumClinicalStage
              mechanismsOfAction { rows { mechanismOfAction actionType } }
            }
          }
        }
      }
    }
  `;
  const resp = await fetchJsonWithRetry("https://api.platform.opentargets.org/api/v4/graphql", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query, variables: { ensemblId } }),
  });
  const rows = resp?.data?.target?.drugAndClinicalCandidates?.rows || [];
  const byId = new Map();
  for (const r of rows) {
    const cid = r.drug?.id;
    const name = r.drug?.name;
    if (!cid || !name) continue;
    const phase = Math.max(stageToPhase(r.maxClinicalStage), stageToPhase(r.drug?.maximumClinicalStage));
    const moa = r.drug?.mechanismsOfAction?.rows?.[0];
    if (!byId.has(cid) || phase > (byId.get(cid).max_phase || 0)) {
      byId.set(cid, {
        chembl_id: cid,
        name,
        molecule_type: r.drug?.drugType || "Small molecule",
        mechanism: moa?.mechanismOfAction || "Targeted clinical candidate",
        action_type: moa?.actionType || "MODULATOR",
        max_phase: phase,
        first_approval: null,
        synonyms: [],
        source_type: "Open Targets + PubChem",
        pchembl: null,
        lipinski: evaluateLipinski({}),
      });
    }
  }
  const out = [...byId.values()]
    .sort((a, b) => (b.max_phase || 0) - (a.max_phase || 0) || a.name.localeCompare(b.name))
    .slice(0, 20);

  // Enrich top 12 small molecules from PubChem in parallel
  await Promise.allSettled(
    out.slice(0, 12).map(async (d) => {
      if (!(d.molecule_type || "").toLowerCase().includes("small molecule")) return;
      try {
        const props = "MolecularFormula,MolecularWeight,XLogP,TPSA,HBondDonorCount,HBondAcceptorCount,RotatableBondCount,CanonicalSMILES,InChIKey";
        const pc = await fetchJsonWithRetry(
          `https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/name/${encodeURIComponent(d.name)}/property/${props}/JSON`,
          {},
          7000
        );
        const p = pc?.PropertyTable?.Properties?.[0];
        if (!p) return;
        const mw = p.MolecularWeight != null ? Number(p.MolecularWeight) : null;
        const alogp = p.XLogP != null ? Number(p.XLogP) : null;
        const hbd = p.HBondDonorCount ?? null;
        const hba = p.HBondAcceptorCount ?? null;
        const psa = p.TPSA != null ? Number(p.TPSA) : null;
        const rtb = p.RotatableBondCount ?? null;
        Object.assign(d, {
          smiles: p.CanonicalSMILES || p.SMILES || p.ConnectivitySMILES || null,
          inchikey: p.InChIKey || null,
          formula: p.MolecularFormula || null,
          mw,
          alogp,
          hbd,
          hba,
          psa,
          rtb,
          lipinski: evaluateLipinski({ mw, alogp, hbd, hba, psa, rtb }),
        });
      } catch {
        // Ignore single compound lookup failures
      }
    })
  );
  return out;
}

async function fetchLiveDrugs(chemblTargetId, ensemblId = null) {
  const map = new Map();
  let mode = "mechanisms";

  if (chemblTargetId) {
    try {
      const mechResp = await fetchJsonWithRetry(
        `https://www.ebi.ac.uk/chembl/api/data/mechanism.json?target_chembl_id=${encodeURIComponent(
          chemblTargetId
        )}&limit=100`,
        {},
        7000
      );
      for (const m of mechResp?.mechanisms || []) {
        const cid = m.molecule_chembl_id;
        if (!cid || map.has(cid)) continue;
        map.set(cid, {
          chembl_id: cid,
          mechanism: m.mechanism_of_action || "Modulator",
          action_type: m.action_type || "MODULATOR",
          max_phase: m.max_phase,
          source_type: "Clinical Mechanism",
          pchembl: null,
        });
      }

      if (map.size === 0) {
        mode = "bioactivities";
        const actResp = await fetchJsonWithRetry(
          `https://www.ebi.ac.uk/chembl/api/data/activity.json?target_chembl_id=${encodeURIComponent(
            chemblTargetId
          )}&pchembl_value__gte=7.0&limit=70`,
          {},
          7000
        );
        for (const a of actResp?.activities || []) {
          const cid = a.molecule_chembl_id;
          if (!cid) continue;
          const pv = a.pchembl_value != null ? Number(Number(a.pchembl_value).toFixed(2)) : null;
          const prev = map.get(cid);
          if (!prev || (pv && (prev.pchembl || 0) < pv)) {
            map.set(cid, {
              chembl_id: cid,
              mechanism: `Potent ${a.standard_type || "Bioactive"} (${a.standard_value || ""} ${
                a.standard_units || ""
              })`.trim(),
              action_type: "BIOACTIVE",
              max_phase: null,
              source_type: "Bioactivity (pChEMBL >= 7.0)",
              pchembl: pv,
            });
          }
        }
      }

      const ids = [...map.keys()].slice(0, 35);
      if (ids.length > 0) {
        const molResp = await fetchJsonWithRetry(
          `https://www.ebi.ac.uk/chembl/api/data/molecule.json?molecule_chembl_id__in=${ids.join(",")}&limit=35`,
          {},
          8000
        );
        for (const mol of molResp?.molecules || []) {
          const cid = mol.molecule_chembl_id;
          const entry = map.get(cid);
          if (!entry) continue;
          const props = mol.molecule_properties || {};
          const structs = mol.molecule_structures || {};
          const phase = Number(mol.max_phase ?? entry.max_phase ?? 0);
          const mw = props.full_mwt ?? props.mw_freebase;
          const alogp = props.alogp;
          const hbd = props.hbd;
          const hba = props.hba;
          const psa = props.psa;
          const rtb = props.rtb;

          Object.assign(entry, {
            name: mol.pref_name || cid,
            molecule_type: mol.molecule_type || "Small molecule",
            max_phase: Number.isFinite(phase) ? phase : 0,
            first_approval: mol.first_approval || null,
            oral: mol.oral,
            smiles: structs.canonical_smiles || null,
            inchikey: structs.standard_inchi_key || null,
            formula: props.full_molformula || null,
            mw: mw != null ? Number(mw) : null,
            alogp: alogp != null ? Number(alogp) : null,
            hbd: hbd != null ? Number(hbd) : null,
            hba: hba != null ? Number(hba) : null,
            psa: psa != null ? Number(psa) : null,
            rtb: rtb != null ? Number(rtb) : null,
            aromatic_rings: props.aromatic_rings ?? null,
            qed_weighted: props.qed_weighted != null ? Number(props.qed_weighted) : null,
            synonyms: (mol.molecule_synonyms || []).slice(0, 4).map((s) => s.molecule_synonym).filter(Boolean),
            lipinski: evaluateLipinski({ mw, alogp, hbd, hba, psa, rtb }),
          });
        }
      }
    } catch {
      // Fall through to Open Targets + PubChem
    }
  }

  const drugs = [...map.values()]
    .filter((d) => d.name)
    .sort((a, b) => (b.max_phase || 0) - (a.max_phase || 0) || (b.pchembl || 0) - (a.pchembl || 0));

  if (drugs.length === 0 && ensemblId) {
    const otDrugs = await fetchOpenTargetsKnownDrugs(ensemblId);
    if (otDrugs.length > 0) return { drugs: otDrugs, mode: "opentargets_pubchem" };
  }

  return { drugs, mode };
}

async function fetchLiveDiseases(ensemblId) {
  if (!ensemblId) return [];
  const query = `
    query($ensemblId: String!) {
      target(ensemblId: $ensemblId) {
        associatedDiseases(page: { index: 0, size: 15 }) {
          rows {
            disease { id name therapeuticAreas { name } }
            score
            datatypeScores { id score }
          }
        }
      }
    }
  `;
  const resp = await fetchJsonWithRetry("https://api.platform.opentargets.org/api/v4/graphql", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query, variables: { ensemblId } }),
  });
  const rows = resp?.data?.target?.associatedDiseases?.rows || [];
  return rows.map((r) => ({
    disease_id: r.disease?.id,
    name: r.disease?.name,
    score: Number((r.score || 0).toFixed(3)),
    therapeutic_areas: (r.disease?.therapeuticAreas || []).slice(0, 2).map((t) => t.name),
    evidence: (r.datatypeScores || [])
      .filter((d) => d.score > 0.01)
      .sort((a, b) => b.score - a.score)
      .slice(0, 4)
      .map((d) => ({ type: d.id, score: Number(d.score.toFixed(3)) })),
  }));
}

async function fetchLiveStringNetwork(symbol) {
  const edges = await fetchJsonWithRetry(
    `https://string-db.org/api/json/interaction_partners?identifiers=${encodeURIComponent(
      symbol
    )}&species=9606&limit=50&required_score=400`
  );
  const partners = [];
  const seen = new Set();
  for (const e of edges || []) {
    const partner = e.preferredName_A === symbol ? e.preferredName_B : e.preferredName_A;
    if (!partner || partner === symbol || seen.has(partner)) continue;
    seen.add(partner);
    partners.push({
      symbol: partner,
      string_id: e.preferredName_A === symbol ? e.stringId_B : e.stringId_A,
      score: Number((e.score || 0).toFixed(3)),
      escore: Number((e.escore || 0).toFixed(3)),
      dscore: Number((e.dscore || 0).toFixed(3)),
      tscore: Number((e.tscore || 0).toFixed(3)),
      uniprot_id: null,
    });
  }
  return partners;
}

export async function getTargetBundle(rawId) {
  const uniprotId = (rawId || "").trim().toUpperCase();
  if (!uniprotId) throw new Error("Missing UniProt accession ID.");

  const cacheKey = `bundle:${uniprotId}`;
  const cached = apiCache.get(cacheKey);
  if (cached) return cached;

  // 1. Try curated pre-fetched bundle first (zero-latency + works completely offline!)
  try {
    const r = await fetch(`./data/targets/${encodeURIComponent(uniprotId)}.json`);
    if (r.ok) {
      const data = await r.json();
      const out = { ...data, warnings: [], sourceMode: "curated" };
      apiCache.set(cacheKey, out);
      return out;
    }
  } catch {
    // Not in curated directory; fetch live below
  }

  // 2. Live multi-database parallel orchestration with graceful partial-failure handling
  const warnings = [];
  const overview = await fetchLiveOverview(uniprotId);

  const [structRes, afRes, drugsRes, diseaseRes, netRes] = await Promise.allSettled([
    fetchLiveStructures(overview.pdb_ids),
    fetchLiveAlphaFold(overview.uniprot_id),
    fetchLiveDrugs(overview.chembl_id, overview.ensembl_id),
    fetchLiveDiseases(overview.ensembl_id),
    fetchLiveStringNetwork(overview.symbol),
  ]);

  const structures = structRes.status === "fulfilled" ? structRes.value : [];
  if (structRes.status === "rejected") warnings.push("RCSB PDB structures could not be loaded.");

  const alphafold = afRes.status === "fulfilled" ? afRes.value : null;
  if (afRes.status === "rejected") warnings.push("AlphaFold prediction unavailable for this accession.");

  const drugs = drugsRes.status === "fulfilled" ? drugsRes.value.drugs : [];
  const drug_source_mode = drugsRes.status === "fulfilled" ? drugsRes.value.mode : "none";
  if (drugsRes.status === "rejected") warnings.push("ChEMBL drug/bioactivity query failed.");

  const diseases = diseaseRes.status === "fulfilled" ? diseaseRes.value : [];
  if (diseaseRes.status === "rejected") warnings.push("Open Targets disease associations unavailable.");

  const partners = netRes.status === "fulfilled" ? netRes.value : [];
  if (netRes.status === "rejected") warnings.push("STRING protein-protein interaction query timed out.");

  const bundle = {
    overview,
    structures,
    alphafold,
    drugs,
    drug_source_mode,
    diseases,
    network: {
      center: overview.symbol,
      uniprot_id: overview.uniprot_id,
      partners,
    },
    warnings,
    sourceMode: "live",
  };

  apiCache.set(cacheKey, bundle);
  return bundle;
}

export async function resolveSymbolToUniProt(symbol) {
  const s = (symbol || "").trim();
  if (!s) return null;
  const idx = await loadCuratedIndex();
  const hit = (idx.targets || []).find((t) => t.symbol?.toUpperCase() === s.toUpperCase());
  if (hit) return hit.uniprot_id;

  const { results } = await searchTargets(s);
  const exact = results.find((r) => r.symbol?.toUpperCase() === s.toUpperCase());
  return exact?.uniprot_id || results[0]?.uniprot_id || null;
}

export async function fetchPubChemPropertiesBySmiles(smiles) {
  const s = (smiles || "").trim();
  if (!s) return null;
  const cacheKey = `pubchem_smiles:${s}`;
  const cached = apiCache.get(cacheKey);
  if (cached) return cached;

  const props = [
    "MolecularFormula",
    "MolecularWeight",
    "XLogP",
    "TPSA",
    "HBondDonorCount",
    "HBondAcceptorCount",
    "RotatableBondCount",
    "CanonicalSMILES",
    "InChIKey",
    "IUPACName",
  ].join(",");

  const resp = await fetchJsonWithRetry(
    `https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/smiles/property/${props}/JSON`,
    {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: `smiles=${encodeURIComponent(s)}`,
    },
    10000
  );
  const p = resp?.PropertyTable?.Properties?.[0];
  if (!p) return null;
  const out = {
    cid: p.CID,
    formula: p.MolecularFormula,
    mw: p.MolecularWeight != null ? Number(p.MolecularWeight) : null,
    alogp: p.XLogP != null ? Number(p.XLogP) : null,
    psa: p.TPSA != null ? Number(p.TPSA) : null,
    hbd: p.HBondDonorCount ?? null,
    hba: p.HBondAcceptorCount ?? null,
    rtb: p.RotatableBondCount ?? null,
    smiles: p.CanonicalSMILES || s,
    inchikey: p.InChIKey || null,
    iupac: p.IUPACName || null,
  };
  apiCache.set(cacheKey, out);
  return out;
}
