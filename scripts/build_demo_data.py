"""
Build verified real scientific JSON & mmCIF bundles for Drug Target Visualizer.
Fetches real records from UniProt, RCSB PDB, AlphaFold DB, ChEMBL, PubChem,
Open Targets, and STRING DB, and records CORS support for browser-side calls.
"""
import json
import os
import socket
import time
import urllib.parse
import requests
import urllib3.util.connection as urllib3_cn

# Prefer IPv4 to avoid IPv6 blackholes on Windows/campus networks
urllib3_cn.allowed_gai_family = lambda: socket.AF_INET

OUT_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "data")
STRUCT_DIR = os.path.join(OUT_DIR, "structures")
TARGETS_DIR = os.path.join(OUT_DIR, "targets")
os.makedirs(STRUCT_DIR, exist_ok=True)
os.makedirs(TARGETS_DIR, exist_ok=True)

HEADERS = {"User-Agent": "DrugTargetVisualizer-JainUniv/1.0 (Educational)"}

SOLVENT_IDS = {
    "HOH", "DOD", "SO4", "PO4", "GOL", "EDO", "PEG", "PGE", "PG4", "MPD",
    "DMS", "BME", "ACT", "ACY", "CL", "NA", "MG", "CA", "ZN", "K", "MN",
    "FE", "CU", "NI", "CO", "BR", "IOD", "TRS", "MES", "HEP", "CIT", "FMT",
    "NO3", "BO3", "UNX", "UNL", "IMD", "EOH", "IPA", "ACE", "NH4", "NAG",
    "MAN", "BMA", "FUC", "GAL", "SIA", "PT", "CD", "HG", "AU", "F", "I",
    "CS", "RB", "SR", "BA", "AZI"
}

TARGETS = [
    {"uniprot": "P00533", "symbol": "EGFR", "preferred_pdb": "1M17", "tag": "Oncology Kinase • ATP-competitive inhibitors"},
    {"uniprot": "Q9BYF1", "symbol": "ACE2", "preferred_pdb": "1R42", "tag": "Metalloprotease • Bioactivity fallback example"},
    {"uniprot": "P15056", "symbol": "BRAF", "preferred_pdb": "4R52", "tag": "MAPK Kinase • V600E melanoma target"},
    {"uniprot": "P03372", "symbol": "ESR1", "preferred_pdb": "3ERT", "tag": "Nuclear Receptor • Tamoxifen binding pocket"},
    {"uniprot": "P35354", "symbol": "PTGS2", "preferred_pdb": "5KIR", "tag": "COX-2 Enzyme • Classic NSAID medicinal chemistry"},
    {"uniprot": "P22303", "symbol": "ACHE", "preferred_pdb": "4EY7", "tag": "Alzheimer's Target • Acetylcholinesterase"},
    {"uniprot": "P00519", "symbol": "ABL1", "preferred_pdb": "2HYY", "tag": "BCR-ABL Kinase • Imatinib structure-based design"},
    {"uniprot": "P04035", "symbol": "HMGCR", "preferred_pdb": "1HWK", "tag": "Lipid Metabolism • Statin enzyme inhibition"},
]


def strip_eco_tags(text: str) -> str:
    import re
    if not text:
        return ""
    cleaned = re.sub(r"\s*\{ECO:[^}]+\}", "", text)
    cleaned = re.sub(r"\s+\.", ".", cleaned)
    cleaned = re.sub(r"\s{2,}", " ", cleaned)
    return cleaned.strip()


def compute_lipinski(mw, alogp, hbd, hba, psa, rtb):
    def to_num(v):
        try:
            return float(v) if v is not None and v != "" else None
        except (ValueError, TypeError):
            return None

    mw_n = to_num(mw)
    logp_n = to_num(alogp)
    hbd_n = to_num(hbd)
    hba_n = to_num(hba)
    psa_n = to_num(psa)
    rtb_n = to_num(rtb)

    checks = []
    violations = 0
    known = 0
    rules = [
        ("MW <= 500 Da", mw_n, lambda x: x <= 500, "Da"),
        ("LogP <= 5", logp_n, lambda x: x <= 5, ""),
        ("H-Bond Donors <= 5", hbd_n, lambda x: x <= 5, ""),
        ("H-Bond Acceptors <= 10", hba_n, lambda x: x <= 10, ""),
    ]
    for label, val, fn, unit in rules:
        if val is None:
            checks.append({"rule": label, "value": None, "pass": None, "unit": unit})
        else:
            known += 1
            ok = fn(val)
            if not ok:
                violations += 1
            checks.append({"rule": label, "value": round(val, 2), "pass": ok, "unit": unit})

    veber_pass = None
    if psa_n is not None and rtb_n is not None:
        veber_pass = (psa_n <= 140) and (rtb_n <= 10)

    return {
        "passes": (violations <= 1) if known >= 3 else None,
        "violations": violations if known > 0 else None,
        "checks": checks,
        "veber_passes": veber_pass,
    }


def check_cors():
    tests = [
        ("UniProt", "GET", "https://rest.uniprot.org/uniprotkb/P00533.json", None),
        ("EBI Proteins", "GET", "https://www.ebi.ac.uk/proteins/api/proteins/P00533", None),
        ("RCSB GraphQL", "POST", "https://data.rcsb.org/graphql", {"query": "{ entry(entry_id:\"1M17\"){ struct{ title } } }"}),
        ("RCSB Files", "GET", "https://files.rcsb.org/download/1M17.cif", None),
        ("AlphaFold DB", "GET", "https://alphafold.ebi.ac.uk/api/prediction/P00533", None),
        ("ChEMBL", "GET", "https://www.ebi.ac.uk/chembl/api/data/mechanism.json?target_chembl_id=CHEMBL203&limit=2", None),
        ("PubChem", "GET", "https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/name/erlotinib/property/MolecularFormula,MolecularWeight,XLogP,TPSA,HBondDonorCount,HBondAcceptorCount,RotatableBondCount,CanonicalSMILES/JSON", None),
        ("Open Targets", "POST", "https://api.platform.opentargets.org/api/v4/graphql", {"query": "{ target(ensemblId:\"ENSG00000146648\"){ id approvedSymbol } }"}),
        ("STRING DB", "GET", "https://string-db.org/api/json/interaction_partners?identifiers=EGFR&species=9606&limit=5", None),
    ]
    results = {}
    for name, method, url, payload in tests:
        try:
            req_headers = dict(HEADERS)
            req_headers["Origin"] = "https://example.github.io"
            if method == "POST":
                r = requests.post(url, json=payload, headers=req_headers, timeout=12)
            else:
                r = requests.get(url, headers=req_headers, timeout=12)
            results[name] = {
                "status": r.status_code,
                "acao": r.headers.get("Access-Control-Allow-Origin"),
                "ok": r.ok,
            }
        except Exception as e:
            results[name] = {"status": None, "error": str(e)}
    print("=== CORS CHECK ===")
    print(json.dumps(results, indent=2))
    return results


def fetch_uniprot(accession):
    d = None
    via_ebi = False
    try:
        r = requests.get(f"https://rest.uniprot.org/uniprotkb/{accession}.json", headers=HEADERS, timeout=3)
        if r.ok:
            d = r.json()
    except Exception:
        d = None

    if d is None:
        r = requests.get(f"https://www.ebi.ac.uk/proteins/api/proteins/{accession}", headers={"Accept": "application/json", **HEADERS}, timeout=18)
        r.raise_for_status()
        d = r.json()
        via_ebi = True

    if via_ebi:
        genes = d.get("gene", [])
        symbol = genes[0].get("name", {}).get("value", accession) if genes else accession
        synonyms = [s.get("value") for g in genes for s in g.get("synonyms", []) if s.get("value")]
        prot = d.get("protein", {})
        rec_name = prot.get("recommendedName", {}).get("fullName", {}).get("value", symbol)
        alt_names = [a.get("fullName", {}).get("value") for a in prot.get("alternativeName", []) if a.get("fullName")]
        function_texts, subcellular, family_texts = [], [], []
        for c in d.get("comments", []):
            ctype = c.get("type")
            if ctype == "FUNCTION":
                for t in c.get("text", []):
                    function_texts.append(strip_eco_tags(t.get("value", "")))
            elif ctype == "SUBCELLULAR_LOCATION":
                for sl in c.get("locations", []):
                    loc = sl.get("location", {}).get("value")
                    if loc:
                        subcellular.append(loc)
            elif ctype == "SIMILARITY":
                for t in c.get("text", []):
                    family_texts.append(strip_eco_tags(t.get("value", "")))
        sites, domains = [], []
        for f in d.get("features", []):
            ftype = (f.get("type") or "").upper()
            begin = f.get("begin")
            end = f.get("end")
            if ftype in ("ACT_SITE", "BINDING"):
                sites.append({
                    "type": "Active site" if ftype == "ACT_SITE" else "Binding site",
                    "start": int(begin) if str(begin).isdigit() else begin,
                    "end": int(end) if str(end).isdigit() else end,
                    "description": strip_eco_tags(f.get("description", "")),
                    "ligand": (f.get("ligand") or {}).get("name", "") if isinstance(f.get("ligand"), dict) else "",
                })
            elif ftype in ("DOMAIN", "TRANSMEM", "REGION") and len(domains) < 12:
                domains.append({
                    "type": ftype.title(),
                    "start": int(begin) if str(begin).isdigit() else begin,
                    "end": int(end) if str(end).isdigit() else end,
                    "description": strip_eco_tags(f.get("description", "")),
                })
        ensembl_id, chembl_id, string_id, pdb_ids = None, None, None, []
        for xref in d.get("dbReferences", []):
            db = xref.get("type")
            if db == "Ensembl" and not ensembl_id:
                props = xref.get("properties") or {}
                gid = props.get("gene ID", "")
                if gid.startswith("ENSG"):
                    ensembl_id = gid.split(".")[0]
            elif db == "ChEMBL" and not chembl_id:
                chembl_id = xref.get("id")
            elif db == "PDB":
                pdb_ids.append(xref.get("id"))
            elif db == "STRING" and not string_id:
                string_id = xref.get("id")
        seq_info = d.get("sequence", {})
        return {
            "uniprot_id": d.get("accession", accession),
            "entry_id": d.get("id"),
            "symbol": symbol,
            "synonyms": synonyms[:6],
            "name": rec_name,
            "alt_names": [a for a in alt_names if a][:4],
            "organism": (d.get("organism") or {}).get("names", [{}])[0].get("value", "Homo sapiens"),
            "length": seq_info.get("length"),
            "mass_da": seq_info.get("mass"),
            "function": " ".join(function_texts[:2]),
            "family": family_texts[0] if family_texts else "Human Protein Target",
            "subcellular_locations": list(dict.fromkeys(subcellular))[:6],
            "ensembl_id": ensembl_id,
            "chembl_id": chembl_id,
            "string_id": string_id,
            "pdb_count": len(pdb_ids),
            "pdb_ids": pdb_ids[:30],
            "sites": sites[:30],
            "domains": domains,
        }

    genes = d.get("genes", [])
    symbol = genes[0]["geneName"]["value"] if genes and "geneName" in genes[0] else accession
    synonyms = [s["value"] for g in genes for s in g.get("synonyms", []) if "value" in s]

    prot_desc = d.get("proteinDescription", {})
    rec_name = prot_desc.get("recommendedName", {}).get("fullName", {}).get("value", symbol)
    alt_names = [a.get("fullName", {}).get("value") for a in prot_desc.get("alternativeNames", []) if a.get("fullName")]

    function_texts = []
    subcellular = []
    family_texts = []
    for c in d.get("comments", []):
        ctype = c.get("commentType")
        if ctype == "FUNCTION":
            for t in c.get("texts", []):
                function_texts.append(strip_eco_tags(t.get("value", "")))
        elif ctype == "SUBCELLULAR LOCATION":
            for sl in c.get("subcellularLocations", []):
                loc = sl.get("location", {}).get("value")
                if loc:
                    subcellular.append(loc)
        elif ctype == "SIMILARITY":
            for t in c.get("texts", []):
                family_texts.append(strip_eco_tags(t.get("value", "")))

    sites = []
    domains = []
    for f in d.get("features", []):
        ftype = f.get("type")
        loc = f.get("location", {})
        start = loc.get("start", {}).get("value")
        end = loc.get("end", {}).get("value")
        if ftype in ("Active site", "Binding site"):
            ligand_name = ""
            if isinstance(f.get("ligand"), dict):
                ligand_name = f["ligand"].get("name", "")
            sites.append({
                "type": ftype,
                "start": start,
                "end": end,
                "description": strip_eco_tags(f.get("description", "")),
                "ligand": ligand_name,
            })
        elif ftype in ("Domain", "Transmembrane", "Region") and len(domains) < 12:
            domains.append({
                "type": ftype,
                "start": start,
                "end": end,
                "description": strip_eco_tags(f.get("description", "")),
            })

    ensembl_id = None
    chembl_id = None
    pdb_ids = []
    string_id = None
    for xref in d.get("uniProtKBCrossReferences", []):
        db = xref.get("database")
        if db == "Ensembl" and not ensembl_id:
            for prop in xref.get("properties", []):
                if prop.get("key") == "GeneId" and prop.get("value", "").startswith("ENSG"):
                    ensembl_id = prop["value"].split(".")[0]
                    break
        elif db == "ChEMBL" and not chembl_id:
            chembl_id = xref.get("id")
        elif db == "PDB":
            pdb_ids.append(xref.get("id"))
        elif db == "STRING" and not string_id:
            string_id = xref.get("id")

    seq_info = d.get("sequence", {})
    return {
        "uniprot_id": d.get("primaryAccession", accession),
        "entry_id": d.get("uniProtkbId"),
        "symbol": symbol,
        "synonyms": synonyms[:6],
        "name": rec_name,
        "alt_names": [a for a in alt_names if a][:4],
        "organism": d.get("organism", {}).get("scientificName", "Homo sapiens"),
        "length": seq_info.get("length"),
        "mass_da": seq_info.get("molWeight"),
        "function": " ".join(function_texts[:2]),
        "family": family_texts[0] if family_texts else "Human Protein Target",
        "subcellular_locations": list(dict.fromkeys(subcellular))[:6],
        "ensembl_id": ensembl_id,
        "chembl_id": chembl_id,
        "string_id": string_id,
        "pdb_count": len(pdb_ids),
        "pdb_ids": pdb_ids[:30],
        "sites": sites[:30],
        "domains": domains,
    }


def fetch_rcsb_structures(pdb_ids, preferred_pdb=None):
    ids = list(dict.fromkeys(([preferred_pdb] if preferred_pdb else []) + pdb_ids))[:18]
    if not ids:
        return []
    query = """
    query($ids: [String!]!) {
      entries(entry_ids: $ids) {
        rcsb_id
        struct { title }
        exptl { method }
        rcsb_entry_info {
          resolution_combined
          experimental_method
          deposited_polymer_monomer_count
          polymer_entity_count
        }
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
    """
    r = requests.post("https://data.rcsb.org/graphql", json={"query": query, "variables": {"ids": ids}}, headers=HEADERS, timeout=20)
    r.raise_for_status()
    entries = r.json().get("data", {}).get("entries", []) or []
    out = []
    for e in entries:
        if not e:
            continue
        info = e.get("rcsb_entry_info") or {}
        res_list = info.get("resolution_combined") or []
        res = round(float(res_list[0]), 2) if res_list else None
        ligands = []
        for np_ent in e.get("nonpolymer_entities") or []:
            np_info = np_ent.get("pdbx_entity_nonpoly") or {}
            comp_id = (np_info.get("comp_id") or "").upper()
            if not comp_id or comp_id in SOLVENT_IDS:
                continue
            comp = (np_ent.get("nonpolymer_comp") or {}).get("chem_comp") or {}
            desc = (np_ent.get("nonpolymer_comp") or {}).get("rcsb_chem_comp_descriptor") or {}
            ligands.append({
                "comp_id": comp_id,
                "name": comp.get("name") or np_info.get("name") or comp_id,
                "formula": comp.get("formula"),
                "mw": comp.get("formula_weight"),
                "smiles": desc.get("SMILES_stereo"),
                "inchikey": desc.get("InChIKey"),
            })
        out.append({
            "pdb_id": e.get("rcsb_id"),
            "title": (e.get("struct") or {}).get("title", ""),
            "method": info.get("experimental_method") or ((e.get("exptl") or [{}])[0].get("method")),
            "resolution": res,
            "release_date": (e.get("rcsb_accession_info") or {}).get("initial_release_date", "")[:10],
            "ligands": ligands,
            "cif_url": f"https://files.rcsb.org/download/{e.get('rcsb_id')}.cif",
        })
    # Sort: preferred or drug-bound + best resolution first
    out.sort(key=lambda x: (
        0 if x["pdb_id"] == preferred_pdb else 1,
        0 if len(x["ligands"]) > 0 else 1,
        x["resolution"] if x["resolution"] is not None else 999.0
    ))
    return out


def fetch_alphafold(accession):
    try:
        r = requests.get(f"https://alphafold.ebi.ac.uk/api/prediction/{accession}", headers=HEADERS, timeout=15)
        if not r.ok:
            return None
        arr = r.json()
        if not arr:
            return None
        item = arr[0]
        return {
            "entry_id": item.get("entryId"),
            "latest_version": item.get("latestVersion"),
            "cif_url": item.get("cifUrl"),
            "pdb_url": item.get("pdbUrl"),
            "pae_image_url": item.get("paeImageUrl"),
            "global_plddt": item.get("globalMetricValue"),
            "model_created_date": item.get("modelCreatedDate"),
        }
    except Exception:
        return None


def enrich_from_pubchem(name_or_smiles, is_smiles=False):
    try:
        props = "MolecularFormula,MolecularWeight,XLogP,TPSA,HBondDonorCount,HBondAcceptorCount,RotatableBondCount,CanonicalSMILES,InChIKey"
        if is_smiles:
            r = requests.post(
                f"https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/smiles/property/{props}/JSON",
                data={"smiles": name_or_smiles},
                headers=HEADERS, timeout=10
            )
        else:
            r = requests.get(
                f"https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/name/{urllib.parse.quote(name_or_smiles)}/property/{props}/JSON",
                headers=HEADERS, timeout=10
            )
        if r.ok:
            p = (r.json().get("PropertyTable", {}).get("Properties") or [None])[0]
            if p:
                return p
    except Exception:
        pass
    return None


def stage_to_phase(stage):
    s = (stage or "").upper()
    if s in ("APPROVAL", "PHASE_4"):
        return 4.0
    if s in ("PHASE_3", "PHASE_2_3"):
        return 3.0
    if s in ("PHASE_2", "PHASE_1_2"):
        return 2.0
    if s == "PHASE_1":
        return 1.0
    return 0.0


def fetch_opentargets_drugs(ensembl_id):
    if not ensembl_id:
        return []
    query = """
    query($ensemblId: String!) {
      target(ensemblId: $ensemblId) {
        drugAndClinicalCandidates {
          count
          rows {
            id
            maxClinicalStage
            drug {
              id
              name
              drugType
              maximumClinicalStage
              mechanismsOfAction {
                rows {
                  mechanismOfAction
                  actionType
                }
              }
            }
          }
        }
      }
    }
    """
    try:
        r = requests.post(
            "https://api.platform.opentargets.org/api/v4/graphql",
            json={"query": query, "variables": {"ensemblId": ensembl_id}},
            headers=HEADERS, timeout=18
        )
        if not r.ok:
            print("OpenTargets drugAndClinicalCandidates HTTP", r.status_code, r.text[:200])
            return []
        rows = (((r.json().get("data") or {}).get("target") or {}).get("drugAndClinicalCandidates") or {}).get("rows") or []
        drugs_map = {}
        for row in rows:
            drug_obj = row.get("drug") or {}
            cid = drug_obj.get("id")
            name = drug_obj.get("name")
            if not cid or not name:
                continue
            phase = max(stage_to_phase(row.get("maxClinicalStage")), stage_to_phase(drug_obj.get("maximumClinicalStage")))
            moa_rows = (drug_obj.get("mechanismsOfAction") or {}).get("rows") or []
            action_type = moa_rows[0].get("actionType") if moa_rows else "MODULATOR"
            mech = moa_rows[0].get("mechanismOfAction") if moa_rows else "Targeted clinical candidate"
            if cid not in drugs_map or phase > (drugs_map[cid].get("max_phase") or 0):
                drugs_map[cid] = {
                    "chembl_id": cid,
                    "name": name,
                    "molecule_type": drug_obj.get("drugType") or "Small molecule",
                    "mechanism": mech,
                    "action_type": action_type or "MODULATOR",
                    "max_phase": phase,
                    "first_approval": None,
                    "synonyms": [],
                    "source_type": "Open Targets + PubChem",
                    "pchembl": None,
                }
        out = sorted(drugs_map.values(), key=lambda x: (-(x.get("max_phase") or 0), x.get("name") or ""))[:30]

        from concurrent.futures import ThreadPoolExecutor
        def _enrich(d):
            if (d.get("molecule_type") or "").lower() not in ("small molecule", "synthetic", ""):
                d["lipinski"] = compute_lipinski(None, None, None, None, None, None)
                return
            pc = enrich_from_pubchem(d["name"])
            if pc:
                mw, alogp, hbd, hba, psa, rtb = (
                    pc.get("MolecularWeight"), pc.get("XLogP"), pc.get("HBondDonorCount"),
                    pc.get("HBondAcceptorCount"), pc.get("TPSA"), pc.get("RotatableBondCount")
                )
                d.update({
                    "smiles": pc.get("CanonicalSMILES") or pc.get("SMILES") or pc.get("ConnectivitySMILES"),
                    "inchikey": pc.get("InChIKey"),
                    "formula": pc.get("MolecularFormula"),
                    "mw": float(mw) if mw is not None else None,
                    "alogp": float(alogp) if alogp is not None else None,
                    "hbd": int(hbd) if hbd is not None else None,
                    "hba": int(hba) if hba is not None else None,
                    "psa": float(psa) if psa is not None else None,
                    "rtb": int(rtb) if rtb is not None else None,
                    "pubchem_cid": pc.get("CID"),
                })
                d["lipinski"] = compute_lipinski(mw, alogp, hbd, hba, psa, rtb)
            else:
                d["lipinski"] = compute_lipinski(None, None, None, None, None, None)

        with ThreadPoolExecutor(max_workers=6) as ex:
            list(ex.map(_enrich, out))
        return out
    except Exception as e:
        print("OpenTargets drugAndClinicalCandidates error:", e)
        return []


CHEMBL_ALIVE = True


def fetch_chembl_drugs(chembl_target_id, ensembl_id=None, structures=None):
    global CHEMBL_ALIVE
    drugs_map = {}
    source_mode = "mechanisms"

    if chembl_target_id and CHEMBL_ALIVE:
        try:
            r = requests.get(
                f"https://www.ebi.ac.uk/chembl/api/data/mechanism.json?target_chembl_id={chembl_target_id}&limit=100",
                headers=HEADERS, timeout=5
            )
            if r.status_code >= 500:
                CHEMBL_ALIVE = False
            mechs = r.json().get("mechanisms", []) if r.ok else []
            for m in mechs:
                mol_id = m.get("molecule_chembl_id")
                if not mol_id:
                    continue
                if mol_id not in drugs_map:
                    drugs_map[mol_id] = {
                        "chembl_id": mol_id,
                        "mechanism": m.get("mechanism_of_action") or "Modulator",
                        "action_type": m.get("action_type") or "MODULATOR",
                        "direct_interaction": m.get("direct_interaction"),
                        "max_phase": m.get("max_phase"),
                        "source_type": "Clinical Mechanism",
                        "pchembl": None,
                    }
        except Exception:
            CHEMBL_ALIVE = False

        if not drugs_map and CHEMBL_ALIVE:
            try:
                source_mode = "bioactivities"
                r2 = requests.get(
                    f"https://www.ebi.ac.uk/chembl/api/data/activity.json?target_chembl_id={chembl_target_id}&pchembl_value__gte=7.0&limit=80",
                    headers=HEADERS, timeout=5
                )
                acts = r2.json().get("activities", []) if r2.ok else []
                for a in acts:
                    mol_id = a.get("molecule_chembl_id")
                    if not mol_id:
                        continue
                    pval = a.get("pchembl_value")
                    try:
                        pval_f = round(float(pval), 2) if pval is not None else None
                    except Exception:
                        pval_f = None
                    if mol_id not in drugs_map or (pval_f and (drugs_map[mol_id]["pchembl"] or 0) < pval_f):
                        drugs_map[mol_id] = {
                            "chembl_id": mol_id,
                            "mechanism": f"Potent {a.get('standard_type') or 'Bioactive'} ({a.get('standard_value') or ''} {a.get('standard_units') or ''})".strip(),
                            "action_type": "BIOACTIVE",
                            "direct_interaction": True,
                            "max_phase": None,
                            "source_type": "Bioactivity (pChEMBL >= 7.0)",
                            "pchembl": pval_f,
                        }
            except Exception:
                pass

    mol_ids = list(drugs_map.keys())[:35]
    if mol_ids:
        for i in range(0, len(mol_ids), 25):
            chunk = ",".join(mol_ids[i:i+25])
            try:
                rm = requests.get(
                    f"https://www.ebi.ac.uk/chembl/api/data/molecule.json?molecule_chembl_id__in={chunk}&limit=25",
                    headers=HEADERS, timeout=12
                )
                if not rm.ok:
                    continue
                for mol in rm.json().get("molecules", []):
                    cid = mol.get("molecule_chembl_id")
                    if cid not in drugs_map:
                        continue
                    entry = drugs_map[cid]
                    props = mol.get("molecule_properties") or {}
                    structs = mol.get("molecule_structures") or {}
                    phase = mol.get("max_phase") if mol.get("max_phase") is not None else entry.get("max_phase")
                    try:
                        phase_num = float(phase) if phase is not None else 0.0
                    except Exception:
                        phase_num = 0.0
                    mw, alogp, hbd, hba, psa, rtb = (
                        props.get("full_mwt") or props.get("mw_freebase"),
                        props.get("alogp"), props.get("hbd"), props.get("hba"), props.get("psa"), props.get("rtb")
                    )
                    entry.update({
                        "name": mol.get("pref_name") or cid,
                        "molecule_type": mol.get("molecule_type") or "Small molecule",
                        "max_phase": phase_num,
                        "first_approval": mol.get("first_approval"),
                        "oral": mol.get("oral"),
                        "smiles": structs.get("canonical_smiles"),
                        "inchikey": structs.get("standard_inchi_key"),
                        "formula": props.get("full_molformula"),
                        "mw": float(mw) if mw is not None else None,
                        "alogp": float(alogp) if alogp is not None else None,
                        "hbd": int(hbd) if hbd is not None else None,
                        "hba": int(hba) if hba is not None else None,
                        "psa": float(psa) if psa is not None else None,
                        "rtb": int(rtb) if rtb is not None else None,
                        "aromatic_rings": props.get("aromatic_rings"),
                        "qed_weighted": float(props["qed_weighted"]) if props.get("qed_weighted") is not None else None,
                        "synonyms": [s.get("molecule_synonym") for s in (mol.get("molecule_synonyms") or [])[:4] if s.get("molecule_synonym")],
                    })
                    entry["lipinski"] = compute_lipinski(mw, alogp, hbd, hba, psa, rtb)
            except Exception:
                pass

    final_drugs = [v for v in drugs_map.values() if v.get("name")]

    # Fallback 1: Open Targets Known Drugs + PubChem enrichment (if ChEMBL failed)
    if not final_drugs and ensembl_id:
        ot_drugs = fetch_opentargets_drugs(ensembl_id)
        if ot_drugs:
            return ot_drugs, "opentargets_pubchem"

    # Fallback 2: Co-crystallized PDB ligands enriched via PubChem (e.g. ACE2 inhibitors like XX5/MLN-4760)
    if not final_drugs and structures:
        lig_drugs = []
        seen_lig = set()
        for s in structures:
            for lig in s.get("ligands") or []:
                cid = lig.get("comp_id")
                if not cid or cid in seen_lig:
                    continue
                seen_lig.add(cid)
                smi = lig.get("smiles")
                pc = enrich_from_pubchem(smi, is_smiles=True) if smi else enrich_from_pubchem(lig.get("name") or cid)
                mw = pc.get("MolecularWeight") if pc else lig.get("mw")
                alogp = pc.get("XLogP") if pc else None
                hbd = pc.get("HBondDonorCount") if pc else None
                hba = pc.get("HBondAcceptorCount") if pc else None
                psa = pc.get("TPSA") if pc else None
                rtb = pc.get("RotatableBondCount") if pc else None
                lig_drugs.append({
                    "chembl_id": f"PDB:{cid}",
                    "name": lig.get("name") or cid,
                    "molecule_type": "Small molecule",
                    "mechanism": f"Co-crystallized PDB Ligand ({s['pdb_id']})",
                    "action_type": "INHIBITOR",
                    "max_phase": 0,
                    "smiles": (pc.get("CanonicalSMILES") if pc else None) or smi,
                    "inchikey": (pc.get("InChIKey") if pc else None) or lig.get("inchikey"),
                    "formula": (pc.get("MolecularFormula") if pc else None) or lig.get("formula"),
                    "mw": float(mw) if mw is not None else None,
                    "alogp": float(alogp) if alogp is not None else None,
                    "hbd": int(hbd) if hbd is not None else None,
                    "hba": int(hba) if hba is not None else None,
                    "psa": float(psa) if psa is not None else None,
                    "rtb": int(rtb) if rtb is not None else None,
                    "pubchem_cid": pc.get("CID") if pc else None,
                    "source_type": "RCSB PDB Ligand + PubChem",
                    "pchembl": None,
                    "lipinski": compute_lipinski(mw, alogp, hbd, hba, psa, rtb),
                })
                if len(lig_drugs) >= 12:
                    break
            if len(lig_drugs) >= 12:
                break
        if lig_drugs:
            return lig_drugs, "pdb_ligands"

    final_drugs.sort(key=lambda x: (
        -(x.get("max_phase") or 0),
        -(x.get("pchembl") or 0),
        x.get("name") or ""
    ))
    return final_drugs[:35], source_mode


def fetch_opentargets_diseases(ensembl_id):
    if not ensembl_id:
        return []
    query = """
    query($ensemblId: String!) {
      target(ensemblId: $ensemblId) {
        associatedDiseases(page: { index: 0, size: 15 }) {
          rows {
            disease {
              id
              name
              therapeuticAreas { name }
            }
            score
            datatypeScores {
              id
              score
            }
          }
        }
      }
    }
    """
    for attempt in range(2):
        try:
            r = requests.post(
                "https://api.platform.opentargets.org/api/v4/graphql",
                json={"query": query, "variables": {"ensemblId": ensembl_id}},
                headers=HEADERS, timeout=20
            )
            r.raise_for_status()
            rows = (((r.json().get("data") or {}).get("target") or {}).get("associatedDiseases") or {}).get("rows") or []
            out = []
            for row in rows:
                dis = row.get("disease") or {}
                dtypes = sorted(row.get("datatypeScores") or [], key=lambda x: -x.get("score", 0))
                out.append({
                    "disease_id": dis.get("id"),
                    "name": dis.get("name"),
                    "score": round(float(row.get("score") or 0), 3),
                    "therapeutic_areas": [ta.get("name") for ta in (dis.get("therapeuticAreas") or [])[:2]],
                    "evidence": [{"type": dt["id"], "score": round(float(dt["score"]), 3)} for dt in dtypes[:4] if dt.get("score", 0) > 0.01],
                })
            return out
        except Exception as e:
            if attempt == 0:
                time.sleep(1.0)
                continue
            print("OpenTargets error:", e)
            return []


def fetch_alzheimers_search():
    query = """
    query {
      search(queryString: "Alzheimer disease", entityNames: ["disease"], page: { index: 0, size: 1 }) {
        hits { id name entity }
      }
      disease(efoId: "MONDO_0004975") {
        id
        name
        description
        associatedTargets(page: { index: 0, size: 12 }) {
          rows {
            score
            target {
              id
              approvedSymbol
              approvedName
              proteinIds { id source }
            }
            datatypeScores { id score }
          }
        }
      }
    }
    """
    try:
        r = requests.post("https://api.platform.opentargets.org/api/v4/graphql", json={"query": query}, headers=HEADERS, timeout=20)
        r.raise_for_status()
        d = (r.json().get("data") or {}).get("disease") or {}
        targets = []
        for row in (d.get("associatedTargets") or {}).get("rows") or []:
            t = row.get("target") or {}
            pids = [p["id"] for p in (t.get("proteinIds") or []) if "uniprot" in (p.get("source") or "").lower()]
            targets.append({
                "ensembl_id": t.get("id"),
                "symbol": t.get("approvedSymbol"),
                "name": t.get("approvedName"),
                "uniprot_id": pids[0] if pids else None,
                "score": round(float(row.get("score") or 0), 3),
                "top_evidence": sorted(row.get("datatypeScores") or [], key=lambda x: -x.get("score", 0))[:3],
            })
        return {
            "disease_id": d.get("id", "MONDO_0004975"),
            "name": d.get("name", "Alzheimer disease"),
            "description": d.get("description", ""),
            "targets": targets,
        }
    except Exception as e:
        print("Alzheimer fetch error:", e)
        return None


def fetch_string_network(symbol):
    for attempt in range(2):
        try:
            r = requests.get(
                "https://string-db.org/api/json/interaction_partners",
                params={"identifiers": symbol, "species": 9606, "limit": 50, "required_score": 400},
                headers=HEADERS, timeout=20
            )
            r.raise_for_status()
            edges = r.json() or []
            break
        except Exception as e:
            if attempt == 0:
                time.sleep(1.0)
                continue
            print("STRING error:", e)
            return []
    try:
        partners = []
        seen = set()
        for e in edges:
            pa = e.get("preferredName_A")
            pb = e.get("preferredName_B")
            partner = pb if pa == symbol else pa
            if not partner or partner == symbol or partner in seen:
                continue
            seen.add(partner)
            score = e.get("score", 0)
            partners.append({
                "symbol": partner,
                "string_id": e.get("stringId_B") if pa == symbol else e.get("stringId_A"),
                "score": round(float(score), 3),
                "escore": round(float(e.get("escore") or 0), 3),
                "dscore": round(float(e.get("dscore") or 0), 3),
                "tscore": round(float(e.get("tscore") or 0), 3),
                "uniprot_id": None,
            })

        # Resolve top 25 partner symbols to human UniProt IDs
        top_syms = [p["symbol"] for p in partners[:25]]
        if top_syms:
            sym_map = {}
            try:
                q = " OR ".join(f"gene_exact:{s}" for s in top_syms)
                ru = requests.get(
                    "https://rest.uniprot.org/uniprotkb/search",
                    params={"query": f"({q}) AND organism_id:9606 AND reviewed:true", "fields": "accession,gene_primary", "size": 50},
                    headers=HEADERS, timeout=3
                )
                if ru.ok:
                    for res in ru.json().get("results", []):
                        acc = res.get("primaryAccession")
                        g = (res.get("genes") or [{}])[0].get("geneName", {}).get("value")
                        if g and acc and g not in sym_map:
                            sym_map[g] = acc
            except Exception:
                pass
            if not sym_map:
                # Fallback via EBI Proteins API in small chunks
                for s in top_syms[:12]:
                    try:
                        rebi = requests.get(
                            "https://www.ebi.ac.uk/proteins/api/proteins",
                            params={"gene": s, "taxid": "9606", "reviewed": "true", "size": 2},
                            headers={"Accept": "application/json", **HEADERS}, timeout=8
                        )
                        if rebi.ok and isinstance(rebi.json(), list):
                            for item in rebi.json():
                                acc = item.get("accession")
                                if acc:
                                    sym_map[s] = acc
                                    break
                    except Exception:
                        pass
            for p in partners:
                if p["symbol"] in sym_map:
                    p["uniprot_id"] = sym_map[p["symbol"]]
        return partners
    except Exception as e:
        print("STRING error:", e)
        return []


def download_cif(pdb_id):
    dest = os.path.join(STRUCT_DIR, f"{pdb_id}.cif")
    if os.path.exists(dest) and os.path.getsize(dest) > 10000:
        return dest
    r = requests.get(f"https://files.rcsb.org/download/{pdb_id}.cif", headers=HEADERS, timeout=30)
    if r.ok:
        with open(dest, "wb") as f:
            f.write(r.content)
        print(f"  Saved {pdb_id}.cif ({len(r.content)//1024} KB)")
        return dest
    return None


def download_vendors():
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    vendors = [
        ("vendor/3dmol/3Dmol-min.js", "https://cdn.jsdelivr.net/npm/3dmol@2.5.5/build/3Dmol-min.js"),
        ("vendor/cytoscape/cytoscape.min.js", "https://cdn.jsdelivr.net/npm/cytoscape@3.35.0/dist/cytoscape.min.js"),
        ("vendor/rdkit/RDKit_minimal.js", "https://cdn.jsdelivr.net/npm/@rdkit/rdkit@2024.3.5-1.0.0/dist/RDKit_minimal.js"),
        ("vendor/rdkit/RDKit_minimal.wasm", "https://cdn.jsdelivr.net/npm/@rdkit/rdkit@2024.3.5-1.0.0/dist/RDKit_minimal.wasm"),
    ]
    for rel, url in vendors:
        dest = os.path.join(root, rel)
        os.makedirs(os.path.dirname(dest), exist_ok=True)
        if os.path.exists(dest) and os.path.getsize(dest) > 5000:
            continue
        try:
            r = requests.get(url, headers=HEADERS, timeout=45)
            if r.ok:
                with open(dest, "wb") as f:
                    f.write(r.content)
                print(f"  Vendored {rel} ({len(r.content)//1024} KB)")
            else:
                print(f"  Skipped {rel}: HTTP {r.status_code}")
        except Exception as e:
            print(f"  Skipped {rel}: {e}")


def main():
    download_vendors()
    cors = check_cors()
    index_targets = []
    for cfg in TARGETS:
        acc = cfg["uniprot"]
        print(f"\nFetching {cfg['symbol']} ({acc})...")
        overview = fetch_uniprot(acc)
        structures = fetch_rcsb_structures(overview["pdb_ids"], cfg["preferred_pdb"])
        alphafold = fetch_alphafold(acc)
        drugs, drug_mode = fetch_chembl_drugs(overview["chembl_id"], overview["ensembl_id"], structures)
        diseases = fetch_opentargets_diseases(overview["ensembl_id"])
        network = fetch_string_network(overview["symbol"])

        # Download preferred PDB mmCIF for guaranteed offline/fast 3D loading
        if structures:
            top_pdb = structures[0]["pdb_id"]
            download_cif(top_pdb)

        bundle = {
            "generated_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
            "overview": overview,
            "structures": structures,
            "alphafold": alphafold,
            "drugs": drugs,
            "drug_source_mode": drug_mode,
            "diseases": diseases,
            "network": {
                "center": overview["symbol"],
                "uniprot_id": overview["uniprot_id"],
                "partners": network,
            },
            "tag": cfg["tag"],
        }
        with open(os.path.join(TARGETS_DIR, f"{acc}.json"), "w", encoding="utf-8") as f:
            json.dump(bundle, f, indent=2)

        approved_cnt = sum(1 for d in drugs if (d.get("max_phase") or 0) >= 4)
        index_targets.append({
            "uniprot_id": overview["uniprot_id"],
            "symbol": overview["symbol"],
            "name": overview["name"],
            "family": overview["family"],
            "length": overview["length"],
            "pdb_count": overview["pdb_count"],
            "preferred_pdb": structures[0]["pdb_id"] if structures else None,
            "approved_drugs": approved_cnt,
            "total_drugs": len(drugs),
            "top_disease": diseases[0]["name"] if diseases else "",
            "tag": cfg["tag"],
            "ensembl_id": overview["ensembl_id"],
            "chembl_id": overview["chembl_id"],
        })
        print(f"  Done: {len(structures)} PDBs, {len(drugs)} drugs ({approved_cnt} approved), {len(diseases)} diseases, {len(network)} STRING partners")

    alzh = fetch_alzheimers_search()
    index = {
        "generated_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "cors_probe": cors,
        "targets": index_targets,
        "featured_diseases": [alzh] if alzh else [],
    }
    with open(os.path.join(OUT_DIR, "index.json"), "w", encoding="utf-8") as f:
        json.dump(index, f, indent=2)
    print("\nALL DATA SAVED SUCCESSFULLY!")


if __name__ == "__main__":
    main()
