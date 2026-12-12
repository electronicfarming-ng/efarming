const formEl = document.getElementById("waitlistForm");
const messageEl = document.getElementById("message");
const btnEl = document.getElementById("submitBtn");

formEl.addEventListener("submit", async function (event) {
  event.preventDefault();

  btnEl.disabled = true;
  messageEl.textContent = "Saving...";

  try {
    const result = await db.from("waitlist").insert({
      full_name: document.getElementById("fullName").value.trim(),
      contact: document.getElementById("contact").value.trim(),
      location: document.getElementById("location").value.trim()
    });

    if (result.error) {
      messageEl.textContent = "Sorry, we could not save your details. Please try again.";
      console.log(result.error);
    } else {
      messageEl.textContent = "You're on the list! 🌽 We'll contact you when eFarming launches.";
      formEl.reset();
    }
  } catch (e) {
    messageEl.textContent = "Network problem. Please check your connection and try again.";
  }

  btnEl.disabled = false;
});
