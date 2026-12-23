// Builds the deployed site into dist/. Netlify runs this on every deploy (see netlify.toml).
// It isn't needed to work on the site: the repo runs as it is from any static server.
//
//  - JS and CSS are minified
//  - the chip data becomes one file, and English is built into script.js
//  - the icon font is cut down to the icons the site uses
//  - die shots get small thumbnails for the chip cards
//  - cacheable files are linked with ?v=<hash of their contents>, so browsers can keep them
//    for good and still pick up every change straight away
import { createHash } from 'node:crypto';
import { cp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { transform } from 'esbuild';
import sharp from 'sharp';
import subsetFont from 'subset-font';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'dist');
const NOT_PUBLISHED = new Set(['dist', 'netlify', 'netlify.toml', 'node_modules', 'package.json', 'package-lock.json', 'README.md', 'scripts']);
const ICON_FONT = 'assets/fonts/material-icons-round.woff2';
const ICON_NAMES = 'assets/fonts/material-icons-round.json'; // icon name -> codepoint
const DATA_BUNDLE = 'data/bundle.json';
const THUMB_SIZE = 720; // shown up to 340px tall, so this stays sharp on phone screens

const hash = (contents) => createHash('sha256').update(contents).digest('hex').slice(0, 10);
const read = (file, encoding) => readFile(join(ROOT, file), encoding);
const readJson = async (file) => {
  try {
    return JSON.parse(await read(file, 'utf8'));
  } catch (err) {
    throw new Error(`${file} isn't valid JSON: ${err.message}`);
  }
};
const write = async (path, contents) => {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, contents);
};

// file -> file?v=<hash>
const versioned = {};
const addVersion = (file, contents) => { versioned[file] = `${file}?v=${hash(contents)}`; };
const linkVersions = (source) =>
  source.replace(/(["'(])([\w./-]+)(?=["')])/g, (match, before, file) => (versioned[file] ? before + versioned[file] : match));

// Everything in the repo is published except the tooling, so new pages and images just work
await rm(OUT, { recursive: true, force: true });
const published = (await readdir(ROOT)).filter((name) => !NOT_PUBLISHED.has(name) && (!name.startsWith('.') || name === '.well-known'));
await Promise.all(published.map((name) => cp(join(ROOT, name), join(OUT, name), { recursive: true })));
await rm(join(OUT, 'assets/og'), { recursive: true }); // only used by the compare card function
await rm(join(OUT, ICON_NAMES));

const ofType = (ext) => published.filter((name) => name.endsWith(ext));
const pages = Object.fromEntries(await Promise.all(ofType('.html').map(async (name) => [name, await read(name, 'utf8')])));
const scripts = Object.fromEntries(await Promise.all(ofType('.js').map(async (name) => [name, await read(name, 'utf8')])));

// ---- Chip data ----
const dataFiles = (await readdir(join(ROOT, 'data'))).filter((name) => name.endsWith('.json'));
const data = Object.fromEntries(await Promise.all(dataFiles.map(async (name) => [name.slice(0, -5), await readJson(`data/${name}`)])));
const { dieshots, ...series } = data;

// A series the site lists but can't load would break search and compare for every chip
const listed = [...scripts['script.js'].matchAll(/'([\w-]+)': \{ data: \[\]/g)].map((m) => m[1]).filter((key) => key !== 'global');
for (const key of listed) if (!series[key]) throw new Error(`script.js lists the series "${key}" but data/${key}.json doesn't exist`);
for (const key of Object.keys(series)) if (!listed.includes(key)) throw new Error(`data/${key}.json exists but isn't in seriesDataMap in script.js`);

// ---- Die shot thumbnails (and sizes, so the viewer can reserve the space) ----
await mkdir(join(OUT, 'assets/dieshots/thumbs'), { recursive: true });
await Promise.all(dieshots.map(async (shot) => {
  const image = sharp(join(ROOT, `assets/dieshots/${shot.id}.webp`));
  ({ width: shot.width, height: shot.height } = await image.metadata());
  await image
    .resize({ width: THUMB_SIZE, height: THUMB_SIZE, fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 70, effort: 5 })
    .toFile(join(OUT, `assets/dieshots/thumbs/${shot.id}.webp`));
}));

const bundle = JSON.stringify(data);
addVersion(DATA_BUNDLE, bundle);
await write(join(OUT, DATA_BUNDLE), bundle);

// ---- Fonts ----
// An icon counts as used when its name appears anywhere in the pages or scripts. That keeps a
// few extra ones (icons called "home" or "error"), but never misses one.
const iconNames = await readJson(ICON_NAMES);
const words = new Set([...Object.values(pages), ...Object.values(scripts)].join('\n').match(/[a-z0-9_]+/g));
const icons = Object.keys(iconNames).filter((name) => words.has(name));
const iconFont = await subsetFont(
  await read(ICON_FONT),
  `abcdefghijklmnopqrstuvwxyz0123456789_${icons.map((name) => String.fromCodePoint(parseInt(iconNames[name], 16))).join('')}`,
  { targetFormat: 'woff2', noLayoutClosure: true }, // else every icon spelled with a-z is kept
);
await write(join(OUT, ICON_FONT), iconFont);
for (const name of await readdir(join(OUT, 'assets/fonts'))) {
  addVersion(`assets/fonts/${name}`, await readFile(join(OUT, 'assets/fonts', name)));
}

// ---- CSS and JS ----
// The oldest browsers to write code for. Adds the prefixes Safari still needs.
const target = ['chrome93', 'firefox92', 'safari15'];
for (const name of ofType('.css')) {
  const { code } = await transform(linkVersions(await read(name, 'utf8')), { loader: 'css', minify: true, target });
  addVersion(name, code);
  await write(join(OUT, name), code);
}

const locales = await Promise.all((await readdir(join(ROOT, 'locales'))).sort().map((name) => readJson(`locales/${name}`)));
const build = { version: hash(JSON.stringify(locales)), en: await readJson('locales/en.json'), data: versioned[DATA_BUNDLE] };
for (const [name, source] of Object.entries(scripts)) {
  const { code } = await transform(source, { minify: true, target, define: { __BUILD__: JSON.stringify(build) } });
  addVersion(name, code);
  await write(join(OUT, name), code);
}

// ---- Pages ----
// Link previews need full image addresses. Netlify tells us the site's main domain.
const siteUrl = (process.env.CONTEXT === 'production' ? process.env.URL : process.env.DEPLOY_PRIME_URL) || '';
for (const [name, source] of Object.entries(pages)) {
  await write(join(OUT, name), linkVersions(source).replace(/(<meta property="og:image" content=")(?=\/)/g, `$1${siteUrl}`));
}
if (!/<!-- embed -->[\s\S]*<!-- \/embed[\s\S]*?-->/.test(pages['compare.html'])) {
  throw new Error('compare.html has lost its <!-- embed --> block, which netlify/edge-functions/compare-og.js fills in');
}

// ---- For the edge function ----
const chipNames = Object.values(series).flat().map((chip) => chip.name);
await write(join(ROOT, 'netlify/generated/chip-names.js'), `// Written by scripts/build.mjs\nexport default ${JSON.stringify(chipNames)};\n`);

console.log(`Built dist/ for ${siteUrl || 'local use'}: ${chipNames.length} chips, ${dieshots.length} die shots, ${icons.length} icons (${Math.round(iconFont.length / 1024)} KB font)`);
