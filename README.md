# 🦎 ReptDoc

> **"Chip and stuff. Created by a dude who hates having to search through 4 websites trying to find information."**

ReptDoc is a lightweight, responsive web application serving as a comprehensive database for mobile & desktop SoC (System on Chip) specifications. It eliminates the need to cross-check multiple hardware websites varying in accuracy by providing a single, unified interface for all your silicon data needs.

## ✨ Features
* **Detailed Specifications:** Explore granular details for chips across various manufacturers (Apple, Qualcomm, MediaTek, Exynos, HiSilicon, Unisoc, Google Tensor, and more).
  * *Architecture, Process Nodes, Die Sizes*
  * *CPU Topologies, Frequencies, and L2/L3/SLC Caches*
  * *GPU & NPU (AI Accelerator) Configurations*
  * *Modems & Max Memory Specifications*
* **Side-by-Side Comparisons:** Use the dedicated comparison tool to pit two SoCs directly against each other.
* **Benchmark Scores:** Built-in results for core metrics like *Geekbench 6*, *3DMark Wild Life Extreme*, and *Steel Nomad Lite*.
* **Die Shots:** Annotated die shots show up in a chip's expanded card and open in an in-site viewer. Shots are listed in `data/dieshots.json` (`chips` must match chip names exactly) with images in `assets/dieshots/`.
* **Customizable UI:** Full Dark / Light mode support with personalized accent colors.
* **Search Functionality:** Quickly pinpoint the exact silicon you are looking for.
* **Direct Links:** Every series has its own address (like `index.html#snapdragon-8`), so you can bookmark or share it.

## 🚀 Running Locally
Because ReptDoc is built as a static client-side web application using HTML, CSS, and Vanilla JavaScript, there are absolutely no build steps or package managers required to work on it.
1. Clone the repository: `git clone https://github.com/ReptalicaReborn/reptdoc.git`
2. Open `index.html` in your favorite web browser.
3. Enjoy! (Note: Due to strict browser CORS policies, fetching local `.json` translation files using a `file:///` address may fail on some browsers. Running a simple local live server is recommended).

## 📦 Deploying
Netlify runs `scripts/build.mjs` on every deploy (set up in `netlify.toml`) and publishes the result from `dist/`. It minifies the code, merges the chip data into one file, trims the icon font to the icons in use, makes small versions of the die shots, and adds `?v=<hash>` to links so browsers always pick up changes. There are no versions to bump by hand. To try it yourself (Node 20.9 or newer): `npm ci`, `npm run build`, then serve `dist/`.

Fonts, flags and brand logos live in `assets/`, so the site never waits on another host. Any [Material Icons Round](https://fonts.google.com/icons?icon.set=Material+Icons&icon.style=Rounded) icon works by name.

## 🔗 Discord / link embeds
Comparison links (`compare.html?chip1=...&chip2=...`) get a per-comparison embed via a Netlify Edge Function (`netlify/edge-functions/compare-og.js`) that injects Open Graph tags, and a Netlify Function (`netlify/functions/compare-card.mjs`, served at `/og/compare.png`) renders a side-by-side comparison card image (satori + resvg). Chat apps don't run JavaScript, so this has to happen server-side. Both ship with the chip data they need instead of downloading it from the site, so embeds work the same on every domain. The Share button asks for the card straight away, so it's drawn and cached by the time the link is pasted.

Discord remembers a link's embed for about 30 minutes. To see a change sooner, add something to the end of the link, like `&v=2`.

## 🌍 Translations (Weblate)
ReptDoc fully supports community-driven translations. You don't need to know how to code to help translate the interface! The link is https://hosted.weblate.org/projects/reptdoc/

Head over to the localization setup connected via **Weblate** |or submit a direct Pull Request to the `/locales/` directory.
Locale files live in `/locales/` (English is the base; untranslated keys fall back to it). Helper scripts for bulk-editing them are in `/scripts/`.
## <a href="https://hosted.weblate.org/engage/reptdoc/"><img src="https://hosted.weblate.org/widget/reptdoc/open-graph.png" alt="Translation status"></a>
### Translation Credits 💖
Massive thanks to the awesome community members helping bringing ReptDoc to their local languages!
* *(Your name could be here! Check out our Weblate space to contribute!)*

## 🤝 Contributing
Contributions are highly welcomed, especially when it comes to keeping benchmark scores and specification data accurate. If you notice an error in the data or have newly released chip data to add:
1. Fork the repository
2. Edit the matching file in `data/` (one JSON file per series, e.g. `data/snapdragon-8.json`). A brand-new series also needs an entry in `seriesDataMap` in `script.js` and a nav link in `index.html` (its key is what goes after the `#` in its address)
3. Open a Pull Request!

If you'd like to reach out directly regarding contributions or suggestions, contact **thatReppy** on Discord.

## 📝 License
This project operates under the **MIT License**. Feel free to tinker with it.

The fonts in `assets/fonts/` and `assets/og/` keep their own licenses: Google Sans and Share Tech Mono use the [SIL Open Font License](https://openfontlicense.org), and Material Icons uses [Apache 2.0](https://www.apache.org/licenses/LICENSE-2.0).
