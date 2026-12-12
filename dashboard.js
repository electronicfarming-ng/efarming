async function loadDashboard() {
  const result = await db.auth.getSession();
  const session = result.data.session;

  // Not logged in? Send them to the login page
  if (!session) {
    window.location.href = "login.html";
    return;
  }

  const user = session.user;
  const name = (user.user_metadata && user.user_metadata.full_name) || user.email;
  document.getElementById("welcome").textContent = "Welcome, " + name + " 🌽";
}

document.getElementById("logoutBtn").addEventListener("click", async function () {
  await db.auth.signOut();
  window.location.href = "login.html";
});

loadDashboard();