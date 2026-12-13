const STAGES = {
  land_preparation: "Land preparation",
  planting: "Planting",
  watering: "Watering",
  fertilizing: "Fertilizing",
  growing: "Growing",
  harvest: "Ready for harvest"
};

const STAGE_ORDER = [
  "land_preparation",
  "planting",
  "watering",
  "fertilizing",
  "growing",
  "harvest"
];

const messageEl = document.getElementById("message");
let currentUser = null;
let currentPoints = 0;

/* ---------- Cards and crops (unchanged) ---------- */

function makeCard(emoji, title, subtitle) {
  const card = document.createElement("div");
  card.className = "card";

  const em = document.createElement("div");
  em.className = "emoji";
  em.textContent = emoji || "🌱";

  const info = document.createElement("div");
  info.className = "info";
  const strong = document.createElement("strong");
  strong.textContent = title;
  info.appendChild(strong);
  if (subtitle) {
    const small = document.createElement("small");
    small.textContent = subtitle;
    info.appendChild(small);
  }

  card.appendChild(em);
  card.appendChild(info);
  return { card: card, info: info };
}

async function loadCrops() {
  const listEl = document.getElementById("cropList");
  const result = await db.from("crops").select("*").order("id");

  listEl.innerHTML = "";
  if (result.error) {
    listEl.textContent = "Could not load crops.";
    return;
  }

  result.data.forEach(function (crop) {
    const parts = makeCard(crop.emoji, crop.name, crop.description);
    const btn = document.createElement("button");
    btn.textContent = "Start";
    btn.addEventListener("click", function () { startFarm(crop, btn); });
    parts.card.appendChild(btn);
    listEl.appendChild(parts.card);
  });
}

async function loadFarms() {
  const listEl = document.getElementById("myFarms");
  const result = await db
    .from("farms")
    .select("id, stage, created_at, crops(name, emoji)")
    .order("created_at", { ascending: false });

  listEl.innerHTML = "";
  if (result.error) {
    listEl.textContent = "Could not load your farms.";
    return;
  }
  if (result.data.length === 0) {
    listEl.textContent = "You have no farms yet. Start one below.";
    return;
  }

  result.data.forEach(function (farm) {
    const currentIndex = Math.max(STAGE_ORDER.indexOf(farm.stage), 0);
    const percent = Math.round(((currentIndex + 1) / STAGE_ORDER.length) * 100);
    const date = new Date(farm.created_at).toLocaleDateString();

    const card = document.createElement("div");
    card.className = "farm-card";

    const head = document.createElement("div");
    head.className = "farm-head";
    const em = document.createElement("div");
    em.className = "emoji";
    em.textContent = farm.crops.emoji || "🌱";
    const info = document.createElement("div");
    const title = document.createElement("strong");
    title.textContent = farm.crops.name;
    const sub = document.createElement("small");
    sub.textContent = "Started " + date + " · " + percent + "% complete";
    info.appendChild(title);
    info.appendChild(sub);
    head.appendChild(em);
    head.appendChild(info);

    const bar = document.createElement("div");
    bar.className = "progress-bar";
    const fill = document.createElement("div");
    fill.className = "progress-fill";
    fill.style.width = percent + "%";
    bar.appendChild(fill);

    const timeline = document.createElement("ul");
    timeline.className = "timeline";
    STAGE_ORDER.forEach(function (key, i) {
      const li = document.createElement("li");
      li.textContent = STAGES[key];
      if (i < currentIndex) li.className = "done";
      if (i === currentIndex) li.className = "current";
      timeline.appendChild(li);
    });

    card.appendChild(head);
    card.appendChild(bar);
    card.appendChild(timeline);
    listEl.appendChild(card);
  });
}

async function startFarm(crop, btn) {
  btn.disabled = true;
  messageEl.textContent = "Starting your " + crop.name + " farm...";

  const result = await db.from("farms").insert({ crop_id: crop.id });

  if (result.error) {
    messageEl.textContent = "Could not start the farm. Please try again.";
    console.log(result.error);
  } else {
    messageEl.textContent = "Your " + crop.name + " farm has started! 🌱";
    await loadFarms();
  }
  btn.disabled = false;
}

/* ---------- Points and land (new) ---------- */

function showPoints(points) {
  currentPoints = points;
  document.getElementById("pointsBadge").textContent = "⭐ " + points;
  document.getElementById("pointsBig").textContent = points;
  document.getElementById("shopBalance").textContent = points + " points";
}

async function loadProfile() {
  const result = await db
    .from("profiles")
    .select("points, is_pioneer")
    .eq("user_id", currentUser.id)
    .maybeSingle();

  if (result.error || !result.data) {
    document.getElementById("pointsBadge").textContent = "⭐ --";
    document.getElementById("pointsBig").textContent = "--";
    console.log(result.error);
    return null;
  }

  showPoints(result.data.points);
  return result.data;
}

async function loadPlots() {
  const info = document.getElementById("plotsInfo");
  const result = await db.from("plots").select("id");
  if (result.error) {
    info.textContent = "Could not load your land.";
    return;
  }
  const n = result.data.length;
  info.textContent = n === 0
    ? "You don't own any land yet."
    : "You own " + n + (n === 1 ? " plot" : " plots") + " of land.";
}

function openModal(id) { document.getElementById(id).classList.remove("hidden"); }
function closeModal(id) { document.getElementById(id).classList.add("hidden"); }

function openShop() {
  document.getElementById("shopMessage").textContent = "";
  openModal("shopModal");
}

async function buyPlot() {
  const btn = document.getElementById("buyPlotBtn");
  const msg = document.getElementById("shopMessage");
  btn.disabled = true;
  msg.textContent = "Buying...";

  const result = await db.rpc("buy_plot");

  if (result.error) {
    msg.textContent = result.error.message.indexOf("Not enough points") !== -1
      ? "Not enough points for this plot."
      : "Could not buy land. Please try again.";
    console.log(result.error);
  } else {
    msg.textContent = "Land bought! 🎉 Clearing the bush comes in the next step.";
    await loadProfile();
    await loadPlots();
  }
  btn.disabled = false;
}

function welcomeKey() { return "efarming_welcome_" + currentUser.id; }

function maybeShowWelcome(profile) {
  if (!profile) return;
  try {
    if (localStorage.getItem(welcomeKey())) return;
  } catch (e) {}

  document.getElementById("welcomeTitle").textContent = profile.is_pioneer
    ? "Welcome, pioneer! 🌟"
    : "Welcome to eFarming! 🌱";
  document.getElementById("welcomeText").textContent =
    "You have " + profile.points + " Farm Points (demo points, no cash value). " +
    "Use them to buy your first plot of land, then seeds and tools.";
  openModal("welcomeModal");
}

function dismissWelcome() {
  try { localStorage.setItem(welcomeKey(), "1"); } catch (e) {}
  closeModal("welcomeModal");
}

/* ---------- Page start ---------- */

async function loadDashboard() {
  const result = await db.auth.getSession();
  const session = result.data.session;

  if (!session) {
    window.location.href = "login.html";
    return;
  }

  currentUser = session.user;
  const name = (currentUser.user_metadata && currentUser.user_metadata.full_name) || currentUser.email;
  document.getElementById("welcome").textContent = "Welcome, " + name + " 🌽";

  loadFarms();
  loadCrops();
  loadPlots();
  const profile = await loadProfile();
  maybeShowWelcome(profile);
}

document.getElementById("logoutBtn").addEventListener("click", async function () {
  await db.auth.signOut();
  window.location.href = "login.html";
});

document.getElementById("openShopBtn").addEventListener("click", openShop);
document.getElementById("closeShopBtn").addEventListener("click", function () { closeModal("shopModal"); });
document.getElementById("buyPlotBtn").addEventListener("click", buyPlot);
document.getElementById("welcomeBuyBtn").addEventListener("click", function () {
  dismissWelcome();
  openShop();
});
document.getElementById("welcomeLaterBtn").addEventListener("click", dismissWelcome);

loadDashboard();
