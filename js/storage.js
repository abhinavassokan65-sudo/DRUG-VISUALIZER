/**
 * Persistent User Preferences: Bookmarks, Recent Targets, Theme, Saved Chemistry Molecules
 */

const KEYS = {
  BOOKMARKS: "dtv_bookmarks_v1",
  HISTORY: "dtv_history_v1",
  THEME: "dtv_theme_v1",
  LAB_SMILES: "dtv_lab_smiles_v1",
};

function readJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeJSON(key, val) {
  try {
    localStorage.setItem(key, JSON.stringify(val));
  } catch {
    // Ignore quota errors
  }
}

export function getTheme() {
  try {
    const saved = localStorage.getItem(KEYS.THEME);
    if (saved === "dark" || saved === "light") return saved;
  } catch {
    // Ignore
  }
  return window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
}

export function setTheme(theme) {
  document.documentElement.setAttribute("data-theme", theme);
  try {
    localStorage.setItem(KEYS.THEME, theme);
  } catch {
    // Ignore
  }
}

export function getBookmarks() {
  return readJSON(KEYS.BOOKMARKS, []);
}

export function isBookmarked(uniprotId) {
  return getBookmarks().some((b) => b.uniprot_id === uniprotId);
}

export function toggleBookmark(item) {
  const list = getBookmarks();
  const idx = list.findIndex((b) => b.uniprot_id === item.uniprot_id);
  if (idx >= 0) {
    list.splice(idx, 1);
    writeJSON(KEYS.BOOKMARKS, list);
    return false;
  }
  list.unshift({
    uniprot_id: item.uniprot_id,
    symbol: item.symbol,
    name: item.name,
    savedAt: Date.now(),
  });
  writeJSON(KEYS.BOOKMARKS, list.slice(0, 20));
  return true;
}

export function getHistory() {
  return readJSON(KEYS.HISTORY, []);
}

export function pushHistory(item) {
  if (!item || !item.uniprot_id) return;
  const list = getHistory().filter((h) => h.uniprot_id !== item.uniprot_id);
  list.unshift({
    uniprot_id: item.uniprot_id,
    symbol: item.symbol || item.uniprot_id,
    name: item.name || "",
    visitedAt: Date.now(),
  });
  writeJSON(KEYS.HISTORY, list.slice(0, 10));
}

export function getSavedMolecules() {
  return readJSON(KEYS.LAB_SMILES, []);
}

export function saveLabMolecule(mol) {
  const list = getSavedMolecules().filter((m) => m.smiles !== mol.smiles);
  list.unshift({ ...mol, savedAt: Date.now() });
  writeJSON(KEYS.LAB_SMILES, list.slice(0, 15));
}
