(() => {
  const form = document.querySelector("#password-form");
  const supabase = window.SEM4_SUPABASE;
  const note = document.querySelector("#password-note");
  const submitButton = document.querySelector("#password-submit");
  const feedback = document.querySelector("#password-feedback");
  const currentInput = document.querySelector("#current-password");
  const newInput = document.querySelector("#new-password");
  const confirmInput = document.querySelector("#confirm-password");

  const setError = (input, message) => {
    input.classList.toggle("invalid", Boolean(message));
    document.querySelector(`#${input.id}-error`).textContent = message;
  };

  const redirectForRole = (role) => {
    window.location.replace(role === "admin" ? "admin.html" : "student.html");
  };

  const showError = (message) => {
    feedback.textContent = message;
    feedback.classList.add("is-error");
    feedback.classList.remove("is-success");
  };

  const initialize = async () => {
    if (!supabase) {
      note.querySelector("span").textContent = "Supabase authentication is not configured.";
      return;
    }
    const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
    if (sessionError || !sessionData.session) {
      window.location.replace("login.html");
      return;
    }
    const { data: userData, error: userError } = await supabase.auth.getUser();
    if (userError || !userData.user) {
      await supabase.auth.signOut({ scope: "local" });
      window.location.replace("login.html");
      return;
    }
    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("role, account_status, must_change_password")
      .eq("id", userData.user.id)
      .maybeSingle();
    if (profileError || !profile || profile.account_status !== "active") {
      await supabase.auth.signOut({ scope: "local" });
      window.location.replace("login.html");
      return;
    }
    if (!profile.must_change_password) redirectForRole(profile.role);
  };

  initialize().catch(() => {
    showError("Account status could not be verified. Sign in again.");
  });

  document.querySelector("#password-signout").addEventListener("click", async () => {
    if (supabase) await supabase.auth.signOut({ scope: "local" });
    window.location.replace("login.html");
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const currentPassword = currentInput.value;
    const newPassword = newInput.value;
    const confirmedPassword = confirmInput.value;
    setError(currentInput, currentPassword ? "" : "Enter your temporary password.");
    setError(newInput, newPassword.length >= 12 ? "" : "Use at least 12 characters.");
    setError(confirmInput, confirmedPassword === newPassword ? "" : "Passwords do not match.");
    if (!currentPassword || newPassword.length < 12 || confirmedPassword !== newPassword) return;
    if (!supabase) {
      showError("Supabase authentication is not configured.");
      return;
    }

    submitButton.disabled = true;
    form.setAttribute("aria-busy", "true");
    submitButton.textContent = "Updating...";
    feedback.textContent = "";
    feedback.classList.remove("is-error", "is-success");
    try {
      const { error } = await supabase.functions.invoke("student-change-password", {
        body: { currentPassword, newPassword }
      });
      if (error) throw new Error("password_change_failed");
      feedback.textContent = "Password updated. Opening your portal...";
      feedback.classList.add("is-success");
      redirectForRole("student");
    } catch {
      showError("Password could not be updated. Check the current password and try again.");
    } finally {
      submitButton.disabled = false;
      form.removeAttribute("aria-busy");
      submitButton.innerHTML = 'Update password <span aria-hidden="true">→</span>';
      currentInput.value = "";
      newInput.value = "";
      confirmInput.value = "";
    }
  });
})();