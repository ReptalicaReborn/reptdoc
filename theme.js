// Where site data is blocked, every use of localStorage throws, which left the whole page blank.
// Remember the settings for this visit only instead.
try {
    localStorage.getItem('theme');
} catch (e) {
    const saved = new Map();
    Object.defineProperty(window, 'localStorage', {
        value: {
            getItem: key => saved.has(key) ? saved.get(key) : null,
            setItem: (key, value) => { saved.set(key, String(value)); },
            removeItem: key => { saved.delete(key); }
        }
    });
}

/**
 * Light/dark preference: 'system' follows the device and is the default;
 * 'light' and 'dark' are the user's explicit choice.
 */
const systemLightQuery = window.matchMedia ? window.matchMedia('(prefers-color-scheme: light)') : null;

function getThemePreference() {
    let saved = null;
    try { saved = localStorage.getItem('theme'); } catch (e) { }
    return saved === 'light' || saved === 'dark' ? saved : 'system';
}

// Whether the page should be light right now, from the preference and the device setting
function isLightTheme() {
    const pref = getThemePreference();
    if (pref === 'system') return !!(systemLightQuery && systemLightQuery.matches);
    return pref === 'light';
}

/**
 * SECURITY PATCH: Validate that a string is a safe hex color.
 * Rejects anything that isn't #RGB, #RRGGBB, or #RRGGBBAA.
 */
function isValidHexColor(val) {
    return typeof val === 'string' && /^#([0-9A-Fa-f]{3}|[0-9A-Fa-f]{6}|[0-9A-Fa-f]{8})$/.test(val.trim());
}

/**
 * Sanitize a CSS custom property value — only allow safe CSS values.
 * Blocks any string containing HTML-significant characters.
 */
function sanitizeCssValue(val) {
    if (typeof val !== 'string') return '';
    // Strip anything that could break out of a style context
    return val.replace(/[<>"'&]/g, '');
}

/**
 * Mixes two RGB colors by a given percentage.
 * @param {string} color1 - First color in rgb(...) or hex format
 * @param {number} percent - Percentage of color1 (0-100)
 * @param {string} color2 - Second color in hex format (base)
 * @returns {string} - Resulting hex color
 */
function mixColors(color1, percent, color2) {
    const rgb1Match = color1[0] === '#'
        ? [1, 3, 5].map(i => parseInt(color1.slice(i, i + 2), 16))
        : color1.match(/\d+/g);
    if (!rgb1Match || rgb1Match.length < 3) return color2; // Fallback
    const r1 = parseInt(rgb1Match[0]);
    const g1 = parseInt(rgb1Match[1]);
    const b1 = parseInt(rgb1Match[2]);

    const r2 = parseInt(color2.slice(1, 3), 16);
    const g2 = parseInt(color2.slice(3, 5), 16);
    const b2 = parseInt(color2.slice(5, 7), 16);

    const ratio = percent / 100;
    const r = Math.round(r1 * ratio + r2 * (1 - ratio));
    const g = Math.round(g1 * ratio + g2 * (1 - ratio));
    const b = Math.round(b1 * ratio + b2 * (1 - ratio));

    const toHex = (n) => n.toString(16).padStart(2, '0');
    return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

// WCAG contrast between two hex colors, from 1 (same) to 21 (black on white). Text needs 4.5, big titles 3.
function contrastRatio(hexA, hexB) {
    const luminance = (hex) => [0.2126, 0.7152, 0.0722].reduce((sum, weight, i) => {
        const v = parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16) / 255;
        return sum + weight * (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    }, 0);
    const a = luminance(hexA);
    const b = luminance(hexB);
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

/**
 * Get contrasting text color (black or white) for a given hex background
 */
function getContrastColor(hexColor) {
    return contrastRatio('#000000', hexColor) > contrastRatio('#FFFFFF', hexColor) ? '#000000' : '#FFFFFF';
}

// The color itself if text in it is readable on that surface, otherwise the same hue, just dark
// (or light) enough to be: yellow text on white, for one. Badges put the text on a 20% tint
// of its own color, which is harder to read than the plain surface, so that's what has to work.
function readableShade(hex, surface) {
    const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
    const max = Math.max(r, g, b);
    const range = max - Math.min(r, g, b);
    let l = max - range / 2;
    const s = range ? range / (1 - Math.abs(2 * l - 1)) : 0;
    let hue = 0;
    if (range) hue = max === r ? ((g - b) / range + 6) % 6 : max === g ? (b - r) / range + 2 : (r - g) / range + 4;

    const step = getContrastColor(surface) === '#FFFFFF' ? 0.01 : -0.01;
    while (contrastRatio(hex, mixColors(hex, 20, surface)) < 4.5 && l + step > 0 && l + step < 1) {
        l += step;
        hex = '#' + [0, 8, 4].map(n => {
            const k = (n + hue * 2) % 12;
            const v = l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
            return Math.round(v * 255).toString(16).padStart(2, '0');
        }).join('');
    }
    return hex;
}

// Background of the cards in light mode (--md-sys-color-surface-container-lowest), the same in every theme
const LIGHT_CARD = '#F2EFE6';

// Color the browser's toolbar like the page, whatever the theme. Before <body> exists there's
// nothing to read it from; initTheme() covers that.
function syncBrowserColor() {
    if (!document.body) return;
    const background = getComputedStyle(document.body).getPropertyValue('--md-sys-color-background').trim();
    if (!background) return;
    let meta = document.querySelector('meta[name="theme-color"]:not([media])');
    if (!meta) {
        // The two in the page follow the device's light/dark setting, which isn't always the site's
        document.querySelectorAll('meta[name="theme-color"]').forEach(m => m.remove());
        meta = document.createElement('meta');
        meta.name = 'theme-color';
        document.head.appendChild(meta);
    }
    meta.content = background;
}

/**
 * Apply a custom accent color to the theme
 */
function applyCustomAccent(hexColor) {
    if (!hexColor) return;

    // SECURITY PATCH: Validate input is a safe hex color
    if (!isValidHexColor(hexColor)) {
        console.warn('ReptDoc: Rejected invalid accent color:', hexColor);
        return;
    }

    // Normalize hexColor
    const hex = hexColor.toUpperCase();

    // Determine colors for both modes independently
    // This prevents "locking" the theme into one color scheme
    let darkThemeHex = hex;
    let lightThemeHex = hex;

    // Intelligent High-Contrast Monochrome for both modes
    if (hex === '#FFFFFF') {
        lightThemeHex = '#1A1C1E'; // Use dark gray instead of pure black for better look
    }
    if (hex === '#000000') {
        darkThemeHex = '#E6C275'; // Fallback to brand gold for dark mode if black picked
    }

    const root = document.documentElement;
    const mixBaseDark = '#050505';

    // 1. Apply Dark Mode Colors (to :root)
    const rD = parseInt(darkThemeHex.slice(1, 3), 16);
    const gD = parseInt(darkThemeHex.slice(3, 5), 16);
    const bD = parseInt(darkThemeHex.slice(5, 7), 16);
    const rgbDark = `rgb(${rD}, ${gD}, ${bD})`;
    // Buttons, links and headings use the primary color as text, so it has to be readable; the tints don't
    const darkCard = mixColors(rgbDark, 16, mixBaseDark);
    const darkPrimary = readableShade(darkThemeHex, darkCard);

    root.style.setProperty('--md-sys-color-primary', darkPrimary);
    root.style.setProperty('--md-sys-color-on-primary', getContrastColor(darkPrimary));
    const darkPrimaryContainer = mixColors(rgbDark, 30, mixBaseDark);
    root.style.setProperty('--md-sys-color-primary-container', darkPrimaryContainer);
    root.style.setProperty('--md-sys-color-on-primary-container', readableShade(mixColors(rgbDark, 90, '#ffffff'), darkPrimaryContainer));
    root.style.setProperty('--md-sys-color-surface-container', mixColors(rgbDark, 12, mixBaseDark));
    root.style.setProperty('--md-sys-color-surface-container-low', mixColors(rgbDark, 8, mixBaseDark));
    root.style.setProperty('--md-sys-color-surface-container-high', darkCard);
    root.style.setProperty('--md-sys-color-surface-container-highest', mixColors(rgbDark, 22, mixBaseDark));
    root.style.setProperty('--md-sys-color-secondary-container', mixColors(rgbDark, 25, mixBaseDark));
    root.style.setProperty('--md-sys-color-on-secondary-container', mixColors(rgbDark, 90, '#FFFFFF'));
    root.style.setProperty('--md-sys-color-outline', mixColors(rgbDark, 30, '#938F99'));
    root.style.setProperty('--md-sys-color-outline-variant', mixColors(rgbDark, 20, '#49454F'));

    const tintedBackgroundDark = mixColors(rgbDark, 6, mixBaseDark);
    const darkGradientStart = mixColors(rgbDark, 20, mixBaseDark);
    root.style.setProperty('--md-sys-color-background', tintedBackgroundDark);
    root.style.setProperty('--md-sys-color-surface', tintedBackgroundDark);
    root.style.setProperty('--gradient-surface', `radial-gradient(circle at top right, ${darkGradientStart}, ${tintedBackgroundDark} 70%)`);
    root.style.setProperty('--md-sys-color-tertiary', readableShade(mixColors(rgbDark, 50, '#A6C8FF'), darkCard));

    // 2. Apply Light Mode Colors (via dynamic <style> tag)
    const rL = parseInt(lightThemeHex.slice(1, 3), 16);
    const gL = parseInt(lightThemeHex.slice(3, 5), 16);
    const bL = parseInt(lightThemeHex.slice(5, 7), 16);
    const rgbLight = `rgb(${rL}, ${gL}, ${bL})`;

    let styleTag = document.getElementById('dynamic-theme-styles');
    if (!styleTag) {
        styleTag = document.createElement('style');
        styleTag.id = 'dynamic-theme-styles';
        (document.head || document.documentElement).appendChild(styleTag);
    }

    const lightPrimary = readableShade(lightThemeHex, LIGHT_CARD);
    const lightOnPrimary = getContrastColor(lightPrimary);
    const lightPrimaryContainer = mixColors(rgbLight, 25, '#ffffff');
    const lightOnPrimaryContainer = readableShade(mixColors(rgbLight, 90, '#000000'), lightPrimaryContainer);
    const lightSecondaryContainer = mixColors(rgbLight, 15, '#E1E3E8');
    const lightBackground = mixColors(rgbLight, 12, '#FDFBFF');
    const lightSidebar = mixColors(rgbLight, 8, '#F6F8FC');
    const lightTableHeader = mixColors(rgbLight, 15, '#F0F4F9');
    const lightRowHeader = mixColors(rgbLight, 10, '#F6F8FC');
    const lightSearchBox = mixColors(rgbLight, 18, '#F5F5F5');
    const lightGradientStart = mixColors(rgbLight, 28, '#EBF0F8');

    styleTag.innerHTML = `
        body.light-mode {
            --md-sys-color-primary: ${lightPrimary};
            --md-sys-color-on-primary: ${lightOnPrimary};
            --md-sys-color-primary-container: ${lightPrimaryContainer};
            --md-sys-color-on-primary-container: ${lightOnPrimaryContainer};
            --md-sys-color-secondary-container: ${lightSecondaryContainer};
            --md-sys-color-background: ${lightBackground};
            --md-sys-color-surface: ${lightBackground};
            --gradient-surface: radial-gradient(circle at top right, ${lightGradientStart}, ${lightBackground} 70%);
        }
        
        body.light-mode .sidebar { background-color: ${lightSidebar} !important; }
        body.light-mode .chip-table thead th { background-color: ${lightTableHeader} !important; }
        body.light-mode .chip-table .row-header { background-color: ${lightRowHeader} !important; }
        body.light-mode .search-box { background-color: ${lightSearchBox} !important; }

        /* Fix for breadcrumbs and other light-mode hardcoded items */
        body.light-mode .breadcrumbs { background: ${mixColors(rgbLight, 5, '#FFFFFF')} !important; }
    `;

    syncBrowserColor();

    // console.log('ReptDoc: Custom accent applied:', hexColor);
}

/**
 * Remove custom accent and restore default brand colors
 */
function removeCustomAccent() {
    // globalSystemAccent = null; // Removed undefined var reference
    const root = document.documentElement;

    root.style.removeProperty('--md-sys-color-primary');
    root.style.removeProperty('--md-sys-color-on-primary');
    root.style.removeProperty('--md-sys-color-primary-container');
    root.style.removeProperty('--md-sys-color-on-primary-container');
    root.style.removeProperty('--md-sys-color-surface-container');
    root.style.removeProperty('--md-sys-color-surface-container-low');
    root.style.removeProperty('--md-sys-color-surface-container-high');
    root.style.removeProperty('--md-sys-color-surface-container-highest');
    root.style.removeProperty('--md-sys-color-secondary-container');
    root.style.removeProperty('--md-sys-color-on-secondary-container');
    root.style.removeProperty('--md-sys-color-outline');
    root.style.removeProperty('--md-sys-color-outline-variant');
    root.style.removeProperty('--md-sys-color-background');
    root.style.removeProperty('--md-sys-color-surface');
    root.style.removeProperty('--gradient-surface');
    root.style.removeProperty('--md-sys-color-tertiary');

    const styleTag = document.getElementById('dynamic-theme-styles');
    if (styleTag) {
        styleTag.remove();
    }

    syncBrowserColor();

    console.log('ReptDoc: Accent reset to default');
}

// Runs once the page is parsed
function initTheme() {
    syncBrowserColor();
}

// The "Language & Theme" button shows the current mode
function syncThemeIcon() {
    const icon = document.getElementById('theme-icon');
    if (icon) icon.textContent = document.body.classList.contains('light-mode') ? 'light_mode' : 'dark_mode';
}
document.addEventListener('DOMContentLoaded', syncThemeIcon);

// Show the page in light or dark: body class, icons, browser theme colour and accent colours
function applyThemeMode(isLight) {
    document.body.classList.toggle('light-mode', isLight);

    syncThemeIcon();

    // Re-apply Trans Pride or Accent if enabled (handles variable updates for the new mode)
    if (isTransPrideOn()) {
        applyTransPrideTheme();
    } else if (getActivePrideKey()) {
        applyPrideTheme(getActivePrideKey());
    } else {
        const isAccentEnabled = localStorage.getItem('reptdoc_accent_enabled') === 'true';
        if (isAccentEnabled) {
            const savedAccent = localStorage.getItem('reptdoc_accent');
            if (savedAccent) applyCustomAccent(savedAccent);
        }
    }
    syncBrowserColor();
}

// Flip between light and dark; this becomes the user's explicit choice
window.toggleTheme = function (clickedElement) {
    const isLight = !document.body.classList.contains('light-mode');
    localStorage.setItem('theme', isLight ? 'light' : 'dark');
    applyThemeMode(isLight);
};

// Settings picker: 'system', 'light' or 'dark'
window.setThemePreference = function (pref) {
    localStorage.setItem('theme', pref);
    const isLight = isLightTheme();
    if (isLight !== document.body.classList.contains('light-mode')) applyThemeMode(isLight);
};

// On 'system', switch along with the device while the page is open
if (systemLightQuery) {
    const followSystemTheme = () => {
        if (getThemePreference() !== 'system' || !document.body) return;
        const isLight = isLightTheme();
        if (isLight !== document.body.classList.contains('light-mode')) applyThemeMode(isLight);
    };
    if (systemLightQuery.addEventListener) systemLightQuery.addEventListener('change', followSystemTheme);
    else if (systemLightQuery.addListener) systemLightQuery.addListener(followSystemTheme);
}

/**
 * Apply special Trans Pride multi-color theme
 * Uses the transgender flag colors: Light Blue (#55CDFC), Pink (#F7A8B8), White (#FFFFFF)
 */
function applyTransPrideTheme() {
    const root = document.documentElement;
    const isLight = isLightTheme();

    // Trans flag colors
    const transBlue = '#55CDFC';
    const transPink = '#F7A8B8';
    const transWhite = '#FFFFFF';

    // Only one pride theme at a time
    removePrideTheme();
    // Add the class for CSS animations and decorations
    document.documentElement.classList.add('trans-pride-theme');

    if (!isLight) {
        // --- DARK MODE ---
        const mixBaseDark = '#050505';
        const rgbPink = `rgb(247, 168, 184)`;
        const rgbBlue = `rgb(85, 205, 252)`;

        root.style.setProperty('--md-sys-color-primary', rgbPink);
        root.style.setProperty('--md-sys-color-on-primary', '#3D0A15');
        root.style.setProperty('--md-sys-color-primary-container', mixColors(rgbPink, 30, mixBaseDark));
        root.style.setProperty('--md-sys-color-on-primary-container', mixColors(rgbPink, 90, '#ffffff'));
        root.style.setProperty('--md-sys-color-surface-container', mixColors(rgbBlue, 8, mixBaseDark));
        root.style.setProperty('--md-sys-color-surface-container-low', mixColors(rgbBlue, 5, mixBaseDark));
        root.style.setProperty('--md-sys-color-surface-container-high', mixColors(rgbBlue, 12, mixBaseDark));
        root.style.setProperty('--md-sys-color-surface-container-highest', mixColors(rgbBlue, 18, mixBaseDark));
        root.style.setProperty('--md-sys-color-secondary-container', mixColors(rgbBlue, 20, mixBaseDark));
        root.style.setProperty('--md-sys-color-on-secondary-container', mixColors(rgbBlue, 90, '#FFFFFF'));
        root.style.setProperty('--md-sys-color-outline', mixColors(rgbPink, 25, '#938F99'));
        root.style.setProperty('--md-sys-color-outline-variant', mixColors(rgbBlue, 15, '#49454F'));

        const tintedBg = mixColors(rgbBlue, 4, mixBaseDark);
        root.style.setProperty('--md-sys-color-background', tintedBg);
        root.style.setProperty('--md-sys-color-surface', tintedBg);
        root.style.setProperty('--gradient-surface', `radial-gradient(circle at top left, ${mixColors(rgbPink, 15, mixBaseDark)}, ${tintedBg} 50%, ${mixColors(rgbBlue, 12, mixBaseDark)} 100%)`);
        root.style.setProperty('--md-sys-color-tertiary', rgbBlue);

        // Trans-specific custom properties for CSS decorations
        root.style.setProperty('--trans-pink', transPink);
        root.style.setProperty('--trans-blue', transBlue);
        root.style.setProperty('--trans-white', transWhite);
    }

    // Light Mode via dynamic style tag
    let styleTag = document.getElementById('dynamic-theme-styles');
    if (!styleTag) {
        styleTag = document.createElement('style');
        styleTag.id = 'dynamic-theme-styles';
        (document.head || document.documentElement).appendChild(styleTag);
    }

    styleTag.innerHTML = `
        /* Trans Pride Light Mode */
        body.light-mode {
            --md-sys-color-primary: ${readableShade('#C74B7A', LIGHT_CARD)};
            --md-sys-color-on-primary: #FFFFFF;
            --md-sys-color-primary-container: #FFD9E4;
            --md-sys-color-on-primary-container: #3E0021;
            --md-sys-color-secondary-container: #D0E8F8;
            --md-sys-color-background: #FFF5F8;
            --md-sys-color-surface: #FFF5F8;
            --gradient-surface: radial-gradient(circle at top left, #FFE4EC, #FFF5F8 50%, #E4F4FF 100%);
            --md-sys-color-tertiary: ${readableShade('#2C8BC7', LIGHT_CARD)};
        }
        body.light-mode .sidebar { background-color: #F8F0F5 !important; }
        body.light-mode .chip-table thead th { background-color: #F0EBF4 !important; }
        body.light-mode .chip-table .row-header { background-color: #F5F0F8 !important; }
        body.light-mode .breadcrumbs { background: #FFF0F5 !important; }

        /* Trans Pride Flag Stripe on Sidebar */
        .trans-pride-theme .sidebar::after {
            content: '';
            position: absolute;
            bottom: 0;
            left: 0;
            right: 0;
            height: 5px;
            background: linear-gradient(to right, ${transBlue} 0%, ${transBlue} 20%, ${transPink} 20%, ${transPink} 40%, ${transWhite} 40%, ${transWhite} 60%, ${transPink} 60%, ${transPink} 80%, ${transBlue} 80%, ${transBlue} 100%);
            border-radius: 0 0 var(--shape-corner-xl) 0;
            z-index: 10;
        }

        ${prideTitleStyles('.trans-pride-theme', [transBlue, transPink, transWhite, transPink], ['#2C8BC7', '#C74B7A'])}

        /* Benchmark bars with trans colors */
        .trans-pride-theme .benchmark-bar {
            background: linear-gradient(90deg, ${transBlue}, ${transPink}) !important;
        }

        /* Nav active item with trans accent */
        .trans-pride-theme .nav-item.active {
            background: linear-gradient(135deg, rgba(85, 205, 252, 0.15), rgba(247, 168, 184, 0.15)) !important;
        }

        /* btn-contained trans gradient */
        .trans-pride-theme .btn-contained {
            background: linear-gradient(135deg, ${transPink}, ${transBlue}) !important;
            color: #1A1A2E !important;
        }
        .trans-pride-theme .btn-contained:hover {
            box-shadow: 0 8px 24px rgba(85, 205, 252, 0.3), 0 4px 12px rgba(247, 168, 184, 0.3) !important;
        }

        /* Welcome credits border gradient */
        .trans-pride-theme .welcome-credits {
            /* border-image ignores border-radius, so paint the gradient as a clipped background instead */
            border: 2px solid transparent !important;
            border-radius: 24px !important;
            background: linear-gradient(var(--md-sys-color-surface-variant), var(--md-sys-color-surface-variant)) padding-box,
                linear-gradient(135deg, ${transBlue}, ${transPink}, ${transWhite}, ${transPink}, ${transBlue}) border-box !important;
        }

        /* Scrollbar trans colors */
        .trans-pride-theme ::-webkit-scrollbar-thumb:hover {
            background: linear-gradient(${transPink}, ${transBlue}) !important;
        }
    `;

    syncBrowserColor();
}

/**
 * Flag gradient on the logo and the page titles, slowly moving back and forth on the logo and home title.
 * Flag colors are often too pale for a light page (white even disappears), so light mode has its own.
 */
function prideTitleStyles(cls, darkColors, lightColors) {
    const once = (colors) => `linear-gradient(135deg, ${colors.join(', ')})`;
    const loop = (colors) => once([...colors, colors[0]]);
    return `
        ${cls} { --pride-title: ${once(darkColors)}; --pride-title-loop: ${loop(darkColors)}; }
        ${cls} body.light-mode { --pride-title: ${once(lightColors)}; --pride-title-loop: ${loop(lightColors)}; }

        ${cls} .logo-area h2,
        ${cls} .welcome-title,
        ${cls} .compare-header h1 {
            background-image: var(--pride-title) !important;
            -webkit-background-clip: text !important;
            background-clip: text !important;
            -webkit-text-fill-color: transparent !important;
        }

        @media (prefers-reduced-motion: no-preference) {
            ${cls} .logo-area h2,
            ${cls} .welcome-title {
                background-image: var(--pride-title-loop) !important;
                background-size: 300% 300% !important;
                animation: prideGradientShift 6s ease-in-out infinite !important;
            }
        }

        @keyframes prideGradientShift {
            0% { background-position: 0% 50%; }
            50% { background-position: 100% 50%; }
            100% { background-position: 0% 50%; }
        }`;
}

/**
 * Flag-based pride themes, selected as the '<key>-pride' accent preset. Each one lists its
 * flag stripes (color, weight) plus the palette used for dark and light mode. `text` is the title
 * gradient; the light one uses the flag's darker colors. `button` and `onButton` are only needed
 * where the site's usual dark text can't be read on the `bar` gradient.
 * Keep the stripes/gradients in sync with PRIDE in netlify/functions/compare-card.mjs.
 */
const PRIDE_THEMES = {
    nonbinary: {
        label: 'Non-binary',
        stripes: [['#FCF434', 1], ['#FFFFFF', 1], ['#9C59D1', 1], ['#2C2C2C', 1]],
        bar: ['#FCF434', '#9C59D1'],
        text: ['#FCF434', '#FFFFFF', '#9C59D1', '#C9A6EE'],
        dark: { primary: '#FCF434', tint: '#9C59D1', tertiary: '#C9A6EE', glow: '#FCF434' },
        light: { text: ['#8F8200', '#9C59D1'], primary: '#7A6D00', container: '#FFF9A8', onContainer: '#211E00', secondary: '#E9DDF6', bg: '#FAF7FF', edge1: '#FFFBC9', edge2: '#EADCF8', tertiary: '#7A3FB5', sidebar: '#F3EDF9', thead: '#EEE6F6', row: '#F3EDF9', crumbs: '#F6F0FB' },
    },
    gay: {
        label: 'Gay',
        stripes: [['#078D70', 1], ['#26CEAA', 1], ['#98E8C1', 1], ['#FFFFFF', 1], ['#7BADE2', 1], ['#5049CC', 1], ['#3D1A78', 1]],
        bar: ['#26CEAA', '#5049CC'],
        button: ['#26CEAA', '#7BADE2'],
        text: ['#26CEAA', '#98E8C1', '#7BADE2', '#9A94FF'],
        dark: { primary: '#98E8C1', tint: '#26CEAA', tertiary: '#7BADE2', glow: '#5049CC' },
        light: { text: ['#078D70', '#5049CC', '#3D1A78'], primary: '#00705A', container: '#C6F3DF', onContainer: '#00201A', secondary: '#DCE3F8', bg: '#F4FBF8', edge1: '#D8F5EA', edge2: '#DDDFF8', tertiary: '#3D4FB8', sidebar: '#EBF5F1', thead: '#E4F0EC', row: '#EBF5F1', crumbs: '#EEF7F3' },
    },
    lesbian: {
        label: 'Lesbian',
        stripes: [['#D52D00', 1], ['#EF7627', 1], ['#FF9A56', 1], ['#FFFFFF', 1], ['#D162A4', 1], ['#B55690', 1], ['#A30262', 1]],
        bar: ['#FF9A56', '#D162A4'],
        text: ['#FF9A56', '#FFFFFF', '#D162A4', '#F08CC4'],
        dark: { primary: '#FF9A56', tint: '#D162A4', tertiary: '#F08CC4', glow: '#EF7627' },
        light: { text: ['#D52D00', '#D162A4', '#A30262'], primary: '#B33C00', container: '#FFDCC8', onContainer: '#3A0F00', secondary: '#F7DDEA', bg: '#FFF7F2', edge1: '#FFE6D6', edge2: '#F8DCEB', tertiary: '#A30262', sidebar: '#FAF0EA', thead: '#F5E8E2', row: '#FAF0EA', crumbs: '#FDF3EE' },
    },
    bisexual: {
        label: 'Bisexual',
        stripes: [['#D60270', 2], ['#9B4F96', 1], ['#0038A8', 2]],
        bar: ['#D60270', '#0038A8'],
        onButton: '#FFFFFF',
        text: ['#FF5FAE', '#C58AD0', '#6F9BFF'],
        dark: { primary: '#FF5FAE', tint: '#9B4F96', tertiary: '#7FA6FF', glow: '#0038A8' },
        light: { text: ['#D60270', '#9B4F96', '#0038A8'], primary: '#B0015C', container: '#FFD8EA', onContainer: '#3E0021', secondary: '#E6DAF2', bg: '#FCF6FB', edge1: '#FFE0EF', edge2: '#DCE4FA', tertiary: '#0038A8', sidebar: '#F6EEF5', thead: '#F0E6EF', row: '#F6EEF5', crumbs: '#F9F1F8' },
    },
    pansexual: {
        label: 'Pansexual',
        stripes: [['#FF218C', 1], ['#FFD800', 1], ['#21B1FF', 1]],
        bar: ['#FF218C', '#FFD800', '#21B1FF'],
        text: ['#FF5FAE', '#FFD800', '#21B1FF'],
        dark: { primary: '#FFD800', tint: '#21B1FF', tertiary: '#FF6FB0', glow: '#FF218C' },
        light: { text: ['#F0147F', '#8F7A00', '#0A7BB5'], primary: '#7A6500', container: '#FFF0A0', onContainer: '#211A00', secondary: '#D6EEFB', bg: '#FFFBF0', edge1: '#FFE3F0', edge2: '#DAF0FF', tertiary: '#0A7BB5', sidebar: '#F8F4E8', thead: '#F2EDDD', row: '#F8F4E8', crumbs: '#FBF7EA' },
    },
};

// CSS linear-gradient with hard stripes following the flag, e.g. for the sidebar stripe or preset swatch
function prideFlagGradient(key, direction) {
    const stripes = PRIDE_THEMES[key].stripes;
    const total = stripes.reduce((sum, s) => sum + s[1], 0);
    let at = 0;
    const stops = stripes.map(([color, weight]) => {
        const from = (at / total) * 100;
        at += weight;
        return `${color} ${from}%, ${color} ${(at / total) * 100}%`;
    });
    return `linear-gradient(${direction || 'to right'}, ${stops.join(', ')})`;
}

// Trans pride: chosen in settings, or on by itself on awareness dates
function isTransPrideOn() {
    const choice = localStorage.getItem('reptdoc_trans_pride');
    return choice === 'true' || (choice !== 'false' && isTransAwarenessDate());
}

// Key of the pride theme chosen in settings (and enabled), or null
function getActivePrideKey() {
    if (localStorage.getItem('reptdoc_accent_enabled') !== 'true') return null;
    const accent = localStorage.getItem('reptdoc_accent') || '';
    const key = accent.replace(/-pride$/, '');
    return accent.endsWith('-pride') && PRIDE_THEMES[key] ? key : null;
}

function applyPrideTheme(key) {
    const cfg = PRIDE_THEMES[key];
    if (!cfg) return;
    const root = document.documentElement;
    const isLight = isLightTheme();
    const L = cfg.light;

    // Only one pride theme at a time
    root.classList.remove('trans-pride-theme');
    Object.keys(PRIDE_THEMES).forEach(k => root.classList.remove(`${k}-pride-theme`));
    root.classList.add(`${key}-pride-theme`);

    if (!isLight) {
        const mixBaseDark = '#050505';
        const primary = cfg.dark.primary;
        const tint = cfg.dark.tint;

        root.style.setProperty('--md-sys-color-primary', cfg.dark.primary);
        root.style.setProperty('--md-sys-color-on-primary', '#1A1A1A');
        root.style.setProperty('--md-sys-color-primary-container', mixColors(primary, 25, mixBaseDark));
        root.style.setProperty('--md-sys-color-on-primary-container', mixColors(primary, 90, '#ffffff'));
        root.style.setProperty('--md-sys-color-surface-container', mixColors(tint, 10, mixBaseDark));
        root.style.setProperty('--md-sys-color-surface-container-low', mixColors(tint, 6, mixBaseDark));
        root.style.setProperty('--md-sys-color-surface-container-high', mixColors(tint, 15, mixBaseDark));
        root.style.setProperty('--md-sys-color-surface-container-highest', mixColors(tint, 22, mixBaseDark));
        root.style.setProperty('--md-sys-color-secondary-container', mixColors(tint, 28, mixBaseDark));
        root.style.setProperty('--md-sys-color-on-secondary-container', mixColors(tint, 85, '#FFFFFF'));
        root.style.setProperty('--md-sys-color-outline', mixColors(primary, 20, '#938F99'));
        root.style.setProperty('--md-sys-color-outline-variant', mixColors(tint, 18, '#49454F'));

        const tintedBg = mixColors(tint, 5, mixBaseDark);
        root.style.setProperty('--md-sys-color-background', tintedBg);
        root.style.setProperty('--md-sys-color-surface', tintedBg);
        root.style.setProperty('--gradient-surface', `radial-gradient(circle at top left, ${mixColors(cfg.dark.glow, 12, mixBaseDark)}, ${tintedBg} 50%, ${mixColors(tint, 16, mixBaseDark)} 100%)`);
        root.style.setProperty('--md-sys-color-tertiary', cfg.dark.tertiary);
    }

    let styleTag = document.getElementById('dynamic-theme-styles');
    if (!styleTag) {
        styleTag = document.createElement('style');
        styleTag.id = 'dynamic-theme-styles';
        (document.head || document.documentElement).appendChild(styleTag);
    }

    const cls = `.${key}-pride-theme`;
    const textGradient = `linear-gradient(135deg, ${[...cfg.text, cfg.text[0]].join(', ')})`;
    const barGradient = `linear-gradient(90deg, ${cfg.bar.join(', ')})`;
    const buttonGradient = `linear-gradient(135deg, ${(cfg.button || cfg.bar).join(', ')})`;
    styleTag.innerHTML = `
        /* ${cfg.label} Pride Light Mode */
        body.light-mode {
            --md-sys-color-primary: ${readableShade(L.primary, LIGHT_CARD)};
            --md-sys-color-on-primary: #FFFFFF;
            --md-sys-color-primary-container: ${L.container};
            --md-sys-color-on-primary-container: ${L.onContainer};
            --md-sys-color-secondary-container: ${L.secondary};
            --md-sys-color-background: ${L.bg};
            --md-sys-color-surface: ${L.bg};
            --gradient-surface: radial-gradient(circle at top left, ${L.edge1}, ${L.bg} 50%, ${L.edge2} 100%);
            --md-sys-color-tertiary: ${readableShade(L.tertiary, LIGHT_CARD)};
        }
        body.light-mode .sidebar { background-color: ${L.sidebar} !important; }
        body.light-mode .chip-table thead th { background-color: ${L.thead} !important; }
        body.light-mode .chip-table .row-header { background-color: ${L.row} !important; }
        body.light-mode .breadcrumbs { background: ${L.crumbs} !important; }

        /* Flag stripe on the sidebar */
        ${cls} .sidebar::after {
            content: '';
            position: absolute;
            bottom: 0;
            left: 0;
            right: 0;
            height: 5px;
            background: ${prideFlagGradient(key)};
            border-radius: 0 0 var(--shape-corner-xl) 0;
            z-index: 10;
        }

        ${prideTitleStyles(cls, cfg.text, L.text)}

        ${cls} .benchmark-bar {
            background: ${barGradient} !important;
        }

        ${cls} .nav-item.active {
            background: linear-gradient(135deg, ${hexToRgba(cfg.bar[0], 0.15)}, ${hexToRgba(cfg.bar[cfg.bar.length - 1], 0.18)}) !important;
        }

        ${cls} .btn-contained {
            background: ${buttonGradient} !important;
            color: ${cfg.onButton || '#1A1A2E'} !important;
        }
        ${cls} .btn-contained:hover {
            box-shadow: 0 8px 24px ${hexToRgba(cfg.bar[cfg.bar.length - 1], 0.3)}, 0 4px 12px ${hexToRgba(cfg.bar[0], 0.3)} !important;
        }

        /* Gradient border that keeps the rounded corners (border-image would not) */
        ${cls} .welcome-credits {
            border: 2px solid transparent !important;
            border-radius: 24px !important;
            background: linear-gradient(var(--md-sys-color-surface-variant), var(--md-sys-color-surface-variant)) padding-box,
                ${textGradient} border-box !important;
        }

        ${cls} ::-webkit-scrollbar-thumb:hover {
            background: linear-gradient(${cfg.bar.join(', ')}) !important;
        }
    `;

    syncBrowserColor();
}

function removePrideTheme() {
    Object.keys(PRIDE_THEMES).forEach(k => document.documentElement.classList.remove(`${k}-pride-theme`));
}

function hexToRgba(hex, alpha) {
    const n = parseInt(hex.slice(1), 16);
    return `rgba(${n >> 16}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

/**
 * Remove trans pride theme and restore defaults
 */
function removeTransPrideTheme() {
    document.documentElement.classList.remove('trans-pride-theme');
    removePrideTheme();

    // Remove inline style properties
    const root = document.documentElement;
    root.style.removeProperty('--trans-pink');
    root.style.removeProperty('--trans-blue');
    root.style.removeProperty('--trans-white');

    // Call existing remove logic
    removeCustomAccent();
}

/**
 * Check if today is a trans awareness date
 * March 31 = International Transgender Day of Visibility
 * November 13-19 = Transgender Awareness Week
 * November 20 = Transgender Day of Remembrance
 */
function isTransAwarenessDate() {
    const now = new Date();
    const month = now.getMonth(); // 0-indexed
    const day = now.getDate();

    // March 31 - Trans Day of Visibility
    if (month === 2 && day === 31) return true;

    // November 13-20 - Awareness Week + Day of Remembrance
    if (month === 10 && day >= 13 && day <= 20) return true;

    return false;
}

// Automatically apply Custom Accent or Bavarian Theme during parsing script (in <head>)
(function () {
    // Only run if we are in the head (initial parse) or DOM not fully ready
    if (!document.body) {
        // Wait for body to be available if needed, but for accent we can just apply variables to :root
        // Special case: we can't check body class yet, so we assume dark or check localStorage directly
        const savedTheme = localStorage.getItem('theme');
        const isLight = savedTheme === 'light';
        // We skip meta-tag updates during head-parse as they'll be handled in initTheme
    }

    const lang = localStorage.getItem('reptdoc_lang') || 'en';
    if (lang === 'de@informal') {
        applyCustomAccent('#61B2E4');
        return;
    }

    // Apply Trans Pride theme if explicitly enabled OR if it's an awareness date and not explicitly disabled
    if (isTransPrideOn()) {
        applyTransPrideTheme();
        return;
    }

    if (getActivePrideKey()) {
        applyPrideTheme(getActivePrideKey());
        return;
    }

    const isAccentEnabled = localStorage.getItem('reptdoc_accent_enabled') === 'true';
    const savedAccent = localStorage.getItem('reptdoc_accent');
    if (isAccentEnabled && savedAccent && savedAccent !== 'trans-pride') {
        // SECURITY PATCH: Validate before applying — isValidHexColor is now enforced in applyCustomAccent
        applyCustomAccent(savedAccent);
    }
})();

// Apply the theme (the saved choice, or the device's setting by default) before
// first paint. theme.js runs from <head>, so <body> doesn't exist yet; add the
// class the moment the parser creates it.
(function () {
    let isLight = false;
    try { isLight = isLightTheme(); } catch (e) { }
    if (!isLight) return;
    const apply = () => {
        if (!document.body) return false;
        document.body.classList.add('light-mode');
        return true;
    };
    if (apply()) return;
    const observer = new MutationObserver(() => { if (apply()) observer.disconnect(); });
    observer.observe(document.documentElement, { childList: true });
})();
