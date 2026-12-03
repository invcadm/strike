// Generates the README hero as a self-contained isometric SVG (GitHub strips CSS,
// so the 3D is baked into vector faces + gradients + shadows).
import fs from "node:fs";
import path from "node:path";

const outDir = path.join("docs", "assets");
fs.mkdirSync(outDir, { recursive: true });

const CUBES = [
  { cx: 210, n: "01", title: "Trade", cap: "pm-AMM market opens" },
  { cx: 470, n: "02", title: "Observe", cap: "15 buckets · 120s each" },
  { cx: 730, n: "03", title: "Median", cap: "lower median decides" },
  { cx: 990, n: "04", title: "Settle", cap: "CPI resolve, on-chain" },
];

const THEMES = {
  dark: {
    bg: "#0e0e0f", line: "#242428", stroke: "#3a3a3d",
    top: "#2c2c30", left: "#1b1b1d", right: "#101012",
    text: "#f5f5f7", muted: "#8b8b91", dim: "#5c5c62",
    accent: "#ffffff", glow: "#ffffff", glowOpacity: 0.1,
    shadow: "#000000", shadowOpacity: 0.6,
  },
  light: {
    bg: "#fcfcfc", line: "#ececee", stroke: "#c9c9cd",
    top: "#ffffff", left: "#ededf0", right: "#d8d8dc",
    text: "#1c1c1e", muted: "#6b6b70", dim: "#9a9a9e",
    accent: "#000000", glow: "#000000", glowOpacity: 0.05,
    shadow: "#000000", shadowOpacity: 0.16,
  },
};

const CUBE = { w: 62, h: 31, d: 64 };
const CY = 250;

function faces(cx) {
  const { w, h, d } = CUBE;
  const T = [cx, CY - d];
  const R = [cx + w, CY - d + h];
  const B = [cx, CY - d + 2 * h];
  const L = [cx - w, CY - d + h];
  const pt = (p) => `${p[0]} ${p[1]}`;
  return {
    top: `M ${pt(T)} L ${pt(R)} L ${pt(B)} L ${pt(L)} Z`,
    left: `M ${pt(L)} L ${pt(B)} L ${B[0]} ${B[1] + d} L ${L[0]} ${L[1] + d} Z`,
    right: `M ${pt(R)} L ${pt(B)} L ${B[0]} ${B[1] + d} L ${R[0]} ${R[1] + d} Z`,
  };
}

function icon(i, cx) {
  const y = CY - 33;
  if (i === 0) {
    return `<g stroke="__ACCENT__" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" fill="none" opacity="0.92">
      <path d="M ${cx - 14} ${y - 4} h 28 m -6 -5 l 6 5 l -6 5"/>
      <path d="M ${cx + 14} ${y + 6} h -28 m 6 -5 l -6 5 l 6 5"/>
    </g>`;
  }
  if (i === 1) {
    return `<g stroke="__ACCENT__" stroke-width="1.7" stroke-linecap="round" opacity="0.92">
      <path d="M ${cx - 12} ${y + 8} v -6 M ${cx - 6} ${y + 8} v -13 M ${cx} ${y + 8} v -18 M ${cx + 6} ${y + 8} v -10 M ${cx + 12} ${y + 8} v -15"/>
    </g>`;
  }
  if (i === 2) {
    return `<g opacity="0.92">
      <path d="M ${cx - 16} ${y} h 32" stroke="__ACCENT__" stroke-width="1.5"/>
      <circle cx="${cx}" cy="${y}" r="3.2" fill="__ACCENT__"/>
      <path d="M ${cx - 12} ${y + 5} v 3 M ${cx} ${y + 5} v 3 M ${cx + 12} ${y + 5} v 3" stroke="__ACCENT__" stroke-width="1" opacity="0.45"/>
    </g>`;
  }
  return `<path d="M ${cx - 12} ${y} l 8 9 l 17 -19" fill="none" stroke="__ACCENT__" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" opacity="0.92"/>`;
}

function cube(i, p) {
  const cx = CUBES[i].cx;
  const f = faces(cx);
  return `<g>
    <ellipse cx="${cx}" cy="${CY + 68}" rx="82" ry="15" fill="__SHADOW__" opacity="__SHADOW_OPACITY__" filter="url(#soft)"/>
    <path d="${f.left}" fill="__LEFT__" stroke="__STROKE__" stroke-width="1"/>
    <path d="${f.right}" fill="__RIGHT__" stroke="__STROKE__" stroke-width="1"/>
    <path d="${f.top}" fill="__TOP__" stroke="__STROKE__" stroke-width="1"/>
    ${icon(i, cx)}
    <path d="M ${cx} ${CY + 64} v 14" stroke="__STROKE__" stroke-width="1" opacity="0.5"/>
  </g>`;
}

function arrow(i) {
  const from = CUBES[i].cx + 82;
  const to = CUBES[i + 1].cx - 82;
  const y = CY - 34;
  const mid = (from + to) / 2;
  return `<path d="M ${from} ${y} C ${mid - 24} ${y - 18}, ${mid + 24} ${y - 18}, ${to} ${y}" fill="none" stroke="__MUTED__" stroke-width="1.2" stroke-dasharray="4 5" marker-end="url(#arrow)" opacity="0.8"/>`;
}

function label(i) {
  const { cx, n, title, cap } = CUBES[i];
  return `<g text-anchor="middle" font-family="Inter, system-ui, sans-serif">
    <text x="${cx}" y="356" font-family="IBM Plex Mono, ui-monospace, monospace" font-size="10" letter-spacing="2.4" fill="__MUTED__">${n}</text>
    <text x="${cx}" y="382" font-size="19" font-weight="600" fill="__TEXT__">${title}</text>
    <text x="${cx}" y="402" font-size="12" fill="__MUTED__">${cap}</text>
  </g>`;
}

const template = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="440" viewBox="0 0 1200 440" role="img" aria-label="Strike settlement flow: trade, observe, median, settle">
  <defs>
    <filter id="soft" x="-60%" y="-60%" width="220%" height="220%">
      <feGaussianBlur stdDeviation="10"/>
    </filter>
    <radialGradient id="glow" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="__GLOW__" stop-opacity="__GLOW_OPACITY__"/>
      <stop offset="100%" stop-color="__GLOW__" stop-opacity="0"/>
    </radialGradient>
    <marker id="arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
      <path d="M 0 0 L 10 5 L 0 10 z" fill="__MUTED__"/>
    </marker>
    <pattern id="grid" width="40" height="40" patternUnits="userSpaceOnUse">
      <path d="M 40 0 L 0 0 0 40" fill="none" stroke="__LINE__" stroke-width="1"/>
    </pattern>
  </defs>

  <rect width="1200" height="440" rx="18" fill="__BG__"/>
  <rect width="1200" height="440" rx="18" fill="url(#grid)" opacity="0.4"/>
  <rect x="0.5" y="0.5" width="1199" height="439" rx="18" fill="none" stroke="__LINE__"/>

  <text x="48" y="58" font-family="Inter, system-ui, sans-serif" font-size="28" font-weight="700" letter-spacing="7" fill="__TEXT__">STRIKE</text>
  <text x="49" y="82" font-family="IBM Plex Mono, ui-monospace, monospace" font-size="10.5" letter-spacing="2.2" fill="__MUTED__">PYTH SETTLEMENT ENGINE FOR PM-AMM</text>
  <text x="1152" y="58" text-anchor="end" font-family="IBM Plex Mono, ui-monospace, monospace" font-size="10.5" letter-spacing="2" fill="__MUTED__">SOL · ETH · BTC</text>
  <text x="1152" y="80" text-anchor="end" font-family="IBM Plex Mono, ui-monospace, monospace" font-size="10.5" letter-spacing="2" fill="__DIM__">ON-CHAIN · 30 MIN</text>

  <ellipse cx="730" cy="250" rx="200" ry="130" fill="url(#glow)"/>
  ${[0, 1, 2, 3].map((i) => cube(i)).join("\n  ")}
  ${[0, 1, 2].map((i) => arrow(i)).join("\n  ")}
  ${[0, 1, 2, 3].map((i) => label(i)).join("\n  ")}

  <path d="M 48 414 H 1152" stroke="__LINE__" opacity="0.7"/>
  <text x="48" y="432" font-family="IBM Plex Mono, ui-monospace, monospace" font-size="10" letter-spacing="2" fill="__DIM__">NO HUMAN PICKS THE WINNER</text>
  <text x="1152" y="432" text-anchor="end" font-family="IBM Plex Mono, ui-monospace, monospace" font-size="10" letter-spacing="2" fill="__DIM__">PROOF ON EVERY MARKET</text>
</svg>
`;

for (const [name, p] of Object.entries(THEMES)) {
  const svg = template
    .replaceAll("__BG__", p.bg)
    .replaceAll("__LINE__", p.line)
    .replaceAll("__STROKE__", p.stroke)
    .replaceAll("__TOP__", p.top)
    .replaceAll("__LEFT__", p.left)
    .replaceAll("__RIGHT__", p.right)
    .replaceAll("__TEXT__", p.text)
    .replaceAll("__MUTED__", p.muted)
    .replaceAll("__DIM__", p.dim)
    .replaceAll("__ACCENT__", p.accent)
    .replaceAll("__GLOW__", p.glow)
    .replaceAll("__GLOW_OPACITY__", String(p.glowOpacity))
    .replaceAll("__SHADOW__", p.shadow)
    .replaceAll("__SHADOW_OPACITY__", String(p.shadowOpacity));
  const file = path.join(outDir, `hero-${name}.svg`);
  fs.writeFileSync(file, svg);
  console.log("wrote", file);
}
