// Auto, light or dark, as picked in Settings. It runs before anything is drawn, so the page never flashes the other one.
// Auto follows the device, and changes with it. The choice is kept on this device only.
window.theme = {
  now: () => document.documentElement.dataset.theme || "auto",
  set(to, keep = true) {
    if (to === "auto") delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = to;
    for (const m of document.querySelectorAll("meta[name=theme-color]")) m.content = (to === "auto" ? m.media.includes("dark") : to === "dark") ? "#0f0f10" : "#ffffff";
    if (keep) try { localStorage.setItem("theme", to); } catch { /* it lasts until the page is closed */ }
  },
};
try { const was = localStorage.getItem("theme"); if (was === "light" || was === "dark") window.theme.set(was, false); } catch { /* follow the device */ }
