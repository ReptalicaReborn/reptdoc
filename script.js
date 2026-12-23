function escapeHtml(str) {
    if (str == null) return '';
    const s = String(str);
    const map = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#x27;', '/': '&#x2F;' };
    return s.replace(/[&<>"'/]/g, c => map[c]);
}

// Filled in by scripts/build.mjs on the deployed site. Empty when running straight from the
// repo, where everything loads from the individual files instead.
const BUILD = typeof __BUILD__ === 'undefined' ? {} : __BUILD__;

async function fetchJson(path) {
    const response = await fetch(path);
    if (!response.ok) throw new Error(`Failed to load ${path}`);
    return response.json();
}

// Contents of data/<name>.json. The deployed site has them all in one file.
let dataBundlePromise = null;
async function loadData(name) {
    if (!BUILD.data) return fetchJson(`data/${name}.json`);
    if (!dataBundlePromise) {
        dataBundlePromise = fetchJson(BUILD.data).catch(err => {
            dataBundlePromise = null; // retry on the next request
            throw err;
        });
    }
    const bundle = await dataBundlePromise;
    if (!bundle[name]) throw new Error(`No data for ${name}`);
    return bundle[name];
}









































const tableStructure = [
    {
        category: "category_basic", rows: [
            { label: "codename", key: "codename" },
            { label: "partNumber", key: "partNumber" },
            { label: "releaseDate", key: "releaseDate" },
            { label: "process", key: "process" },
            { label: "dieSize", key: "dieSize" },
        ]
    },
    {
        category: "category_benchmarks", rows: [
            { label: "geekbench6_single", key: "geekbench6.single" },
            { label: "geekbench6_multi", key: "geekbench6.multi" },
            { label: "geekbench7_single", key: "geekbench7.single" },
            { label: "geekbench7_multi", key: "geekbench7.multi" },
            { label: "wildlifeExtreme", key: "wildlifeExtreme" },
            { label: "steelNomadLite", key: "steelNomadLite" },
        ]
    },
    {
        category: "category_cpu", rows: [
            { label: "cpu_specs", key: "cpu.specs" },
            { label: "l2Cache", key: "cpu.l2Cache" },
            { label: "l3Cache", key: "cpu.l3Cache" },
            { label: "slc", key: "slc" },
        ]
    },
    {
        category: "category_gpu", rows: [
            { label: "gpu", key: "gpu" },
        ]
    },
    {
        category: "category_npu", rows: [
            { label: "npu", key: "npu" },
            { label: "dsp", key: "dsp" },
        ]
    },
    {
        category: "category_connectivity", rows: [
            { label: "modem", key: "modem" },
        ]
    },
    {
        category: "category_memory", rows: [
            { label: "memory", key: "memory" },
        ]
    },
    {
        category: "category_arch", rows: [
            { label: "architecture", key: "architecture" },
        ]
    }
];

// Helper to access nested object properties by string 'cpu.specs'
function getNestedValue(obj, path) {
    const val = path.split('.').reduce((o, p) => (o ? o[p] : undefined), obj);
    return (val !== undefined && val !== null) ? val : '-';
}

const UNKNOWN_VALUES = ['unknown', 'unspecified', 'not specified'];

function isEmptySpecValue(v) {
    return !v || ['-', 'n/a', ...UNKNOWN_VALUES].includes(String(v).trim().toLowerCase());
}

function formatValue(val) {
    if (!val) return val;
    let text = String(val);
    const lower = text.trim().toLowerCase();
    if (UNKNOWN_VALUES.includes(lower)) return t('value_unknown');
    if (lower === 'n/a') return t('value_na');

    // Dynamically translate the word "cluster"
    if (lower.includes('cluster')) {
        const clusterTrans = t('cluster');
        text = text.replace(/cluster/gi, clusterTrans);
    }

    return escapeHtml(text);
}

/**
 * Intelligent CPU Spec Splitter
 * Detects "+" separators and returns a clustered HTML structure
 */
function formatCpuSpecs(specString) {
    if (typeof specString !== 'string') {
        return specString;
    }

    const clusters = specString.includes('+') ? specString.split('+').map(s => s.trim()) : [specString.trim()];
    let html = '<div class="cpu-cluster-container">';

    clusters.forEach((cluster, index) => {
        // Simple numeric labeling as requested
        const label = `${t('cluster')} ${index + 1}`;
        const badgeClass = `badge-c${index + 1}`;

        html += `
            <div class="cpu-cluster">
                <span class="cluster-badge ${badgeClass}">${escapeHtml(label)}</span>
                <span class="cluster-text">${escapeHtml(cluster)}</span>
            </div>
        `;
    });

    html += '</div>';
    return html;
}

/**
 * GPU Spec Formatter
 * Wraps the GPU string in a single cluster-style box
 */
function formatGpuSpec(specString) {
    if (!specString || typeof specString !== 'string') return specString;
    return `
        <div class="cpu-cluster-container">
            <div class="cpu-cluster gpu-cluster">
                <span class="cluster-badge badge-gpu">GPU</span>
                <span class="cluster-text">${escapeHtml(specString)}</span>
            </div>
        </div>
    `;
}

/**
 * Cache spec parser
 * Turns strings like "1MB (X4) + 3x 512 KB (A720), 2x 256KB (4x A510)" into parts
 * ({ count, kb, label }) so they can be shown one per line with a total.
 * Returns null when any part can't be read, so the raw text is shown instead.
 */
const CACHE_LABEL_SHORTHANDS = { TP: 'Taishan Prime', TL: 'Taishan Large', TM: 'Taishan Medium', TLi: 'Taishan Little' };

function parseCacheSpec(value) {
    if (typeof value !== 'string') return null;
    const text = value.trim();
    if (!/\d\s*(KB|MB)/i.test(text)) return null;

    // Split on "+" or "," outside parentheses, and before an "Nx" that follows a ")"
    const pieces = [];
    let depth = 0, current = '';
    for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        if (ch === '(') depth++;
        if (ch === ')') depth = Math.max(0, depth - 1);
        const missingPlus = depth === 0 && ch === ' ' && /\)\s*$/.test(current) && /^\s*\d+x\s/i.test(text.slice(i));
        if (depth === 0 && (ch === '+' || ch === ',' || missingPlus)) {
            pieces.push(current);
            current = '';
            continue;
        }
        current += ch;
    }
    pieces.push(current);

    const parts = [];
    for (const raw of pieces.map(p => p.trim()).filter(Boolean)) {
        const m = raw.match(/^(?:(\d+)\s*x\s*)?(\d+(?:\.\d+)?)\s*(KB|MB)\b\s*(?:L[23]\b)?\s*(?:\((.*)\))?\s*(.*)$/i);
        if (!m) return null;
        const [, count, size, unit, inner, trailing] = m;
        let label = [inner, trailing].filter(Boolean).join(' ').trim();
        if (CACHE_LABEL_SHORTHANDS[label]) label = CACHE_LABEL_SHORTHANDS[label];
        // "(4x A510)" means one cache shared by those cores
        const shared = label.match(/^(\d+)\s*x\s*(.+)$/i);
        if (shared) {
            const cores = CACHE_LABEL_SHORTHANDS[shared[2]] || shared[2];
            label = `${t('cache_shared_by')} ${shared[1]}× ${cores}`;
        }
        parts.push({
            count: count ? parseInt(count) : 1,
            kb: parseFloat(size) * (unit.toUpperCase() === 'MB' ? 1024 : 1),
            label
        });
    }
    return parts.length ? parts : null;
}

function formatCacheSize(kb) {
    if (kb >= 1024) return `${parseFloat((kb / 1024).toFixed(2))} MB`;
    return `${parseFloat(kb.toFixed(1))} KB`;
}

// Total size in KB, or null when the value can't be read
function cacheTotalKb(value) {
    const parts = parseCacheSpec(value);
    return parts ? parts.reduce((sum, p) => sum + p.count * p.kb, 0) : null;
}

function formatCacheSpec(value) {
    const parts = parseCacheSpec(value);
    if (!parts) return formatValue(value);
    // A single plain size: just tidy the spacing
    if (parts.length === 1 && parts[0].count === 1 && !parts[0].label) {
        return escapeHtml(formatCacheSize(parts[0].kb));
    }
    const rows = parts.map(p => `
        <div class="cache-part">
            <span class="cache-size">${p.count > 1 ? `${p.count}× ` : ''}${formatCacheSize(p.kb)}</span>
            ${p.label ? `<span class="cache-label">${escapeHtml(p.label)}</span>` : ''}
        </div>`).join('');
    const total = parts.reduce((sum, p) => sum + p.count * p.kb, 0);
    const showTotal = parts.length > 1 || parts[0].count > 1;
    return `<div class="cache-parts">${rows}${showTotal ? `<div class="cache-total">${t('cache_total')} ${formatCacheSize(total)}</div>` : ''}</div>`;
}

const CACHE_KEYS = ['cpu.l2Cache', 'cpu.l3Cache', 'slc'];

// The series that's open, or null for the home page. A search doesn't change it,
// so clearing the search goes back to where you were.
let currentSeries = null;

// Pre-computed lowercase cache for search performance
const _lcCache = new Map();
function getLc(val) {
    if (!val) return '';
    if (_lcCache.has(val)) return _lcCache.get(val);
    const lc = val.toLowerCase();
    _lcCache.set(val, lc);
    return lc;
}

window.activeCpuBenchmark = 'geekbench6';
window.toggleCpuBenchmark = function () {
    window.activeCpuBenchmark = (window.activeCpuBenchmark === 'geekbench6') ? 'geekbench7' : 'geekbench6';
    if (document.getElementById('comparison-table-wrapper')) {
        updateComparisonTable();
    }
};

window.activeGpuBenchmark = 'wildlife';
window.toggleGpuBenchmark = function () {
    window.activeGpuBenchmark = (window.activeGpuBenchmark === 'wildlife') ? 'steel_nomad' : 'wildlife';
    if (document.getElementById('comparison-table-wrapper')) {
        updateComparisonTable();
    }
};


let _cardVariants = {};

// The chip a card is showing right now (binned variants share one card)
function shownChip(card) {
    const active = card.querySelector('.variant-chip.active');
    return (_cardVariants[card.id] || [])[active ? parseInt(active.dataset.variantIndex) : 0];
}

const cpuSpecs = chip => (chip.cpu && chip.cpu.specs) || (typeof chip.cpu === 'string' ? chip.cpu : '');

// The line under the chip's name
function cardSubtitle(chip) {
    const partNumberOnly = ['MediaTek', 'HiSilicon', 'Unisoc'].includes(chip.manufacturer);
    return formatValue(chip.partNumber || (!partNumberOnly && chip.codename) || 'N/A');
}

const compareLink = chip => `compare.html?chip=${encodeURIComponent(chip.name)}`;

function renderQuickSpecs(chip) {
    // Release and process sit side by side, so they show even when unknown
    const tiles = [
        [t('mobile_release'), formatValue(chip.releaseDate || 'unknown')],
        [t('mobile_process'), formatValue(chip.process || 'unknown')]
    ];
    if (!isEmptySpecValue(cpuSpecs(chip))) tiles.push(['CPU', formatCpuSpecs(cpuSpecs(chip)), ' card-quick-spec-cpu']);
    if (!isEmptySpecValue(chip.gpu)) tiles.push(['GPU', formatGpuSpec(chip.gpu), ' card-quick-spec-cpu']);
    return tiles.map(([label, value, className = '']) => `
        <div class="card-quick-spec-row${className}">
            <span class="card-quick-spec-label">${label}</span>
            <span class="card-quick-spec-value">${value}</span>
        </div>`).join('');
}

// Show chips as cards, with binned variants on their main chip's card. For a search, `matches`
// says which of the chips to show and how well each one fits (see findChips).
function renderTable(chips, matches) {
    const container = document.getElementById('soc-table-container');
    _cardVariants = {};

    // Follow binnedOf up to the top chip in the same series (Kirin 8000S -> 8020; the 8020's own
    // base, the 9010S, lives in another series so the 8020 heads its card). A chip whose base
    // isn't in the series, or that sits in a binnedOf loop, is its own base.
    const mainChip = chip => {
        const visited = new Set([chip]);
        let base = chip;
        while (base.binnedOf) {
            const parent = chips.find(c => c.name === base.binnedOf && c.seriesKey === base.seriesKey);
            if (!parent) break;
            if (visited.has(parent)) return chip;
            visited.add(parent);
            base = parent;
        }
        return base;
    };
    const families = new Map(); // main chip -> [main chip, ...variants]
    chips.forEach(chip => { if (mainChip(chip) === chip) families.set(chip, [chip]); });
    chips.forEach(chip => { if (!families.has(chip)) families.get(mainChip(chip)).push(chip); });

    let cards = [...families.values()].map(family => ({ family, shown: family[0] }));
    if (matches) {
        // Best match first, and each card opens on the variant that was searched for
        const rank = chip => matches.get(chip);
        cards = cards
            .map(({ family }) => ({ family, shown: family.filter(c => matches.has(c)).sort((a, b) => rank(a) - rank(b))[0] }))
            .filter(card => card.shown)
            .sort((a, b) => rank(a.shown) - rank(b.shown) || b.shown.released - a.shown.released);
    } else {
        cards.sort((a, b) => b.shown.released - a.shown.released);
    }

    const heading = `<h1 class="visually-hidden">${matches ? t('search_results') : seriesDataMap[currentSeries].label}</h1>`;
    const status = document.getElementById('search-status');
    if (status) status.textContent = !matches ? '' : cards.length ? `${t('search_results')}: ${cards.length}` : t('no_chips_found');

    if (cards.length === 0) {
        container.innerHTML = `
            ${heading}
            <div style="padding: 40px; text-align: center; color: var(--md-sys-color-on-surface-variant);">
                <span class="material-icons-round" style="font-size: 48px; opacity: 0.5;" aria-hidden="true" translate="no">search_off</span>
                <p style="margin-top: 16px; font-size: 16px;">${t('no_chips_found')}</p>
            </div>
        `;
        return;
    }

    container.innerHTML = `${heading}<div class="chip-grid">${cards.map(({ family, shown }, index) => {
        _cardVariants[`card-${index}`] = family;
        const variantSwitcherHtml = family.length < 2 ? '' : `
                <div class="variant-switcher">
                    ${family.map((chip, vi) => `
                        <button class="variant-chip${chip === shown ? ' active' : ''}" aria-pressed="${chip === shown}"
                                data-action="switchVariant"
                                data-card-id="card-${index}"
                                data-variant-index="${vi}"
                                title="${escapeHtml(chip.name)}">
                            ${escapeHtml(chip.name)}
                        </button>
                    `).join('')}
                </div>`;

        // Only what fits on a screen fades in: animating hundreds of cards slows typing down
        const entrance = index < 24 ? `fadeIn 0.4s ease ${Math.min(index, 12) * 0.04}s both` : 'none';
        return `
            <div class="chip-card" id="card-${index}" style="animation: ${entrance};" data-action="toggleCard" data-index="${index}">
                <div class="chip-card-header">
                    <div class="chip-card-icon">${getBrandLogoGlobal(shown.manufacturer, '32px')}</div>
                    <div class="chip-card-title-group">
                        <h2 class="chip-card-title" id="card-title-${index}">${escapeHtml(shown.name)}</h2>
                        <div class="chip-card-subtitle tooltip-container tooltip-bottom" style="display: inline-flex; cursor: help;">
                            <span class="chip-card-subtitle-text">${cardSubtitle(shown)}</span>
                            <div class="tooltip-content" style="font-weight: 400; text-transform: none;">${t('partNumber_desc')}</div>
                        </div>
                    </div>
                    <a class="chip-card-compare-btn" data-action="followLink" href="${compareLink(shown)}" title="${t('compare_btn')}" aria-describedby="card-title-${index}">
                        <span class="material-icons-round" aria-hidden="true" translate="no">compare_arrows</span>
                    </a>
                </div>
                ${variantSwitcherHtml}
                <div class="card-quick-specs" id="card-quick-${index}">${renderQuickSpecs(shown)}</div>
                <button type="button" class="chip-card-action-bar" aria-expanded="false" aria-controls="card-body-${index}" aria-describedby="card-title-${index}">
                    <span class="view-specs-text">${t('view_full_specs')}</span>
                    <span class="material-icons-round expand-icon" aria-hidden="true" translate="no">expand_more</span>
                </button>
                <div class="chip-card-body" id="card-body-${index}"></div>
            </div>
        `;
    }).join('')}</div>`;
    hydrateDieshotBadges();
}

// Full specs are built on first expand, so searches don't render hundreds of hidden spec sheets
function fillCardBody(index) {
    const body = document.getElementById(`card-body-${index}`);
    if (!body || body.dataset.filled) return;
    const chip = shownChip(document.getElementById(`card-${index}`));
    if (!chip) return;
    body.innerHTML = generateMobileDetails(chip);
    body.dataset.filled = 'true';
    hydrateDieshots();
}

window.switchVariant = function (cardId, variantIndex) {
    const card = document.getElementById(cardId);
    if (!card) return;
    const chipIndex = parseInt(cardId.replace('card-', ''));
    const chip = (_cardVariants[cardId] || [])[variantIndex];
    if (!chip) return;

    card.querySelectorAll('.variant-chip').forEach((btn, i) => {
        btn.classList.toggle('active', i === variantIndex);
        btn.setAttribute('aria-pressed', i === variantIndex);
    });

    card.querySelector('.chip-card-title').textContent = chip.name;
    card.querySelector('.chip-card-subtitle-text').innerHTML = cardSubtitle(chip);
    card.querySelector('.chip-card-compare-btn').href = compareLink(chip);
    document.getElementById(`card-quick-${chipIndex}`).innerHTML = renderQuickSpecs(chip);

    const bodyContainer = document.getElementById(`card-body-${chipIndex}`);
    if (bodyContainer) {
        bodyContainer.innerHTML = generateMobileDetails(chip);
        bodyContainer.dataset.filled = 'true';
        hydrateDieshots();
    }
};

// ===== Windows (settings, changelog, die shots) =====
// While one is open the page behind it can't be reached. Escape or a click outside closes it,
// and the keyboard goes back to what opened it.
let openWindow = null;
let windowOpener = null;

function showWindow(element, focusFirst) {
    if (openWindow !== element) windowOpener = document.activeElement;
    openWindow = element;
    void element.offsetWidth; // so the transition also runs the first time
    element.classList.add('active');
    element.onclick = (e) => {
        if (e.target === element) closeWindow();
    };
    document.querySelector('.app-container').inert = true;
    focusFirst.focus();
}

function closeWindow() {
    if (!openWindow) return;
    openWindow.classList.remove('active');
    openWindow = null;
    document.querySelector('.app-container').inert = false;
    if (windowOpener) windowOpener.focus();
}

document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeWindow();
});

// ===== Die shots =====
// Images live in assets/dieshots/<id>.webp and are described in data/dieshots.json
// (one entry per shot, listing the chips it applies to).
let dieshotIndexPromise = null;
function loadDieshots() {
    if (!dieshotIndexPromise) {
        dieshotIndexPromise = loadData('dieshots')
            .then(shots => {
                const byChip = new Map();
                const byId = new Map();
                shots.forEach(shot => {
                    byId.set(shot.id, shot);
                    shot.chips.forEach(name => {
                        if (!byChip.has(name)) byChip.set(name, []);
                        byChip.get(name).push(shot);
                    });
                });
                return { byChip, byId };
            })
            .catch(err => {
                console.error(err);
                dieshotIndexPromise = null; // retry on the next request
                return { byChip: new Map(), byId: new Map() };
            });
    }
    return dieshotIndexPromise;
}

const dieshotUrl = shot => `assets/dieshots/${encodeURIComponent(shot.id)}.webp`;
// The build makes the small versions, and adds each image's size so its space can be reserved
const dieshotThumbUrl = shot => BUILD.data ? `assets/dieshots/thumbs/${encodeURIComponent(shot.id)}.webp` : dieshotUrl(shot);
const dieshotSize = shot => shot.width ? ` width="${shot.width}" height="${shot.height}"` : '';

// Fill every pending .dieshot-slot with thumbnails for its chip (or remove it if there are none)
async function hydrateDieshots() {
    const slots = document.querySelectorAll('.dieshot-slot:not([data-ready])');
    if (slots.length === 0) return;
    const { byChip } = await loadDieshots();
    slots.forEach(slot => {
        slot.dataset.ready = 'true';
        // Binned variants share the die of the chip they are cut from, unless they have their own shot
        const shots = byChip.get(slot.dataset.chip) || (slot.dataset.base && byChip.get(slot.dataset.base)) || [];
        setDieshotBadge(slot.closest('.chip-card'), shots.length > 0);
        if (shots.length === 0) {
            slot.innerHTML = '';
            return;
        }
        slot.style.gridColumn = '1 / -1';
        slot.innerHTML = `
            <h3 class="dieshot-heading">${escapeHtml(t('dieshot'))}</h3>
            <div class="dieshot-thumbs">
                ${shots.map(shot => `
                    <button type="button" class="dieshot-thumb" data-action="openDieshot" data-shot-id="${escapeHtml(shot.id)}">
                        <span class="dieshot-thumb-media">
                            <img src="${dieshotThumbUrl(shot)}" alt="${escapeHtml(shot.title)} die shot"${dieshotSize(shot)} loading="lazy" decoding="async">
                        </span>
                        <span class="dieshot-thumb-info">
                            <span class="dieshot-thumb-title">${escapeHtml(shot.title)}</span>
                            ${shot.desc ? `<span class="dieshot-thumb-desc">${escapeHtml(shot.desc)}</span>` : ''}
                            <span class="dieshot-thumb-hint"><span class="material-icons-round" aria-hidden="true" translate="no">zoom_in</span>${escapeHtml(t('dieshot_zoom'))}</span>
                        </span>
                    </button>`).join('')}
            </div>`;
    });
}

function setDieshotBadge(card, hasShots) {
    const header = card ? card.querySelector('.chip-card-header') : null;
    if (!header) return;
    const oldBadge = header.querySelector('.dieshot-badge');
    if (oldBadge) oldBadge.remove();
    if (!hasShots) return;
    const badge = document.createElement('span');
    badge.className = 'material-icons-round dieshot-badge';
    badge.textContent = 'photo_camera';
    badge.title = t('dieshot_available');
    badge.setAttribute('role', 'img');
    badge.setAttribute('aria-label', badge.title);
    badge.translate = false;
    header.insertBefore(badge, header.querySelector('.chip-card-compare-btn'));
}

// Header badges for cards whose body (and dieshot slot) hasn't been built yet
async function hydrateDieshotBadges() {
    const { byChip } = await loadDieshots();
    document.querySelectorAll('.chip-card').forEach(card => {
        const chip = shownChip(card);
        if (!chip) return;
        setDieshotBadge(card, byChip.has(chip.name) || (chip.binnedOf && byChip.has(chip.binnedOf)));
    });
}

// Lightbox so users can view a die shot without leaving ReptDoc
async function openDieshot(shotId) {
    const { byId } = await loadDieshots();
    const shot = byId.get(shotId);
    if (!shot) return;
    let box = document.getElementById('dieshot-lightbox');
    if (!box) {
        box = document.createElement('div');
        box.id = 'dieshot-lightbox';
        box.className = 'dieshot-lightbox';
        box.setAttribute('role', 'dialog');
        box.setAttribute('aria-modal', 'true');
        document.body.appendChild(box);
    }
    // Show the thumbnail in the image's place until the full version has loaded
    const reserve = shot.width ? ` style="min-width: min(${shot.width}px, 900px, 100%);"` : '';
    const placeholder = shot.width ? ` style="background: #000 url(${dieshotThumbUrl(shot)}) center / contain no-repeat;"` : '';
    box.innerHTML = `
        <div class="dieshot-lightbox-backdrop" data-action="closeWindow"></div>
        <figure class="dieshot-lightbox-figure"${reserve}>
            <button type="button" class="dieshot-lightbox-close" data-action="closeWindow" aria-label="${escapeHtml(t('close'))}">
                <span class="material-icons-round" aria-hidden="true" translate="no">close</span>
            </button>
            <img src="${dieshotUrl(shot)}" alt="${escapeHtml(shot.title)} die shot"${dieshotSize(shot)}${placeholder}>
            <figcaption>
                <div class="dieshot-lightbox-title">${escapeHtml(shot.title)}</div>
                <div class="dieshot-lightbox-brand">${escapeHtml(shot.brand)}</div>
                <p>${escapeHtml(shot.desc)}</p>
            </figcaption>
        </figure>`;
    const image = box.querySelector('figure img');
    image.addEventListener('load', () => { image.style.backgroundImage = 'none'; }, { once: true });
    box.setAttribute('aria-label', `${shot.title} ${t('dieshot')}`);
    showWindow(box, box.querySelector('.dieshot-lightbox-close'));
}

function generateMobileDetails(chip) {
    // Filled in by hydrateDieshots() once data/dieshots.json has loaded
    let html = `<div class="dieshot-slot" data-chip="${escapeHtml(chip.name)}"${chip.binnedOf ? ` data-base="${escapeHtml(chip.binnedOf)}"` : ''}></div>`;
    const duplicateKeys = ['releaseDate', 'process', 'cpu.specs', 'cpu', 'gpu'];

    tableStructure.forEach(group => {
        if (group.category === "category_benchmarks") return;
        const hideConn = ['m-series', 'a-series', 'tensor', 'snapdragon-x', 'exynos-5', 'exynos-4', 'exynos-3'];
        if (group.category === "category_connectivity" && hideConn.includes(chip.seriesKey)) return;

        const visibleRows = group.rows.filter(row => {
            const val = getNestedValue(chip, row.key);
            const isKirinHidden = (row.key === 'dsp' || row.key === 'codename') && chip.manufacturer === 'HiSilicon';
            // Part number is already in the card header
            return val && val !== '-' && val !== 'N/A' && !duplicateKeys.includes(row.key) && row.key !== 'partNumber' && !isKirinHidden;
        });

        if (visibleRows.length === 0) return;

        html += `<div style="grid-column: 1 / -1; margin-top: 12px; margin-bottom: 4px;">
            <h3 style="font-size: 12px; text-transform: uppercase; letter-spacing: 1px; color: var(--md-sys-color-primary);">${t(group.category)}</h3>
        </div>`;

        visibleRows.forEach(row => {
            // Exclude Part Number from expansion as it's already shown in the card subtitle/header
            if (row.key === 'partNumber') return;

            const val = getNestedValue(chip, row.key);
            const formattedVal = row.key === 'cpu.specs' ? formatCpuSpecs(val)
                : CACHE_KEYS.includes(row.key) ? formatCacheSpec(val) : formatValue(val);
            const extraStyle = row.key === 'cpu.specs' ? ' style="grid-column: 1 / -1;"' : '';

            let labelHtml = t(row.label);
            html += `
                <div class="spec-item"${extraStyle}>
                    <span class="spec-label">${labelHtml}</span>
                    <span class="spec-value">${formattedVal}</span>
                </div>
            `;
        });
    });
    return html;
}

window.toggleCardDetails = function (index) {
    const card = document.getElementById(`card-${index}`);
    if (!card) return;

    const open = !card.classList.contains('expanded');
    if (open) fillCardBody(index);
    // Only one card is open at a time
    document.querySelectorAll('.chip-card').forEach(other => {
        const expanded = other === card && open;
        other.classList.toggle('expanded', expanded);
        other.querySelector('.chip-card-action-bar').setAttribute('aria-expanded', expanded);
    });
};

// Dropdown Toggle Logic
window.toggleNavGroup = function (header) {
    const group = header.parentElement;
    group.classList.toggle('expanded');
    header.setAttribute('aria-expanded', group.classList.contains('expanded'));
};

// Update breadcrumb text
function updateBreadcrumb(manufacturer, seriesName) {
    const breadcrumbs = document.querySelector('.breadcrumbs');
    if (breadcrumbs) {
        breadcrumbs.innerHTML = `
            <a href="index.html" data-action="openHome" style="text-decoration: none; color: inherit;">${t('home')}</a>
            <span class="material-icons-round separator" aria-hidden="true" translate="no">chevron_right</span>
            <span>${manufacturer}</span>
            <span class="material-icons-round separator" aria-hidden="true" translate="no">chevron_right</span>
            <span class="current">${seriesName}</span>
        `;
    }
}





const changelogData = [
    {
        version: 'v1.3 "Godspeed"',
        date: "2026-12-23",
        changes: {
            en: [
                "ReptDoc is a lot faster: compare links open up to 3x quicker, and pages you've been to before show up almost instantly",
                "Google Sans across the whole site and the embed cards, so Vietnamese letters finally match the rest of the text",
                "Every series has its own link now, so reload, the back button and sharing all work",
                "Smarter search: the best match comes first, and it gets part numbers (SM8750) and lazy typing like \"8gen3\"",
                "Link embeds show up quicker and work the same from every ReptDoc domain",
                "ReptDoc opens in your browser's language and follows your device's light or dark mode, unless you've picked your own",
                "Themes you can actually read: accent colours, pride titles and brand logos no longer disappear into the background",
                "Compare page: the \"Newer\" tag only shows when it's certain, the \"Smaller\" tag no longer goes missing, and hiding identical rows hides all of them",
                "You can get around the whole site with just a keyboard, screen readers work better, and Escape closes any window",
                "New chips: Dimensity 9500m and 7550, Snapdragon 7s Gen 5, Helio G99+, Kirin 8000S, 8020A and 9025, plus cut-down versions of M1 to M6",
                "Fixed the Compare button doing nothing on chips with a + in their name, like Snapdragon 8+ Gen 1",
                "Fixed the search box and buttons running off the screen on tablets",
                "Fixed the site being completely blank if your browser blocks cookies",
                "Fixed a bunch of typos in the chip data"
            ],
            vi: [
                "Web nhanh hơn hẳn: trang So sánh mở nhanh hơn tới 3 lần, vào lại lần sau thì gần như tức thì",
                "Cả trang lẫn embed đều dùng Google Sans, chữ có dấu hết bị nhảy font",
                "Mỗi dòng chip có link riêng, nên tải lại trang, nút quay lại và chia sẻ đều chạy đúng",
                "Tìm kiếm khôn hơn: kết quả khớp nhất lên đầu, tìm được cả số hiệu chip (SM8750) lẫn kiểu gõ tắt như \"8gen3\"",
                "Embed hiện nhanh hơn, chia sẻ từ tên miền nào cũng như nhau",
                "Tự theo ngôn ngữ của trình duyệt và chế độ sáng/tối của máy, trừ khi bạn đã tự chọn",
                "Chủ đề nào cũng đọc được chữ, kể cả pride ở chế độ sáng",
                "Trang So sánh: nhãn \"Newer\" chỉ hiện khi chắc chắn, nhãn \"Smaller\" không còn bị thiếu",
                "Dùng được cả trang chỉ với bàn phím, bấm Escape là đóng cửa sổ",
                "Thêm chip: Dimensity 9500m và 7550, Snapdragon 7s Gen 5, Helio G99+, Kirin 8000S, 8020A và 9025, cùng các bản cắt giảm của M1 đến M6",
                "Sửa nút So sánh không chạy với chip có dấu + trong tên, như Snapdragon 8+ Gen 1",
                "Sửa lỗi trang trắng tinh khi trình duyệt chặn cookie, và lỗi tràn màn hình trên máy tính bảng",
                "Sửa một đống lỗi chính tả trong dữ liệu chip"
            ],
        }
    },
    {
        version: 'v1.2 "Emberthorn"',
        date: "2026-10-14",
        changes: {
            en: [
                "New pride themes: non-binary, gay, lesbian, bisexual and pansexual join the trans theme, each with its own flag colours in dark and light mode",
                "Revamped Language & Theme card: preview tiles for dark and light, grouped colour and pride swatches, and a language grid",
                "Shared compare links now use your theme, so the embed card matches your colours (pride themes included, gradients and all)",
                "Searching now shows binned variants, grouped under their main chip with the variant switcher",
                "Binned variants now show the die shot of the chip they're cut from",
                "Redesigned the compare table: chip names stay pinned while you scroll, specs stack neatly on phones, the better value is highlighted, CPUs show a core and clock summary, and you can hide identical rows",
                "New look across the whole site, matching the Language & Theme card: softer cards, specs shown as tiles, and a gold outline for whatever's selected",
                "Compare page: picked chips take up less space, and once you pick one you get quick picks for the chip before/after it and its closest rivals",
                "CPU caches are now broken down one part per line with a total, so they're easier to read and compare",
                "Compare page: new total cache row (L2 + L3 + SLC) with bars, and cache wins now show how much bigger",
                "Fixed the Language & Theme button on the compare page doing nothing",
                "Fixed square corners on the credits box in the trans theme",
                "A few new easter eggs to find 👀"
            ],
            vi: [
                "Theme Dam dong tinh me may: non-binary, gay, lesbian, bisexual và pansexual với reworked trans theme",
                "Ngôn ngữ & Giao diện - đã sửa",
                "Embed share dùng theme bạn đang dùng",
                "Tìm kiếm cho mày chip đã bin",
                "Thêm bear và phô mai"
            ],
        }
    },
    {
        version: 'v1.1 "Seashore"',
        date: "2026-10-14",
        changes: {
            en: [
                "Binned variants: chips that are cut-down versions of another chip now share one card, with buttons to switch between variants",
                "Die shots: annotated die shots now appear on chip cards (look for the camera icon) and open in a viewer right here, no need to leave ReptDoc",
                "Link embeds: compare links now show a side-by-side card with scores and percentage differences when shared on Discord and other apps",
                "Geekbench 7 CPU scores added, with a toggle to switch back to Geekbench 6"
            ],
            vi: [
                "Biến thể binned: các chip là bản cắt giảm của chip khác giờ dùng chung một thẻ, có nút để chuyển đổi giữa các biến thể",
                "Ảnh die shot: ảnh die shot có chú thích giờ xuất hiện trên thẻ chip (tìm biểu tượng máy ảnh) và mở ngay trong ReptDoc, không cần rời trang",
                "Embed liên kết: liên kết so sánh giờ hiển thị thẻ so sánh song song với điểm số và phần trăm chênh lệch khi chia sẻ trên Discord và các ứng dụng khác",
                "Thêm điểm CPU Geekbench 7, có nút chuyển về Geekbench 6"
            ],
        }
    },
    {
        version: "stable-v1.0.0",
        date: "2026-03-31",
        changes: {
            en: [
                "WE HAVE A SHIT TON OF LANGUAGE",
            ],
            vi: [
                "CÓ MỘT ĐỐNG NGÔN NGỮ",
            ],
        }
    },
    {
        version: "Release Canidate 2",
        date: "2026-03-28",
        changes: {
            en: [
                "bug fix"
            ],
            vi: [
                "bug fix"
            ],
        }
    },
    {
        version: "Release Canidate 1",
        date: "2026-03-27",
        changes: {
            en: [
                "UI revamp babyyyyyyy"
            ],
            vi: [
                "Chỉnh sửa lại UI"
            ],
        }
    },
    {
        version: "beta-v1.4.0",
        date: "2026-03-19",
        changes: {
            en: [
                "Added Steel Nomad Lite benchmark for selected SoC"
            ],
            vi: [
                "Thêm benchmark Steel Nomad Lite cho một số chip nhất định"
            ],
        }
    },
    {
        version: "beta-v1.3.0",
        date: "2026-03-17",
        changes: {
            en: [
                "I forgot to write changelogs.",
                "Added Kirin 9030 series benchmarks, added some eggs",
                "There are definitely more changes I just can't remember it all."
            ],
            vi: [
                "Quên không ghi Changelogs.",
                "Thêm benchmarks cho Kirin 9030 và 9030 Pro",
                "Chắc là có nhiều cái đã được thay đổi nhưng tôi không nhớ được"
            ]
        }
    },
    {
        version: "beta-v1.2.0",
        date: "2026-01-31",
        changes: {
            en: [
                "nothing is changed trust",
                "general bug fix",
            ],
            vi: [
                "ko co gi thay doi ca tin toi di",
                "fix bug",

            ]
        }
    },
    {
        version: "beta-v1.1.0",
        date: "2026-01-15",
        changes: {
            en: [
                "New UI for Desktop",
                "Removed 'Samsung' prefix for Exynos SoCs.",
                "Fixed long SoC names overflowing the UI.",
                "Fixed benchmark bars clipping issues for long chip names.",
            ],
            vi: [
                "Giao diện mới cho Desktop",
                "Xóa chữ 'Samsung' cho các SoC Exynos.",
                "Sửa lỗi tên SoC dài quá làm tràn khung giao diện.",
                "Sửa lỗi thanh benchmark bị đè chữ khi tên chip quá dài.",
            ]
        }
    },
    {
        version: "beta-v1.0.0",
        date: "2026-01-13",
        changes: {
            en: [
                "MASSIVE UI update.",
                "Revamped Light Mode for better contrast and aesthetics.",
                "Added Custom Accent Color support (check Settings).",
                "Code cleanup and performance optimizations.",
            ],
            vi: [
                "UI được cải thiện đáng kể.",
                "Làm lại giao diện Sáng (Light Mode) nhìn cho đàng hoàng hơn.",
                "Thêm tính năng chỉnh màu chủ đạo (trong Cài đặt).",
                "Dọn dẹp mã nguồn giúp web chạy mượt hơn.",
            ]
        }
    },
    {
        version: "alpha-v1.4.0",
        date: "2026-01-09",
        changes: {
            en: [
                "Replaced 'Chipset' with 'SoC' cause I am fucking dumb.",
                "Added a small easter egg. Try to find it!",
            ],
            vi: [
                "Thay thế toàn bộ 'Chipset' bằng 'SoC' cho nó chuẩn xác (và nghe ngầu hơn).",
                "Thêm một cái easter egg nhỏ. Thử tìm xem!",
            ]
        }
    },
    {
        version: "alpha-v1.3.2.hotfix",
        date: "2026-01-08",
        changes: {
            en: [
                "Fixed VN translation",
            ],
            vi: [
                "Sửa lỗi dịch thuật tiếng Việt",
            ]
        }
    },
    {
        version: "alpha-v1.3.1.hotfix",
        date: "2026-01-08",
        changes: {
            en: [
                "Fixed SoC search suggestions clipping through other elements on mobile.",
                "Improved search box visibility on mobile (font size and padding adjustments).",
                "Fixed Vietnamese placeholder text truncation in comparison search.",
                "Added smooth text truncation for long SoC names in search results.",
                "Optimized mobile stacking context for search dropdowns,ugh, too serious."
            ],
            vi: [
                "Sửa lỗi gợi ý tìm kiếm SoC bị đè bởi các thành phần khác trên điện thoại.",
                "Cải thiện hiển thị thanh tìm kiếm trên điện thoại (chỉnh kích thước chữ và padding).",
                "Sửa lỗi mất chữ trong ô tìm kiếm khi dùng tiếng Việt ở trang so sánh.",
                "Thêm hiệu ứng cắt chữ cho các SoC có tên dài trong kết quả tìm kiếm.",
                "Tối ưu hóa thứ tự hiển thị của các bảng gợi ý trên điện thoại, mé, lâu lâu làm căng một tí."
            ]
        }
    },
    {
        version: "alpha-v1.3.0",
        date: "2026-01-07",
        changes: {
            en: [
                "UI, UI, UI, UI, UI.",
                "something is added and it isnt the home button.",
                "fixed a shit ton of bugs on mobile.",
                "animations, yay",
                "added a favicon and embed"
            ],
            vi: [
                "UI, UI, UI, UI, UI.",
                "tui thêm cái gì quên mẹ r chắc ko phải cái nút trang chủ đâu ha",
                "sửa cả đống lỗi trên trang web cho điện thoại, hehehee.",
                "thêm hoạt ảnh, yay",
                "thêm một cái favicon và embed"
            ]
        }
    },
    {
        version: "alpha-v1.2.0",
        date: "2026-01-06",
        changes: {
            en: [
                "Added Mediatek 9500s and 8500 SoC details.",
                "Added Xiaomi XRing o1 and Surge S1 SoC details.",
                "Added the Xiaomi logo.",
                "Added Changelog section.",
                "Added Snapdragon 675 benchmarks (requested)"
            ],
            vi: [
                "Thêm chi tiết SoC Mediatek 9500s và 8500.",
                "Thêm chi tiết SoC Xiaomi XRing o1 và Surge S1.",
                "Thêm logo Xiaomi.",
                "Thêm mục Nhật ký thay đổi (rất quan trọng).",
                "Thêm benchmarks cho Snapdragon 675 (theo yêu cầu)"
            ]
        }
    },
    {
        version: "alpha-v1.0.0",
        date: "2026-01-04",
        changes: {
            en: [
                "First alpha release",
                "Added Comparison page with Geekbench 6 as CPU bench and 3DMark Wildlife Extreme as GPU bench.",
                "Renamed to ReptDoc."
            ],
            vi: [
                "Bản đầu tiên mà trang web này chấp nhận được",
                "Thêm trang So sánh với Geekbench 6 (CPU) và 3DMark Wildlife Extreme (GPU).",
                "Đổi tên thành ReptDoc."
            ]
        }
    },
    {
        version: "pre-Alpha v0.1",
        date: "2025-12-28",
        changes: {
            en: [
                "Initial release with Apple, Qualcomm, MediaTek, Exynos SoCs.",
                "Dark/Light mode support.",
                "Search functionality."
            ],
            vi: [
                "Bản PoC với các SoC từ Apple, Qualcomm, MediaTek, Samsung.",
                "Hỗ trợ chế độ Sáng/Tối.",
                "Tìm kiếm (rất quan trọng)."
            ]
        }
    }
];

// The site's language for each browser language
const BROWSER_LANGUAGES = {
    en: 'en', vi: 'vi', tl: 'tl', fil: 'tl', id: 'id', hu: 'hu', zh: 'zh_MO', hi: 'hi', tr: 'tr', ml: 'ml',
    ru: 'ru', de: 'de', pl: 'pl', ro: 'ro', bg: 'bg', km: 'km', ar: 'ar_SA', arz: 'arz', 'ar-eg': 'arz'
};

// The first of the browser's languages that the site has
function detectLanguage() {
    for (const tag of navigator.languages || [navigator.language]) {
        const lower = tag.toLowerCase();
        const lang = BROWSER_LANGUAGES[lower] || BROWSER_LANGUAGES[lower.split('-')[0]];
        if (lang) return lang;
    }
    return 'en';
}

let currentLang = localStorage.getItem('reptdoc_lang') || detectLanguage();

// How browsers and screen readers write the site's languages, where that's different
const LANGUAGE_TAGS = { zh_MO: 'zh-Hans', ar_SA: 'ar-SA', arz: 'ar-EG', 'de@informal': 'de' };
const languageTag = lang => LANGUAGE_TAGS[lang] || lang;

let loadedTranslations = {};

async function loadLocales() {
    const load = lang => fetchJson(BUILD.version ? `locales/${lang}.json?v=${BUILD.version}` : `locales/${lang}.json`)
        .catch(e => {
            console.error('Failed to load locale:', e);
            return {};
        });
    // English is always the base so untranslated keys fall back to it
    // instead of showing the raw key.
    const [base, translated] = await Promise.all([
        BUILD.en || load('en'),
        currentLang === 'en' ? {} : load(currentLang)
    ]);
    loadedTranslations = Object.assign({}, base, translated);
}

function t(key) {
    return loadedTranslations[key] || key;
}
window.t = t;


const seriesDataMap = {
    'a-series': { data: [], manufacturer: 'Apple Silicon', label: 'A Series' },
    'm-series': { data: [], manufacturer: 'Apple Silicon', label: 'M Series' },
    'snapdragon-8': { data: [], manufacturer: 'Qualcomm', label: 'Snapdragon 8 Series' },
    'snapdragon-7': { data: [], manufacturer: 'Qualcomm', label: 'Snapdragon 7 Series' },
    'snapdragon-6': { data: [], manufacturer: 'Qualcomm', label: 'Snapdragon 6 Series' },
    'snapdragon-4': { data: [], manufacturer: 'Qualcomm', label: 'Snapdragon 4 Series' },
    'snapdragon-2': { data: [], manufacturer: 'Qualcomm', label: 'Snapdragon 2 Series' },
    'snapdragon-x': { data: [], manufacturer: 'Qualcomm', label: 'Snapdragon X Series' },
    'dimensity-9000': { data: [], manufacturer: 'MediaTek', label: 'Dimensity 9000 Series' },
    'dimensity-8000': { data: [], manufacturer: 'MediaTek', label: 'Dimensity 8000 Series' },
    'dimensity-7000': { data: [], manufacturer: 'MediaTek', label: 'Dimensity 7000 Series' },
    'dimensity-6000': { data: [], manufacturer: 'MediaTek', label: 'Dimensity 6000 Series' },
    'dimensity-1000': { data: [], manufacturer: 'MediaTek', label: 'Dimensity 1000 Series' },
    'dimensity-900': { data: [], manufacturer: 'MediaTek', label: 'Dimensity 900 series' },
    'dimensity-800': { data: [], manufacturer: 'MediaTek', label: 'Dimensity 800 series' },
    'dimensity-700': { data: [], manufacturer: 'MediaTek', label: 'Dimensity 700 series' },
    'helio-g': { data: [], manufacturer: 'MediaTek', label: 'Helio G Series' },
    'helio-x': { data: [], manufacturer: 'MediaTek', label: 'Helio X Series' },
    'helio-p': { data: [], manufacturer: 'MediaTek', label: 'Helio P Series' },
    'helio-a': { data: [], manufacturer: 'MediaTek', label: 'Helio A Series' },
    'kirin-9000': { data: [], manufacturer: 'HiSilicon', label: 'Kirin 9 series' },
    'kirin-800': { data: [], manufacturer: 'HiSilicon', label: 'Kirin 8 series' },
    'kirin-700': { data: [], manufacturer: 'HiSilicon', label: 'Kirin 7 series' },
    'kirin-600': { data: [], manufacturer: 'HiSilicon', label: 'Kirin 6 series' },
    'kirin-tablet': { data: [], manufacturer: 'HiSilicon', label: 'Tablet-only SoCs' },
    'kirin-past': { data: [], manufacturer: 'HiSilicon', label: 'pre-Kirins' },
    'exynos-2000': { data: [], manufacturer: 'Exynos', label: 'Exynos 2000 series' },
    'exynos-1000': { data: [], manufacturer: 'Exynos', label: 'Exynos 1000 series' },
    'exynos-900': { data: [], manufacturer: 'Exynos', label: 'Exynos 900 series' },
    'exynos-800': { data: [], manufacturer: 'Exynos', label: 'Exynos 800 series' },
    'exynos-9': { data: [], manufacturer: 'Exynos', label: 'Exynos 9 series' },
    'exynos-8': { data: [], manufacturer: 'Exynos', label: 'Exynos 8 series' },
    'exynos-7': { data: [], manufacturer: 'Exynos', label: 'Exynos 7 series' },
    'exynos-5': { data: [], manufacturer: 'Exynos', label: 'Exynos 5 series' },
    'exynos-4': { data: [], manufacturer: 'Exynos', label: 'Exynos 4 series' },
    'exynos-3': { data: [], manufacturer: 'Exynos', label: 'Exynos 3 series' },
    'tensor': { data: [], manufacturer: 'Google', label: 'Google Tensors' },
    'loongson-3a': { data: [], manufacturer: 'Loongson', label: '3A Series' },
    'unisoc': { data: [], manufacturer: 'Unisoc', label: 'Unisoc' },
    'xiaomi': { data: [], manufacturer: 'Xiaomi', label: 'Xiaomi' }
};

// Chip data lives in data/<series>.json and is fetched on demand.
const seriesLoadPromises = {};
function loadSeries(key) {
    const info = seriesDataMap[key];
    if (!info || info.loaded) return Promise.resolve();
    if (!seriesLoadPromises[key]) {
        seriesLoadPromises[key] = loadData(key)
            .then(chips => {
                // For sorting: a chip without a date goes next to the one above it in the file.
                // At the top of the file nothing is above it, so unreleased chips come first.
                let released = 1e6;
                info.data = chips.map(chip => {
                    released = releaseMonths(chip.releaseDate)?.[0] ?? released;
                    return { ...chip, manufacturer: info.manufacturer, seriesKey: key, released };
                });
                info.loaded = true;
            })
            .catch(err => {
                delete seriesLoadPromises[key];
                throw err;
            });
    }
    return seriesLoadPromises[key];
}

function loadAllSeries() {
    return Promise.all(Object.keys(seriesDataMap).map(loadSeries));
}

const allChips = () => Object.values(seriesDataMap).flatMap(info => info.data);

// Language Initialization
function initLang() {
    // Apply Language-Specific Classes for Smart Typography (e.g. Cyrillic for RU, see style.css)
    document.body.className = document.body.className.replace(/\blang-\S+/g, '');
    document.body.classList.add(`lang-${currentLang}`);
    document.documentElement.lang = languageTag(currentLang);

    // Translate Page Title
    if (document.title.includes('Compare') || document.title.includes('So sánh')) {
        document.title = `ReptDoc - ${t('compare_breadcrumb')}`;
    } else {
        document.title = t('welcome_title');
    }

    // Translate All Search Placeholders
    document.querySelectorAll('input[placeholder]').forEach(input => {
        const ph = input.placeholder.toLowerCase();
        if (ph.includes('search chips')) input.placeholder = t('search_placeholder');
        if (ph.includes('first soc')) input.placeholder = t('search_first');
        if (ph.includes('second soc')) input.placeholder = t('search_second');
    });

    // Translate Search Filter Dropdown
    const searchFilter = document.getElementById('search-filter');
    if (searchFilter) {
        const savedVal = searchFilter.value;
        searchFilter.querySelectorAll('option').forEach(opt => {
            const key = 'filter_' + opt.value;
            opt.textContent = t(key);
        });
        searchFilter.value = savedVal;
    }

    // Translate Compare Button in Top Bar
    document.querySelectorAll('.top-bar button').forEach(btn => {
        const text = btn.textContent.trim().toLowerCase();
        if (text === 'compare' || text === 'so sánh') {
            btn.textContent = t('compare_btn');
        }
    });


    const settingsLabel = document.querySelector('.settings-label');
    if (settingsLabel) settingsLabel.textContent = t('settings');

    const homeLabel = document.querySelector('.home-label');
    if (homeLabel) homeLabel.textContent = t('back_to_home');

    const changelogLabel = document.querySelector('.changelog-label');
    if (changelogLabel) changelogLabel.textContent = t('changelog');

    // Compare Page Statics
    const compareTitle = document.querySelector('.compare-header h1');
    if (compareTitle) compareTitle.textContent = t('compare_socs');
    const compareDesc = document.querySelector('.compare-header p');
    if (compareDesc) compareDesc.textContent = t('compare_desc');

    // Breadcrumbs on compare page
    const breadcrumbHome = document.querySelector('.breadcrumbs a[href="index.html"]');
    if (breadcrumbHome) breadcrumbHome.textContent = t('home');
    const breadcrumbCurrent = document.querySelector('.breadcrumbs .current');
    if (breadcrumbCurrent && document.getElementById('comparison-container')) {
        breadcrumbCurrent.textContent = t('compare_breadcrumb');
    }

    document.querySelectorAll('.remove-chip-btn').forEach(btn => btn.textContent = t('remove'));

    const langThemeLabel = document.querySelector('.lang-theme-btn-label');
    if (langThemeLabel) langThemeLabel.textContent = t('lang_theme_btn');

    const shareBtnText = document.getElementById('share-comparison');
    if (shareBtnText) {
        // The button has an icon and text, we only want to translate the text node
        const textNode = Array.from(shareBtnText.childNodes).find(node => node.nodeType === Node.TEXT_NODE && node.textContent.trim() !== '');
        if (textNode) {
            textNode.textContent = ' ' + (t('compare_share') || 'Share') + ' ';
        }
    }
}

window.changeLanguage = function (newLang) {
    if (newLang !== currentLang) {
        currentLang = newLang;
        localStorage.setItem('reptdoc_lang', currentLang);
        location.reload();
    }
};

function initSettings() {
    const settingsBtn = document.getElementById('nav-settings');
    if (!settingsBtn) return;

    settingsBtn.addEventListener('click', (e) => {
        e.preventDefault();
        showSettingsModal();
    });
}

const SETTINGS_LANGUAGES = [
    ['en', 'English', 'English'],
    ['vi', 'Tiếng Việt', 'Vietnamese'],
    ['id', 'Bahasa Indonesia', 'Indonesian'],
    ['tl', 'Tagalog', 'Filipino'],
    ['km', 'ភាសាខ្មែរ', 'Khmer'],
    ['ru', 'Русский', 'Russian'],
    ['ro', 'Română', 'Romanian'],
    ['de', 'Deutsch', 'German'],
    ['hu', 'Magyar', 'Hungarian'],
    ['zh_MO', '简体中文', 'Chinese (Simplified)'],
    ['hi', 'हिन्दी', 'Hindi'],
    ['arz', 'العربية (مصر)', 'Arabic (Egypt)'],
    ['ar_SA', 'العربية (السعودية)', 'Arabic (Saudi Arabia)'],
    ['bg', 'Български', 'Bulgarian'],
    ['tr', 'Türkçe', 'Turkish'],
    ['ml', 'മലയാളം', 'Malayalam'],
    ['pl', 'Polski', 'Polish'],
];

const ACCENT_SOLID_PRESETS = [
    ['#4CAF50', 'Green', '#4CAF50'],
    ['#2196F3', 'Blue', '#2196F3'],
    ['#9C27B0', 'Purple', '#9C27B0'],
    ['#FF5722', 'Deep Orange', '#FF5722'],
    ['#FFFFFF', 'White', '#FFFFFF'],
    ['#E91E63', 'Pink', '#E91E63'],
    ['#FFEB3B', 'Yellow', '#FFEB3B'],
    ['#B71C1C', 'Deep Red', 'linear-gradient(135deg, #C62828, #B71C1C)'],
];

const TRANS_FLAG_GRADIENT = 'linear-gradient(to bottom, #55CDFC 0%, #55CDFC 20%, #F7A8B8 20%, #F7A8B8 40%, #FFFFFF 40%, #FFFFFF 60%, #F7A8B8 60%, #F7A8B8 80%, #55CDFC 80%, #55CDFC 100%)';

// [value stored in reptdoc_accent, label, swatch background]
function getPrideAccentPresets() {
    return [['trans-pride', 'Trans', TRANS_FLAG_GRADIENT]].concat(
        Object.keys(PRIDE_THEMES).map(key => [`${key}-pride`, PRIDE_THEMES[key].label, prideFlagGradient(key, 'to bottom')])
    );
}

function showSettingsModal() {
    // Create modal if it doesn't exist
    let modal = document.getElementById('settings-modal');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'settings-modal';
        modal.className = 'modal-overlay';
        document.body.appendChild(modal);
    }

    // Get saved accent color or default
    const currentAccent = () => isTransPrideOn() ? 'trans-pride' : localStorage.getItem('reptdoc_accent') || '';
    const savedAccent = currentAccent() || '#E6C275';
    const isAccentEnabled = isTransPrideOn() || localStorage.getItem('reptdoc_accent_enabled') === 'true';
    const isLightMode = document.body.classList.contains('light-mode');
    const themePref = getThemePreference();
    const pridePresets = getPrideAccentPresets();
    const isPrideAccent = (value) => pridePresets.some(p => p[0] === value);

    // Swatch shown inside the custom colour picker
    let pickerSwatch = savedAccent;
    if (isPrideAccent(savedAccent)) pickerSwatch = pridePresets.find(p => p[0] === savedAccent)[2];
    else if (isLightMode && savedAccent.toUpperCase() === '#FFFFFF') pickerSwatch = '#000000';
    else if (!isLightMode && savedAccent === '#000000') pickerSwatch = '#FFFFFF';
    const pickerValue = /^#[0-9a-f]{6}$/i.test(pickerSwatch) ? pickerSwatch : '#55CDFC';

    // Determine the trans awareness date label (display-only decorative)
    let transDateLabel = '';
    if (typeof isTransAwarenessDate === 'function' && isTransAwarenessDate()) {
        const now = new Date();
        const month = now.getMonth();
        const day = now.getDate();
        if (month === 2) transDateLabel = 'Happy Trans Day of Visibility! 🏳️‍⚧️';
        else if (day === 20) transDateLabel = 'Transgender Day of Remembrance 🕯️';
        else transDateLabel = 'Transgender Awareness Week 🏳️‍⚧️';
    }

    const languages = SETTINGS_LANGUAGES.slice();
    if (currentLang === 'de@informal') languages.push(['de@informal', 'Bayerisch', 'Bavarian']);

    const modePreview = (mode) => `
            <span class="mode-preview mode-preview-${mode}" aria-hidden="true">
                <span class="mode-preview-sidebar"></span>
                <span class="mode-preview-main">
                    <span class="mode-preview-title"></span>
                    <span class="mode-preview-line"></span>
                    <span class="mode-preview-line short"></span>
                    <span class="mode-preview-pill"></span>
                </span>
            </span>`;
    const modeIcons = { system: 'brightness_auto', dark: 'dark_mode', light: 'light_mode' };
    // The system tile shows the dark preview with the light one over its lower-right half
    const modeOption = (mode, active) => `
        <button type="button" class="mode-option${active ? ' active' : ''}" data-mode="${mode}" role="radio" aria-checked="${active}">
            ${mode === 'system' ? `<span class="mode-preview mode-preview-system" aria-hidden="true">${modePreview('dark')}${modePreview('light')}</span>` : modePreview(mode)}
            <span class="mode-option-label">
                <span class="material-icons-round" aria-hidden="true" translate="no">${modeIcons[mode]}</span>
                <span class="mode-option-name">${escapeHtml(t(`${mode}_mode`))}</span>
                <span class="material-icons-round mode-option-check" aria-hidden="true" translate="no">check_circle</span>
            </span>
        </button>`;

    const swatch = ([value, label, background], extraClass) => `
        <button type="button" class="accent-preset${extraClass || ''}" data-color="${value}" style="background: ${background};" title="${escapeHtml(label)}" aria-label="${escapeHtml(label)}" aria-pressed="false" ${isAccentEnabled ? '' : 'disabled'}>
            <span class="material-icons-round accent-preset-check" aria-hidden="true" translate="no">check</span>
        </button>`;

    modal.innerHTML = `
        <div class="modal-content settings-content" role="dialog" aria-modal="true" aria-labelledby="settings-title">
            <div class="modal-header settings-header">
                <div class="settings-heading">
                    <span class="material-icons-round settings-heading-icon" aria-hidden="true" translate="no">tune</span>
                    <div>
                        <h2 id="settings-title">${escapeHtml(t('settings'))}</h2>
                        <p class="settings-subtitle">${escapeHtml(t('lang_theme_btn'))}</p>
                    </div>
                </div>
                <button class="btn-icon modal-close-btn" data-action="closeWindow" aria-label="${escapeHtml(t('close'))}">
                    <span class="material-icons-round" aria-hidden="true" translate="no">close</span>
                </button>
            </div>
            <div class="modal-body settings-body">
                ${transDateLabel ? `<div class="settings-banner"><span class="settings-banner-flag" style="background: ${TRANS_FLAG_GRADIENT};"></span>${transDateLabel}</div>` : ''}

                <section class="settings-section">
                    <h3 class="settings-section-title"><span class="material-icons-round" aria-hidden="true" translate="no">contrast</span>${escapeHtml(t('theme_title'))}</h3>
                    <div class="mode-picker" role="radiogroup" aria-label="${escapeHtml(t('theme_title'))}">
                        ${modeOption('system', themePref === 'system')}
                        ${modeOption('dark', themePref === 'dark')}
                        ${modeOption('light', themePref === 'light')}
                    </div>
                </section>

                <section class="settings-section">
                    <div class="settings-section-row">
                        <div>
                            <h3 class="settings-section-title"><span class="material-icons-round" aria-hidden="true" translate="no">palette</span>${escapeHtml(t('accent_color'))}</h3>
                            <p class="setting-desc">${escapeHtml(t('accent_color_desc'))}</p>
                        </div>
                        <label class="toggle-switch" title="${escapeHtml(t('accent_color'))}">
                            <input type="checkbox" id="accent-toggle" ${isAccentEnabled ? 'checked' : ''} aria-label="${escapeHtml(t('accent_color'))}">
                            <span class="toggle-slider"></span>
                        </label>
                    </div>
                    <div class="accent-presets${isAccentEnabled ? '' : ' is-disabled'}">
                        <div class="swatch-group-label">${escapeHtml(t('accent_colors'))}<span class="swatch-current" id="accent-current"></span></div>
                        <div class="swatch-row">
                            <label class="custom-color-picker" title="${escapeHtml(t('accent_custom'))}">
                                <span id="accent-preview" style="background: ${pickerSwatch};"></span>
                                <input type="color" id="accent-picker" value="${pickerValue}" ${!isAccentEnabled ? 'disabled' : ''} aria-label="${escapeHtml(t('accent_custom'))}">
                                <span class="material-icons-round picker-icon" aria-hidden="true" translate="no">colorize</span>
                            </label>
                            ${ACCENT_SOLID_PRESETS.map(p => swatch(p)).join('')}
                        </div>
                        <div class="swatch-group-label">${escapeHtml(t('accent_pride'))}</div>
                        <div class="swatch-row">
                            ${pridePresets.map(p => swatch(p, ' accent-preset-flag')).join('')}
                        </div>
                    </div>
                </section>

                <section class="settings-section">
                    <h3 class="settings-section-title"><span class="material-icons-round" aria-hidden="true" translate="no">translate</span>${escapeHtml(t('language'))}</h3>
                    <div class="lang-grid" role="radiogroup" aria-label="${escapeHtml(t('language'))}">
                        ${languages.map(([code, native, english]) => `
                            <button type="button" class="lang-option${code === currentLang ? ' active' : ''}" data-lang="${code}" role="radio" aria-checked="${code === currentLang}" lang="${languageTag(code)}">
                                <span class="lang-option-text">
                                    <span class="lang-option-native">${escapeHtml(native)}</span>
                                    <span class="lang-option-english">${escapeHtml(english)}</span>
                                </span>
                                <span class="material-icons-round lang-option-check" aria-hidden="true" translate="no">check_circle</span>
                            </button>`).join('')}
                    </div>
                </section>
            </div>
        </div>
    `;

    showWindow(modal, modal.querySelector('.modal-close-btn'));

    // Tab goes to the chosen theme and language, the arrow keys to the others
    modal.querySelectorAll('[role="radiogroup"]').forEach(group => {
        const options = [...group.querySelectorAll('[role="radio"]')];
        const reachable = option => options.forEach(o => { o.tabIndex = o === option ? 0 : -1; });
        reachable(options.find(o => o.classList.contains('active')) || options[0]);
        group.addEventListener('focusin', (e) => reachable(e.target));
        group.addEventListener('keydown', (e) => {
            const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
            if (!step) return;
            e.preventDefault();
            options[(options.indexOf(e.target) + step + options.length) % options.length].focus();
        });
    });

    // Theme mode tiles
    const syncModeTiles = () => {
        const pref = getThemePreference();
        modal.querySelectorAll('.mode-option').forEach(btn => {
            const active = btn.dataset.mode === pref;
            btn.classList.toggle('active', active);
            btn.setAttribute('aria-checked', active);
        });
    };
    modal.querySelectorAll('.mode-option').forEach(btn => {
        btn.addEventListener('click', () => {
            window.setThemePreference(btn.dataset.mode);
            syncModeTiles();
        });
    });

    // Language tiles (changeLanguage reloads the page)
    modal.querySelectorAll('.lang-option').forEach(btn => {
        btn.addEventListener('click', () => {
            modal.querySelectorAll('.lang-option').forEach(b => {
                b.classList.toggle('active', b === btn);
                b.setAttribute('aria-checked', b === btn);
            });
            window.changeLanguage(btn.dataset.lang);
        });
    });

    // Handle accent toggle
    const accentToggle = document.getElementById('accent-toggle');
    const accentPicker = document.getElementById('accent-picker');
    const accentPreview = document.getElementById('accent-preview');
    const accentPresets = modal.querySelector('.accent-presets');
    const accentCurrent = document.getElementById('accent-current');
    const customPicker = modal.querySelector('.custom-color-picker');

    // Ring the selected swatch and name it next to the "Colors" label
    const markSelectedAccent = () => {
        const enabled = accentToggle.checked;
        const value = currentAccent();
        let label = '';
        let matched = false;
        modal.querySelectorAll('.accent-preset').forEach(btn => {
            const selected = enabled && btn.dataset.color.toUpperCase() === value.toUpperCase();
            btn.classList.toggle('selected', selected);
            btn.setAttribute('aria-pressed', selected);
            if (selected) { label = btn.title; matched = true; }
        });
        // The site's own gold is the default, not a custom pick
        const isCustom = enabled && !matched && /^#[0-9a-f]{6}$/i.test(value) && value.toUpperCase() !== '#E6C275';
        customPicker.classList.toggle('selected', isCustom);
        if (isCustom) label = `${t('accent_custom')} · ${value.toUpperCase()}`;
        accentCurrent.textContent = label;
    };

    accentToggle.addEventListener('change', (e) => {
        const enabled = e.target.checked;
        // Switched on by the date, not by hand: remember it, so switching back on brings it back
        if (!enabled && isTransPrideOn()) localStorage.setItem('reptdoc_accent', 'trans-pride');
        localStorage.setItem('reptdoc_accent_enabled', enabled);

        accentPicker.disabled = !enabled;
        modal.querySelectorAll('.accent-preset').forEach(btn => { btn.disabled = !enabled; });
        accentPresets.classList.toggle('is-disabled', !enabled);

        if (enabled) {
            const saved = localStorage.getItem('reptdoc_accent');
            if (saved === 'trans-pride') {
                applyTransPrideTheme();
                localStorage.setItem('reptdoc_trans_pride', 'true');
            } else if (getActivePrideKey()) {
                applyPrideTheme(getActivePrideKey());
                localStorage.setItem('reptdoc_trans_pride', 'false');
            } else {
                if (!saved) localStorage.setItem('reptdoc_accent', accentPicker.value);
                applyCustomAccent(accentPicker.value);
                localStorage.setItem('reptdoc_trans_pride', 'false');
            }
        } else {
            removeCustomAccent();
            removeTransPrideTheme();
            localStorage.setItem('reptdoc_trans_pride', 'false');
        }
        markSelectedAccent();
    });

    // Handle color picker change
    accentPicker.addEventListener('input', (e) => {
        const color = e.target.value;
        localStorage.setItem('reptdoc_accent_enabled', 'true');
        localStorage.setItem('reptdoc_accent', color);
        localStorage.setItem('reptdoc_trans_pride', 'false');
        accentPreview.style.background = color;
        removeTransPrideTheme();
        applyCustomAccent(color);
        markSelectedAccent();
    });

    // Handle preset buttons
    modal.querySelectorAll('.accent-preset').forEach(btn => {
        btn.addEventListener('click', () => {
            const color = btn.dataset.color;
            localStorage.setItem('reptdoc_accent_enabled', 'true');
            localStorage.setItem('reptdoc_accent', color);

            if (color === 'trans-pride') {
                localStorage.setItem('reptdoc_trans_pride', 'true');
                accentPreview.style.background = TRANS_FLAG_GRADIENT;
                applyTransPrideTheme();
            } else if (color.endsWith('-pride') && PRIDE_THEMES[color.slice(0, -6)]) {
                const key = color.slice(0, -6);
                localStorage.setItem('reptdoc_trans_pride', 'false');
                accentPreview.style.background = prideFlagGradient(key, 'to bottom');
                removeTransPrideTheme();
                applyPrideTheme(key);
            } else {
                localStorage.setItem('reptdoc_trans_pride', 'false');
                const isLight = document.body.classList.contains('light-mode');
                let displayColor = color;
                if (isLight && color.toUpperCase() === '#FFFFFF') displayColor = '#000000';
                else if (!isLight && color === '#000000') displayColor = '#FFFFFF';

                accentPicker.value = (color === '#FFFFFF' || color === '#000000') ? displayColor : color;
                accentPreview.style.background = displayColor;
                removeTransPrideTheme();
                applyCustomAccent(color);
            }
            markSelectedAccent();
        });
    });

    markSelectedAccent();
}

function initChangelog() {
    const changelogBtn = document.getElementById('nav-changelog');
    if (!changelogBtn) return;

    changelogBtn.addEventListener('click', (e) => {
        e.preventDefault();
        showChangelogModal();
    });
}

function showChangelogModal() {
    let modal = document.getElementById('changelog-modal');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'changelog-modal';
        modal.className = 'modal-overlay';
        document.body.appendChild(modal);
    }

    let changelogHtml = '<div class="changelog-timeline">';
    changelogData.forEach(item => {
        changelogHtml += `
            <div class="changelog-item">
                <div class="changelog-marker"></div>
                <div class="changelog-content-wrap">
                    <div class="changelog-header">
                        <span class="changelog-version-badge">${item.version}</span>
                        <span class="changelog-date">${item.date}</span>
                    </div>
                    <ul class="changelog-list">
                        ${(item.changes[currentLang] || item.changes['en']).map(change => `<li>${change}</li>`).join('')}
                    </ul>
                </div>
            </div>
        `;
    });
    changelogHtml += '</div>';

    modal.innerHTML = `
        <div class="modal-content settings-content" role="dialog" aria-modal="true" aria-labelledby="changelog-title">
            <div class="modal-header">
                <h2 id="changelog-title">${t('changelog')}</h2>
                <button class="btn-icon modal-close-btn" data-action="closeWindow" aria-label="${escapeHtml(t('close'))}">
                    <span class="material-icons-round" aria-hidden="true" translate="no">close</span>
                </button>
            </div>
            <div class="modal-body" tabindex="0" role="region" aria-labelledby="changelog-title">
                ${changelogHtml}
            </div>
        </div>
    `;

    showWindow(modal, modal.querySelector('.modal-body')); // so the arrow keys scroll it
}

// Render Welcome Page
function renderWelcomePage() {
    currentSeries = null;
    const container = document.getElementById('soc-table-container');
    document.title = t('welcome_title');
    highlightSeries(null);

    // Update Breadcrumbs
    const breadcrumbs = document.querySelector('.breadcrumbs');
    if (breadcrumbs) {
        breadcrumbs.innerHTML = `
            <span>${t('home')}</span>
            <span class="material-icons-round separator" aria-hidden="true" translate="no">chevron_right</span>
            <span class="current">${t('welcome')}</span>
        `;
    }

    container.innerHTML = `
        <div class="welcome-container">
            <div class="welcome-hero">
                <h1 class="welcome-title">${t('welcome_title')}</h1>
                <p class="welcome-subtitle">${t('welcome_subtitle')}</p>
            </div>
            
            <div class="welcome-actions" style="display: flex; justify-content: center; gap: 12px; margin-bottom: 32px; flex-wrap: wrap; padding: 0 16px;">
                <a class="btn-contained" href="compare.html" style="display: flex; align-items: center; gap: 8px; padding: 10px 24px; min-height: 44px; height: auto; border-radius: 999px; box-shadow: 0 4px 12px rgba(0,0,0,0.2); white-space: normal; text-align: center; justify-content: center; flex: 0 1 auto; max-width: 100%;">
                    <span class="material-icons-round" style="font-size: 20px; flex-shrink: 0;" aria-hidden="true" translate="no">compare_arrows</span>
                    <span style="font-weight: 600;">${t('compare_btn') || 'Compare'}</span>
                </a>
                <button class="btn-contained" data-action="openSettings" style="display: flex; align-items: center; gap: 8px; padding: 10px 24px; min-height: 44px; height: auto; border-radius: 999px; box-shadow: 0 4px 12px rgba(0,0,0,0.2); white-space: normal; text-align: center; justify-content: center; flex: 0 1 auto; max-width: 100%;">
                    <div style="display: flex; gap: 2px; flex-shrink: 0;">
                        <span class="material-icons-round" style="font-size: 20px;" aria-hidden="true" translate="no">translate</span>
                        <span class="material-icons-round" id="theme-icon" style="font-size: 20px;" aria-hidden="true" translate="no">dark_mode</span>
                    </div>
                    <span style="font-weight: 600;">${t('lang_theme_btn') || 'Language & Theme'}</span>
                </button>
                <button class="btn-contained" data-action="openChangelog" style="display: flex; align-items: center; gap: 8px; padding: 10px 24px; min-height: 44px; height: auto; border-radius: 999px; box-shadow: 0 4px 12px rgba(0,0,0,0.2); white-space: normal; text-align: center; justify-content: center; flex: 0 1 auto; max-width: 100%;">
                    <span class="material-icons-round" style="font-size: 20px; flex-shrink: 0;" aria-hidden="true" translate="no">history</span>
                    <span style="font-weight: 600;">${t('changelog') || 'Changelog'}</span>
                </button>
            </div>

            <div class="welcome-credits" style="margin: 0 auto 48px; padding: 24px 32px; background: var(--md-sys-color-surface-variant); border: 2px solid var(--md-sys-color-primary); border-radius: 24px; text-align: center; max-width: 800px; box-shadow: 0 16px 40px -8px rgba(0,0,0,0.15);">
                <h2 style="display: flex; align-items: center; justify-content: center; gap: 12px; font-size: 22px; font-weight: 700; margin-bottom: 12px; color: var(--md-sys-color-on-surface);">
                    <span class="material-icons-round" style="color: var(--md-sys-color-primary); font-size: 28px;" aria-hidden="true" translate="no">volunteer_activism</span> 
                    ${t('translation_credits') || 'Translation credits 💖'}
                </h2>
                <p style="color: var(--md-sys-color-on-surface-variant); margin-bottom: 24px; font-size: 16px;">
                    ${t('translation_desc') || 'Massive thanks to our community translators! Want to help translate ReptDoc into your language?'}
                </p>
                <div style="display: flex; flex-wrap: wrap; justify-content: center; gap: 12px; margin-bottom: 28px;">
                    <div style="background: rgba(128, 128, 128, 0.1); border: 1px solid rgba(128, 128, 128, 0.2); padding: 8px 16px; border-radius: 12px; display: flex; align-items: center; gap: 12px;">
                        <img src="assets/flags/hu.png" loading="lazy" width="20" style="border-radius: 2px; filter: drop-shadow(0 2px 4px rgba(0,0,0,0.1));" alt="Magyar">
                        <span style="font-weight: 600; color: var(--md-sys-color-primary);">Magyar</span>
                        <span style="color: var(--md-sys-color-on-surface-variant);">mackovaok (Kris)</span>
                    </div>
                    <div style="background: rgba(128, 128, 128, 0.1); border: 1px solid rgba(128, 128, 128, 0.2); padding: 8px 16px; border-radius: 12px; display: flex; align-items: center; gap: 12px;">
                        <img src="assets/flags/in.png" loading="lazy" width="20" style="border-radius: 2px; filter: drop-shadow(0 2px 4px rgba(0,0,0,0.1));" alt="हिन्दी">
                        <span style="font-weight: 600; color: var(--md-sys-color-primary);">हिन्दी</span>
                        <a href="https://github.com/Egapboi" target="_blank" style="color: var(--md-sys-color-on-surface-variant); text-decoration: none; display: flex; align-items: center; gap: 4px;">egapboi <svg style="width: 14px; height: 14px; fill: currentColor;" viewBox="0 0 24 24"><path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12"/></svg></a>
                    </div>
                    <div style="background: rgba(128, 128, 128, 0.1); border: 1px solid rgba(128, 128, 128, 0.2); padding: 8px 16px; border-radius: 12px; display: flex; align-items: center; gap: 12px;">
                        <img src="assets/flags/cn.png" loading="lazy" width="20" style="border-radius: 2px; filter: drop-shadow(0 2px 4px rgba(0,0,0,0.1));" alt="简体中文">
                        <span style="font-weight: 600; color: var(--md-sys-color-primary);">简体中文</span>
                        <span style="color: var(--md-sys-color-on-surface-variant);">syobe</span>
                    </div>
                    <div style="background: rgba(128, 128, 128, 0.1); border: 1px solid rgba(128, 128, 128, 0.2); padding: 8px 16px; border-radius: 12px; display: flex; align-items: center; gap: 12px;">
                        <img src="assets/flags/kh.png" loading="lazy" width="20" style="border-radius: 2px; filter: drop-shadow(0 2px 4px rgba(0,0,0,0.1));" alt="ភាសាខ្មែر">
                        <span style="font-weight: 600; color: var(--md-sys-color-primary);">ភាសាខ្មែរ</span>
                        <span style="color: var(--md-sys-color-on-surface-variant);">Kenzi</span>
                    </div>
                    <div style="background: rgba(128, 128, 128, 0.1); border: 1px solid rgba(128, 128, 128, 0.2); padding: 8px 16px; border-radius: 12px; display: flex; align-items: center; gap: 12px;">
                        <img src="assets/flags/ph.png" loading="lazy" width="20" style="border-radius: 2px; filter: drop-shadow(0 2px 4px rgba(0,0,0,0.1));" alt="Tagalog">
                        <span style="font-weight: 600; color: var(--md-sys-color-primary);">Tagalog</span>
                        <span style="color: var(--md-sys-color-on-surface-variant);">Riley</span>
                    </div>
                    <button type="button" style="background: rgba(128, 128, 128, 0.1); border: 1px solid rgba(128, 128, 128, 0.2); padding: 8px 16px; border-radius: 12px; display: flex; align-items: center; gap: 12px; height: auto; font: inherit; letter-spacing: inherit;" data-action="toggleBayerisch">
                        ${currentLang === 'de@informal' ?
            `<svg viewBox="0 0 72 72" style="width: 28px; height: 22px; border-radius: 2px; filter: drop-shadow(0 2px 4px rgba(0,0,0,0.1));" version="1.1" xmlns="http://www.w3.org/2000/svg">
                                <g id="color"><rect x="5" y="17" width="62" height="38" fill="#fff"/><path transform="translate(6,18)" fill="#61B2E4" d="M 57.81375,0 L 44.5425,0 60,34.2 60,36 47.5425,36 31.27125,0 18,0 34.27125,36 21,36 9,9.45 0,7.155 0,18.9 7.72875,36 21,36 0,30.645 0,18.9 60,34.2 60,22.455 9,9.45 4.72875,0 18,0 60,10.71 60,4.8375 z"/></g>
                                <g id="line"><path fill="none" stroke="#000" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M67 17H5V55H67V17Z"/></g>
                            </svg>` :
            `<img src="assets/flags/de.png" loading="lazy" width="28" style="border-radius: 2px; filter: drop-shadow(0 2px 4px rgba(0,0,0,0.1));" alt="Deutsch">`
        }
                        <span style="font-weight: 600; color: var(--md-sys-color-primary);">${currentLang === 'de@informal' ? 'Bayerisch' : 'Deutsch'}</span>
                        <span style="color: var(--md-sys-color-on-surface-variant);">SnitchPikachu</span>
                    </button>
                    <div style="background: rgba(128, 128, 128, 0.1); border: 1px solid rgba(128, 128, 128, 0.2); padding: 8px 16px; border-radius: 12px; display: flex; align-items: center; gap: 12px;">
                        <img src="assets/flags/ro.png" loading="lazy" width="20" style="border-radius: 2px; filter: drop-shadow(0 2px 4px rgba(0,0,0,0.1));" alt="Română">
                        <span style="font-weight: 600; color: var(--md-sys-color-primary);">Română</span>
                        <span style="color: var(--md-sys-color-on-surface-variant);">fro0st</span>
                    </div>
                    <div style="background: rgba(128, 128, 128, 0.1); border: 1px solid rgba(128, 128, 128, 0.2); padding: 8px 16px; border-radius: 12px; display: flex; align-items: center; gap: 12px;">
                        <img src="assets/flags/ru.png" loading="lazy" width="20" style="border-radius: 2px; filter: drop-shadow(0 2px 4px rgba(0,0,0,0.1));" alt="Русский">
                        <span style="font-weight: 600; color: var(--md-sys-color-primary);">Русский</span>
                        <span style="color: var(--md-sys-color-on-surface-variant);">fro0st, MaxSpec</span>
                    </div>
                    <div style="background: rgba(128, 128, 128, 0.1); border: 1px solid rgba(128, 128, 128, 0.2); padding: 8px 16px; border-radius: 12px; display: flex; align-items: center; gap: 12px;">
                        <img src="assets/flags/id.png" loading="lazy" width="20" style="border-radius: 2px; filter: drop-shadow(0 2px 4px rgba(0,0,0,0.1));" alt="Bahasa Indonesia">
                        <span style="font-weight: 600; color: var(--md-sys-color-primary);">Bahasa Indonesia</span>
                        <a href="https://bsky.app/profile/edibletomb.bsky.social" target="_blank" style="color: var(--md-sys-color-on-surface-variant); text-decoration: none; display: flex; align-items: center; gap: 4px;">edibletomb <svg style="width: 14px; height: 14px; fill: currentColor;" viewBox="0 0 600 531"><path d="m135.72 44.03c66.496 49.921 138.02 151.14 164.28 205.46 26.262-54.316 97.782-155.54 164.28-205.46 47.98-36.021 125.72-63.892 125.72 24.795 0 17.712-10.155 148.79-16.111 170.07-20.703 73.984-96.144 92.854-163.25 81.433 117.3 19.964 147.14 86.092 82.697 152.22-122.39 125.59-175.91-31.511-189.63-71.766-2.514-7.3797-3.6904-10.832-3.7077-7.8964-0.0174-2.9357-1.1937 0.51669-3.7077 7.8964-13.714 40.255-67.233 197.36-189.63 71.766-64.444-66.128-34.605-132.26 82.697-152.22-67.108 11.421-142.55-7.4491-163.25-81.433-5.9562-21.282-16.111-152.36-16.111-170.07 0-88.687 77.742-60.816 125.72-24.795z"/></svg></a>
                    </div>
                    <div style="background: rgba(128, 128, 128, 0.1); border: 1px solid rgba(128, 128, 128, 0.2); padding: 8px 16px; border-radius: 12px; display: flex; align-items: center; gap: 12px;">
                        <img src="assets/flags/eg.png" loading="lazy" width="20" style="border-radius: 2px; filter: drop-shadow(0 2px 4px rgba(0,0,0,0.1));" alt="العربية (مصر)">
                        <span style="font-weight: 600; color: var(--md-sys-color-primary);">العربية (مصر)</span>
                        <span style="color: var(--md-sys-color-on-surface-variant);">1x0</span>
                    </div>
                    <div style="background: rgba(128, 128, 128, 0.1); border: 1px solid rgba(128, 128, 128, 0.2); padding: 8px 16px; border-radius: 12px; display: flex; align-items: center; gap: 12px;">
                        <img src="assets/flags/sa.png" loading="lazy" width="20" style="border-radius: 2px; filter: drop-shadow(0 2px 4px rgba(0,0,0,0.1));" alt="العربية (السعودية)">
                        <span style="font-weight: 600; color: var(--md-sys-color-primary);">العربية (السعودية)</span>
                        <a href="https://www.instagram.com/1gzzt/" target="_blank" style="color: var(--md-sys-color-on-surface-variant); text-decoration: none; display: flex; align-items: center; gap: 4px;">ryan<svg style="width: 14px; height: 14px; fill: currentColor;" viewBox="0 0 24 24"><path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zm0-2.163c-3.259 0-3.667.014-4.947.072-4.358.2-6.78 2.618-6.98 6.98-.059 1.281-.073 1.689-.073 4.948 0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98-1.281-.059-1.69-.073-4.949-.073zm0 5.838c-3.403 0-6.162 2.759-6.162 6.162s2.759 6.163 6.162 6.163 6.162-2.759 6.162-6.163-2.759-6.162-6.162-6.162zm0 10.162c-2.209 0-4-1.791-4-4s1.791-4 4-4 4 1.791 4 4-1.791 4-4 4zm6.406-11.845c-.796 0-1.441.645-1.441 1.44s.645 1.44 1.441 1.44c.795 0 1.439-.645 1.439-1.44s-.644-1.44-1.439-1.44z"/></svg></a>
                    </div>
                    <div style="background: rgba(128, 128, 128, 0.1); border: 1px solid rgba(128, 128, 128, 0.2); padding: 8px 16px; border-radius: 12px; display: flex; align-items: center; gap: 12px;">
                        <img src="assets/flags/bg.png" loading="lazy" width="20" style="border-radius: 2px; filter: drop-shadow(0 2px 4px rgba(0,0,0,0.1));" alt="Български">
                        <span style="font-weight: 600; color: var(--md-sys-color-primary);">Български</span>
                        <button type="button" style="color: var(--md-sys-color-on-surface-variant); cursor: pointer; display: flex; align-items: center; gap: 4px; transition: color 0.2s; height: auto; padding: 0; background: none; border-radius: 4px; font: inherit; letter-spacing: inherit;" class="hoverable-link" data-action="copyText" data-copy="dumbass.cat" data-toast="Discord copied: dumbass.cat">Lyuuu <svg style="width: 14px; height: 14px; fill: currentColor;" viewBox="0 0 24 24"><path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028 14.09 14.09 0 0 0 1.226-1.994.076.076 0 0 0-.041-.106 13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128c.126-.094.252-.192.372-.29a.074.074 0 0 1 .077-.01c3.927 1.793 8.18 1.793 12.061 0a.074.074 0 0 1 .077.01c.12.098.246.196.373.29a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.874.894.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.078.078 0 0 0 .031-.055c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.03zM8.02 15.33c-1.182 0-2.156-1.085-2.156-2.419 0-1.333.956-2.419 2.156-2.419 1.21 0 2.176 1.096 2.156 2.419 0 1.334-.945 2.419-2.156 2.419zm7.974 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.419 0 1.334-.946 2.419-2.157 2.419z"/></svg></button>
                    </div>
                    <div style="background: rgba(128, 128, 128, 0.1); border: 1px solid rgba(128, 128, 128, 0.2); padding: 8px 16px; border-radius: 12px; display: flex; align-items: center; gap: 12px;">
                        <img src="assets/flags/tr.png" loading="lazy" width="20" style="border-radius: 2px; filter: drop-shadow(0 2px 4px rgba(0,0,0,0.1));" alt="Türkçe">
                        <span style="font-weight: 600; color: var(--md-sys-color-primary);">Türkçe</span>
                        <button type="button" style="color: var(--md-sys-color-on-surface-variant); cursor: pointer; display: flex; align-items: center; gap: 4px; transition: color 0.2s; height: auto; padding: 0; background: none; border-radius: 4px; font: inherit; letter-spacing: inherit;" class="hoverable-link" data-action="copyText" data-copy="emitra" data-toast="Discord copied: emitra">emitra <svg style="width: 14px; height: 14px; fill: currentColor;" viewBox="0 0 24 24"><path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028 14.09 14.09 0 0 0 1.226-1.994.076.076 0 0 0-.041-.106 13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128c.126-.094.252-.192.372-.29a.074.074 0 0 1 .077-.01c3.927 1.793 8.18 1.793 12.061 0a.074.074 0 0 1 .077.01c.12.098.246.196.373.29a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.874.894.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .031-.055c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.03zM8.02 15.33c-1.182 0-2.156-1.085-2.156-2.419 0-1.333.956-2.419 2.156-2.419 1.21 0 2.176 1.096 2.156 2.419 0 1.334-.945 2.419-2.156 2.419zm7.974 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.419 0 1.334-.946 2.419-2.157 2.419z"/></svg></button>
                    </div>
                    <div style="background: rgba(128, 128, 128, 0.1); border: 1px solid rgba(128, 128, 128, 0.2); padding: 8px 16px; border-radius: 12px; display: flex; align-items: center; gap: 12px;">
                        <img src="assets/flags/in.png" loading="lazy" width="20" style="border-radius: 2px; filter: drop-shadow(0 2px 4px rgba(0,0,0,0.1));" alt="മലയാളം">
                        <span style="font-weight: 600; color: var(--md-sys-color-primary);">മലയാളം</span>
                        <button type="button" style="color: var(--md-sys-color-on-surface-variant); cursor: pointer; display: flex; align-items: center; gap: 4px; transition: color 0.2s; height: auto; padding: 0; background: none; border-radius: 4px; font: inherit; letter-spacing: inherit;" class="hoverable-link" data-action="copyText" data-copy="daemonxyz" data-toast="Discord copied: daemonxyz">Junkler <svg style="width: 14px; height: 14px; fill: currentColor;" viewBox="0 0 24 24"><path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028 14.09 14.09 0 0 0 1.226-1.994.076.076 0 0 0-.041-.106 13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128c.126-.094.252-.192.372-.29a.074.074 0 0 1 .077-.01c3.927 1.793 8.18 1.793 12.061 0a.074.074 0 0 1 .077.01c.12.098.246.196.373.29a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.874.894.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .031-.055c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.03zM8.02 15.33c-1.182 0-2.156-1.085-2.156-2.419 0-1.333.956-2.419 2.156-2.419 1.21 0 2.176 1.096 2.156 2.419 0 1.334-.945 2.419-2.156 2.419zm7.974 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.419 0 1.334-.946 2.419-2.157 2.419z"/></svg></button>
                    </div>
                    <div style="background: rgba(128, 128, 128, 0.1); border: 1px solid rgba(128, 128, 128, 0.2); padding: 8px 16px; border-radius: 12px; display: flex; align-items: center; gap: 12px;">
                        <img src="assets/flags/pl.png" loading="lazy" width="20" style="border-radius: 2px; filter: drop-shadow(0 2px 4px rgba(0,0,0,0.1));" alt="Polski">
                        <span style="font-weight: 600; color: var(--md-sys-color-primary);">Polski</span>
                        <span style="color: var(--md-sys-color-on-surface-variant);">abys</span>
                    </div>
                </div>
                <a class="btn-contained" href="https://hosted.weblate.org/projects/reptdoc/" target="_blank" rel="noopener" style="margin: 0 auto; display: inline-flex; align-items: center; gap: 8px; font-size: 15px; padding: 10px 24px; border-radius: 999px;">
                    ${t('translation_join') || 'Join us on Weblate'}
                    <span class="material-icons-round" style="font-size: 18px;" aria-hidden="true" translate="no">open_in_new</span>
                </a>
            </div>
        </div>
    `;
    window.syncThemeIcon?.();
}

// Switch series and re-render table
async function switchSeries(series) {
    currentSeries = series;
    const seriesInfo = seriesDataMap[series];
    document.title = `ReptDoc - ${seriesInfo.label}`;
    highlightSeries(series);
    updateBreadcrumb(seriesInfo.manufacturer, seriesInfo.label);
    try {
        await loadSeries(series);
    } catch (e) {
        console.error(e);
        if (currentSeries === series) showLoadError();
        return;
    }
    // The user may have gone elsewhere or searched while the data was loading
    if (currentSeries !== series || lastSearch) return;
    renderTable(seriesInfo.data);
}

function showLoadError() {
    document.getElementById('soc-table-container').textContent = 'Failed to load chip data. Please try again.';
}

// Mark a series in the menu, or none for the home page and search results
function highlightSeries(series) {
    document.querySelectorAll('.nav-item').forEach(item => {
        const active = !!series && item.dataset.series === series;
        item.classList.toggle('active', active);
        if (active) item.setAttribute('aria-current', 'page');
        else item.removeAttribute('aria-current');
    });
}

// Every series has its own address (index.html#snapdragon-8), so reloading, going back, sharing a
// link and opening one in a new tab all work
function seriesFromAddress() {
    const key = location.hash.slice(1);
    return Object.keys(seriesDataMap).includes(key) ? key : null;
}

// Show what the address says
function showPage() {
    scrollToTop();
    const series = seriesFromAddress();
    if (series) {
        revealInMenu(series);
        switchSeries(series);
    } else {
        renderWelcomePage();
    }
}

// Go to a series, or to the home page with null
function openPage(series) {
    if (series !== seriesFromAddress()) {
        history.pushState(null, '', series ? `#${series}` : location.pathname + location.search);
    }
    clearSearch();
    showPage();
}

function scrollToTop() {
    const scroller = document.querySelector('.content-scroll-area');
    if (scroller) scroller.scrollTop = 0;
}

// Open the menu group a series is in, for when it wasn't picked from the menu
function revealInMenu(series) {
    const item = document.querySelector(`.nav-item[data-series="${series}"]`);
    const group = item && item.closest('.nav-group');
    if (!group || group.classList.contains('expanded')) return;
    const items = group.querySelector('.nav-group-items');
    items.style.transition = 'none'; // so its final place is known right away
    toggleNavGroup(group.querySelector('.nav-group-header'));
    const menu = item.closest('.nav-menu');
    const hidden = item.getBoundingClientRect().bottom - menu.getBoundingClientRect().bottom;
    if (hidden > 0) menu.scrollTop += hidden + 16;
    items.style.transition = '';
}

// Ctrl, Cmd and Shift clicks open links in a new tab or window: leave those to the browser
const opensNewTab = e => e.ctrlKey || e.metaKey || e.shiftKey || e.altKey;

// Initialize navigation
function initNavigation() {
    document.querySelectorAll('.nav-item[data-series], .logo-area').forEach(link => {
        link.addEventListener('click', (e) => {
            if (opensNewTab(e)) return;
            e.preventDefault();
            openPage(link.dataset.series || null);
        });
    });
    // Back, forward, or an edited address
    window.addEventListener('popstate', () => {
        clearSearch();
        showPage();
    });

    // Nav group header toggle (replaces inline onclick="toggleNavGroup(this)")
    document.querySelectorAll('.nav-group-header').forEach(header => {
        header.addEventListener('click', () => {
            toggleNavGroup(header);
        });
        header.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                toggleNavGroup(header);
            }
        });
    });
}


// Navigation and Menu Toggle Logic
function initMobileMenu() {
    const menuBtn = document.getElementById('menu-toggle');
    const sidebar = document.querySelector('.sidebar');
    const overlay = document.getElementById('sidebar-overlay');

    if (!menuBtn || !sidebar) return;

    const isPhone = () => window.innerWidth <= 768;
    const isOpen = () => isPhone() ? sidebar.classList.contains('open') : !sidebar.classList.contains('collapsed');
    const syncButton = () => menuBtn.setAttribute('aria-expanded', isOpen());

    function toggleMenu() {
        if (isPhone()) {
            // Mobile behavior: toggle 'open' class to slide in
            sidebar.classList.toggle('open');
            if (overlay) overlay.classList.toggle('active');
            if (isOpen()) sidebar.querySelector('.nav-menu a, .nav-menu [tabindex]').focus();
        } else {
            // Desktop behavior: toggle 'collapsed' class to hide sidebar
            sidebar.classList.toggle('collapsed');
        }
        syncButton();
    }

    function closeMenu() {
        if (!isPhone() || !isOpen()) return;
        if (sidebar.contains(document.activeElement)) menuBtn.focus();
        sidebar.classList.remove('open');
        if (overlay) overlay.classList.remove('active');
        syncButton();
    }

    syncButton();
    window.addEventListener('resize', syncButton);
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') closeMenu();
    });

    menuBtn.addEventListener('click', toggleMenu);
    if (overlay) overlay.addEventListener('click', closeMenu);

    // Close sidebar when going anywhere from it (mobile UX)
    sidebar.addEventListener('click', (e) => {
        if (e.target.closest('.nav-item, .logo-area')) closeMenu();
    });
}

// Easter egg: typing one of these words in a search bar rains emoji for 5 seconds.
// `rare` shows up now and then among the main emoji.
const EMOJI_RAINS = [
    { words: ['kazu', 'tnpeach'], emoji: '🐻', rare: '🧸' },
    { words: ['cheese', 'cheddar'], emoji: '🧀' },
];
let emojiRainActive = false;
function maybeEmojiRain(value) {
    const word = value.toLowerCase().trim();
    const rain = EMOJI_RAINS.find(r => r.words.includes(word));
    if (emojiRainActive || !rain) return;
    emojiRainActive = true;

    if (!document.getElementById('emoji-rain-style')) {
        const style = document.createElement('style');
        style.id = 'emoji-rain-style';
        style.textContent = `
            .emoji-rain { position: fixed; inset: 0; pointer-events: none; overflow: hidden; z-index: 100000; }
            .emoji-rain span { position: absolute; top: -60px; line-height: 1; animation: emojiFall linear forwards; }
            @keyframes emojiFall {
                to { transform: translateY(calc(100vh + 120px)) rotate(var(--emoji-spin)); }
            }`;
        document.head.appendChild(style);
    }

    const layer = document.createElement('div');
    layer.className = 'emoji-rain';
    layer.setAttribute('aria-hidden', 'true');
    document.body.appendChild(layer);

    const spawn = setInterval(() => {
        const drop = document.createElement('span');
        drop.textContent = rain.rare && Math.random() < 0.15 ? rain.rare : rain.emoji;
        drop.style.left = `${Math.random() * 100}%`;
        drop.style.fontSize = `${20 + Math.random() * 28}px`;
        drop.style.animationDuration = `${2 + Math.random() * 2}s`;
        drop.style.setProperty('--emoji-spin', `${(Math.random() - 0.5) * 720}deg`);
        drop.addEventListener('animationend', () => drop.remove());
        layer.appendChild(drop);
    }, 60);

    // Stop spawning after 5 seconds, then let the last drops finish falling
    setTimeout(() => {
        clearInterval(spawn);
        setTimeout(() => {
            layer.remove();
            emojiRainActive = false;
        }, 4200);
    }, 5000);
}

// Search Logic

// The brand names people may type that aren't in the chip's name
const BRAND_ALIASES = { Exynos: 'Samsung', HiSilicon: 'Huawei' };
const squash = text => text.replace(/[^a-z0-9]/g, '');

// Chips that match a (lowercase) search, as a Map of chip -> how well it fits, lower is better
function findChips(query, filterBy, chips) {
    const byName = filterBy === 'name' || filterBy === 'all';
    const texts = chip => {
        const found = [];
        if (byName) found.push(chip.name, chip.codename);
        if (filterBy === 'cpu' || filterBy === 'all') found.push(cpuSpecs(chip));
        if (filterBy === 'gpu' || filterBy === 'all') found.push(chip.gpu);
        return found.filter(Boolean).map(getLc);
    };
    // Part numbers match from their start or from their digits (SM8750: "sm87" or "8750"), or "m8"
    // would find every Snapdragon 8
    const partNumbers = chip => byName ? getLc(chip.partNumber).split(/[\s/,()]+/).filter(Boolean) : [];
    const has = (chip, part) => texts(chip).some(text => text.includes(part))
        || partNumbers(chip).some(number => number.startsWith(part) || number.replace(/^[a-z]+/, '').startsWith(part));

    const words = query.split(/\s+/);
    const isBrand = (chip, word) => byName && word.length > 1
        && getLc(`${chip.manufacturer} ${BRAND_ALIASES[chip.manufacturer] || ''}`).split(' ').some(name => name.startsWith(word));
    const squashed = squash(query);
    // As typed first. If nothing has that: ignoring spaces and dashes ("8gen3"), then word by word ("apple m1")
    const ways = [
        chip => has(chip, query),
        chip => squashed && texts(chip).some(text => squash(text).includes(squashed)),
        chip => words.every(word => has(chip, word) || isBrand(chip, word))
    ];
    let found = [];
    for (const way of ways) {
        found = chips.filter(way);
        if (found.length) break;
    }

    // 0: that's its name. In the name: 1 as whole words, 2 at the start of a word, 3 inside one. 4: found by something else
    const rank = chip => {
        const asked = words.filter(word => !isBrand(chip, word)).join(' ') || query;
        const name = getLc(chip.name);
        const names = [name, name.replace(getLc(chip.manufacturer), '').trim(), getLc(chip.codename), ...partNumbers(chip)];
        if (names.includes(query) || names.includes(asked)) return 0;
        const at = name.indexOf(asked);
        if (at === -1) return 4;
        const letter = char => /[a-z0-9]/.test(char || '');
        if (letter(name[at - 1])) return 3;
        return letter(name[at + asked.length]) ? 2 : 1;
    };
    return new Map(found.map(chip => [chip, rank(chip)]));
}

let lastSearch = ''; // what the results on screen are for, empty when there's no search
let lastResults = '';
function clearSearch() {
    lastSearch = '';
    lastResults = '';
    document.getElementById('chip-search').value = '';
    document.getElementById('search-status').textContent = '';
}

function initSearch() {
    const searchInput = document.getElementById('chip-search');
    const searchFilter = document.getElementById('search-filter');
    if (!searchInput) return;

    async function doSearch() {
        const query = searchInput.value.toLowerCase().trim();
        maybeEmojiRain(query);

        const filterBy = searchFilter ? searchFilter.value : 'name';
        const search = query && `${filterBy} ${query}`;
        if (search === lastSearch) return;
        lastSearch = search;
        if (!query) {
            clearSearch();
            showPage();
            return;
        }

        // On a series page, that series goes first. If it has no match, or on the home page, search everything.
        let info = currentSeries && seriesDataMap[currentSeries];
        let chips, matches;
        try {
            if (info) {
                await loadSeries(currentSeries);
                chips = info.data;
                matches = findChips(query, filterBy, chips);
            }
            if (!info || !matches.size) {
                await loadAllSeries();
                info = null;
                chips = allChips();
                matches = findChips(query, filterBy, chips);
            }
        } catch (e) {
            console.error(e);
            if (lastSearch !== search) return;
            lastSearch = ''; // so the same search can be tried again
            showLoadError();
            return;
        }
        if (lastSearch !== search) return; // something else was typed or opened while loading

        // Same results as before: leave the cards alone, one may be open
        const results = [!info, ...[...matches].map(([chip, rank]) => `${chip.seriesKey} ${chip.name} ${rank}`)].join('|');
        if (results === lastResults) return;
        lastResults = results;

        updateBreadcrumb(info ? info.manufacturer : 'ReptDoc', info ? info.label : t('search_results'));
        highlightSeries(info ? currentSeries : null);
        renderTable(chips, matches);
        scrollToTop();
    }

    let debounceTimer = null;
    searchInput.addEventListener('input', () => {
        clearTimeout(debounceTimer);
        debounceTimer = setTimeout(doSearch, 100);
    });
    searchInput.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && searchInput.value) {
            searchInput.value = '';
            doSearch();
        }
        // Put the phone's keyboard away so the results can be seen
        if (e.key === 'Enter' && window.matchMedia('(pointer: coarse)').matches) searchInput.blur();
    });
    if (searchFilter) searchFilter.addEventListener('change', doSearch);

    // Browsers can fill the box back in when you return to the page
    if (searchInput.value) doSearch();
}

/* Comparison Logic */
let comparisonState = { 1: null, 2: null };
window.allChipsFlat = null; // Prepare variable

// Global helper for logos using high-fidelity brand icons
function getBrandLogoGlobal(manufacturer, size) {
    const iconSize = size || "28px";
    if (!manufacturer) return `<span class="material-icons-round" style="font-size: ${iconSize}; color: var(--md-sys-color-primary);" aria-hidden="true" translate="no">memory</span>`;

    const m = manufacturer.toLowerCase().trim();
    const imgStyle = `width: ${iconSize}; height: ${iconSize}; object-fit: contain;`;

    // Logos from Simple Icons, in assets/logos/
    const logos = {
        'apple silicon': `<img src="assets/logos/apple.svg" alt="Apple" style="${imgStyle}" class="brand-logo-apple">`,
        'qualcomm': `<img src="assets/logos/qualcomm.svg" alt="Qualcomm" style="${imgStyle}" class="brand-logo-qualcomm">`,
        'mediatek': `<img src="assets/logos/mediatek.svg" alt="MediaTek" style="${imgStyle}">`,
        'exynos': `<img src="assets/logos/samsung.svg" alt="Samsung" style="${imgStyle}" class="brand-logo-samsung">`,
        'google': `<svg viewBox="0 0 24 24" style="width: ${iconSize}; height: ${iconSize};" xmlns="http://www.w3.org/2000/svg"><path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/><path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/><path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/><path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/></svg>`,
        'unisoc': `<img src="unisoc-logo.png" alt="Unisoc" style="${imgStyle}" class="brand-logo-unisoc">`,
        'xiaomi': `<img src="assets/logos/xiaomi.svg" alt="Xiaomi" style="${imgStyle}">`,
        'hisilicon': `<img src="assets/logos/huawei.svg" alt="HiSilicon" style="${imgStyle}">`
    };

    return logos[m] || `<span class="material-icons-round" style="font-size: ${iconSize}; color: var(--md-sys-color-primary);" aria-hidden="true" translate="no">memory</span>`;
}


function initComparison() {
    initCompareSearch(1);
    initCompareSearch(2);

    // Initialize Share Button
    const shareBtn = document.getElementById('share-comparison');
    if (shareBtn) {
        shareBtn.addEventListener('click', () => {
            copyComparisonLink();
        });
    }

    // The chips named in the link
    const params = new URLSearchParams(window.location.search);
    loadCompareChips().then(() => {
        [params.get('chip1') || params.get('chip'), params.get('chip2')].forEach((name, i) => {
            const index = findChipIndex(name);
            if (index !== -1) selectChip(i + 1, index, false);
        });
    }).catch(showCompareError);
}

let compareChipsPromise = null;
function loadCompareChips() {
    if (!compareChipsPromise) {
        compareChipsPromise = loadAllSeries()
            .then(() => { window.allChipsFlat = allChips(); })
            .catch(err => {
                compareChipsPromise = null; // retried on the next search
                throw err;
            });
    }
    return compareChipsPromise;
}

function showCompareError(err) {
    console.error(err);
    document.getElementById('comparison-table-wrapper').textContent = 'Failed to load chip data. Please try again.';
}

// Links may have been encoded twice on their way here ("A19%2520Pro")
function findChipIndex(name) {
    const names = [name || ''];
    try {
        names.push(decodeURIComponent(names[0]));
    } catch { } // a stray "%"
    return window.allChipsFlat.findIndex(chip => names.some(n => n.trim().toLowerCase() === getLc(chip.name)));
}

function syncURLWithState() {
    const params = new URLSearchParams();
    if (comparisonState[1]) params.set('chip1', comparisonState[1].name);
    if (comparisonState[2]) params.set('chip2', comparisonState[2].name);

    const qs = params.toString();
    const newURL = window.location.pathname + (qs ? '?' + qs : '');
    window.history.replaceState(null, '', newURL);
}

// Snapshot of the active theme as "bg.text.muted.accent.bar" (hex, no #), so the
// server-rendered embed card (netlify/functions/compare-card.mjs) can match it
function getThemeParam() {
    const probe = document.createElement('span');
    probe.style.display = 'none';
    document.body.appendChild(probe);
    const hex = (cssVar) => {
        probe.style.color = `var(${cssVar})`;
        const m = getComputedStyle(probe).color.match(/\d+(\.\d+)?/g);
        if (!m || m.length < 3) return null;
        return m.slice(0, 3).map(n => Math.round(parseFloat(n)).toString(16).padStart(2, '0')).join('');
    };
    const parts = ['--md-sys-color-background', '--md-sys-color-on-surface', '--md-sys-color-on-surface-variant',
        '--md-sys-color-primary', '--md-sys-color-surface-container-highest'].map(hex);
    probe.remove();
    if (!parts.every(Boolean)) return null;
    // Pride themes get the flag gradients on the card
    const root = document.documentElement.classList;
    const pride = root.contains('trans-pride-theme') ? 'trans' : Object.keys(PRIDE_THEMES).find(k => root.contains(`${k}-pride-theme`));
    return parts.join('.') + (pride ? `.${pride}` : '');
}

// Ask for the link's card image as soon as it's shared, so it's drawn and cached by the time the
// link is pasted somewhere. After a quiet spell the first card takes about 3 seconds. The address
// has to be the same as the og:image in netlify/edge-functions/compare-og.js for this to help.
function prepareShareCard(theme) {
    const [a, b] = [comparisonState[1], comparisonState[2]];
    if (!BUILD.data || !a || !b) return;
    const image = `/og/compare.png?chip1=${encodeURIComponent(a.name)}&chip2=${encodeURIComponent(b.name)}${theme ? `&theme=${theme}` : ''}`;
    fetch(image).catch(() => { }); // the link works without it
}

// Copy text, also where the clipboard is blocked or missing. Resolves to whether it worked.
async function copyText(text) {
    try {
        await navigator.clipboard.writeText(text);
        return true;
    } catch {
        const field = document.createElement('textarea');
        field.value = text;
        field.style.cssText = 'position: fixed; opacity: 0;';
        document.body.appendChild(field);
        field.select();
        const copied = document.execCommand('copy');
        field.remove();
        return copied;
    }
}

let shareIconTimer = null;
async function copyComparisonLink() {
    // Current URL is kept in sync with state; the theme is only added to the copied link
    const shareUrl = new URL(window.location.href);
    const theme = getThemeParam();
    if (theme) shareUrl.searchParams.set('theme', theme);
    const url = shareUrl.toString();
    prepareShareCard(theme);
    if (!await copyText(url)) {
        window.prompt(t('compare_share'), url); // to copy by hand
        return;
    }
    const icon = document.querySelector('#share-comparison .material-icons-round');
    icon.textContent = 'check';
    clearTimeout(shareIconTimer);
    shareIconTimer = setTimeout(() => { icon.textContent = 'share'; }, 2000);
}

// Easter eggs: names that answer back
const SECRET_WORDS = {
    kenzi: 'are u a gay furry',
    bdtech: 'boodoo galala s25 ultra',
    bojangles: 'u suck',
    synz: 'synz synz synz synz synz synz synz synz',
    yeetdom: 'yeetdom is the best',
    bluein: 'blublublublublublublublu',
    val: 'valvalvalvalvalvalvalvalvalvalval',
    riley: 'riley riley riley riley riley riley riley riley',
    inf: 'honesly i think you should go touch some grass',
    nagara: 'nagara nagara nagara nagara nagara nagara nagara nagara',
    kietlak: 'kietlak lắc đít đi',
    wil: 'pls maid',
    mortician: 'u are such a nerd i love it'
};

function initCompareSearch(id) {
    const input = document.getElementById(`input-chip-${id}`);
    const results = document.getElementById(`results-chip-${id}`);
    const card = document.getElementById(`selector-${id}`);
    let active = -1; // the result Enter picks

    const setActive = (index) => {
        active = index;
        results.querySelectorAll('.result-item').forEach((item, i) => {
            item.setAttribute('aria-selected', i === index);
            if (i === index) item.scrollIntoView({ block: 'nearest' });
        });
        if (index === -1) input.removeAttribute('aria-activedescendant');
        else input.setAttribute('aria-activedescendant', `result-${id}-${index}`);
    };

    const show = (open) => {
        results.classList.toggle('active', open);
        input.setAttribute('aria-expanded', open);
        card.style.zIndex = open ? '1000' : ''; // above the other card
        setActive(open ? 0 : -1);
    };

    const search = () => {
        const query = input.value.toLowerCase().trim();
        if (!query) return show(false);
        if (!window.allChipsFlat) {
            // Still loading: search again once it's there
            loadCompareChips().then(() => { if (document.activeElement === input) search(); }).catch(showCompareError);
            return;
        }
        const matches = [...findChips(query, 'name', window.allChipsFlat)]
            .sort(([a, rankA], [b, rankB]) => rankA - rankB || b.released - a.released)
            .slice(0, 10);
        results.innerHTML = matches.map(([chip], i) => `
            <div class="result-item" role="option" id="result-${id}-${i}" data-action="selectChip" data-slot="${id}" data-index="${window.allChipsFlat.indexOf(chip)}">
                <div style="display: flex; align-items: center; gap: 12px;">
                    <div class="result-item-icon" style="flex-shrink: 0; width: 32px; height: 32px; display: flex; align-items: center; justify-content: center; background: rgba(255,255,255,0.05); border-radius: 8px;">
                        ${getBrandLogoGlobal(chip.manufacturer, '20px')}
                    </div>
                    <div style="display: flex; flex-direction: column;">
                        <strong>${escapeHtml(chip.name)}</strong>
                        <small>${escapeHtml(chip.manufacturer)} - ${formatValue(chip.releaseDate || 'unknown')}</small>
                    </div>
                </div>
            </div>
        `).join('');
        show(matches.length > 0);
    };

    input.addEventListener('input', () => {
        const word = input.value.toLowerCase().trim();
        maybeEmojiRain(word);
        if (Object.keys(SECRET_WORDS).includes(word)) alert(SECRET_WORDS[word]);
        search();
    });
    input.addEventListener('focus', search); // coming back to a half-typed name

    input.addEventListener('keydown', (e) => {
        const count = results.classList.contains('active') ? results.children.length : 0;
        if (e.key === 'Escape') {
            show(false);
        } else if (count && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
            e.preventDefault(); // keep the cursor where it is
            setActive((active + (e.key === 'ArrowDown' ? 1 : -1) + count) % count);
        } else if (count && e.key === 'Enter') {
            const other = id === 1 ? 2 : 1;
            selectChip(id, parseInt(results.children[active].dataset.index));
            if (!comparisonState[other]) document.getElementById(`input-chip-${other}`).focus();
        }
    });

    // Hide results when leaving the search, by click or by Tab
    document.addEventListener('click', (e) => {
        if (!card.contains(e.target)) show(false);
    });
    card.addEventListener('focusout', (e) => {
        if (e.relatedTarget && !card.contains(e.relatedTarget)) show(false);
    });
}

window.selectChip = function (slot, chipIndex, updateURL = true) {
    const chip = window.allChipsFlat[chipIndex];
    comparisonState[slot] = chip;

    // Update UI
    document.getElementById(`selector-${slot}`).querySelector('.selector-search-box').style.display = 'none';
    document.getElementById(`results-chip-${slot}`).classList.remove('active');
    document.getElementById(`input-chip-${slot}`).setAttribute('aria-expanded', 'false');

    const display = document.getElementById(`display-chip-${slot}`);
    display.classList.add('active');

    // Set Icon
    const displayIcon = getBrandLogoGlobal(chip.manufacturer, "64px");

    document.getElementById(`icon-chip-${slot}`).innerHTML = displayIcon;
    document.getElementById(`name-chip-${slot}`).textContent = chip.name;
    document.getElementById(`detail-chip-${slot}`).textContent = chip.partNumber || chip.codename || '';

    // Update URL if needed
    if (updateURL) {
        syncURLWithState();
    }

    // Defer table update to next animation frame to prevent layout thrashing/jitter
    scheduleComparisonTable();
}


window.clearChip = function (slot) {
    comparisonState[slot] = null;
    document.getElementById(`selector-${slot}`).querySelector('.selector-search-box').style.display = 'flex';
    document.getElementById(`input-chip-${slot}`).value = '';
    document.getElementById(`display-chip-${slot}`).classList.remove('active');

    syncURLWithState();

    // Defer update to smooth out removal animation
    scheduleComparisonTable();
}

// A link with two chips picks both at once: draw the table once
let comparisonTableScheduled = false;
function scheduleComparisonTable() {
    if (comparisonTableScheduled) return;
    comparisonTableScheduled = true;
    requestAnimationFrame(() => {
        comparisonTableScheduled = false;
        updateComparisonTable();
    });
}


const COMPARE_CATEGORY_ICONS = {
    category_basic: 'info',
    category_cpu: 'memory',
    category_gpu: 'videogame_asset',
    category_npu: 'psychology',
    category_connectivity: 'cell_tower',
    category_memory: 'sd_card',
    category_arch: 'architecture'
};

// The first and last month a date can mean: "2023" is all of 2023, "2023.Q2" is April to June
function releaseMonths(date) {
    const m = String(date).match(/^(\d{4})(?:\.(?:Q([1-4])|(\d{1,2})))?/i);
    if (!m) return null;
    const first = m[1] * 12 + (m[2] ? m[2] * 3 - 2 : +m[3] || 1);
    return [first, first + (m[2] ? 2 : m[3] ? 0 : 11)];
}

// Comparable numbers (or a lowest and highest one) for the few specs where "better" is unambiguous.
// Returns null when a value can't be parsed cleanly, so nothing is highlighted.
const compareRules = {
    releaseDate: { better: 'higher', tag: 'cmp_newer', parse: releaseMonths },
    process: {
        better: 'lower', tag: 'cmp_smaller_node', parse: v => {
            const s = String(v);
            const nm = s.match(/(\d+(?:\.\d+)?)\s*nm/i);
            if (nm) return parseFloat(nm[1]);
            const n = s.match(/\bN(\d+)/); // TSMC's names: N4P is 4nm
            return n ? parseFloat(n[1]) : null;
        }
    },
    'cpu.l2Cache': { better: 'higher', tag: 'cmp_larger', parse: v => cacheTotalKb(v) },
    'cpu.l3Cache': { better: 'higher', tag: 'cmp_larger', parse: v => cacheTotalKb(v) },
    slc: { better: 'higher', tag: 'cmp_larger', parse: v => cacheTotalKb(v) }
};

// Returns 1 or 2 for the winning slot, 0 for no clear winner.
function getSpecWinner(key, v1, v2) {
    const rule = compareRules[key];
    if (!rule || isEmptySpecValue(v1) || isEmptySpecValue(v2)) return 0;
    const n1 = rule.parse(v1);
    const n2 = rule.parse(v2);
    if (n1 === null || n2 === null) return 0;
    const [low1, high1 = low1] = [].concat(n1);
    const [low2, high2 = low2] = [].concat(n2);
    if (low1 <= high2 && low2 <= high1) return 0; // the same, or can't tell
    const firstWins = rule.better === 'higher' ? low1 > high2 : high1 < low2;
    return firstWins ? 1 : 2;
}

// "2x 4.93 GHz (Everest) + 4x 2.64 GHz (Sawtooth)" -> "6 cores · 4.93 GHz max"
function getCpuSummary(specString) {
    if (typeof specString !== 'string') return '';
    const clusters = specString.split('+');
    let cores = 0;
    let maxGhz = 0;
    for (const c of clusters) {
        const count = c.trim().match(/^(\d+)\s*x/i);
        if (!count) { cores = 0; break; }
        cores += parseInt(count[1]);
    }
    const clockRe = /(\d+(?:\.\d+)?)\s*(GHz|MHz)/gi;
    let m;
    while ((m = clockRe.exec(specString)) !== null) {
        const ghz = parseFloat(m[1]) / (m[2].toLowerCase() === 'mhz' ? 1000 : 1);
        if (ghz > maxGhz) maxGhz = ghz;
    }
    const parts = [];
    if (cores) parts.push(`${cores} ${t('cmp_cores')}`);
    if (maxGhz) parts.push(`${t('cmp_up_to')} ${parseFloat(maxGhz.toFixed(2))} GHz`);
    return parts.join(' · ');
}

// What a cell shows for a value. Rows where both chips show the same are the "identical" ones.
function renderCompareValue(key, value) {
    if (value === null) return '<span class="cmp-empty">—</span>';
    if (key === 'cpu.specs' && typeof value === 'string' && !isEmptySpecValue(value)) {
        const summary = getCpuSummary(value);
        return (summary ? `<div class="cmp-cpu-summary">${escapeHtml(summary)}</div>` : '') + formatCpuSpecs(value);
    }
    if (CACHE_KEYS.includes(key) && cacheTotalKb(value) !== null) return formatCacheSpec(value);
    return `<span class="${isEmptySpecValue(value) ? 'cmp-empty' : 'cmp-text'}">${formatValue(value)}</span>`;
}

function renderCompareCell(slot, key, content, winner, extra) {
    const isWin = winner === slot;
    const tag = isWin ? renderWinTag(t(compareRules[key].tag), extra) : '';
    return `<div class="cmp-val cmp-slot-${slot}${isWin ? ' is-win' : ''}">${content}${tag}</div>`;
}

function renderWinTag(text, extra) {
    return `<span class="cmp-win-tag"><span class="material-icons-round" aria-hidden="true" translate="no">check</span>${text}${extra ? ` · ${extra}` : ''}</span>`;
}

// "+586%" for how much bigger the winner is, or "+0.4%" when it's close
function percentMore(win, lose) {
    if (!win || !lose) return '';
    const percent = (win / lose - 1) * 100;
    return `+${percent < 1 ? Math.max(0.1, percent).toFixed(1) : Math.round(percent)}%`;
}

// L2 + L3 + SLC in KB. "N/A" or a missing field counts as none; unknown parts make the total a lower bound.
function totalCacheKb(chip) {
    let kb = 0, known = 0, complete = true;
    CACHE_KEYS.forEach(key => {
        const v = getNestedValue(chip, key);
        const parsed = cacheTotalKb(v);
        if (parsed !== null) {
            kb += parsed;
            known++;
        } else if (!/^(n\/a|-$)/i.test(String(v).trim())) { // missing field = no such cache
            complete = false;
        }
    });
    return known ? { kb, complete } : null;
}

function renderTotalCacheRow(chip1, chip2) {
    const t1 = chip1 ? totalCacheKb(chip1) : null;
    const t2 = chip2 ? totalCacheKb(chip2) : null;
    if (!t1 && !t2) return '';
    const max = Math.max(t1 ? t1.kb : 0, t2 ? t2.kb : 0);
    // Only call a winner when both totals are complete
    let winner = 0;
    if (t1 && t2 && t1.complete && t2.complete && t1.kb !== t2.kb) winner = t1.kb > t2.kb ? 1 : 2;

    const cell = (slot, total, other) => {
        if (!total) return `<div class="cmp-val cmp-slot-${slot}"><span class="cmp-empty">${t('value_unknown')}</span></div>`;
        const isWin = winner === slot;
        const pct = max ? Math.max(4, (total.kb / max) * 100) : 0;
        return `<div class="cmp-val cmp-slot-${slot}${isWin ? ' is-win' : ''}">
            <span class="cmp-text cache-grand-total">${total.complete ? '' : '≥ '}${formatCacheSize(total.kb)}</span>
            <div class="cache-bar"><span style="width: ${pct}%"></span></div>
            ${isWin ? renderWinTag(t('cmp_larger'), percentMore(total.kb, other.kb)) : ''}
        </div>`;
    };
    const same = t1 && t2 && t1.complete === t2.complete && t1.kb === t2.kb;
    return `
        <div class="cmp-row cmp-row-total${same ? ' is-same' : ''}">
            <div class="cmp-label">${t('cache_total_all')}</div>
            ${cell(1, t1, t2)}
            ${cell(2, t2, t1)}
        </div>`;
}

function renderCompareHeadChip(slot, chip) {
    if (!chip) {
        return `<button class="cmp-head-chip cmp-slot-${slot} is-placeholder" data-action="focusCompareSearch" data-slot="${slot}">
            <span class="material-icons-round" aria-hidden="true" translate="no">add</span>
            <span class="cmp-head-name">${t('select_soc')}</span>
        </button>`;
    }
    return `
        <div class="cmp-head-chip cmp-slot-${slot}">
            <span class="cmp-head-logo">${getBrandLogoGlobal(chip.manufacturer, '22px')}</span>
            <span class="cmp-head-text">
                <span class="cmp-head-name">${escapeHtml(chip.name)}</span>
                ${chip.partNumber || chip.codename ? `<span class="cmp-head-sub">${escapeHtml(chip.partNumber || chip.codename)}</span>` : ''}
            </span>
            <button class="cmp-head-remove" data-action="clearChip" data-slot="${slot}" title="${t('remove')}" aria-label="${t('remove')} ${escapeHtml(chip.name)}">
                <span class="material-icons-round" aria-hidden="true" translate="no">close</span>
            </button>
        </div>`;
}

// Picked chips live in the pinned header, so only show the search card for empty slots
function syncSelectorCards() {
    let empty = 0;
    [1, 2].forEach(slot => {
        const card = document.getElementById(`selector-${slot}`);
        if (!card) return;
        const filled = !!comparisonState[slot];
        card.classList.toggle('has-chip', filled);
        if (!filled) empty++;
    });
    const grid = document.querySelector('.selectors-grid');
    if (grid) grid.dataset.empty = empty;
}

window.focusCompareSearch = function (slot) {
    const input = document.getElementById(`input-chip-${slot}`);
    if (!input) return;
    const lessMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
    input.scrollIntoView({ behavior: lessMotion ? 'auto' : 'smooth', block: 'center' });
    input.focus({ preventScroll: true });
};

window.toggleCompareDiffOnly = function () {
    window.compareDiffOnly = !window.compareDiffOnly;
    const sheet = document.querySelector('.cmp-sheet');
    if (sheet) sheet.classList.toggle('diff-only', window.compareDiffOnly);
    const sw = document.querySelector('.cmp-diff-toggle');
    if (sw) sw.setAttribute('aria-checked', window.compareDiffOnly ? 'true' : 'false');
};

// Market class of each series, so rivals are matched flagship vs flagship
const SERIES_TIERS = {
    'a-series': 'flagship', 'snapdragon-8': 'flagship', 'dimensity-9000': 'flagship',
    'dimensity-1000': 'flagship', 'kirin-9000': 'flagship', 'exynos-2000': 'flagship',
    'exynos-9': 'flagship', 'exynos-8': 'flagship', 'tensor': 'flagship', 'xiaomi': 'flagship',
    'helio-x': 'flagship', 'kirin-past': 'flagship', 'exynos-5': 'flagship', 'exynos-4': 'flagship',
    'exynos-3': 'flagship',
    'snapdragon-7': 'upper', 'dimensity-8000': 'upper', 'kirin-800': 'upper',
    'exynos-1000': 'upper', 'exynos-900': 'upper', 'dimensity-900': 'upper',
    'snapdragon-6': 'mid', 'dimensity-7000': 'mid', 'dimensity-800': 'mid', 'dimensity-700': 'mid',
    'kirin-700': 'mid', 'kirin-600': 'mid', 'exynos-800': 'mid', 'exynos-7': 'mid',
    'helio-g': 'mid', 'helio-p': 'mid', 'unisoc': 'mid',
    'snapdragon-4': 'entry', 'snapdragon-2': 'entry', 'dimensity-6000': 'entry', 'helio-a': 'entry',
    'm-series': 'pc', 'snapdragon-x': 'pc', 'loongson-3a': 'pc', 'kirin-tablet': 'tablet'
};

// Chips filed under a series of a different class
const CHIP_TIER_OVERRIDES = {
    'Exynos 7872': 'mid', 'Exynos 7 Octa 7420': 'flagship', 'Exynos 7 Octa 5433': 'flagship',
    'Xiaomi Surge S1': 'mid', 'MediaTek Dimensity 1080': 'mid'
};
const chipTier = c => CHIP_TIER_OVERRIDES[c.name] || SERIES_TIERS[c.seriesKey];

// Rough lineup position from the name: Extreme/Ultra > Pro/Max/Elite/+ > base > cut-down (8s, 9600m, 2400e, 9010L, Lite)
function variantRank(name) {
    if (/\b(Extreme|Ultra)\b/i.test(name)) return 2;
    if (/\b(Pro|Max|Elite)\b|\+/i.test(name)) return 1;
    if (/\d[seml]\b|\bLite\b/i.test(name)) return -1;
    return 0;
}

// Strongest first: Geekbench 6 multi-core when both have a different score, else the name
function compareStrength(a, b) {
    const sa = a.geekbench6 ? parseInt(a.geekbench6.multi) || 0 : 0;
    const sb = b.geekbench6 ? parseInt(b.geekbench6.multi) || 0 : 0;
    if (sa && sb && sa !== sb) return sb - sa;
    return variantRank(b.name) - variantRank(a.name);
}

// Which brands to suggest first when several are equally close
const RIVAL_BRAND_ORDER = ['Qualcomm', 'MediaTek', 'Apple Silicon', 'Exynos', 'HiSilicon', 'Google', 'Xiaomi', 'Unisoc'];
const brandOrder = m => {
    const i = RIVAL_BRAND_ORDER.indexOf(m);
    return i === -1 ? RIVAL_BRAND_ORDER.length : i;
};

// Suggestions for the empty slot once the other one is filled:
// the chip before/after it in its series, plus close rivals from other brands
function getQuickPicks(chip) {
    const all = window.allChipsFlat || [];
    const picks = [];
    const add = (c, label) => {
        if (c && c !== chip && !picks.some(p => p.chip === c)) picks.push({ chip: c, label });
    };

    // Older/newer in the series: skip binned variants of the same chip and mid-cycle
    // cut-downs, and prefer the chip in the same spot of the previous/next generation
    // (Kirin 9050 -> 9030, Kirin 9050 Pro -> 9030 Pro)
    const dateOf = c => releaseMonths(c.releaseDate)?.[0] ?? null;
    const myDate = dateOf(chip);
    if (myDate !== null) {
        const family = c => c.binnedOf || c.name;
        const sameSeries = all.filter(c => c.seriesKey === chip.seriesKey && dateOf(c) !== null
            && family(c) !== family(chip));
        // Lower is closer: lineup position (Extreme/Pro/base/cut-down), binned or not,
        // and time apart (6 months weighs as much as one lineup step)
        const cost = c => Math.abs(variantRank(c.name) - variantRank(chip.name))
            + (variantRank(c.name) < 0 && variantRank(chip.name) >= 0 ? 2 : 0) // full chip -> cut-down
            + (!c.binnedOf !== !chip.binnedOf ? 1 : 0)
            + Math.abs(dateOf(c) - myDate) / 6;
        const nearest = (older) => {
            const side = sameSeries.filter(c => older ? dateOf(c) < myDate : dateOf(c) > myDate);
            const recent = side.filter(c => Math.abs(dateOf(c) - myDate) <= 24);
            const pool = recent.length ? recent : side;
            return pool.sort((a, b) => cost(a) - cost(b))[0];
        };
        add(nearest(true), t('cmp_pick_predecessor'));
        add(nearest(false), t('cmp_pick_successor'));
    }

    // Rivals: an explicit "rivals" list in the data wins
    if (Array.isArray(chip.rivals) && chip.rivals.length) {
        chip.rivals.forEach(name => add(all.find(c => c.name === name), t('cmp_pick_rival')));
        return picks;
    }

    // Otherwise: same class (flagship vs flagship), same generation, same spot in the
    // lineup — e.g. a brand's top chip meets the other brands' top chips
    const tier = chipTier(chip);
    if (!tier || myDate === null) return picks;

    const sameClass = all.filter(c => chipTier(c) === tier && dateOf(c) !== null);
    // A brand's latest generation around our chip's launch (its newest chip then, plus
    // anything from the 6 months before it), strongest first
    const lineup = (brand, back, ahead) => {
        const out = sameClass.filter(c => c.manufacturer === brand
            && dateOf(c) > myDate - back && dateOf(c) <= myDate + ahead);
        if (!out.length) return [];
        const newest = Math.max(...out.map(dateOf));
        return out.filter(c => dateOf(c) >= newest - 6).sort(compareStrength);
    };
    const brands = [...new Set(sameClass.map(c => c.manufacturer))]
        .filter(m => m !== chip.manufacturer)
        .sort((x, y) => brandOrder(x) - brandOrder(y));

    // Widen the window for older chips with fewer contemporaries
    for (const [back, ahead] of [[12, 3], [24, 6]]) {
        const myRank = Math.max(0, lineup(chip.manufacturer, back, ahead).indexOf(chip));
        const rivals = brands
            .map(brand => lineup(brand, back, ahead))
            .filter(theirs => theirs.length)
            .map(theirs => theirs[Math.min(myRank, theirs.length - 1)]);
        if (rivals.length >= 2 || back === 24) {
            rivals.slice(0, 2).forEach(c => add(c, t('cmp_pick_rival')));
            break;
        }
    }
    return picks;
}

function renderQuickPicks() {
    [1, 2].forEach(slot => {
        const box = document.getElementById(`picks-chip-${slot}`);
        if (!box) return;
        const other = comparisonState[slot === 1 ? 2 : 1];
        const picks = (!comparisonState[slot] && other && window.allChipsFlat) ? getQuickPicks(other) : [];
        if (!picks.length) {
            box.innerHTML = '';
            return;
        }
        box.innerHTML = `
            <div class="quick-picks-label">${t('cmp_quick_picks')} ${escapeHtml(other.name)}</div>
            <div class="quick-picks-row">
                ${picks.map(p => `
                    <button class="quick-pick" data-action="selectChip" data-slot="${slot}" data-index="${window.allChipsFlat.indexOf(p.chip)}">
                        <span class="quick-pick-logo">${getBrandLogoGlobal(p.chip.manufacturer, '18px')}</span>
                        <span class="quick-pick-text">
                            <span class="quick-pick-name">${escapeHtml(p.chip.name)}</span>
                            <span class="quick-pick-tag">${p.label}</span>
                        </span>
                    </button>`).join('')}
            </div>`;
    });
}

function updateComparisonTable() {
    const names = [comparisonState[1], comparisonState[2]].filter(Boolean).map(chip => chip.name);
    document.title = names.length ? `${names.join(' vs ')} | ReptDoc` : `ReptDoc - ${t('compare_breadcrumb')}`;
    syncSelectorCards();
    renderQuickPicks();
    const container = document.getElementById('comparison-table-wrapper');
    const chip1 = comparisonState[1];
    const chip2 = comparisonState[2];

    if (!chip1 && !chip2) {
        container.innerHTML = '';
        return;
    }

    const bothSelected = chip1 && chip2;
    let groupsHtml = '';

    tableStructure.forEach(group => {
        // Skip benchmarks in table - we'll render them separately
        if (group.category === "category_benchmarks") return;

        let rowsHtml = '';
        let allSame = true;

        group.rows.forEach(row => {
            let v1 = chip1 ? getNestedValue(chip1, row.key) : null;
            let v2 = chip2 ? getNestedValue(chip2, row.key) : null;

            if (v1 === 'undefined') v1 = 'unknown';
            if (v2 === 'undefined') v2 = 'unknown';

            if ((v1 === null || isEmptySpecValue(v1)) && (v2 === null || isEmptySpecValue(v2))) return;

            const content1 = renderCompareValue(row.key, v1);
            const content2 = renderCompareValue(row.key, v2);
            const same = bothSelected && content1.toLowerCase() === content2.toLowerCase();
            if (!same) allSame = false;
            const winner = bothSelected ? getSpecWinner(row.key, v1, v2) : 0;

            const extra = winner && CACHE_KEYS.includes(row.key)
                ? percentMore(cacheTotalKb(winner === 1 ? v1 : v2), cacheTotalKb(winner === 1 ? v2 : v1))
                : '';

            rowsHtml += `
                <div class="cmp-row${same ? ' is-same' : ''}">
                    <div class="cmp-label">${t(row.label)}</div>
                    ${renderCompareCell(1, row.key, content1, winner, extra)}
                    ${renderCompareCell(2, row.key, content2, winner, extra)}
                </div>`;
        });

        if (group.category === 'category_cpu') {
            const totalRow = renderTotalCacheRow(chip1, chip2);
            if (totalRow && !totalRow.includes('is-same')) allSame = false;
            rowsHtml += totalRow;
        }

        if (!rowsHtml) return;

        const icon = COMPARE_CATEGORY_ICONS[group.category] || 'tune';
        groupsHtml += `
            <section class="cmp-group${allSame && bothSelected ? ' is-same' : ''}">
                <h2 class="cmp-group-title"><span class="cmp-group-icon"><span class="material-icons-round" aria-hidden="true" translate="no">${icon}</span></span>${t(group.category)}</h2>
                ${rowsHtml}
            </section>`;
    });

    const diffOnly = !!window.compareDiffOnly && bothSelected;
    const toolbarHtml = bothSelected ? `
        <div class="cmp-toolbar">
            <button class="cmp-diff-toggle" role="switch" aria-checked="${diffOnly}" data-action="toggleCompareDiffOnly">
                <span class="cmp-switch"><span class="cmp-switch-knob"></span></span>
                ${t('cmp_diff_only')}
            </button>
        </div>` : '';

    const html = `
        <div class="cmp-sheet${diffOnly ? ' diff-only' : ''}">
            <div class="cmp-head">
                <div class="cmp-head-label">${t('specs')}</div>
                ${renderCompareHeadChip(1, chip1)}
                ${renderCompareHeadChip(2, chip2)}
            </div>
            ${renderBenchmarkComparison(chip1, chip2)}
            ${toolbarHtml}
            ${groupsHtml}
        </div>`;

    container.innerHTML = html;
}

function renderBenchmarkComparison(chip1, chip2) {
    const name1 = chip1 ? escapeHtml(chip1.name) : 'Chip 1';
    const name2 = chip2 ? escapeHtml(chip2.name) : 'Chip 2';

    // Get CPU benchmark values
    const gb6Single1 = chip1 && chip1.geekbench6 ? parseInt(chip1.geekbench6.single) || 0 : 0;
    const gb6Single2 = chip2 && chip2.geekbench6 ? parseInt(chip2.geekbench6.single) || 0 : 0;
    const gb6Multi1 = chip1 && chip1.geekbench6 ? parseInt(chip1.geekbench6.multi) || 0 : 0;
    const gb6Multi2 = chip2 && chip2.geekbench6 ? parseInt(chip2.geekbench6.multi) || 0 : 0;
    const gb7Single1 = chip1 && chip1.geekbench7 ? parseInt(chip1.geekbench7.single) || 0 : 0;
    const gb7Single2 = chip2 && chip2.geekbench7 ? parseInt(chip2.geekbench7.single) || 0 : 0;
    const gb7Multi1 = chip1 && chip1.geekbench7 ? parseInt(chip1.geekbench7.multi) || 0 : 0;
    const gb7Multi2 = chip2 && chip2.geekbench7 ? parseInt(chip2.geekbench7.multi) || 0 : 0;

    const cpuMode = window.activeCpuBenchmark || 'geekbench6';
    const hasGb6 = gb6Single1 || gb6Single2 || gb6Multi1 || gb6Multi2;
    const hasGb7 = gb7Single1 || gb7Single2 || gb7Multi1 || gb7Multi2;
    const canToggleCpu = hasGb6 && hasGb7;
    const showGb7 = (cpuMode === 'geekbench7' && hasGb7) || (hasGb7 && !hasGb6);
    const cpuSingle1 = showGb7 ? gb7Single1 : gb6Single1;
    const cpuSingle2 = showGb7 ? gb7Single2 : gb6Single2;
    const cpuMulti1 = showGb7 ? gb7Multi1 : gb6Multi1;
    const cpuMulti2 = showGb7 ? gb7Multi2 : gb6Multi2;

    // Get GPU benchmark values
    const wildlife1 = chip1 ? parseInt(chip1.wildlifeExtreme) || 0 : 0;
    const wildlife2 = chip2 ? parseInt(chip2.wildlifeExtreme) || 0 : 0;
    const steelNomad1 = chip1 ? parseInt(chip1.steelNomadLite) || 0 : 0;
    const steelNomad2 = chip2 ? parseInt(chip2.steelNomadLite) || 0 : 0;

    const gpuMode = window.activeGpuBenchmark || 'wildlife';
    const hasSteel = steelNomad1 || steelNomad2;
    const hasWildlife = wildlife1 || wildlife2;
    const canToggleGpu = hasSteel && hasWildlife;

    // Check if we have any benchmark data
    if (!hasGb6 && !hasGb7 && !hasWildlife && !hasSteel) {
        return '';
    }

    let html = '<div class="benchmark-comparison">';

    // Geekbench CPU Section (6 or 7, switchable when both are available)
    if (hasGb6 || hasGb7) {
        const cpuTitle = showGb7 ? t('geekbench7_title') : t('geekbench_title');
        const cpuDesc = showGb7 ? t('geekbench7_desc') : t('geekbench_desc');
        const toggleCpuHtml = canToggleCpu ?
            `<button class="btn-text tooltip" data-action="toggleCpuBenchmark" style="display: inline-flex !important; align-items: center; justify-content: center; padding: 4px 8px; font-size: 13px; align-self: flex-start;">
                 <span class="material-icons-round" style="font-size: 16px; margin-right: 4px;" aria-hidden="true" translate="no">swap_horiz</span>
                 ${showGb7 ? t('switch_to_geekbench6') : t('switch_to_geekbench7')}
             </button>` : '';

        html += `
        <div class="benchmark-section">
            <div class="benchmark-header" style="display: flex; justify-content: space-between; align-items: flex-start; flex-wrap: wrap; gap: 8px;">
                <div style="display: flex; align-items: center;">
                    <span class="material-icons-round" style="color: var(--md-sys-color-primary); margin-right: 8px;" aria-hidden="true" translate="no">speed</span>
                    <h2>${cpuTitle}</h2>
                </div>
                ${toggleCpuHtml}
            </div>
            <p class="benchmark-desc">${cpuDesc}</p>
            <div class="benchmark-grid">
                <div class="benchmark-column">
                    <h3>${t('single_core')}</h3>
                    ${renderBenchmarkBar(name1, cpuSingle1, name2, cpuSingle2)}
                </div>
                <div class="benchmark-column">
                    <h3>${t('multi_core')}</h3>
                    ${renderBenchmarkBar(name1, cpuMulti1, name2, cpuMulti2)}
                </div>
            </div>
        </div>`;
    }

    // Determine which GPU benchmark to show based on toggle and availability
    const showSteelNomad = (gpuMode === 'steel_nomad' && hasSteel) || (hasSteel && !hasWildlife);
    const activeGpu1 = showSteelNomad ? steelNomad1 : wildlife1;
    const activeGpu2 = showSteelNomad ? steelNomad2 : wildlife2;

    if (activeGpu1 || activeGpu2 || canToggleGpu) {
        const toggleLabel = showSteelNomad ? t('switch_to_wildlife') : t('switch_to_steel');
        const toggleHtml = canToggleGpu ?
            `<button class="btn-text tooltip" data-action="toggleGpuBenchmark" style="display: inline-flex !important; align-items: center; justify-content: center; padding: 4px 8px; font-size: 13px; align-self: flex-start;">
                 <span class="material-icons-round" style="font-size: 16px; margin-right: 4px;" aria-hidden="true" translate="no">swap_horiz</span>
                 ${toggleLabel}
             </button>` : '';

        const curGpuTitle = showSteelNomad ? t('steel_nomad_title') : t('wildlife_title');

        html += `
        <div class="benchmark-section">
            <div class="benchmark-header" style="display: flex; justify-content: space-between; align-items: flex-start; flex-wrap: wrap; gap: 8px;">
                <div style="display: flex; align-items: center;">
                    <span class="material-icons-round" style="color: var(--md-sys-color-primary); margin-right: 8px;" aria-hidden="true" translate="no">videogame_asset</span>
                    <h2>${curGpuTitle}</h2>
                </div>
                ${toggleHtml}
            </div>
            <p class="benchmark-desc">${t('wildlife_desc')}</p>
            <div class="benchmark-grid single">
                <div class="benchmark-column">
                    <h3>${t('graphics_score')}</h3>
                    ${renderBenchmarkBar(name1, activeGpu1, name2, activeGpu2)}
                </div>
            </div>
        </div>`;
    }

    html += '</div>';
    return html;
}

function renderBenchmarkBar(name1, val1, name2, val2) {
    const maxVal = Math.max(val1, val2);
    const pct1 = maxVal > 0 ? (val1 / maxVal) * 100 : 0;
    const pct2 = maxVal > 0 ? (val2 / maxVal) * 100 : 0;

    // Calculate percentage difference
    let diff1 = '', diff2 = '';
    if (val1 > 0 && val2 > 0) {
        if (val1 > val2) {
            diff1 = `<span class="benchmark-diff positive">${percentMore(val1, val2)}</span>`;
        } else if (val2 > val1) {
            diff2 = `<span class="benchmark-diff positive">${percentMore(val2, val1)}</span>`;
        }
    }

    // Determine bar colors based on win/loss
    const color1 = val1 >= val2 ? 'var(--md-sys-color-primary)' : 'var(--md-sys-color-outline)';
    const color2 = val2 >= val1 ? 'var(--md-sys-color-primary)' : 'var(--md-sys-color-outline)';

    return `
        <div class="benchmark-bar-group">
            <div class="benchmark-bar-row">
                <div class="benchmark-bar-label"><span class="chip-name-text">${name1}</span> ${diff1}</div>
                <div class="benchmark-bar-value">${val1 > 0 ? val1.toLocaleString() : '-'}</div>
            </div>
            <div class="benchmark-bar-container">
                <div class="benchmark-bar" style="width: ${pct1}%; background-color: ${color1};"></div>
            </div>
            <div class="benchmark-bar-row" style="margin-top: 16px;">
                <div class="benchmark-bar-label"><span class="chip-name-text">${name2}</span> ${diff2}</div>
                <div class="benchmark-bar-value">${val2 > 0 ? val2.toLocaleString() : '-'}</div>
            </div>
            <div class="benchmark-bar-container">
                <div class="benchmark-bar" style="width: ${pct2}%; background-color: ${color2};"></div>
            </div>
        </div>
    `;
}

// Toast Notification
let toastTimer = null;
function showToast(message) {
    let toast = document.getElementById('toast-notification');
    if (!toast) {
        toast = document.createElement('div');
        toast.id = 'toast-notification';
        toast.className = 'toast-container';
        toast.setAttribute('role', 'status');
        toast.innerHTML = `
            <span class="material-icons-round toast-icon" aria-hidden="true" translate="no">check_circle</span>
            <span class="toast-message"></span>
        `;
        document.body.appendChild(toast);
    }

    toast.querySelector('.toast-message').textContent = message;
    toast.classList.add('active');

    clearTimeout(toastTimer); // a second message gets its full time
    toastTimer = setTimeout(() => {
        toast.classList.remove('active');
    }, 3000);
}

// Dragging across text to copy it ends in a click too. That isn't meant to open or close a card.
let pressedAt = [0, 0];
document.addEventListener('pointerdown', (e) => { pressedAt = [e.clientX, e.clientY]; });
const selectedText = click => click.detail > 0 // 0 is the keyboard
    && Math.hypot(click.clientX - pressedAt[0], click.clientY - pressedAt[1]) > 5
    && !window.getSelection().isCollapsed;

// ===== SECURITY PATCH: Event Delegation (replaces all inline onclick handlers) =====
document.addEventListener('click', (e) => {
    const target = e.target.closest('[data-action]');
    if (!target) return;

    const action = target.dataset.action;

    switch (action) {
        case 'openDieshot':
            e.stopPropagation();
            openDieshot(target.dataset.shotId);
            break;
        case 'closeWindow':
            closeWindow();
            break;
        case 'toggleCard':
            e.stopPropagation();
            if (selectedText(e)) break;
            toggleCardDetails(parseInt(target.dataset.index));
            break;
        case 'switchVariant':
            e.stopPropagation();
            e.preventDefault();
            window.switchVariant(target.dataset.cardId, parseInt(target.dataset.variantIndex));
            break;
        case 'openHome':
            if (opensNewTab(e)) break;
            e.preventDefault();
            openPage(null);
            break;
        case 'toggleTheme':
            window.toggleTheme(target);
            break;
        case 'openSettings':
            showSettingsModal();
            break;
        case 'openChangelog':
            showChangelogModal();
            break;
        case 'toggleBayerisch':
            window.changeLanguage(currentLang === 'de@informal' ? 'de' : 'de@informal');
            break;
        case 'copyText':
            copyText(target.dataset.copy).then(copied => { if (copied) showToast(target.dataset.toast); });
            break;
        case 'selectChip':
            selectChip(parseInt(target.dataset.slot), parseInt(target.dataset.index));
            break;
        case 'toggleCpuBenchmark':
            toggleCpuBenchmark();
            document.querySelector('[data-action="toggleCpuBenchmark"]').focus();
            break;
        case 'toggleGpuBenchmark':
            toggleGpuBenchmark();
            document.querySelector('[data-action="toggleGpuBenchmark"]').focus();
            break;
        case 'toggleCompareDiffOnly':
            toggleCompareDiffOnly();
            break;
        case 'clearChip':
            clearChip(parseInt(target.dataset.slot));
            // Removed by keyboard: go to the search that takes its place, once that's drawn
            if (e.detail === 0) requestAnimationFrame(() => focusCompareSearch(parseInt(target.dataset.slot)));
            break;
        case 'focusCompareSearch':
            focusCompareSearch(parseInt(target.dataset.slot));
            break;
        default:
            break;
    }
});

// CSS hover effect for .hoverable-link (replaces onmouseover/onmouseout)
const hoverStyle = document.createElement('style');
hoverStyle.textContent = `.hoverable-link:hover { color: var(--md-sys-color-primary) !important; }`;
document.head.appendChild(hoverStyle);

// Get the chip data once the home page has settled, so opening a series or searching is instant
function prefetchChipData() {
    const saveData = navigator.connection && navigator.connection.saveData;
    if (!BUILD.data || saveData) return;
    const run = () => loadAllSeries().catch(() => { }); // retried when it's actually needed
    const whenIdle = () => window.requestIdleCallback ? requestIdleCallback(run, { timeout: 2000 }) : setTimeout(run, 500);
    if (document.readyState === 'complete') whenIdle();
    else window.addEventListener('load', whenIdle, { once: true });
}

// Init
document.addEventListener('DOMContentLoaded', async () => {
    await loadLocales();
    initLang();
    window.initTheme?.(); // the chips still show if theme.js didn't load

    initMobileMenu();
    initSettings();
    initChangelog();

    if (document.getElementById('comparison-container')) {
        initComparison();
    } else {
        showPage();
        initNavigation();
        initSearch();
        prefetchChipData();
    }
});
