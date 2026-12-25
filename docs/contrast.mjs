// Contrast check of ZDUNO tokens (WCAG 2.x). Text >= 4.5 (light), ink >= 7 on the dark sheet, UI lines >= 3.
const L = (h) => {
  const c = [1, 3, 5]
    .map((i) => parseInt(h.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const cr = (a, b) => {
  const x = L(a),
    y = L(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};
const hue = (h) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  const mx = Math.max(r, g, b),
    mn = Math.min(r, g, b),
    d = mx - mn;
  if (!d) return 0;
  let H = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (H * 60 + 360) % 360;
};
const light = {
  sheet: '#fbfcf9',
  desk: '#e9ece6',
  g: '#2b2e33',
  gs: '#5b616a',
  pen: '#d3201b',
  pent: '#fbe6e4',
};
const dark = {
  sheet: '#22211c',
  desk: '#151410',
  g: '#dcd8cc',
  gs: '#aaa596',
  pen: '#ff5a4a',
  pent: '#3d201b',
};
// [form, strong, tint, line, desk?]
const T = {
  form: [
    ['#2a7350', '#22603f', '#e2f0e6', '#9ccbaa', '#e9ece6'],
    ['#74c79c', '#99dab6', '#243128', '#4a6b55'],
  ],
  ink: [
    ['#2b5d9e', '#1f477a', '#e3ebf6', '#a6bfe2', '#e6e9ef'],
    ['#8fb3ea', '#b0caf2', '#222a36', '#4a6189'],
  ],
  plum: [
    ['#5f4290', '#4a3273', '#ebe6f4', '#bcaedb', '#e8e6ee'],
    ['#b7a4ea', '#d0c4f3', '#2a2636', '#5d5487'],
  ],
  slate: [
    ['#4a5a6e', '#364352', '#e5e9ee', '#b1bccb', '#e8eaec'],
    ['#b0bccb', '#cad3de', '#2a2c2e', '#5d6670'],
  ],
  teal: [
    ['#1d6f7a', '#15555e', '#dceff1', '#9ccbd1', '#e5ecec'],
    ['#74c9d1', '#9adbe0', '#1f3133', '#456f73'],
  ],
};
const f = (n) => n.toFixed(2);
let bad = 0;
const chk = (name, v, min) => {
  const ok = v >= min;
  if (!ok) bad++;
  return `${name}=${f(v)}${ok ? '' : '!<' + min}`;
};
for (const [t, [l, d]] of Object.entries(T)) {
  for (const [mode, m, v] of [
    ['light', light, l],
    ['dark', dark, d],
  ]) {
    const desk = v[4] || m.desk;
    const ink = mode === 'dark' ? 7 : 4.5;
    console.log(
      t.padEnd(5),
      mode.padEnd(5),
      [
        chk('form/sheet', cr(v[0], m.sheet), ink),
        chk('form/tint', cr(v[0], v[2]), 4.5),
        chk('form/desk', cr(v[0], desk), 4.5),
        chk('strong/tint', cr(v[1], v[2]), 4.5),
        chk('input-border(form)/sheet', cr(v[0], m.sheet), 3),
        chk('gs/tint', cr(m.gs, v[2]), 4.5),
      ].join(' '),
    );
  }
  console.log(
    '      hue',
    t,
    Math.round(hue(l[0])),
    '/',
    Math.round(hue(d[0])),
    'pen dist',
    Math.round(Math.min(Math.abs(hue(l[0]) - hue(light.pen)), 360 - Math.abs(hue(l[0]) - hue(light.pen)))),
  );
}
for (const [mode, m] of [
  ['light', light],
  ['dark', dark],
])
  console.log(
    mode,
    [
      chk('g/sheet', cr(m.g, m.sheet), mode === 'dark' ? 7 : 4.5),
      chk('g/desk', cr(m.g, m.desk), 4.5),
      chk('gs/sheet', cr(m.gs, m.sheet), 4.5),
      chk('gs/desk', cr(m.gs, m.desk), 4.5),
      chk('pen/sheet', cr(m.pen, m.sheet), 4.5),
      chk('g/pentint', cr(m.g, m.pent), 4.5),
      chk('sheet/g(btn)', cr(m.sheet, m.g), 4.5),
      chk('sheet/desk(edge)', cr(m.sheet, m.desk), 1),
    ].join(' '),
    'pen hue',
    Math.round(hue(m.pen)),
  );
console.log(bad ? `${bad} FAIL` : 'all pass');
process.exitCode = bad ? 1 : 0;
