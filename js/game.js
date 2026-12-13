const TOTAL = 30;
const KNOWN_ERRORS = [
  "Not enough points",
  "Clear the bush first",
  "Maize already planted here",
  "Vegetable already planted here",
  "You do not have this seed",
  "Not ready yet",
  "Plot not found"
];

const gridEl = document.getElementById("plotGrid");
const meterEl = document.getElementById("meter");
const fillEl = document.getElementById("clearFill");
const toolLineEl = document.getElementById("toolLine");
const messageEl = document.getElementById("message");
const tabsEl = document.getElementById("plotTabs");
const cropAreaEl = document.getElementById("cropArea");
const bedsEl = document.getElementById("beds");
const seedShopEl = document.getElementById("seedShop");
const seedMsgEl = document.getElementById("seedMessage");

let userId = null;
let plots = [];
let plot = null;
let power = 1;
let toolName = "Bare hands";
let bushTiles = [];
let tileEls = [];
let pending = 0;
let flushTimer = null;
let inflight = Promise.resolve();
let down = false;

let seeds = [];
let owned = {};
let bedRefs = [];
let bedsVisible = null;

const MAIZE_TILES = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
const VEG_TILES = [12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23];

function friendly(msg) {
  for (let i = 0; i < KNOWN_ERRORS.length; i++) {
    if (msg.indexOf(KNOWN_ERRORS[i]) !== -1) return KNOWN_ERRORS[i] + ".";
  }
  return "Something went wrong. Please try again.";
}

function fmt(sec) {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m + ":" + (s < 10 ? "0" : "") + s;
}

/* ---------- Bush clearing ---------- */

function countBush() {
  return bushTiles.filter(Boolean).length;
}

function buildGrid() {
  gridEl.innerHTML = "";
  tileEls = [];
  for (let i = 0; i < TOTAL; i++) {
    const el = document.createElement("div");
    el.dataset.i = i;
    gridEl.appendChild(el);
    tileEls.push(el);
  }
}

function applyFromLeft(left) {
  bushTiles = [];
  for (let i = 0; i < TOTAL; i++) {
    bushTiles.push(i >= TOTAL - left);
  }
  tileEls.forEach(function (el, i) {
    el.className = "tile " + (bushTiles[i] ? "bush" : "cleared");
    el.textContent = bushTiles[i] ? "🌿" : "";
  });
  bedsVisible = null;
  updateInfo();
}

function updateInfo() {
  const left = countBush();
  const cleared = TOTAL - left;
  fillEl.style.width = Math.round((cleared / TOTAL) * 100) + "%";
  meterEl.textContent = left === 0
    ? "Plot cleared! 🎉 Time to plant."
    : "Bush left: " + left + " / " + TOTAL;
  if ((left === 0) !== bedsVisible) renderBeds();
}

function clearTile(i) {
  bushTiles[i] = false;
  const el = tileEls[i];
  el.className = "tile cleared just";
  el.textContent = "";
}

function hit(e) {
  if (!plot) return;
  const el = document.elementFromPoint(e.clientX, e.clientY);
  if (!el || !el.dataset || el.dataset.i === undefined) return;
  const i = Number(el.dataset.i);
  if (!bushTiles[i]) return;

  clearTile(i);
  let extra = power - 1;
  for (let j = 0; j < TOTAL && extra > 0; j++) {
    if (bushTiles[j]) { clearTile(j); extra--; }
  }
  pending++;
  updateInfo();

  if (pending >= 8) { flush(); } else { scheduleFlush(); }
}

function scheduleFlush() {
  clearTimeout(flushTimer);
  flushTimer = setTimeout(flush, 700);
}

function flush() {
  clearTimeout(flushTimer);
  inflight = inflight.then(sendHits);
  return inflight;
}

async function sendHits() {
  const p = plot;
  while (pending > 0 && p) {
    const hits = Math.min(pending, 10);
    pending -= hits;
    const r = await db.rpc("clear_bush", { p_plot: p.id, p_hits: hits });
    if (r.error) {
      console.log(r.error);
      messageEl.textContent = "Connection problem. Reloading your land...";
      pending = 0;
      await loadPlots();
      return;
    }
    p.bush_left = r.data;
    if (pending === 0 && p === plot && countBush() !== r.data) {
      applyFromLeft(r.data);
    }
  }
}

function setupSwipe() {
  gridEl.addEventListener("pointerdown", function (e) { down = true; hit(e); });
  gridEl.addEventListener("pointermove", function (e) { if (down) hit(e); });
  function end() { down = false; if (pending > 0) scheduleFlush(); }
  window.addEventListener("pointerup", end);
  window.addEventListener("pointercancel", end);
}

async function selectPlot(index) {
  await flush();
  plot = plots[index];
  applyFromLeft(plot.bush_left);
  renderTabs(index);
}

function renderTabs(active) {
  tabsEl.innerHTML = "";
  if (plots.length < 2) return;
  plots.forEach(function (p, i) {
    const b = document.createElement("button");
    b.textContent = "Plot " + (i + 1);
    b.className = i === active ? "active" : "inactive";
    b.addEventListener("click", function () { selectPlot(i); });
    tabsEl.appendChild(b);
  });
}

/* ---------- Seeds, planting and harvest ---------- */

async function loadSeeds() {
  const cat = await db
    .from("seed_catalog")
    .select("id, name, emoji, price, kind, grow_seconds")
    .order("price", { ascending: false });
  if (!cat.error) seeds = cat.data;
  await loadOwned();
}

async function loadOwned() {
  const o = await db.from("user_seeds").select("seed_id, qty");
  owned = {};
  if (!o.error) {
    o.data.forEach(function (r) { owned[r.seed_id] = r.qty; });
  }
}

function renderSeedShop() {
  seedShopEl.innerHTML = "";
  if (seeds.length === 0) {
    seedShopEl.textContent = "Could not load seeds.";
    return;
  }
  seeds.forEach(function (s) {
    const card = document.createElement("div");
    card.className = "card";

    const em = document.createElement("div");
    em.className = "emoji";
    em.textContent = s.emoji;

    const info = document.createElement("div");
    info.className = "info";
    const name = document.createElement("strong");
    name.textContent = s.name;
    const small = document.createElement("small");
    small.textContent =
      "Grows in " + (s.grow_seconds / 60) + " min · harvest +" + (s.price * 2) +
      " ⭐ · you own " + (owned[s.id] || 0);
    info.appendChild(name);
    info.appendChild(small);

    const btn = document.createElement("button");
    btn.textContent = "Buy ⭐" + s.price;
    btn.addEventListener("click", function () { buySeed(s, btn); });

    card.appendChild(em);
    card.appendChild(info);
    card.appendChild(btn);
    seedShopEl.appendChild(card);
  });
}

async function buySeed(seed, btn) {
  btn.disabled = true;
  seedMsgEl.textContent = "Buying...";
  const r = await db.rpc("buy_seed", { p_seed: seed.id });
  if (r.error) {
    seedMsgEl.textContent = friendly(r.error.message);
    console.log(r.error);
  } else {
    seedMsgEl.textContent = "Bought 1 " + seed.name + "! " + seed.emoji;
    await loadOwned();
    await loadPoints();
    renderSeedShop();
    renderBeds();
  }
  btn.disabled = false;
}

function growing(slot) {
  if (!plot) return null;
  if (slot === "maize") {
    if (!plot.maize_planted_at) return null;
    const m = seeds.find(function (s) { return s.kind === "maize"; });
    return m ? { seed: m, planted: new Date(plot.maize_planted_at) } : null;
  }
  if (!plot.veg_seed) return null;
  const v = seeds.find(function (s) { return s.id === plot.veg_seed; });
  return v ? { seed: v, planted: new Date(plot.veg_planted_at) } : null;
}

function makeBed(slot) {
  const kind = slot === "maize" ? "maize" : "vegetable";

  const bed = document.createElement("div");
  bed.className = "bed";
  const emojiEl = document.createElement("div");
  emojiEl.className = "bed-emoji";
  const infoEl = document.createElement("div");
  infoEl.className = "bed-info";
  const title = document.createElement("strong");
  title.textContent = slot === "maize" ? "Maize bed" : "Vegetable bed";
  const statusEl = document.createElement("small");
  infoEl.appendChild(title);
  infoEl.appendChild(statusEl);
  const actions = document.createElement("div");
  actions.className = "bed-actions";
  bed.appendChild(emojiEl);
  bed.appendChild(infoEl);
  bed.appendChild(actions);

  const g = growing(slot);

  if (!g) {
    emojiEl.textContent = "🟫";
    const options = seeds.filter(function (s) { return s.kind === kind; });
    let anyOwned = false;
    options.forEach(function (s) {
      const have = owned[s.id] || 0;
      if (have > 0) anyOwned = true;
      const b = document.createElement("button");
      b.textContent = "Plant " + s.emoji + " " + s.name.replace(" seed", "") + " (" + have + ")";
      b.disabled = have < 1;
      b.addEventListener("click", function () { plantSeed(s, b); });
      actions.appendChild(b);
    });
    statusEl.textContent = anyOwned
      ? "Empty. Pick a seed to plant."
      : "Empty. Buy a seed in the shop below.";
  } else {
    const btn = document.createElement("button");
    btn.textContent = "Harvest +" + (g.seed.price * 2) + " ⭐";
    btn.classList.add("hidden");
    btn.addEventListener("click", function () { harvest(slot, btn); });
    actions.appendChild(btn);
    bedRefs.push({
      seed: g.seed,
      ready: g.planted.getTime() + g.seed.grow_seconds * 1000,
      emojiEl: emojiEl,
      statusEl: statusEl,
      btn: btn
    });
  }
  return bed;
}

function renderBeds() {
  const cleared = !!plot && countBush() === 0;
  bedsVisible = cleared;
  bedsEl.innerHTML = "";
  bedRefs = [];
  if (!cleared) {
    cropAreaEl.classList.add("hidden");
    return;
  }
  cropAreaEl.classList.remove("hidden");
  bedsEl.appendChild(makeBed("maize"));
  bedsEl.appendChild(makeBed("veg"));
  tick();
}

/* Draw the planted crops onto the land grid */
function paintGrid() {
  if (!plot || countBush() > 0) return;
  const now = Date.now();
  const slots = [
    { tiles: MAIZE_TILES, g: growing("maize"), cls: "maize" },
    { tiles: VEG_TILES, g: growing("veg"), cls: "veg" }
  ];
  slots.forEach(function (s) {
    s.tiles.forEach(function (i) {
      const el = tileEls[i];
      if (!s.g) {
        el.className = "tile cleared";
        el.textContent = "";
        return;
      }
      const secs = s.g.seed.grow_seconds;
      const left = Math.ceil((s.g.planted.getTime() + secs * 1000 - now) / 1000);
      let icon = s.g.seed.emoji;
      let extra = " ready";
      if (left > secs / 2) { icon = "🌱"; extra = ""; }
      else if (left > 0) { icon = "🌿"; extra = ""; }
      el.className = "tile crop " + s.cls + extra;
      el.textContent = icon;
    });
  });
}

function tick() {
  const now = Date.now();
  paintGrid();
  bedRefs.forEach(function (r) {
    const left = Math.ceil((r.ready - now) / 1000);
    if (left > 0) {
      r.emojiEl.textContent = left > r.seed.grow_seconds / 2 ? "🌱" : "🌿";
      r.statusEl.textContent = "Growing... " + fmt(left) + " left";
    } else {
      r.emojiEl.textContent = r.seed.emoji;
      r.statusEl.textContent = "Ready to harvest!";
      r.btn.classList.remove("hidden");
    }
  });
}
setInterval(tick, 1000);

async function plantSeed(seed, btn) {
  btn.disabled = true;
  messageEl.textContent = "Planting...";
  await flush();
  const r = await db.rpc("plant_seed", { p_plot: plot.id, p_seed: seed.id });
  if (r.error) {
    messageEl.textContent = friendly(r.error.message);
    console.log(r.error);
    btn.disabled = false;
    return;
  }
  messageEl.textContent = "Planted " + seed.emoji + "! Come back when it's ready.";
  await refreshAfterAction();
}

async function harvest(slot, btn) {
  btn.disabled = true;
  const r = await db.rpc("harvest_plot", { p_plot: plot.id, p_slot: slot });
  if (r.error) {
    messageEl.textContent = friendly(r.error.message);
    console.log(r.error);
    btn.disabled = false;
    return;
  }
  messageEl.textContent = "Harvested! +" + r.data + " points 🎉";
  await refreshAfterAction();
}

async function refreshAfterAction() {
  await loadOwned();
  await loadPlots();
  await loadPoints();
  renderSeedShop();
}

/* ---------- Loading ---------- */

async function loadTools() {
  const ownedTools = await db.from("user_tools").select("tool_id");
  const catalog = await db.from("tool_catalog").select("id, name, emoji, swipe_power");
  power = 1;
  toolName = "Bare hands";
  if (ownedTools.error || catalog.error) return;

  const ids = ownedTools.data.map(function (t) { return t.tool_id; });
  catalog.data.forEach(function (t) {
    if (ids.indexOf(t.id) !== -1 && t.swipe_power > power) {
      power = t.swipe_power;
      toolName = t.emoji + " " + t.name;
    }
  });
  toolLineEl.textContent = "Using: " + toolName + " (clears " + power + (power === 1 ? " tile" : " tiles") + " per touch)";
}

async function loadPlots() {
  const result = await db
    .from("plots")
    .select("id, bush_left, created_at, maize_planted_at, veg_seed, veg_planted_at")
    .order("created_at");
  if (result.error) {
    meterEl.textContent = "Could not load your land.";
    return;
  }
  plots = result.data;

  if (plots.length === 0) {
    document.getElementById("gameArea").classList.add("hidden");
    tabsEl.innerHTML = "";
    messageEl.innerHTML = "";
    const p = document.createElement("p");
    p.textContent = "You don't own any land yet. ";
    const a = document.createElement("a");
    a.href = "dashboard.html";
    a.textContent = "Buy a plot on the dashboard.";
    p.appendChild(a);
    messageEl.appendChild(p);
    return;
  }

  document.getElementById("gameArea").classList.remove("hidden");
  const keep = plot ? plots.findIndex(function (p) { return p.id === plot.id; }) : 0;
  plot = plots[keep < 0 ? 0 : keep];
  applyFromLeft(plot.bush_left);
  renderTabs(keep < 0 ? 0 : keep);
}

async function loadPoints() {
  const r = await db.from("profiles").select("points").eq("user_id", userId).maybeSingle();
  document.getElementById("pointsBadge").textContent = "⭐ " + (r.data ? r.data.points : "--");
}

async function start() {
  const s = await db.auth.getSession();
  if (!s.data.session) {
    window.location.href = "login.html";
    return;
  }
  userId = s.data.session.user.id;
  buildGrid();
  setupSwipe();
  await loadTools();
  await loadSeeds();
  renderSeedShop();
  await loadPlots();
  loadPoints();
}

window.addEventListener("pagehide", flush);
start();
