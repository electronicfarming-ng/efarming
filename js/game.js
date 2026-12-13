const TOTAL = 30;

const gridEl = document.getElementById("plotGrid");
const meterEl = document.getElementById("meter");
const fillEl = document.getElementById("clearFill");
const toolLineEl = document.getElementById("toolLine");
const messageEl = document.getElementById("message");
const tabsEl = document.getElementById("plotTabs");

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
  updateInfo();
}

function updateInfo() {
  const left = countBush();
  const cleared = TOTAL - left;
  fillEl.style.width = Math.round((cleared / TOTAL) * 100) + "%";
  if (left === 0) {
    meterEl.textContent = "Plot cleared! 🎉";
    messageEl.textContent = "The soil is ready. Seeds and planting come in the next step.";
  } else {
    meterEl.textContent = "Bush left: " + left + " / " + TOTAL;
    messageEl.textContent = "";
  }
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

async function loadTools() {
  const owned = await db.from("user_tools").select("tool_id");
  const catalog = await db.from("tool_catalog").select("id, name, emoji, swipe_power");
  power = 1;
  toolName = "Bare hands";
  if (owned.error || catalog.error) return;

  const ids = owned.data.map(function (t) { return t.tool_id; });
  catalog.data.forEach(function (t) {
    if (ids.indexOf(t.id) !== -1 && t.swipe_power > power) {
      power = t.swipe_power;
      toolName = t.emoji + " " + t.name;
    }
  });
  toolLineEl.textContent = "Using: " + toolName + " (clears " + power + (power === 1 ? " tile" : " tiles") + " per touch)";
}

async function loadPlots() {
  const result = await db.from("plots").select("id, bush_left, created_at").order("created_at");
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

async function loadPoints(userId) {
  const r = await db.from("profiles").select("points").eq("user_id", userId).maybeSingle();
  document.getElementById("pointsBadge").textContent = "⭐ " + (r.data ? r.data.points : "--");
}

async function start() {
  const s = await db.auth.getSession();
  if (!s.data.session) {
    window.location.href = "login.html";
    return;
  }
  buildGrid();
  setupSwipe();
  await loadTools();
  await loadPlots();
  loadPoints(s.data.session.user.id);
}

window.addEventListener("pagehide", flush);
start();
