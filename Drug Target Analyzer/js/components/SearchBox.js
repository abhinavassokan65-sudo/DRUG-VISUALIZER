/**
 * SearchBox Component
 * - 250 ms debounce
 * - Triggers autocomplete after 2+ characters
 * - Switches between Target and Disease search modes
 * - Full keyboard navigation (ArrowDown, ArrowUp, Enter, Escape)
 * - Global '/' shortcut focuses the primary search input
 */
import { searchTargets, searchDiseases } from "../api.js";
import { escapeHtml } from "../lipinski.js";
import { Icons } from "./Icons.js";

export function mountSearchBox(container, options = {}) {
  const {
    hero = false,
    initialQuery = "",
    initialMode = "target",
    placeholderTarget = "Search human protein or UniProt ID (e.g., EGFR, BRAF, P00533)…",
    placeholderDisease = "Search disease (e.g., Alzheimer's disease, melanoma)…",
    onNavigate,
  } = options;

  let mode = initialMode === "disease" ? "disease" : "target";
  let query = initialQuery || "";
  let items = [];
  let activeIdx = -1;
  let timer = null;
  let isOpen = false;

  container.innerHTML = `
    <div class="searchbox-wrap">
      <div class="searchbox-bar ${hero ? "hero" : ""}" role="combobox" aria-expanded="false" aria-haspopup="listbox">
        <span style="color:var(--text-muted);display:inline-flex;align-items:center;">${Icons.search}</span>
        <input
          type="search"
          class="searchbox-input"
          value="${escapeHtml(query)}"
          placeholder="${escapeHtml(mode === "target" ? placeholderTarget : placeholderDisease)}"
          aria-label="Search biological targets or diseases"
          autocomplete="off"
        />
        <div class="search-mode-toggle" role="group" aria-label="Search mode">
          <button type="button" class="search-mode-btn ${mode === "target" ? "active" : ""}" data-mode="target">Target</button>
          <button type="button" class="search-mode-btn ${mode === "disease" ? "active" : ""}" data-mode="disease">Disease</button>
        </div>
        ${hero ? `<span class="kbd-hint" title="Press / anywhere to focus search">/</span>` : ""}
        <button type="submit" class="btn btn-primary btn-sm" data-submit>Search</button>
      </div>
      <div class="search-dropdown" role="listbox" hidden></div>
    </div>
  `;

  const wrap = container.querySelector(".searchbox-wrap");
  const bar = container.querySelector(".searchbox-bar");
  const input = container.querySelector(".searchbox-input");
  const dropdown = container.querySelector(".search-dropdown");
  const modeBtns = container.querySelectorAll(".search-mode-btn");
  const submitBtn = container.querySelector("[data-submit]");

  function closeDropdown() {
    isOpen = false;
    dropdown.hidden = true;
    bar.setAttribute("aria-expanded", "false");
    activeIdx = -1;
  }

  function renderDropdown(loading = false) {
    if (loading) {
      isOpen = true;
      dropdown.hidden = false;
      bar.setAttribute("aria-expanded", "true");
      dropdown.innerHTML = `<div style="padding:12px;font-size:0.85rem;color:var(--text-muted);">Searching ${mode === "target" ? "UniProt & curated targets" : "Open Targets diseases"}…</div>`;
      return;
    }

    if (items.length === 0) {
      if (query.trim().length >= 2) {
        isOpen = true;
        dropdown.hidden = false;
        bar.setAttribute("aria-expanded", "true");
        dropdown.innerHTML = `<div style="padding:12px;font-size:0.85rem;color:var(--text-muted);">No quick matches — press Enter to run full ${mode} search.</div>`;
      } else {
        closeDropdown();
      }
      return;
    }

    isOpen = true;
    dropdown.hidden = false;
    bar.setAttribute("aria-expanded", "true");

    dropdown.innerHTML = items
      .map((item, idx) => {
        if (item.kind === "target") {
          return `
            <button type="button" class="search-item ${idx === activeIdx ? "active" : ""}" data-idx="${idx}" role="option" aria-selected="${idx === activeIdx}">
              <div>
                <div class="search-item-title">${escapeHtml(item.symbol)} <span class="mono" style="color:var(--text-muted);font-weight:400;">(${escapeHtml(item.uniprot_id)})</span></div>
                <div class="search-item-sub">${escapeHtml(item.name || "")}</div>
              </div>
              <span class="badge ${item.curated ? "badge-approved" : "badge-protein"}">${item.curated ? "Verified Bundle" : `${item.pdb_count || 0} PDB`}</span>
            </button>
          `;
        }
        return `
          <button type="button" class="search-item ${idx === activeIdx ? "active" : ""}" data-idx="${idx}" role="option" aria-selected="${idx === activeIdx}">
            <div>
              <div class="search-item-title">${escapeHtml(item.symbol)} <span style="font-weight:400;color:var(--text-secondary);">via ${escapeHtml(item.diseaseName)}</span></div>
              <div class="search-item-sub">${escapeHtml(item.name || "")}</div>
            </div>
            <span class="badge badge-ligand">Score ${item.score}</span>
          </button>
        `;
      })
      .join("");

    dropdown.querySelectorAll(".search-item").forEach((el) => {
      el.addEventListener("mousedown", (e) => {
        e.preventDefault();
        const idx = Number(el.dataset.idx);
        selectItem(items[idx]);
      });
    });
  }

  function selectItem(item) {
    if (!item) return;
    closeDropdown();
    if (item.uniprot_id) {
      onNavigate(`#/target/${encodeURIComponent(item.uniprot_id)}`);
    } else {
      onNavigate(`#/search?q=${encodeURIComponent(query.trim())}&mode=${mode}`);
    }
  }

  function runFullSearch() {
    const q = input.value.trim();
    if (!q) return;
    closeDropdown();
    onNavigate(`#/search?q=${encodeURIComponent(q)}&mode=${mode}`);
  }

  async function fetchSuggestions(val) {
    query = val;
    if (val.trim().length < 2) {
      items = [];
      closeDropdown();
      return;
    }
    renderDropdown(true);
    try {
      if (mode === "target") {
        const res = await searchTargets(val);
        items = (res.results || []).slice(0, 8).map((r) => ({ kind: "target", ...r }));
      } else {
        const res = await searchDiseases(val);
        const dis = res.diseases?.[0];
        items = (dis?.targets || []).slice(0, 8).map((t) => ({
          kind: "disease-target",
          diseaseName: dis.name,
          ...t,
        }));
      }
      activeIdx = -1;
      renderDropdown(false);
    } catch {
      items = [];
      renderDropdown(false);
    }
  }

  modeBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      mode = btn.dataset.mode;
      modeBtns.forEach((b) => b.classList.toggle("active", b === btn));
      input.placeholder = mode === "target" ? placeholderTarget : placeholderDisease;
      if (input.value.trim().length >= 2) {
        fetchSuggestions(input.value);
      }
      input.focus();
    });
  });

  input.addEventListener("input", () => {
    clearTimeout(timer);
    const val = input.value;
    timer = setTimeout(() => fetchSuggestions(val), 250);
  });

  input.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown") {
      if (!isOpen && items.length) renderDropdown(false);
      if (items.length) {
        e.preventDefault();
        activeIdx = (activeIdx + 1) % items.length;
        renderDropdown(false);
      }
    } else if (e.key === "ArrowUp") {
      if (items.length) {
        e.preventDefault();
        activeIdx = activeIdx <= 0 ? items.length - 1 : activeIdx - 1;
        renderDropdown(false);
      }
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (isOpen && activeIdx >= 0 && items[activeIdx]) {
        selectItem(items[activeIdx]);
      } else {
        runFullSearch();
      }
    } else if (e.key === "Escape") {
      closeDropdown();
    }
  });

  submitBtn.addEventListener("click", runFullSearch);

  document.addEventListener("click", (e) => {
    if (!wrap.contains(e.target)) {
      closeDropdown();
    }
  });

  return {
    focus: () => input.focus(),
    setValue: (v) => {
      input.value = v;
      query = v;
    },
  };
}
