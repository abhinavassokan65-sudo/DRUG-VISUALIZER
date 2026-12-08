/**
 * Main Application Shell & Hash Router
 * Hash routing (#/...) ensures zero 404 errors on GitHub Pages subpaths.
 */
import { getTheme, setTheme } from "./storage.js";
import { mountSearchBox } from "./components/SearchBox.js";
import { Icons } from "./components/Icons.js";
import { renderHomePage } from "./pages/HomePage.js";
import { renderSearchPage } from "./pages/SearchPage.js";
import { renderTargetPage } from "./pages/TargetPage.js";
import { renderComparePage } from "./pages/ComparePage.js";
import { renderChemistryLabPage } from "./pages/ChemistryLabPage.js";
import { renderAboutPage } from "./pages/AboutPage.js";

const mainEl = document.getElementById("app-main");
const headerSearchEl = document.getElementById("header-search-mount");
const themeBtn = document.getElementById("theme-toggle-btn");

let currentTheme = getTheme();
setTheme(currentTheme);

function syncThemeBtn() {
  if (!themeBtn) return;
  themeBtn.innerHTML =
    currentTheme === "dark"
      ? `${Icons.sun} <span class="hide-sm">Light</span>`
      : `${Icons.moon} <span class="hide-sm">Dark</span>`;
  themeBtn.setAttribute(
    "aria-label",
    currentTheme === "dark" ? "Switch to light theme" : "Switch to dark theme"
  );
}
syncThemeBtn();

themeBtn?.addEventListener("click", () => {
  currentTheme = currentTheme === "dark" ? "light" : "dark";
  setTheme(currentTheme);
  syncThemeBtn();
});

export function navigate(hashUrl) {
  const target = hashUrl.startsWith("#") ? hashUrl : `#${hashUrl}`;
  if (window.location.hash === target) {
    handleRoute();
  } else {
    window.location.hash = target;
  }
}

const headerSearchCtrl = mountSearchBox(headerSearchEl, {
  placeholderTarget: "Search protein or UniProt (press /)",
  placeholderDisease: "Search disease (e.g., Alzheimer's)…",
  onNavigate: navigate,
});

// Global '/' shortcut to focus search anywhere (outside inputs)
document.addEventListener("keydown", (e) => {
  if (e.key === "/" && !e.ctrlKey && !e.metaKey && !e.altKey) {
    const tag = (document.activeElement?.tagName || "").toUpperCase();
    if (tag !== "INPUT" && tag !== "TEXTAREA" && tag !== "SELECT") {
      e.preventDefault();
      const heroInput = document.querySelector("#hero-search-mount .searchbox-input");
      if (heroInput) {
        heroInput.focus();
      } else {
        headerSearchCtrl.focus();
      }
    }
  }
});

function parseHash() {
  const raw = window.location.hash || "#/";
  const clean = raw.startsWith("#") ? raw.slice(1) : raw;
  const [pathPart, queryPart] = clean.split("?");
  const path = pathPart || "/";
  const queryParams = new URLSearchParams(queryPart || "");
  return { path, queryParams };
}

function updateActiveNav(path) {
  document.querySelectorAll(".nav-link[data-route]").forEach((a) => {
    const route = a.dataset.route;
    const active =
      (route === "/" && path === "/") ||
      (route !== "/" && path.startsWith(route));
    a.classList.toggle("active", active);
  });
}

async function handleRoute() {
  const existingDrawer = document.getElementById("drug-drawer-root");
  if (existingDrawer) existingDrawer.remove();

  const { path, queryParams } = parseHash();
  updateActiveNav(path);
  window.scrollTo({ top: 0, behavior: "auto" });

  if (path === "/" || path === "") {
    await renderHomePage(mainEl, { onNavigate: navigate });
    return;
  }

  if (path === "/search") {
    await renderSearchPage(mainEl, { queryParams, onNavigate: navigate });
    return;
  }

  if (path.startsWith("/target/")) {
    const uniprotId = decodeURIComponent(path.slice("/target/".length).split("/")[0]);
    await renderTargetPage(mainEl, { uniprotId, queryParams, onNavigate: navigate });
    return;
  }

  if (path === "/compare") {
    await renderComparePage(mainEl, { queryParams, onNavigate: navigate });
    return;
  }

  if (path === "/chemistry") {
    await renderChemistryLabPage(mainEl, { queryParams, onNavigate: navigate });
    return;
  }

  if (path === "/about") {
    renderAboutPage(mainEl);
    return;
  }

  // Fallback
  await renderHomePage(mainEl, { onNavigate: navigate });
}

window.addEventListener("hashchange", handleRoute);
handleRoute();
