(() => {
  const supabase = window.SEM4_SUPABASE;
  const sections = document.querySelectorAll(".admin-section");
  const navButtons = document.querySelectorAll(".admin-nav-button");
  const portalUser = document.querySelector("#portal-user");
  const signoutButton = document.querySelector("#signout-button");

  const setMessage = (id, text, isError = false) => {
    const el = document.querySelector(id);
    if (el) {
      el.textContent = text;
      el.classList.toggle("is-error", isError);
      el.classList.toggle("is-success", !isError && text);
      el.hidden = !text;
    }
  };

  let showSection = (name) => {
    sections.forEach((s) => s.hidden = s.id !== `section-${name}`);
    navButtons.forEach((b) => {
      const active = b.dataset.section === name;
      b.classList.toggle("active", active);
      b.setAttribute("aria-selected", String(active));
    });
  };

  navButtons.forEach((button) => {
    button.addEventListener("click", () => showSection(button.dataset.section));
  });

  signoutButton.addEventListener("click", async () => {
    if (supabase) await supabase.auth.signOut({ scope: "local" });
    window.location.replace("login.html");
  });

  const api = async (functionName, body) => {
    if (!supabase) throw new Error("not_configured");
    const { data, error } = await supabase.functions.invoke(functionName, { body });
    if (error) throw new Error(error?.error || "request_failed");
    return data;
  };

  const requireAdmin = async () => {
    if (!supabase) {
      setMessage("#students-message", "Supabase authentication is not configured.", true);
      throw new Error("not_configured");
    }
    const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
    if (sessionError || !sessionData.session) {
      window.location.replace("login.html");
      throw new Error("no_session");
    }
    const { data: userData, error: userError } = await supabase.auth.getUser();
    if (userError || !userData.user) {
      await supabase.auth.signOut({ scope: "local" });
      window.location.replace("login.html");
      throw new Error("invalid_session");
    }
    const { data: profile, error } = await supabase
      .from("profiles")
      .select("full_name, role, account_status")
      .eq("id", userData.user.id)
      .maybeSingle();
    if (error || !profile || profile.role !== "admin" || profile.account_status !== "active") {
      await supabase.auth.signOut({ scope: "local" });
      window.location.replace("login.html");
      throw new Error("admin_required");
    }
    portalUser.textContent = profile.full_name || "Administrator";
    return profile;
  };

  (async () => {
    try {
      await requireAdmin();
      showSection("students");
      loadStudents();
    } catch {
      if (!window.location.pathname.endsWith("login.html")) {
        setMessage("#students-message", "Admin access required. Sign in again.", true);
      }
    }
  })();
  // ---------- Students ----------
  const studentsList = document.querySelector("#students-list");
  const studentSearch = document.querySelector("#student-search");
  const studentStatusFilter = document.querySelector("#student-status-filter");
  let allStudents = [];

// ---------- Enrollment variables ----------
const enrollmentStudentSelect = document.querySelector("#enrollment-student-select");
const enrollmentSubjectSelect = document.querySelector("#enrollment-subject-select");
const enrollmentMessage = document.querySelector("#enrollment-message");
const enrollmentGrantBtn = document.querySelector("#enrollment-grant-btn");
const enrollmentRevokeBtn = document.querySelector("#enrollment-revoke-btn");
const enrollmentStatus = document.querySelector("#enrollment-status");
const enrollmentList = document.querySelector("#enrollment-list");
let allEnrollmentStudents = [];
let allEnrollmentSubjects = [];

  const loadEnrollmentStudents = async () => {
    try {
      const { data, error } = await supabase
        .from("profiles")
        .select("id, full_name, student_id, account_status")
        .eq("role", "student")
        .eq("account_status", "active");
      if (error) throw error;
      allEnrollmentStudents = data ?? [];
      renderEnrollmentStudents();
    } catch (error) {
      setMessage("#enrollment-message", "Failed to load enrollment students.", true);
    }
  };

  const renderEnrollmentStudents = () => {
    enrollmentStudentSelect.replaceChildren();
    const placeholderOption = document.createElement("option");
    placeholderOption.value = "";
    placeholderOption.textContent = "Select a student";
    enrollmentStudentSelect.append(placeholderOption);
    if (!allEnrollmentStudents.length) {
      const msg = document.createElement("p");
      msg.className = "portal-message";
      msg.textContent = "No students found.";
      enrollmentStudentSelect.append(msg);
      return;
    }
    for (const student of allEnrollmentStudents) {
      const option = document.createElement("option");
      option.value = student.id;
      option.textContent = `${student.student_id} — ${student.full_name}`;
      enrollmentStudentSelect.append(option);
    }
  };

  // ---------- Enrollment subjects ----------
  const loadEnrollmentSubjects = async (studentId) => {
    try {
      if (!studentId) {
        // No student selected — clear subjects display and return early
        allEnrollmentSubjects = [];
        const emptySet = new Set();
        renderEnrollmentSubjects(emptySet);
        setMessage("#enrollment-message", "Select a student to view subjects.", true);
        return;
      }
      const { data, error } = await supabase
        .from("student_subjects")
        .select("subject_id")
        .eq("student_profile_id", studentId);
      if (error) throw error;
      const enrolledSubjectIds = new Set(data.map((ss) => ss.subject_id));
      const { data: allSubjects, error: subError } = await supabase
        .from("subjects")
        .select("id, name, subject_code, is_visible, deleted_at")
        .is("deleted_at", null)
        .order("name", { ascending: true });
      if (subError) throw subError;
      allEnrollmentSubjects = allSubjects ?? [];
      renderEnrollmentSubjects(enrolledSubjectIds);
    } catch (error) {
      setMessage("#enrollment-message", "Failed to load enrollment subjects.", true);
    }
  };

  const renderEnrollmentSubjects = (enrolledSubjectIds) => {
    enrollmentSubjectSelect.replaceChildren();
    const placeholderOption = document.createElement("option");
    placeholderOption.value = "";
    placeholderOption.textContent = "Select a subject";
    enrollmentSubjectSelect.append(placeholderOption);
    if (!allEnrollmentSubjects.length) {
      const msg = document.createElement("p");
      msg.className = "portal-message";
      msg.textContent = "No subjects found.";
      enrollmentSubjectSelect.append(msg);
      enrollmentGrantBtn.disabled = true;
      enrollmentRevokeBtn.disabled = true;
      enrollmentGrantBtn.style.display = "none";
      enrollmentRevokeBtn.style.display = "none";
      enrollmentStatus.hidden = true;
      enrollmentList.replaceChildren();
      return;
    }
    for (const subject of allEnrollmentSubjects) {
      const option = document.createElement("option");
      option.value = subject.id;
      option.textContent = `${subject.subject_code || subject.name}`;
      if (enrolledSubjectIds.has(subject.id)) {
        option.selected = true;
      }
      enrollmentSubjectSelect.append(option);
    }
    const selectedSubjectId = enrollmentSubjectSelect.value;
    updateEnrollmentStatus(selectedSubjectId, enrolledSubjectIds);
    enrollmentGrantBtn.disabled = false;
    enrollmentRevokeBtn.disabled = false;
    enrollmentGrantBtn.style.display = "";
    enrollmentRevokeBtn.style.display = "";
  };

  const updateEnrollmentStatus = (subjectId, enrolledSubjectIds) => {
    const subject = allEnrollmentSubjects.find((s) => s.id === subjectId);
    if (!subject) {
      enrollmentStatus.hidden = true;
      enrollmentList.replaceChildren();
      return;
    }
    const isEnrolled = enrolledSubjectIds.has(subjectId);
    enrollmentStatus.hidden = false;
    enrollmentStatus.textContent = isEnrolled
      ? `Student is enrolled in ${subject.name}`
      : `Student is not enrolled in ${subject.name}`;
    enrollmentList.replaceChildren();
    if (isEnrolled) {
      enrollmentList.appendChild(Object.assign(document.createElement("p"), {
        className: "portal-message is-success",
        textContent: "Enrollment active",
      }));
    } else {
      enrollmentList.appendChild(Object.assign(document.createElement("p"), {
        className: "portal-message",
        textContent: "Not enrolled",
      }));
    }
  };

  const grantEnrollmentAccess = async () => {
    const studentId = enrollmentStudentSelect.value;
    const subjectId = enrollmentSubjectSelect.value;
    if (!studentId || !subjectId) return;
    try {
      const { error } = await api("admin-grant-enrollment", {
        studentId,
        subjectId,
      });
      if (error) throw error;
      setMessage("#enrollment-message", `Access granted.`, false);
      loadEnrollmentSubjects(studentId);
    } catch (error) {
      setMessage("#enrollment-message", "Failed to grant enrollment access.", true);
    }
  };

  const revokeEnrollmentAccess = async () => {
    const studentId = enrollmentStudentSelect.value;
    const subjectId = enrollmentSubjectSelect.value;
    if (!studentId || !subjectId) return;
    if (!confirm("Revoke enrollment access for this student and subject?")) return;
    try {
      const { error } = await api("admin-revoke-enrollment", {
        studentId,
        subjectId,
      });
      if (error) throw error;
      setMessage("#enrollment-message", "Enrollment access revoked.", false);
      loadEnrollmentSubjects(studentId);
    } catch (error) {
      setMessage("#enrollment-message", "Failed to revoke enrollment access.", true);
    }
  };

  enrollmentGrantBtn.addEventListener("click", grantEnrollmentAccess);
  enrollmentRevokeBtn.addEventListener("click", revokeEnrollmentAccess);

  const renderStudents = () => {
    const query = studentSearch.value.trim().toLowerCase();
    const status = studentStatusFilter.value;
    const filtered = allStudents.filter((s) => {
      const matchText =
        !query ||
        s.student_id.toLowerCase().includes(query) ||
        (s.full_name || "").toLowerCase().includes(query) ||
        (s.roll_number || "").toLowerCase().includes(query);
      const matchStatus = !status || s.account_status === status;
      return matchText && matchStatus;
    });
    studentsList.replaceChildren();
    if (!filtered.length) {
      studentsList.appendChild(Object.assign(document.createElement("p"), {
        className: "portal-message",
        textContent: query ? "No matching students." : "No students found.",
      }));
      return;
    }
    for (const student of filtered) {
      const card = document.createElement("div");
      card.className = "resource-row";
      card.style.padding = "12px 4px";
      const info = document.createElement("div");
      info.className = "resource-details";
      const idEl = document.createElement("h3");
      idEl.textContent = student.student_id;
      idEl.style.fontSize = "15px";
      idEl.style.margin = "0 0 4px";
      const nameEl = document.createElement("p");
      nameEl.textContent = student.full_name || "—";
      nameEl.style.margin = "0 0 4px";
      nameEl.style.color = "var(--ink)";
      const statusEl = document.createElement("p");
      statusEl.textContent = `Status: ${student.account_status} · ${student.must_change_password ? "password change required" : "password set"}`;
      statusEl.style.margin = "0";
      statusEl.style.fontSize = "12px";
      statusEl.style.color = "var(--muted)";
      info.append(idEl, nameEl, statusEl);
      const actions = document.createElement("div");
      actions.className = "resource-actions";
      const activate = document.createElement("button");
      activate.type = "button";
      activate.className = "button button-secondary";
      activate.textContent = student.account_status === "active" ? "Active" : "Activate";
      activate.disabled = student.account_status === "active";
      activate.addEventListener("click", () => updateStudentStatus(student.id, "active"));
      const deactivate = document.createElement("button");
      deactivate.type = "button";
      deactivate.className = "button button-secondary";
      deactivate.textContent = student.account_status === "inactive" ? "Inactive" : "Deactivate";
      deactivate.disabled = student.account_status === "inactive";
      deactivate.addEventListener("click", () => updateStudentStatus(student.id, "inactive"));
      const reset = document.createElement("button");
      reset.type = "button";
      reset.className = "button button-primary";
      reset.textContent = "Reset password";
      reset.addEventListener("click", () => openEditStudent(student));
      actions.append(activate, deactivate, reset);
      card.append(info, actions);
      studentsList.append(card);
    }
  };
  const loadStudents = async () => {
    setMessage("#students-message", "Loading students...");
    try {
      const data = await api("admin-list-students", {
        limit: 100,
        offset: 0,
        status: studentStatusFilter.value || undefined,
        studentId: studentSearch.value.trim() || undefined,
      });
      allStudents = data.students ?? [];
      renderStudents();
      setMessage("#students-message", "");
    } catch (error) {
      setMessage("#students-message", "Students could not be loaded.", true);
    }
  };

  studentSearch.addEventListener("input", renderStudents);
  studentStatusFilter.addEventListener("change", loadStudents);
  // Create student dialog
  const dlgCreateStudent = document.querySelector("#dlg-create-student");
  const formCreateStudent = document.querySelector("#form-create-student");
  const btnCreateStudent = document.querySelector("#btn-create-student");

  btnCreateStudent.addEventListener("click", () => {
    formCreateStudent.reset();
    document.querySelector("#dlg-create-student-message").textContent = "";
    dlgCreateStudent.showModal();
  });
  document.querySelector("#dlg-create-student-close").addEventListener("click", () => dlgCreateStudent.close());
  document.querySelector("#dlg-create-student-cancel").addEventListener("click", () => dlgCreateStudent.close());

  formCreateStudent.addEventListener("submit", async (event) => {
    event.preventDefault();
    const submitButton = document.querySelector("#dlg-create-student-submit");
    const messageEl = document.querySelector("#dlg-create-student-message");
    const studentId = document.querySelector("#dlg-student-id").value.trim();
    const fullName = document.querySelector("#dlg-student-name").value.trim();
    const rollNumber = document.querySelector("#dlg-student-roll").value.trim() || null;
    if (!studentId || !fullName) return;
    submitButton.disabled = true;
    submitButton.textContent = "Creating...";
    messageEl.textContent = "";
    try {
      const data = await api("admin-create-student", { studentId, fullName, rollNumber });
      messageEl.textContent = `Created ${data.studentId}.`;
      messageEl.classList.add("is-success");
      formCreateStudent.reset();
      loadStudents();
      setTimeout(() => dlgCreateStudent.close(), 800);
    } catch (error) {
      messageEl.textContent = error.message === "request_failed" ? "Failed to create student." : error.message;
      messageEl.classList.add("is-error");
    } finally {
      submitButton.disabled = false;
      submitButton.textContent = "Create account →";
    }
  });
  // Edit student dialog
  const dlgEditStudent = document.querySelector("#dlg-edit-student");
  let editTarget = null;
  document.querySelector("#dlg-edit-student-close").addEventListener("click", () => dlgEditStudent.close());
  document.querySelector("#dlg-edit-student-cancel").addEventListener("click", () => dlgEditStudent.close());

  const openEditStudent = (student) => {
    editTarget = student;
    document.querySelector("#dlg-edit-student-id").value = student.id;
    document.querySelector("#dlg-edit-student-label").textContent = student.full_name || student.student_id;
    document.querySelector("#dlg-edit-student-detail").textContent = `${student.student_id} · ${student.account_status}`;
    document.querySelector("#dlg-edit-student-activate").disabled = student.account_status === "active";
    document.querySelector("#dlg-edit-student-deactivate").disabled = student.account_status === "inactive";
    document.querySelector("#dlg-edit-student-temp").textContent = "";
    dlgEditStudent.showModal();
  };

  document.querySelector("#dlg-edit-student-activate").addEventListener("click", async () => {
    if (!editTarget) return;
    await updateStudentStatus(editTarget.id, "active");
    dlgEditStudent.close();
    loadStudents();
  });
  document.querySelector("#dlg-edit-student-deactivate").addEventListener("click", async () => {
    if (!editTarget) return;
    await updateStudentStatus(editTarget.id, "inactive");
    dlgEditStudent.close();
    loadStudents();
  });
  document.querySelector("#dlg-edit-student-reset").addEventListener("click", async () => {
    if (!editTarget) return;
    const submitButton = document.querySelector("#dlg-edit-student-reset");
    const tempEl = document.querySelector("#dlg-edit-student-temp");
    submitButton.disabled = true;
    submitButton.textContent = "Resetting...";
    try {
      const data = await api("admin-reset-student-password", { studentId: editTarget.student_id });
      tempEl.textContent = `Temporary password: ${data.temporaryPassword}`;
      editTarget.must_change_password = true;
      loadStudents();
    } catch (error) {
      tempEl.textContent = "Password reset failed.";
      tempEl.classList.add("is-error");
    } finally {
      submitButton.disabled = false;
      submitButton.textContent = "Reset password";
    }
  });

  const updateStudentStatus = async (id, status) => {
    const student = allStudents.find((s) => s.id === id);
    if (!student) return;
    try {
      await api("admin-update-student-status", { studentId: student.student_id, status });
      loadStudents();
    } catch (error) {
      setMessage("#students-message", `Failed to ${status} student.`, true);
    }
  };
  // ---------- Subjects ----------
  const subjectsList = document.querySelector("#subjects-list");
  const btnCreateSubject = document.querySelector("#btn-create-subject");

  const renderSubjects = (subjects) => {
    subjectsList.replaceChildren();
    if (!subjects.length) {
      subjectsList.appendChild(Object.assign(document.createElement("p"), {
        className: "portal-message",
        textContent: "No subjects found.",
      }));
      return;
    }
    for (const subject of subjects) {
      const card = document.createElement("div");
      card.className = "resource-row";
      card.style.padding = "12px 4px";
      const info = document.createElement("div");
      info.className = "resource-details";
      const nameEl = document.createElement("h3");
      nameEl.textContent = subject.name;
      nameEl.style.fontSize = "15px";
      nameEl.style.margin = "0 0 4px";
      const codeEl = document.createElement("p");
      codeEl.textContent = `Code: ${subject.subject_code || "—"} · ${subject.is_visible ? "Visible" : "Hidden"} · ${subject.deleted_at ? "Deleted" : "Active"}`;
      codeEl.style.margin = "0";
      codeEl.style.fontSize = "12px";
      codeEl.style.color = "var(--muted)";
      info.append(nameEl, codeEl);
      const actions = document.createElement("div");
      actions.className = "resource-actions";
      const toggle = document.createElement("button");
      toggle.type = "button";
      toggle.className = "button button-secondary";
      toggle.textContent = subject.is_visible ? "Hide" : "Show";
      toggle.addEventListener("click", () => toggleSubject(subject.id, !subject.is_visible));
      const del = document.createElement("button");
      del.type = "button";
      del.className = "button button-secondary";
      del.textContent = "Delete";
      del.style.color = "var(--danger)";
      del.addEventListener("click", () => deleteSubject(subject.id));
      actions.append(toggle, del);
      card.append(info, actions);
      subjectsList.append(card);
    }
  };

  const loadSubjects = async () => {
    setMessage("#subjects-message", "Loading subjects...");
    try {
      const { data, error } = await supabase
        .from("subjects")
        .select("id, name, subject_code, description, is_visible, deleted_at, display_order")
        .order("display_order", { ascending: true });
      if (error) throw error;
      renderSubjects(data ?? []);
      setMessage("#subjects-message", "");
    } catch (error) {
      setMessage("#subjects-message", "Subjects could not be loaded.", true);
    }
  };

  const toggleSubject = async (id, visible) => {
    try {
      await api("admin-update-subject", { subjectId: id, is_visible: visible });
      loadSubjects();
    } catch (error) {
      setMessage("#subjects-message", "Failed to update subject.", true);
    }
  };

  const deleteSubject = async (id) => {
    if (!confirm("Delete this subject? This cannot be undone.")) return;
    try {
      await api("admin-delete-subject", { subjectId: id });
      loadSubjects();
    } catch (error) {
      setMessage("#subjects-message", "Failed to delete subject.", true);
    }
  };

  btnCreateSubject.addEventListener("click", () => {
    const dlg = document.querySelector("#dlg-create-subject");
    const form = document.querySelector("#form-create-subject");
    const nameInput = document.querySelector("#dlg-subject-name");
    const codeInput = document.querySelector("#dlg-subject-code");
    const descInput = document.querySelector("#dlg-subject-description");
    const submitButton = document.querySelector("#dlg-create-subject-submit");
    const messageEl = document.querySelector("#dlg-create-subject-message");
    form.reset();
    messageEl.textContent = "";
    dlg.showModal();

    const closeDlg = () => dlg.close();
    document.querySelector("#dlg-create-subject-close").onclick = closeDlg;
    document.querySelector("#dlg-create-subject-cancel").onclick = closeDlg;

    form.onsubmit = async (event) => {
      event.preventDefault();
      submitButton.disabled = true;
      submitButton.textContent = "Creating...";
      try {
        await api("admin-create-subject", {
          name: nameInput.value.trim(),
          subject_code: codeInput.value.trim() || null,
          description: descInput.value.trim() || null,
        });
        loadSubjects();
        dlg.close();
      } catch (error) {
        messageEl.textContent = "Failed to create subject.";
        messageEl.classList.add("is-error");
      } finally {
        submitButton.disabled = false;
        submitButton.textContent = "Create →";
      }
    };
  });
  // ---------- Folders ----------
  const foldersList = document.querySelector("#folders-list");
  const btnCreateFolder = document.querySelector("#btn-create-folder");
  let allFolders = [];

  const renderFolders = (folders) => {
    foldersList.replaceChildren();
    if (!folders.length) {
      foldersList.appendChild(Object.assign(document.createElement("p"), {
        className: "portal-message",
        textContent: "No folders found.",
      }));
      return;
    }
    for (const folder of folders) {
      const card = document.createElement("div");
      card.className = "resource-row";
      card.style.padding = "12px 4px";
      const info = document.createElement("div");
      info.className = "resource-details";
      const nameEl = document.createElement("h3");
      nameEl.textContent = folder.folder_name;
      nameEl.style.fontSize = "15px";
      nameEl.style.margin = "0 0 4px";
      const metaEl = document.createElement("p");
      metaEl.textContent = `Subject: ${folder.subject_name || "—"} · ${folder.deleted_at ? "Deleted" : "Active"}`;
      metaEl.style.margin = "0";
      metaEl.style.fontSize = "12px";
      metaEl.style.color = "var(--muted)";
      info.append(nameEl, metaEl);
      const actions = document.createElement("div");
      actions.className = "resource-actions";
      const del = document.createElement("button");
      del.type = "button";
      del.className = "button button-secondary";
      del.textContent = "Delete";
      del.style.color = "var(--danger)";
      del.addEventListener("click", () => deleteFolder(folder.id));
      actions.append(del);
      card.append(info, actions);
      foldersList.append(card);
    }
  };

  const loadFolders = async () => {
    setMessage("#folders-message", "Loading folders...");
    try {
      const { data, error } = await supabase
        .from("folders")
        .select("id, folder_name, description, subject_id, deleted_at, subjects(name)")
        .is("deleted_at", null)
        .order("display_order", { ascending: true });
      if (error) throw error;
      allFolders = (data ?? []).map((f) => ({
        ...f,
        subject_name: f.subjects?.name || "—",
      }));
      renderFolders(allFolders);
      setMessage("#folders-message", "");
    } catch (error) {
      setMessage("#folders-message", "Folders could not be loaded.", true);
    }
  };

  const deleteFolder = async (id) => {
    if (!confirm("Delete this folder? This cannot be undone.")) return;
    try {
      await api("admin-delete-folder", { folderId: id });
      loadFolders();
    } catch (error) {
      setMessage("#folders-message", "Failed to delete folder.", true);
    }
  };

  btnCreateFolder.addEventListener("click", () => {
    const dlg = document.querySelector("#dlg-create-folder");
    const form = document.querySelector("#form-create-folder");
    const nameInput = document.querySelector("#dlg-folder-name");
    const descInput = document.querySelector("#dlg-folder-description");
    const subjectIdInput = document.querySelector("#dlg-folder-subject-id");
    const submitButton = document.querySelector("#dlg-create-folder-submit");
    form.reset();
    dlg.showModal();

    const closeDlg = () => dlg.close();
    document.querySelector("#dlg-create-folder-close").onclick = closeDlg;
    document.querySelector("#dlg-create-folder-cancel").onclick = closeDlg;

    form.onsubmit = async (event) => {
      event.preventDefault();
      submitButton.disabled = true;
      submitButton.textContent = "Creating...";
      try {
        await api("admin-create-folder", {
          subject_id: subjectIdInput.value || "",
          folder_name: nameInput.value.trim(),
          description: descInput.value.trim() || null,
        });
        loadFolders();
        dlg.close();
      } catch (error) {
        alert("Failed to create folder.");
      } finally {
        submitButton.disabled = false;
        submitButton.textContent = "Create →";
      }
    };
  });
  // ---------- Resources ----------
  const resourcesList = document.querySelector("#resources-list");
  const btnCreateResource = document.querySelector("#btn-create-resource");
  let allResources = [];

  const renderResources = (resources) => {
    resourcesList.replaceChildren();
    if (!resources.length) {
      resourcesList.appendChild(Object.assign(document.createElement("p"), {
        className: "portal-message",
        textContent: "No resources found.",
      }));
      return;
    }
    for (const resource of resources) {
      const card = document.createElement("div");
      card.className = "resource-row";
      card.style.padding = "12px 4px";
      const info = document.createElement("div");
      info.className = "resource-details";
      const nameEl = document.createElement("h3");
      nameEl.textContent = resource.title;
      nameEl.style.fontSize = "15px";
      nameEl.style.margin = "0 0 4px";
      const metaEl = document.createElement("p");
      metaEl.textContent = `${resource.original_filename} · ${resource.subject_name || "—"} · ${resource.allow_preview ? "preview" : "no-preview"} / ${resource.allow_download ? "download" : "no-download"}`;
      metaEl.style.margin = "0";
      metaEl.style.fontSize = "12px";
      metaEl.style.color = "var(--muted)";
      info.append(nameEl, metaEl);
      const actions = document.createElement("div");
      actions.className = "resource-actions";
      const del = document.createElement("button");
      del.type = "button";
      del.className = "button button-secondary";
      del.textContent = "Delete";
      del.style.color = "var(--danger)";
      del.addEventListener("click", () => deleteResource(resource.id));
      actions.append(del);
      card.append(info, actions);
      resourcesList.append(card);
    }
  };

  const loadResources = async () => {
    setMessage("#resources-message", "Loading resources...");
    try {
      const { data, error } = await supabase
        .from("resources")
        .select("id, title, original_filename, storage_path, subject_id, folder_id, allow_preview, allow_download, deleted_at, subjects(name)")
        .is("deleted_at", null)
        .order("title", { ascending: true });
      if (error) throw error;
      allResources = (data ?? []).map((r) => ({
        ...r,
        subject_name: r.subjects?.name || "—",
      }));
      renderResources(allResources);
      setMessage("#resources-message", "");
    } catch (error) {
      setMessage("#resources-message", "Resources could not be loaded.", true);
    }
  };

  const deleteResource = async (id) => {
    if (!confirm("Delete this resource? This cannot be undone.")) return;
    try {
      await api("admin-delete-resource", { resourceId: id });
      loadResources();
    } catch (error) {
      setMessage("#resources-message", "Failed to delete resource.", true);
    }
  };

  btnCreateResource.addEventListener("click", async () => {
    const dlg = document.querySelector("#dlg-create-resource");
    const form = document.querySelector("#form-create-resource");
    const titleInput = document.querySelector("#dlg-resource-title");
    const fileInput = document.querySelector("#dlg-resource-file");
    const subjectSelect = document.querySelector("#dlg-resource-subject");
    const folderSelect = document.querySelector("#dlg-resource-folder");
    const previewInput = document.querySelector("#dlg-resource-allow-preview");
    const downloadInput = document.querySelector("#dlg-resource-allow-download");
    const submitButton = document.querySelector("#dlg-create-resource-submit");
    form.reset();
    subjectSelect.innerHTML = '<option value="">Select a subject</option>';
    folderSelect.innerHTML = '<option value="">No folder (root)</option>';
    dlg.showModal();

    try {
      const { data: subjects } = await supabase
        .from("subjects")
        .select("id, name")
        .is("deleted_at", null)
        .order("name", { ascending: true });
      for (const s of subjects ?? []) {
        const o = document.createElement("option");
        o.value = s.id;
        o.textContent = s.name;
        subjectSelect.append(o);
      }
      const { data: folders } = await supabase
        .from("folders")
        .select("id, folder_name")
        .is("deleted_at", null)
        .order("folder_name", { ascending: true });
      for (const f of folders ?? []) {
        const o = document.createElement("option");
        o.value = f.id;
        o.textContent = f.folder_name;
        folderSelect.append(o);
      }
    } catch {
      // dropdowns remain empty; form will show validation error
    }

    const closeDlg = () => dlg.close();
    document.querySelector("#dlg-create-resource-close").onclick = closeDlg;
    document.querySelector("#dlg-create-resource-cancel").onclick = closeDlg;

    form.onsubmit = async (event) => {
      event.preventDefault();
      submitButton.disabled = true;
      submitButton.textContent = "Uploading...";
      const file = fileInput.files[0];
      if (!file || !subjectSelect.value) {
        submitButton.disabled = false;
        submitButton.textContent = "Upload →";
        return;
      }
      try {
        const fileExt = file.name.split(".").pop().toLowerCase();
        const safeName = `${crypto.randomUUID()}.${fileExt}`;
        const storagePath = `subjects/${subjectSelect.value}/folders/${folderSelect.value || "root"}/${safeName}`;

        const { error: uploadError } = await supabase.storage
          .from("sem4-resources")
          .upload(storagePath, file, { cacheControl: "3600", upsert: false });
        if (uploadError) throw uploadError;

        const { data, error: apiError } = await api("admin-create-resource", {
          subject_id: subjectSelect.value || null,
          folder_id: folderSelect.value || null,
          title: titleInput.value.trim(),
          original_filename: file.name,
          storage_path: storagePath,
          file_extension: fileExt,
          mime_type: file.type,
          file_size: file.size,
          allow_preview: previewInput.checked,
          allow_download: downloadInput.checked,
        });
        if (apiError) throw new Error(apiError);
        loadResources();
        dlg.close();
      } catch (error) {
        alert("Failed to upload resource: " + (error.message || "unknown error"));
      } finally {
        submitButton.disabled = false;
        submitButton.textContent = "Upload →";
      }
    };
  });
  // ---------- Announcements ----------
  const announcementsList = document.querySelector("#announcements-list");
  const btnCreateAnnouncement = document.querySelector("#btn-create-announcement");

  const renderAnnouncements = (announcements) => {
    announcementsList.replaceChildren();
    if (!announcements.length) {
      announcementsList.appendChild(Object.assign(document.createElement("p"), {
        className: "portal-message",
        textContent: "No announcements found.",
      }));
      return;
    }
    for (const announcement of announcements) {
      const card = document.createElement("div");
      card.className = "resource-row";
      card.style.padding = "12px 4px";
      const info = document.createElement("div");
      info.className = "resource-details";
      const titleEl = document.createElement("h3");
      titleEl.textContent = announcement.title;
      titleEl.style.fontSize = "15px";
      titleEl.style.margin = "0 0 4px";
      const metaEl = document.createElement("p");
      metaEl.textContent = `${announcement.is_published ? "Published" : "Draft"} · ${announcement.published_at || "Not published"}`;
      metaEl.style.margin = "0";
      metaEl.style.fontSize = "12px";
      metaEl.style.color = "var(--muted)";
      info.append(titleEl, metaEl);
      const actions = document.createElement("div");
      actions.className = "resource-actions";
      const toggle = document.createElement("button");
      toggle.type = "button";
      toggle.className = "button button-secondary";
      toggle.textContent = announcement.is_published ? "Unpublish" : "Publish";
      toggle.addEventListener("click", () => toggleAnnouncement(announcement.id, !announcement.is_published));
      const del = document.createElement("button");
      del.type = "button";
      del.className = "button button-secondary";
      del.textContent = "Delete";
      del.style.color = "var(--danger)";
      del.addEventListener("click", () => deleteAnnouncement(announcement.id));
      actions.append(toggle, del);
      card.append(info, actions);
      announcementsList.append(card);
    }
  };

  const loadAnnouncements = async () => {
    setMessage("#announcements-message", "Loading announcements...");
    try {
      const { data, error } = await supabase
        .from("announcements")
        .select("id, title, content, is_published, published_at, created_at")
        .order("created_at", { ascending: false });
      if (error) throw error;
      renderAnnouncements(data ?? []);
      setMessage("#announcements-message", "");
    } catch (error) {
      setMessage("#announcements-message", "Announcements could not be loaded.", true);
    }
  };

  const toggleAnnouncement = async (id, publish) => {
    try {
      await api("admin-update-announcement", {
        announcementId: id,
        is_published: publish,
        published_at: publish ? new Date().toISOString() : null,
      });
      loadAnnouncements();
    } catch (error) {
      setMessage("#announcements-message", "Failed to update announcement.", true);
    }
  };

  const deleteAnnouncement = async (id) => {
    if (!confirm("Delete this announcement? This cannot be undone.")) return;
    try {
      await api("admin-delete-announcement", { announcementId: id });
      loadAnnouncements();
    } catch (error) {
      setMessage("#announcements-message", "Failed to delete announcement.", true);
    }
  };

  btnCreateAnnouncement.addEventListener("click", () => {
    const dlg = document.querySelector("#dlg-create-announcement");
    const form = document.querySelector("#form-create-announcement");
    const titleInput = document.querySelector("#dlg-announcement-title");
    const contentInput = document.querySelector("#dlg-announcement-content");
    const publishInput = document.querySelector("#dlg-announcement-publish");
    const submitButton = document.querySelector("#dlg-create-announcement-submit");
    form.reset();
    dlg.showModal();

    const closeDlg = () => dlg.close();
    document.querySelector("#dlg-create-announcement-close").onclick = closeDlg;
    document.querySelector("#dlg-create-announcement-cancel").onclick = closeDlg;

    form.onsubmit = async (event) => {
      event.preventDefault();
      submitButton.disabled = true;
      submitButton.textContent = "Creating...";
      try {
        await api("admin-create-announcement", {
          title: titleInput.value.trim(),
          content: contentInput.value.trim(),
          is_published: publishInput.checked,
          published_at: publishInput.checked ? new Date().toISOString() : null,
        });
        loadAnnouncements();
        dlg.close();
      } catch (error) {
        alert("Failed to create announcement.");
      } finally {
        submitButton.disabled = false;
        submitButton.textContent = "Create →";
      }
    };
  });
  // ---------- Activity ----------
  const activityList = document.querySelector("#activity-list");

  const loadActivity = async () => {
    setMessage("#activity-message", "Loading activity...");
    try {
      const { data, error } = await supabase
        .from("activity_logs")
        .select("id, activity_type, description, created_at, profiles(full_name, student_id)")
        .order("created_at", { ascending: false })
        .limit(100);
      if (error) throw error;
      activityList.replaceChildren();
      if (!(data ?? []).length) {
        activityList.appendChild(Object.assign(document.createElement("p"), {
          className: "portal-message",
          textContent: "No activity recorded.",
        }));
      } else {
        for (const log of data) {
          const row = document.createElement("div");
          row.className = "resource-row";
          row.style.padding = "10px 4px";
          const info = document.createElement("div");
          info.className = "resource-details";
          const typeEl = document.createElement("h3");
          typeEl.textContent = log.activity_type;
          typeEl.style.fontSize = "14px";
          typeEl.style.margin = "0 0 4px";
          const metaEl = document.createElement("p");
          const actor = log.profiles?.full_name || log.profiles?.student_id || "system";
          metaEl.textContent = `${actor} · ${new Date(log.created_at).toLocaleString()}`;
          metaEl.style.margin = "0 0 4px";
          metaEl.style.fontSize = "12px";
          metaEl.style.color = "var(--muted)";
          const descEl = document.createElement("p");
          descEl.textContent = log.description || "—";
          descEl.style.margin = "0";
          descEl.style.fontSize = "13px";
          descEl.style.color = "var(--ink)";
          info.append(typeEl, metaEl, descEl);
          row.append(info);
          activityList.append(row);
        }
      }
      setMessage("#activity-message", "");
    } catch (error) {
      setMessage("#activity-message", "Activity could not be loaded.", true);
    }
  };

  // Load data for the active section on show
  const originalShowSection = showSection;
  showSection = (name) => {
    originalShowSection(name);
    if (name === "students") loadStudents();
    if (name === "subjects") loadSubjects();
    if (name === "folders") loadFolders();
    if (name === "resources") loadResources();
    if (name === "announcements") loadAnnouncements();
    if (name === "activity") loadActivity();
    if (name === "enrollment") {
      loadEnrollmentStudents();
      loadEnrollmentSubjects();
      enrollmentStudentSelect.value = "";
      enrollmentSubjectSelect.value = "";
      enrollmentMessage.textContent = "";
      enrollmentGrantBtn.disabled = true;
      enrollmentRevokeBtn.disabled = true;
      enrollmentGrantBtn.style.display = "none";
      enrollmentRevokeBtn.style.display = "none";
      enrollmentStatus.hidden = true;
      enrollmentList.replaceChildren();
    }
  };

})();