/**
 * Medicinal Chemistry & Lipinski's Rule of Five / Veber's Rule Helpers
 * Tailored for Medicinal Chemistry & Drug Discovery education.
 */

export function evaluateLipinski({ mw, alogp, hbd, hba, psa, rtb }) {
  const toNum = (v) => {
    if (v === null || v === undefined || v === "") return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  };

  const mwN = toNum(mw);
  const logpN = toNum(alogp);
  const hbdN = toNum(hbd);
  const hbaN = toNum(hba);
  const psaN = toNum(psa);
  const rtbN = toNum(rtb);

  const specs = [
    { label: "Molecular Weight", rule: "MW <= 500 Da", val: mwN, limit: 500, unit: "Da", pass: mwN !== null ? mwN <= 500 : null },
    { label: "Lipophilicity (LogP)", rule: "LogP <= 5", val: logpN, limit: 5, unit: "", pass: logpN !== null ? logpN <= 5 : null },
    { label: "H-Bond Donors (HBD)", rule: "HBD <= 5", val: hbdN, limit: 5, unit: "", pass: hbdN !== null ? hbdN <= 5 : null },
    { label: "H-Bond Acceptors (HBA)", rule: "HBA <= 10", val: hbaN, limit: 10, unit: "", pass: hbaN !== null ? hbaN <= 10 : null },
  ];

  let known = 0;
  let violations = 0;
  for (const s of specs) {
    if (s.pass !== null) {
      known++;
      if (!s.pass) violations++;
    }
  }

  const veber = {
    tpsaPass: psaN !== null ? psaN <= 140 : null,
    rtbPass: rtbN !== null ? rtbN <= 10 : null,
    passes: psaN !== null && rtbN !== null ? psaN <= 140 && rtbN <= 10 : null,
  };

  return {
    passes: known >= 3 ? violations <= 1 : null,
    violations: known > 0 ? violations : null,
    known,
    checks: specs,
    veber,
  };
}

/**
 * Convert pChEMBL (-log10 molar IC50/Ki/Kd/EC50) to readable concentration string.
 */
export function pchemblToAffinity(pchembl) {
  const p = Number(pchembl);
  if (!Number.isFinite(p) || p <= 0) return "—";
  const molar = Math.pow(10, -p);
  const nanoMolar = molar * 1e9;
  if (nanoMolar < 1) {
    return `${(nanoMolar * 1000).toFixed(1)} pM`;
  }
  if (nanoMolar < 1000) {
    return `${nanoMolar.toFixed(1)} nM`;
  }
  return `${(nanoMolar / 1000).toFixed(2)} uM`;
}

export function formatPhaseLabel(phase) {
  const p = Number(phase);
  if (p >= 4) return "Approved (Phase IV)";
  if (p >= 3) return "Phase III";
  if (p >= 2) return "Phase II";
  if (p >= 1) return "Phase I";
  if (p > 0) return "Preclinical";
  return "Bioactive / Preclinical";
}

export function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function jargonTooltip(term, explanation) {
  return `<span class="jargon-tip" title="${escapeHtml(explanation)}" tabindex="0">${escapeHtml(term)}</span>`;
}
