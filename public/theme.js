// Dipasang sebelum halaman digambar supaya tema pilihan tidak berkedip.
try { const t = localStorage.getItem("theme"); if (t === "light" || t === "dark") document.documentElement.dataset.theme = t; } catch { /* penyimpanan diblokir */ }
// Warna bilah browser/HP mengikuti tema.
window.paintThemeColor = () => document.querySelector('meta[name="theme-color"]')?.setAttribute("content", document.documentElement.dataset.theme === "dark" ? "#0f1113" : "#f7f8f5");
window.paintThemeColor();
