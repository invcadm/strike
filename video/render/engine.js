/* Deterministic frame renderer: every pixel is a pure function of t (seconds). */

const clamp = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const easeOutExpo = (x) => (x >= 1 ? 1 : 1 - Math.pow(2, -10 * x));
const easeOutCubic = (x) => 1 - Math.pow(1 - x, 3);
const easeInCubic = (x) => x * x * x;
const easeInOutCubic = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);

const items = [];
let duration = 0;

function init() {
  document.querySelectorAll(".scene").forEach((scene) => {
    duration = Math.max(duration, +(scene.dataset.out || 0));
    items.push({ el: scene, kind: "scene" });
  });
  document.querySelectorAll("[data-in]").forEach((el) => {
    if (el.classList.contains("scene")) return;
    duration = Math.max(duration, +(el.dataset.out || 0), +el.dataset.in + 1);
    items.push({ el, kind: el.dataset.countTo ? "count" : el.dataset.cell ? "cell" : "anim" });
  });
  document.querySelectorAll("[data-grow-to]").forEach((el) => items.push({ el, kind: "grow" }));
  window.__duration = duration;
  window.__ready = true;
}

function animState(el, t) {
  const inT = +el.dataset.in;
  const dur = +(el.dataset.dur || 0.55);
  const delay = +(el.dataset.delay || 0);
  const outT = el.dataset.out ? +el.dataset.out : null;
  const kind = el.dataset.anim || "rise";
  const p = clamp((t - inT - delay) / dur);
  const e = easeOutExpo(p);
  let opacity = e;
  let transform = "";
  let clip = "";
  let filter = "";

  if (kind === "rise") transform = `translateY(${((1 - e) * 28).toFixed(2)}px)`;
  if (kind === "rise-sm") transform = `translateY(${((1 - e) * 14).toFixed(2)}px)`;
  if (kind === "blur") filter = `blur(${((1 - e) * 16).toFixed(2)}px)`;
  if (kind === "wipe") clip = `inset(0 ${((1 - e) * 100).toFixed(2)}% 0 0)`;
  if (kind === "draw") {
    transform = `scaleX(${e.toFixed(4)})`;
    el.style.transformOrigin = "left center";
  }
  if (kind === "scale") transform = `scale(${(0.965 + e * 0.035).toFixed(4)})`;

  // Opening element: fully settled at t=0 so frame 0 is a usable poster.
  if (inT <= 0) {
    el.style.opacity = "1";
    el.style.transform = "";
    el.style.clipPath = "";
    el.style.filter = "";
    return;
  }

  if (outT !== null && t > outT) {
    const q = clamp((t - outT) / 0.4);
    const o = 1 - easeInCubic(q);
    opacity = Math.min(opacity, o);
    transform += ` translateY(${(-q * 12).toFixed(2)}px)`;
  }

  el.style.opacity = opacity.toFixed(4);
  el.style.transform = transform;
  el.style.clipPath = clip;
  el.style.filter = filter;
}

function countState(el, t) {
  const inT = +el.dataset.in;
  const dur = +(el.dataset.dur || 1.2);
  const from = parseFloat(el.dataset.countFrom || "0");
  const to = parseFloat(el.dataset.countTo);
  const dec = parseInt(el.dataset.decimals || "0", 10);
  const p = easeOutExpo(clamp((t - inT) / dur));
  const v = from + (to - from) * p;
  el.textContent = v.toLocaleString("en-US", { minimumFractionDigits: dec, maximumFractionDigits: dec });
  el.style.opacity = clamp((t - inT) / 0.25).toFixed(3);
}

function cellState(el, t) {
  const at = +el.dataset.cell;
  const p = clamp((t - at) / 0.42);
  const e = easeOutCubic(p);
  const bar = el.querySelector("i");
  if (bar) bar.style.transform = `scaleY(${e.toFixed(4)})`;
  else el.style.transform = `scaleY(${e.toFixed(4)})`;
  el.style.opacity = p > 0 ? "1" : "0.55";
}

function growState(el, t) {
  const at = +el.dataset.growAt || +el.dataset.in || 0;
  const to = parseFloat(el.dataset.growTo);
  const p = easeOutExpo(clamp((t - at) / 0.9));
  el.style.width = `${(to * p * 100).toFixed(2)}%`;
}

function sceneState(el, t) {
  const inT = +el.dataset.in;
  const outT = el.dataset.out ? +el.dataset.out : null;
  // The opening scene is on screen at t=0: a white first frame is a dead
  // poster image on YouTube and a wasted first beat.
  let o = inT <= 0 ? 1 : clamp((t - inT) / 0.45);
  if (outT !== null) o = Math.min(o, 1 - clamp((t - outT) / 0.45));
  el.style.opacity = o.toFixed(4);
  el.style.visibility = o <= 0.001 ? "hidden" : "visible";
}

/* Persistent chrome: scene index + progress, recoloured over dark scenes. */
const sceneEls = [...document.querySelectorAll(".scene")];
let chromeEl = null;
let chromeIdx = null;
let chromeBar = null;
let brandEl = null;

function chromeState(t) {
  if (!chromeEl) return;
  let active = sceneEls[0];
  for (const s of sceneEls) if (t >= +s.dataset.in) active = s;
  const n = sceneEls.indexOf(active) + 1;
  const total = sceneEls.length;
  const label = `${String(n).padStart(2, "0")} / ${String(total).padStart(2, "0")}`;
  if (chromeIdx.textContent !== label) chromeIdx.textContent = label;
  const onDark = active.classList.contains("dark");
  const ink = onDark ? "#f5f5f6" : "#0a0a0b";
  const dim = onDark ? "#82828c" : "#96969f";
  chromeEl.style.color = dim;
  chromeIdx.style.color = ink;
  brandEl.style.color = ink;
  const p = clamp(t / window.__duration);
  chromeBar.style.transform = `scaleX(${p.toFixed(4)})`;
}

window.renderAt = function renderAt(t) {
  for (const item of items) {
    if (item.kind === "scene") sceneState(item.el, t);
    else if (item.kind === "count") countState(item.el, t);
    else if (item.kind === "cell") cellState(item.el, t);
    else if (item.kind === "grow") growState(item.el, t);
    else animState(item.el, t);
  }
  chromeState(t);
};

document.fonts.ready.then(() => {
  init();
  chromeEl = document.querySelector(".chrome");
  chromeIdx = document.querySelector(".chrome .idx");
  chromeBar = document.querySelector(".chrome .bar > i");
  brandEl = document.querySelector(".brand");
  const params = new URLSearchParams(location.search);
  window.renderAt(params.has("t") ? parseFloat(params.get("t")) : 0);
});
