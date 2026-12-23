(() => {
  const root = document.documentElement;
  const storedTheme = localStorage.getItem("sem4-theme");
  const preferredTheme = window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  const theme = storedTheme || preferredTheme;
  root.dataset.theme = theme;

  document.querySelectorAll(".theme-toggle").forEach((button) => {
    const updateLabel = () => {
      const isDark = root.dataset.theme === "dark";
      button.setAttribute("aria-label", isDark ? "Switch to light theme" : "Switch to dark theme");
    };
    updateLabel();
    button.addEventListener("click", () => {
      root.dataset.theme = root.dataset.theme === "dark" ? "light" : "dark";
      localStorage.setItem("sem4-theme", root.dataset.theme);
      updateLabel();
    });
  });
})();
