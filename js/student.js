(() => {
  const supabase = window.SEM4_SUPABASE;
  const subjectList = document.querySelector("#subject-list");
  const subjectTitle = document.querySelector("#resources-title");
  const subjectKicker = document.querySelector("#subject-kicker");
  const message = document.querySelector("#portal-message");
  const foldersElement = document.querySelector("#folder-list");
  const resourcesElement = document.querySelector("#resource-list");
  const breadcrumbs = document.querySelector("#folder-breadcrumbs");
  const search = document.querySelector("#resource-search");
  const announcementBand = document.querySelector("#announcement-band");
  const previewDialog = document.querySelector("#preview-dialog");
  const previewFrame = document.querySelector("#preview-frame");
  const previewTitle = document.querySelector("#preview-title");
  let currentSubject = null;
  let currentPath = [];
  let currentResources = [];

  const setMessage = (text, isError = false) => {
    message.textContent = text;
    message.classList.toggle("is-error", isError);
    message.hidden = !text;
  };

  const formatBytes = (size) => {
    if (!Number.isFinite(size) || size < 0) return "";
    if (size < 1024) return `${size} B`;
    if (size < 1024 * 1024) return `${(size / 1024).toFixed(0)} KB`;
    return `${(size / (1024 * 1024)).toFixed(1)} MB`;
  };

  const makeButton = (text, className, action) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = className;
    button.textContent = text;
    button.addEventListener("click", action);
    return button;
  };

  const requireStudent = async () => {
    if (!supabase) throw new Error("not_configured");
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
      .select("full_name, role, account_status, must_change_password")
      .eq("id", userData.user.id)
      .maybeSingle();
    if (error || !profile || profile.account_status !== "active") {
      await supabase.auth.signOut({ scope: "local" });
      window.location.replace("login.html");
      throw new Error("account_unavailable");
    }
    if (profile.must_change_password) {
      window.location.replace("password.html");
      throw new Error("password_change_required");
    }
    if (profile.role !== "student") {
      window.location.replace("admin.html");
      throw new Error("wrong_role");
    }
    document.querySelector("#portal-user").textContent = profile.full_name || "Student";
    return profile;
  };

  async function loadAnnouncements() {
    const { data, error } = await supabase
      .from("announcements")
      .select("title, content, published_at")
      .eq("is_published", true)
      .not("published_at", "is", null)
      .order("published_at", { ascending: false })
      .limit(1);
    if (error || !data?.length) return;
    document.querySelector("#announcement-title").textContent = data[0].title;
    document.querySelector("#announcement-content").textContent = data[0].content;
    announcementBand.hidden = false;
  }

  function renderSubjects(subjects) {
    subjectList.replaceChildren();
    for (const subject of subjects) {
      const button = makeButton(subject.name, "subject-button", () => {
        currentSubject = subject;
        currentPath = [];
        subjectTitle.textContent = subject.name;
        subjectKicker.textContent = subject.subject_code || "Subject resources";
        search.disabled = false;
        search.value = "";
        loadContents();
      });
      if (currentSubject?.id === subject.id) button.classList.add("is-selected");
      subjectList.append(button);
    }
  }

  function renderBreadcrumbs() {
    breadcrumbs.replaceChildren();
    if (!currentSubject) return;
    const rootButton = makeButton(currentSubject.name, "breadcrumb-button", () => {
      currentPath = [];
      loadContents();
    });
    breadcrumbs.append(rootButton);
    for (let index = 0; index < currentPath.length; index += 1) {
      const separator = document.createElement("span");
      separator.textContent = "/";
      separator.setAttribute("aria-hidden", "true");
      breadcrumbs.append(separator);
      const folder = currentPath[index];
      const button = makeButton(folder.folder_name, "breadcrumb-button", () => {
        currentPath = currentPath.slice(0, index + 1);
        loadContents();
      });
      breadcrumbs.append(button);
    }
  }

  function renderFolders(folders) {
    foldersElement.replaceChildren();
    for (const folder of folders) {
      const button = makeButton(`${folder.folder_name}  →`, "folder-row", () => {
        currentPath.push(folder);
        loadContents();
      });
      if (folder.description) button.title = folder.description;
      foldersElement.append(button);
    }
  }

  async function requestResource(resource, operation, trigger) {
    trigger.disabled = true;
    try {
      const { data, error } = await supabase.functions.invoke("student-resource-access", {
        body: { resourceId: resource.id, operation }
      });
      if (error || !data?.signedUrl) throw new Error("resource_unavailable");
      if (operation === "preview") {
        previewTitle.textContent = resource.title;
        previewFrame.src = data.signedUrl;
        previewDialog.showModal();
      } else {
        window.location.assign(data.signedUrl);
      }
    } catch {
      setMessage("This resource is unavailable for that action.", true);
    } finally {
      trigger.disabled = false;
    }
  }

  function renderResources(resources) {
    currentResources = resources;
    resourcesElement.replaceChildren();
    const query = search.value.trim().toLowerCase();
    const visibleResources = resources.filter((resource) =>
      `${resource.title} ${resource.original_filename}`.toLowerCase().includes(query)
    );
    for (const resource of visibleResources) {
      const row = document.createElement("article");
      row.className = "resource-row";
      const details = document.createElement("div");
      details.className = "resource-details";
      const title = document.createElement("h3");
      title.textContent = resource.title;
      const meta = document.createElement("p");
      meta.textContent = `${resource.original_filename} · ${formatBytes(Number(resource.file_size))}`;
      details.append(title, meta);
      const actions = document.createElement("div");
      actions.className = "resource-actions";
      if (resource.allow_preview) {
        actions.append(makeButton("Preview", "button button-secondary", (event) =>
          requestResource(resource, "preview", event.currentTarget)));
      }
      if (resource.allow_download) {
        actions.append(makeButton("Download", "button button-primary", (event) =>
          requestResource(resource, "download", event.currentTarget)));
      }
      row.append(details, actions);
      resourcesElement.append(row);
    }
    if (!visibleResources.length && !foldersElement.children.length) {
      setMessage(query ? "No matching resources." : "No resources in this folder yet.");
    }
  }

  async function loadContents() {
    if (!currentSubject) return;
    setMessage("Loading resources...");
    resourcesElement.replaceChildren();
    foldersElement.replaceChildren();
    renderBreadcrumbs();
    const folderId = currentPath.at(-1)?.id ?? null;

    let folderQuery = supabase.from("folders")
      .select("id, folder_name, description, display_order")
      .eq("subject_id", currentSubject.id)
      .is("deleted_at", null)
      .order("display_order", { ascending: true });
    folderQuery = folderId ? folderQuery.eq("parent_folder_id", folderId) : folderQuery.is("parent_folder_id", null);

    let resourceQuery = supabase.from("resources")
      .select("id, title, original_filename, file_size, allow_preview, allow_download")
      .eq("subject_id", currentSubject.id)
      .is("deleted_at", null)
      .order("title", { ascending: true });
    resourceQuery = folderId ? resourceQuery.eq("folder_id", folderId) : resourceQuery.is("folder_id", null);

    const [folderResult, resourceResult] = await Promise.all([folderQuery, resourceQuery]);
    if (folderResult.error || resourceResult.error) {
      setMessage("Resources could not be loaded. Try again.", true);
      return;
    }
    renderFolders(folderResult.data ?? []);
    renderResources(resourceResult.data ?? []);
    if (folderResult.data?.length || resourceResult.data?.length) setMessage("");
  }

  search.addEventListener("input", () => renderResources(currentResources));
  document.querySelector("#close-preview").addEventListener("click", () => {
    previewFrame.src = "about:blank";
    previewDialog.close();
  });
  previewDialog.addEventListener("close", () => { previewFrame.src = "about:blank"; });
  document.querySelector("#signout-button").addEventListener("click", async () => {
    await supabase.auth.signOut({ scope: "local" });
    window.location.replace("login.html");
  });

  (async () => {
    try {
      await requireStudent();
      loadAnnouncements().catch(() => {});
      const { data, error } = await supabase
        .from("subjects")
        .select("id, name, subject_code, display_order")
        .eq("is_visible", true)
        .is("deleted_at", null)
        .order("display_order", { ascending: true });
      if (error) throw new Error("subjects_unavailable");
      renderSubjects(data ?? []);
      if (!data?.length) setMessage("No subjects are available yet.");
      else setMessage("Choose a subject to browse its resources.");
    } catch {
      if (!window.location.pathname.endsWith("login.html") && !window.location.pathname.endsWith("password.html")) {
        setMessage("The portal could not be loaded. Sign in again or contact an administrator.", true);
      }
    }
  })();
})();