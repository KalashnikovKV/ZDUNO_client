// Contrast check of the ZDUNO tokens (WCAG 2.x), read from src/styles/zduno.css itself.
// Text >= 4.5, ink on the company colour >= 7, edges of fields and bubbles >= 3.
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../src/styles/zduno.css', import.meta.url), 'utf8').replace(
  /\/\*[\s\S]*?\*\//g,
  '',
);

/** The --color-* declarations of the first block opened by `selector` at or after `from`. */
function block(selector, from = 0) {
  const start = css.indexOf(selector, from);
  if (start < 0) throw new Error(`No block for ${selector}`);
  const open = css.indexOf('{', start + selector.length - 1);
  const body = css.slice(open + 1, css.indexOf('}', open));
  const tokens = Object.fromEntries(
    [...body.matchAll(/--color-([\w-]+):\s*([^;]+);/g)].map((match) => [match[1], match[2].trim()]),
  );
  return { tokens, end: open };
}

const base = block('@theme static {').tokens;
const rootDark = block('@variant dark {', css.indexOf('\n:root {')).tokens;
const groundAt = css.indexOf('.ground,\n  .stage {');
const ground = block('.stage {', groundAt).tokens;
const stageDark = block('@variant dark {', groundAt).tokens;

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
const toLinear = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const toGamma = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);

function oklab(hex) {
  const [r, g, b] = rgb(hex).map(toLinear);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7825017662 * m - 0.808675766 * s,
  ];
}
function fromOklab([L, a, b]) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const channels = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
  return `#${channels
    .map((v) => Math.round(Math.min(1, Math.max(0, toGamma(v))) * 255))
    .map((v) => v.toString(16).padStart(2, '0'))
    .join('')}`;
}

/** Follows var() and color-mix(in oklab, …) down to a hex colour. */
function resolve(value, tokens) {
  if (/^#[\da-f]{6}$/i.test(value)) return value;
  const variable = /^var\(--color-([\w-]+)\)$/.exec(value);
  if (variable) return resolve(tokens[variable[1]], tokens);
  const mix = /^color-mix\(in oklab, (.+?) (\d+)%, (.+)\)$/.exec(value);
  if (!mix) throw new Error(`Cannot read the colour ${value}`);
  const share = Number(mix[2]) / 100;
  const [first, second] = [mix[1], mix[3]].map((part) => oklab(resolve(part, tokens)));
  return fromOklab(first.map((v, i) => v * share + second[i] * (1 - share)));
}

const luminance = (hex) => {
  const [r, g, b] = rgb(hex).map(toLinear);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a, b) => {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};

/** [text or line, what it stands on, the least ratio] */
const PAIRS = [
  ['ink', 'page', 7],
  ['ink', 'surface', 7],
  ['ink', 'tint', 4.5],
  ['ink-soft', 'page', 4.5],
  ['ink-soft', 'surface', 4.5],
  ['ink-soft', 'tint', 4.5],
  ['correct', 'page', 4.5],
  ['correct', 'surface', 4.5],
  ['wrong', 'page', 4.5],
  ['wrong', 'surface', 4.5],
  ['ink', 'wrong-tint', 4.5],
  ['wrong', 'wrong-tint', 4.5],
  ['edge', 'page', 3],
  ['edge', 'surface', 3],
  ['on-mark', 'mark', 4.5],
  ['mark', 'page', 3],
  ['on-ground', 'ground', 7],
];
/** Only the plain page has rows and columns to look at first. */
const HIGHLIGHT = [
  ['ink', 'highlight', 4.5],
  ['ink-soft', 'highlight', 4.5],
  ['wrong', 'highlight', 3],
];

let failed = 0;
for (const theme of ['form', 'ink', 'plum', 'slate', 'teal']) {
  const light = { ...base, ...block(`[data-theme='${theme}'] {`).tokens };
  const dark = { ...light, ...rootDark };
  const places = [
    ['page, light', light, [...PAIRS, ...HIGHLIGHT]],
    ['page, dark', dark, [...PAIRS, ...HIGHLIGHT]],
    ['ground', { ...light, ...ground }, PAIRS],
    ['ground, dark', { ...dark, ...ground }, PAIRS],
    ['stage, dark', { ...dark, ...ground, ...stageDark }, PAIRS],
  ];
  for (const [place, tokens, pairs] of places) {
    const results = pairs.map(([front, back, least]) => {
      const value = ratio(resolve(tokens[front], tokens), resolve(tokens[back], tokens));
      if (value < least) failed += 1;
      return { name: `${front}/${back}`, value, least };
    });
    const worst = results.reduce((a, b) => (a.value / a.least < b.value / b.least ? a : b));
    console.log(
      `${theme.padEnd(5)} ${place.padEnd(12)} closest: ${worst.name} ${worst.value.toFixed(2)} (at least ${worst.least})`,
    );
    for (const bad of results.filter((r) => r.value < r.least))
      console.log(`      FAIL ${bad.name} ${bad.value.toFixed(2)} < ${bad.least}`);
  }
}
const white = [base['correct-fill'], base['wrong-fill']].map((fill) => ratio('#ffffff', fill));
if (white.some((value) => value < 4.5)) failed += 1;
console.log(`white on the correct and wrong fills: ${white.map((v) => v.toFixed(2)).join(', ')}`);
console.log(failed ? `${failed} FAIL` : 'all pass');
process.exitCode = failed ? 1 : 0;
