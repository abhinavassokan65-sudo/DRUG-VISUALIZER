/**
 * TwoTierCache — L1 in-memory Map + L2 localStorage (24h TTL = 86400s).
 * Mirrors the backend TwoTierCache design directly in the static browser app.
 */

const DEFAULT_TTL_MS = 86400 * 1000; // 24 hours
const STORAGE_PREFIX = "dtv_cache_v1:";

class TwoTierCache {
  constructor(ttlMs = DEFAULT_TTL_MS) {
    this.ttlMs = ttlMs;
    this.l1 = new Map();
  }

  get(key) {
    const now = Date.now();
    // Tier 1: microsecond in-memory Map
    if (this.l1.has(key)) {
      const entry = this.l1.get(key);
      if (entry.expiresAt > now) {
        return entry.value;
      }
      this.l1.delete(key);
    }

    // Tier 2: persistent localStorage
    try {
      const raw = localStorage.getItem(STORAGE_PREFIX + key);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (parsed && parsed.expiresAt > now) {
        this.l1.set(key, parsed);
        return parsed.value;
      }
      localStorage.removeItem(STORAGE_PREFIX + key);
    } catch {
      // Ignore storage quota or JSON parse issues
    }
    return null;
  }

  set(key, value, ttlMs = this.ttlMs) {
    const entry = {
      value,
      expiresAt: Date.now() + ttlMs,
    };
    this.l1.set(key, entry);
    try {
      const serialized = JSON.stringify(entry);
      if (serialized.length < 350000) {
        localStorage.setItem(STORAGE_PREFIX + key, serialized);
      }
    } catch {
      this.pruneOldest();
    }
  }

  pruneOldest() {
    try {
      const now = Date.now();
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const k = localStorage.key(i);
        if (k && k.startsWith(STORAGE_PREFIX)) {
          try {
            const parsed = JSON.parse(localStorage.getItem(k));
            if (!parsed || parsed.expiresAt <= now) {
              localStorage.removeItem(k);
            }
          } catch {
            localStorage.removeItem(k);
          }
        }
      }
    } catch {
      // Ignore
    }
  }

  clearAll() {
    this.l1.clear();
    try {
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const k = localStorage.key(i);
        if (k && k.startsWith(STORAGE_PREFIX)) {
          localStorage.removeItem(k);
        }
      }
    } catch {
      // Ignore
    }
  }

  stats() {
    let l2Count = 0;
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith(STORAGE_PREFIX)) l2Count++;
      }
    } catch {
      // Ignore
    }
    return { l1Count: this.l1.size, l2Count };
  }
}

export const apiCache = new TwoTierCache();
