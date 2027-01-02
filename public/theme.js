// Light or dark, as picked in Settings. It runs before anything is drawn, so the page never flashes the other one.
// Until one is picked, the app follows the device. The choice is kept on this device only.
const wide = matchMedia("(prefers-color-scheme: dark)");
window.theme = {
  now: () => document.documentElement.dataset.theme || (wide.matches ? "dark" : "light"),
  set(to, keep = true) {
    document.documentElement.dataset.theme = to;
    for (const m of document.querySelectorAll("meta[name=theme-color]")) m.content = to === "dark" ? "#0f0f10" : "#ffffff";
    if (keep) try { localStorage.setItem("theme", to); } catch { /* it lasts until the page is closed */ }
  },
};
try { const was = localStorage.getItem("theme"); if (was === "light" || was === "dark") window.theme.set(was, false); } catch { /* follow the device */ }
