(() => {
  const form = document.querySelector("#login-form");
  if (!form) return;

  const tabs = document.querySelectorAll(".auth-tab");
  const userIdInput = document.querySelector("#user-id");
  const userIdLabel = document.querySelector("#user-id-label");
  const passwordInput = document.querySelector("#password");
  const setupNote = document.querySelector("#configuration-note");
  const feedback = document.querySelector("#auth-feedback");
  const submitButton = document.querySelector("#auth-submit");
  const supabase = window.SEM4_SUPABASE;
  let loginMode = "student";

  if (!supabase && setupNote) {
    setupNote.hidden = false;
    setupNote.querySelector("span").textContent =
      "Authentication is unavailable until the public Supabase URL and publishable key are configured.";
  } else if (setupNote) {
    setupNote.hidden = true;
  }

  tabs.forEach((tab) => {
    tab.addEventListener("click", () => {
      loginMode = tab.dataset.role === "admin" ? "admin" : "student";
      tabs.forEach((item) => {
        const active = item === tab;
        item.classList.toggle("active", active);
        item.setAttribute("aria-selected", String(active));
      });
      userIdLabel.textContent = loginMode === "admin" ? "Administrator email" : "Student ID";
      userIdInput.type = loginMode === "admin" ? "email" : "text";
      userIdInput.autocomplete = "username";
      userIdInput.placeholder = loginMode === "admin" ? "name@example.com" : "SEM4-2026-001";
      userIdInput.value = "";
      feedback.textContent = "";
      feedback.classList.remove("is-error", "is-success");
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

  const readFunctionError = async (error) => {
    try {
      const response = error?.context;
      if (response && typeof response.clone === "function") {
        const body = await response.clone().json();
        return body?.error || "sign_in_failed";
      }
    } catch {
      return "sign_in_failed";
    }
    return "sign_in_failed";
  };

  const showError = (message) => {
    feedback.textContent = message;
    feedback.classList.add("is-error");
    feedback.classList.remove("is-success");
  };

  const redirectForProfile = (profile) => {
    if (profile.must_change_password) {
      window.location.replace("password.html");
      return;
    }
    window.location.replace(profile.role === "admin" ? "admin.html" : "student.html");
  };

  const restoreSession = async () => {
    if (!supabase) return;
    const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
    if (sessionError || !sessionData.session) return;

    const { data: userData, error: userError } = await supabase.auth.getUser();
    if (userError || !userData.user) {
      await supabase.auth.signOut({ scope: "local" });
      return;
    }

    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("role, account_status, must_change_password")
      .eq("id", userData.user.id)
      .maybeSingle();

    if (profileError || !profile || profile.account_status !== "active") {
      await supabase.auth.signOut({ scope: "local" });
      return;
    }
    redirectForProfile(profile);
  };

  restoreSession().catch(() => {
    showError("Your session could not be restored. Please sign in again.");
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const userId = userIdInput.value.trim();
    const password = passwordInput.value;
    setError(userIdInput, userId ? "" : loginMode === "admin" ? "Enter your administrator email." : "Enter your Student ID.");
    setError(passwordInput, password ? "" : "Enter your password.");
    if (!userId || !password) return;

    if (!supabase) {
      showError("Authentication is not configured on this site.");
      return;
    }

    submitButton.disabled = true;
    form.setAttribute("aria-busy", "true");
    submitButton.textContent = "Signing in...";
    feedback.textContent = "";
    feedback.classList.remove("is-error", "is-success");

    try {
      if (loginMode === "student") {
        const { data, error } = await supabase.functions.invoke("student-login", {
          body: { studentId: userId, password }
        });
        if (error) {
          const code = await readFunctionError(error);
          if (code === "approval_pending") {
            window.location.replace("pending.html?state=approval");
            return;
          }
          throw new Error("sign_in_failed");
        }

        const { error: sessionError } = await supabase.auth.setSession({
          access_token: data.access_token,
          refresh_token: data.refresh_token
        });
        if (sessionError) throw new Error("sign_in_failed");
        redirectForProfile({ role: "student", must_change_password: data.mustChangePassword });
        return;
      }

      const { data, error } = await supabase.auth.signInWithPassword({ email: userId, password });
      if (error || !data.user) throw new Error("sign_in_failed");

      const { data: profile, error: profileError } = await supabase
        .from("profiles")
        .select("role, account_status, must_change_password")
        .eq("id", data.user.id)
        .maybeSingle();
      if (profileError || !profile || profile.role !== "admin" || profile.account_status !== "active") {
        await supabase.auth.signOut({ scope: "local" });
        throw new Error("sign_in_failed");
      }
      redirectForProfile(profile);
    } catch (error) {
      showError(error?.message === "sign_in_failed"
        ? "The sign-in details are invalid or the account is unavailable."
        : "Sign-in is temporarily unavailable. Please try again.");
    } finally {
      submitButton.disabled = false;
      form.removeAttribute("aria-busy");
      submitButton.innerHTML = 'Sign in <span aria-hidden="true">→</span>';
      passwordInput.value = "";
    }
  });
})();
