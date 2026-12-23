// Renders a 1200x630 PNG comparing two chips, used as og:image for compare links
// (see netlify/edge-functions/compare-og.js).
//
// The chip data, fonts and resvg wasm ship with the function (included_files in netlify.toml)
// and are read from disk. Fetching them from the site's own address added a second to a cold
// start and made the card depend on 43 requests to whichever domain the link was on.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import satori from 'satori';
import { initWasm, Resvg } from '@resvg/resvg-wasm';

const ROOT = [process.env.LAMBDA_TASK_ROOT, process.cwd()]
  .find((dir) => dir && existsSync(join(dir, 'assets/og/resvg.wasm')));
const read = (path) => readFileSync(join(ROOT, path));

// Loaded once per instance, while it starts up
const wasmReady = initWasm(read('assets/og/resvg.wasm'));
const fonts = [
  { name: 'Google Sans', data: read('assets/og/google-sans-400.woff'), weight: 400, style: 'normal' },
  { name: 'Google Sans', data: read('assets/og/google-sans-700.woff'), weight: 700, style: 'normal' },
];
const chips = new Map(
  readdirSync(join(ROOT, 'data'))
    .filter((file) => file.endsWith('.json') && file !== 'dieshots.json')
    .flatMap((file) => JSON.parse(read(`data/${file}`)))
    .map((chip) => [chip.name.toLowerCase(), chip]),
);

const DEFAULT_COLORS = { bg: '#12100E', text: '#EDE0D4', muted: '#9C9387', accent: '#E6C275', bar: '#3A342C', pride: null };
// Flag stripes [color, weight] and bar gradient per pride theme. `badge` and `badgeText` are only
// needed where the usual dark text can't be read on the bar gradient.
// Keep in sync with PRIDE_THEMES in theme.js.
const PRIDE = {
  trans: { stripes: [['#55CDFC', 1], ['#F7A8B8', 1], ['#FFFFFF', 1], ['#F7A8B8', 1], ['#55CDFC', 1]], bar: ['#55CDFC', '#F7A8B8'] },
  nonbinary: { stripes: [['#FCF434', 1], ['#FFFFFF', 1], ['#9C59D1', 1], ['#2C2C2C', 1]], bar: ['#FCF434', '#9C59D1'] },
  gay: { stripes: [['#078D70', 1], ['#26CEAA', 1], ['#98E8C1', 1], ['#FFFFFF', 1], ['#7BADE2', 1], ['#5049CC', 1], ['#3D1A78', 1]], bar: ['#26CEAA', '#5049CC'], badge: ['#26CEAA', '#7BADE2'] },
  lesbian: { stripes: [['#D52D00', 1], ['#EF7627', 1], ['#FF9A56', 1], ['#FFFFFF', 1], ['#D162A4', 1], ['#B55690', 1], ['#A30262', 1]], bar: ['#FF9A56', '#D162A4'] },
  bisexual: { stripes: [['#D60270', 2], ['#9B4F96', 1], ['#0038A8', 2]], bar: ['#D60270', '#0038A8'], badgeText: '#FFFFFF' },
  pansexual: { stripes: [['#FF218C', 1], ['#FFD800', 1], ['#21B1FF', 1]], bar: ['#FF218C', '#FFD800', '#21B1FF'] },
};
const PRIDE_ALIASES = { nb: 'nonbinary' }; // short code used by links copied before the other themes existed

const flagGradient = (stripes) => {
  const total = stripes.reduce((sum, s) => sum + s[1], 0);
  let at = 0;
  const stops = stripes.map(([color, weight]) => {
    const from = (at / total) * 100;
    at += weight;
    return `${color} ${from}%, ${color} ${(at / total) * 100}%`;
  });
  return `linear-gradient(90deg, ${stops.join(', ')})`;
};
let COLORS = DEFAULT_COLORS;

// "bg.text.muted.accent.bar[.trans|.nonbinary|.gay|.lesbian|.bisexual|.pansexual]" as 6-digit hex; anything malformed falls back to the default look
function parseTheme(param) {
  if (!/^([0-9a-f]{6}\.){4}[0-9a-f]{6}(\.(trans|nb|nonbinary|gay|lesbian|bisexual|pansexual))?$/i.test(param || '')) return DEFAULT_COLORS;
  const parts = param.split('.');
  const [bg, text, muted, accent, bar] = parts.slice(0, 5).map((c) => `#${c}`);
  return { bg, text, muted, accent, bar, pride: PRIDE[PRIDE_ALIASES[parts[5]] || parts[5]] || null };
}

const toNum = (v) => {
  const n = parseInt(String(v ?? '').replace(/[^0-9]/g, ''), 10);
  return Number.isFinite(n) ? n : null;
};

function buildRows(a, b) {
  const bothHave = (get) => get(a) !== null && get(b) !== null;
  const gb7 = (k) => (c) => toNum(c.geekbench7?.[k]);
  const gb6 = (k) => (c) => toNum(c.geekbench6?.[k]);
  const useGb7 = bothHave(gb7('single')) || bothHave(gb7('multi'));
  const gb = useGb7 ? ['Geekbench 7', gb7] : ['Geekbench 6', gb6];
  const defs = [
    [`${gb[0]} single-core`, gb[1]('single')],
    [`${gb[0]} multi-core`, gb[1]('multi')],
    ['3DMark Wild Life Extreme', (c) => toNum(c.wildlifeExtreme)],
    ['Steel Nomad Lite', (c) => toNum(c.steelNomadLite)],
  ];
  return defs
    .map(([label, get]) => ({ label, a: get(a), b: get(b) }))
    .filter((r) => r.a !== null || r.b !== null);
}

// Solid accent, or the flag gradient for a pride theme
const fill = (color, stops = COLORS.pride?.bar) => (stops
  ? { backgroundImage: `linear-gradient(90deg, ${stops.join(', ')})` } : { backgroundColor: color });

const h = (type, style, children) => ({ type, props: { style, children } });

// Signed % difference of `value` relative to `other`, e.g. "+24%"; null if not comparable
function pctDiff(value, other) {
  if (value === null || other === null || other === 0) return null;
  const pct = Math.round(((value - other) / other) * 100);
  return pct === 0 ? null : `${pct > 0 ? '+' : ''}${pct}%`;
}

function valueCell(value, other, align) {
  const win = value !== null && (other === null || value > other);
  const pct = win ? pctDiff(value, other) : null;
  const number = h('div', { display: 'flex', fontSize: 40, lineHeight: 1.1, fontWeight: 700, color: win ? COLORS.accent : COLORS.muted },
    value === null ? '—' : value.toLocaleString('en-US'));
  const badge = pct && h('div', { display: 'flex', fontSize: 22, fontWeight: 700, color: COLORS.pride ? (COLORS.pride.badgeText || '#1A1A2E') : COLORS.bg, ...fill(COLORS.accent, COLORS.pride?.badge),
    borderRadius: 14, padding: '2px 10px', margin: align === 'left' ? '0 0 0 12px' : '0 12px 0 0' }, pct);
  const parts = align === 'left' ? [number, badge] : [badge, number];
  return h('div', { display: 'flex', alignItems: 'center', width: 290, justifyContent: align === 'left' ? 'flex-start' : 'flex-end' },
    parts.filter(Boolean));
}

function row(r) {
  const max = Math.max(r.a || 0, r.b || 0);
  const aWins = r.a !== null && (r.b === null || r.a > r.b);
  const bWins = r.b !== null && (r.a === null || r.b > r.a);
  const bar = (value, wins, align) => {
    const pct = value && max ? Math.max(4, Math.round((value / max) * 100)) : 0;
    return h('div', { display: 'flex', flex: 1, height: 14, borderRadius: 7, backgroundColor: COLORS.bar,
      justifyContent: align === 'left' ? 'flex-end' : 'flex-start' },
      h('div', { width: `${pct}%`, height: 14, borderRadius: 7, ...(wins ? fill(COLORS.accent) : { backgroundColor: COLORS.muted }) }));
  };
  return h('div', { display: 'flex', flexDirection: 'column', marginTop: 14 }, [
    h('div', { display: 'flex', justifyContent: 'center', fontSize: 22, lineHeight: 1.2, color: COLORS.muted, marginBottom: 6 }, r.label),
    h('div', { display: 'flex', alignItems: 'center' }, [
      valueCell(r.a, r.b, 'left'),
      h('div', { display: 'flex', flex: 1, alignItems: 'center', gap: 12, margin: '0 16px' }, [bar(r.a, aWins, 'left'), bar(r.b, bWins, 'right')]),
      valueCell(r.b, r.a, 'right'),
    ]),
  ]);
}

function chipHeader(chip, align) {
  const size = chip.name.length > 20 ? 40 : chip.name.length > 14 ? 48 : 56;
  return h('div', { display: 'flex', flexDirection: 'column', flex: '1 1 0', alignItems: align === 'left' ? 'flex-start' : 'flex-end' }, [
    h('div', { display: 'flex', fontSize: size, fontWeight: 700, color: COLORS.text, lineHeight: 1.1, textAlign: align }, chip.name),
    h('div', { display: 'flex', fontSize: 24, color: COLORS.muted, marginTop: 8 }, chip.process || ''),
  ]);
}

function card(a, b, host) {
  const rows = buildRows(a, b).slice(0, 4);
  return h('div', { display: 'flex', flexDirection: 'column', width: 1200, height: 630, padding: '44px 56px', boxSizing: 'border-box',
    backgroundColor: COLORS.bg, fontFamily: 'Google Sans', color: COLORS.text }, [
    h('div', { display: 'flex', alignItems: 'center', justifyContent: 'space-between' }, [
      chipHeader(a, 'left'),
      h('div', { display: 'flex', fontSize: 28, fontWeight: 700, color: COLORS.accent, margin: '0 28px' }, 'VS'),
      chipHeader(b, 'right'),
    ]),
    h('div', { display: 'flex', flexDirection: 'column', flex: 1, justifyContent: 'center' },
      rows.length ? rows.map(row) : h('div', { display: 'flex', justifyContent: 'center', fontSize: 30, color: COLORS.muted }, 'No benchmark data yet')),
    h('div', { display: 'flex', justifyContent: 'space-between', fontSize: 22, color: COLORS.muted }, [
      h('div', { display: 'flex', fontWeight: 700, color: COLORS.accent }, 'ReptDoc'),
      h('div', { display: 'flex' }, host),
    ]),
    COLORS.pride && h('div', { display: 'flex', position: 'absolute', left: 0, right: 0, bottom: 0, height: 10, backgroundImage: flagGradient(COLORS.pride.stripes) }, ''),
  ]);
}

export default async (request) => {
  const url = new URL(request.url);
  const find = (param) => chips.get((url.searchParams.get(param) || '').trim().toLowerCase());
  const a = find('chip1') || find('chip');
  const b = find('chip2');
  if (!a || !b) return new Response('Unknown chip', { status: 404 });
  try {
    await wasmReady;
    COLORS = parseTheme(url.searchParams.get('theme'));
    const svg = await satori(card(a, b, url.host), { width: 1200, height: 630, fonts });
    const png = new Resvg(svg).render().asPng();
    return new Response(png, {
      headers: {
        'content-type': 'image/png',
        'cache-control': 'public, max-age=3600',
        // Render each card once and share it between all of Netlify's servers; a deploy clears it
        'netlify-cdn-cache-control': 'public, durable, max-age=31536000',
      },
    });
  } catch (err) {
    console.error(err);
    return new Response('Failed to render card', { status: 500 });
  }
};

export const config = { path: '/og/compare.png' };
