(() => {
  if (new URLSearchParams(window.location.search).get("state") !== "approval") return;

  document.title = "Awaiting approval | SEM IV PORTAL";
  document.querySelector("#pending-title").innerHTML = "Approval is<br>required";
  document.querySelector("#pending-state").textContent = "Pending approval";
  document.querySelector("#pending-detail").textContent =
    "An administrator must approve this student account before portal access is enabled.";
  document.querySelector("#pending-help").textContent =
    "After approval, return to sign in and use your Student ID and password.";
})();