// Swaps the default Open Graph tags in compare.html for ones about the two chips in the link:
//   /compare.html?chip1=A19%20Pro&chip2=Snapdragon%208%20Elite
// Discord and other chat apps don't run JavaScript, so the tags have to be in the HTML we serve.
//
// This must not fetch anything. It used to load the chip data from the site's own address, so
// one slow or failed request out of 40 meant no embed at all. The names are now bundled in.
import chipNames from '../generated/chip-names.js'; // written by scripts/build.mjs

const namesByKey = new Map(chipNames.map((name) => [name.toLowerCase(), name]));
const findChip = (param) => namesByKey.get((param || '').trim().toLowerCase()) || null;

const escapeHtml = (s) =>
  String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export default async (request, context) => {
  const url = new URL(request.url);
  const a = findChip(url.searchParams.get('chip1') || url.searchParams.get('chip'));
  const b = findChip(url.searchParams.get('chip2'));
  const response = await context.next();
  if (!a && !b) return response;
  if (!(response.headers.get('content-type') || '').includes('text/html')) return response;

  const title = a && b ? `${a} vs ${b}` : a || b;
  // The card image carries the actual numbers, so keep the text to one short line
  const description = a && b ? 'Side-by-side specs and benchmarks' : 'Compare SoC specs and benchmarks on ReptDoc';

  // Rendered by netlify/functions/compare-card.mjs; needs both chips, else fall back to the logo.
  // The sharer's theme (see getThemeParam in script.js) rides along so the card matches it.
  // prepareShareCard in script.js requests this same address ahead of time.
  const theme = /^([0-9a-f]{6}\.){4}[0-9a-f]{6}(\.(trans|nb|nonbinary|gay|lesbian|bisexual|pansexual))?$/i.test(url.searchParams.get('theme') || '') ? url.searchParams.get('theme') : null;
  const image = a && b
    ? `${url.origin}/og/compare.png?chip1=${encodeURIComponent(a)}&chip2=${encodeURIComponent(b)}${theme ? `&theme=${theme}` : ''}`
    : `${url.origin}/favicon.png`;
  const size = a && b ? [1200, 630] : [64, 64];

  // Every image tag needs its size: without one, Discord downloads the image to measure it, and
  // it gives up on the whole embed after 10 seconds. That's also why there's no twitter:image
  // (X uses og:image when it's missing).
  const tags = [
    `<meta property="og:title" content="${escapeHtml(title)} | ReptDoc">`,
    `<meta property="og:description" content="${escapeHtml(description)}">`,
    `<meta property="og:type" content="website">`,
    `<meta property="og:site_name" content="ReptDoc">`,
    `<meta property="og:image" content="${escapeHtml(image)}">`,
    `<meta property="og:image:width" content="${size[0]}">`,
    `<meta property="og:image:height" content="${size[1]}">`,
    `<meta name="twitter:card" content="${a && b ? 'summary_large_image' : 'summary'}">`,
  ].join('\n    ');

  // Replace rather than add: Discord uses the first title and description it finds
  const html = (await response.text()).replace(/<!-- embed -->[\s\S]*?<!-- \/embed[\s\S]*?-->/, () => tags);
  const headers = new Headers(response.headers);
  headers.delete('content-length');
  return new Response(html, { status: response.status, headers });
};

export const config = {
  path: ['/compare', '/compare.html'],
  onError: 'bypass', // serve the page with its default tags rather than an error
};
