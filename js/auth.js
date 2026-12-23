(() => {
  const form = document.querySelector("#login-form");
  if (!form) return;

  const tabs = document.querySelectorAll(".auth-tab");
  const roleInput = document.querySelector("#account-role");
  const userIdInput = document.querySelector("#user-id");
  const passwordInput = document.querySelector("#password");
  const setupNote = document.querySelector("#configuration-note");
  const config = window.SEM4_CONFIG || {};
  const hasSupabaseUrl = typeof config.supabaseUrl === "string" && config.supabaseUrl.trim().length > 0;
  const hasSupabaseAnonKey = typeof config.supabaseAnonKey === "string" && config.supabaseAnonKey.trim().length > 0;

  if (setupNote) {
    const isPartiallyConfigured = hasSupabaseUrl !== hasSupabaseAnonKey;
    const detail = setupNote.querySelector("span");

    if (isPartiallyConfigured) {
      detail.textContent = "Supabase configuration is incomplete; authentication remains disabled.";
    } else if (hasSupabaseUrl && hasSupabaseAnonKey) {
      detail.textContent = "Supabase values detected, but authentication is not implemented in Phase 1.";
    }
  }

  tabs.forEach((tab) => {
    tab.addEventListener("click", () => {
      tabs.forEach((item) => {
        const active = item === tab;
        item.classList.toggle("active", active);
        item.setAttribute("aria-selected", String(active));
      });
      roleInput.value = tab.dataset.role;
      userIdInput.placeholder = tab.dataset.role === "admin" ? "Administrator email or ID" : "SEM4-2026-001";
    });
  });

  document.querySelector(".password-toggle")?.addEventListener("click", (event) => {
    const showPassword = passwordInput.type === "password";
    passwordInput.type = showPassword ? "text" : "password";
    event.currentTarget.textContent = showPassword ? "Hide" : "Show";
  });

  const setError = (input, message) => {
    input.classList.toggle("invalid", Boolean(message));
    document.querySelector(`#${input.id}-error`).textContent = message;
  };

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const userId = userIdInput.value.trim();
    const password = passwordInput.value;
    setError(userIdInput, userId ? "" : "Enter your user ID.");
    setError(passwordInput, password ? "" : "Enter your password.");
    if (!userId || !password) return;

    // Phase 1 has no authentication implementation, including when placeholders
    // are later populated. Always route to the setup state instead of proceeding.
    window.location.href = "pending.html";
  });
})();
