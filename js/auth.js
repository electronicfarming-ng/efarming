const messageEl = document.getElementById("message");
const btnEl = document.getElementById("submitBtn");
const signupForm = document.getElementById("signupForm");
const loginForm = document.getElementById("loginForm");

// If already logged in, go straight to the dashboard
db.auth.getSession().then(function (res) {
  if (res.data.session) {
    window.location.href = "dashboard.html";
  }
});

if (signupForm) {
  signupForm.addEventListener("submit", async function (event) {
    event.preventDefault();
    btnEl.disabled = true;
    messageEl.textContent = "Creating your account...";

    const result = await db.auth.signUp({
      email: document.getElementById("email").value.trim(),
      password: document.getElementById("password").value,
      options: {
        data: { full_name: document.getElementById("fullName").value.trim() }
      }
    });

    if (result.error) {
      messageEl.textContent = result.error.message;
      btnEl.disabled = false;
    } else if (result.data.session) {
      window.location.href = "dashboard.html";
    } else {
      messageEl.textContent = "Account created. Please log in.";
      btnEl.disabled = false;
    }
  });
}

if (loginForm) {
  loginForm.addEventListener("submit", async function (event) {
    event.preventDefault();
    btnEl.disabled = true;
    messageEl.textContent = "Logging in...";

    const result = await db.auth.signInWithPassword({
      email: document.getElementById("email").value.trim(),
      password: document.getElementById("password").value
    });

    if (result.error) {
      messageEl.textContent = result.error.message;
      btnEl.disabled = false;
    } else {
      window.location.href = "dashboard.html";
    }
  });
}
