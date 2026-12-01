#!/usr/bin/env node
/* Static site builder. Plain Node, no dependencies.
   Usage: node tools/build.js
   Reads src/pages/**.html, wraps each in a layout, writes to site/.
   Each page starts with:  <!--@ {"title":"…","description":"…","layout":"site","nav":"pricing","scripts":["x.js"]} -->
   Inside pages and partials, {{root}} becomes the relative path back to the site root. */
const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");
const SRC = path.join(ROOT, "src");
const OUT = path.join(ROOT, "site");
const BRAND = "Calyra Health";
const SITE_URL = "https://www.example.com"; // LAUNCH: set the real domain (used in sitemap + canonicals)

const read = (p) => fs.readFileSync(p, "utf8");
const partial = (name) => read(path.join(SRC, "partials", name + ".html"));

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const p = path.join(dir, d.name);
    return d.isDirectory() ? walk(p) : d.name.endsWith(".html") ? [p] : [];
  });
}

const NAV = [
  ["skin-care", "skin-care/index.html", "Skin Care"],
  ["weight-loss", "weight-loss/index.html", "Weight Loss"],
  ["mens-health", "mens-health/index.html", "Men's Health"],
  ["peptides", "peptides/index.html", 'Peptides <span class="soon">Soon</span>'],
  ["how", "how-it-works.html", "How it works"],
  ["pricing", "pricing.html", "Pricing"],
];

const LOGO_MARK = '<svg class="logo-mark" viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="9" fill="#0f4c5c"/><path d="M21 10.5a7 7 0 1 0 0 11" stroke="#fff" stroke-width="3.2" fill="none" stroke-linecap="round"/></svg>';

function head(meta, rel, extraCss) {
  const title = meta.title ? `${meta.title} | ${BRAND}` : BRAND;
  const canonical = SITE_URL + "/" + rel.replace(/(^|\/)index\.html$/, "$1");
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
${meta.description ? `<meta name="description" content="${meta.description}">\n` : ""}<meta name="robots" content="noindex, nofollow"><!-- PREVIEW: remove at launch -->
${meta.layout === "site" && !meta.noCanonical ? `<link rel="canonical" href="${canonical}">\n` : ""}<link rel="icon" type="image/png" sizes="32x32" href="{{root}}assets/img/brand/favicon-32.png">
<link rel="apple-touch-icon" href="{{root}}assets/img/brand/apple-touch-icon.png">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Fraunces:ital,opsz,wght@0,9..144,400;0,9..144,500;0,9..144,600;1,9..144,400;1,9..144,500&family=DM+Sans:opsz,wght@9..40,400;9..40,500;9..40,600;9..40,700&display=swap" rel="stylesheet">
<link rel="stylesheet" href="{{root}}assets/css/styles.css">
${extraCss.map((c) => `<link rel="stylesheet" href="{{root}}assets/css/${c}">`).join("\n")}
${meta.schema ? `<script type="application/ld+json">${JSON.stringify(meta.schema)}</script>\n` : ""}</head>`;
}

function header(meta) {
  const links = NAV.map(([k, href, label]) => `<li><a href="{{root}}${href}"${meta.nav === k ? ' aria-current="page"' : ""}>${label}</a></li>`).join("\n      ");
  return `<header class="site-header">
  <nav class="wrap nav" aria-label="Main">
    <a href="{{root}}index.html" class="logo" aria-label="${BRAND} home"><picture><source type="image/webp" srcset="{{root}}assets/img/brand/calyra-logo.webp"><img class="logo-img" src="{{root}}assets/img/brand/calyra-logo.png" alt="Calyra Health" width="297" height="128"></picture></a>
    <ul class="nav-links">
      ${links}
      <li class="m-only"><a href="{{root}}login.html" data-auth-link>Log in</a></li>
    </ul>
    <div class="nav-cta">
      <a href="{{root}}login.html" class="login" data-auth-link>Log in</a>
      <a href="{{root}}quiz.html" class="btn btn-primary">Get started</a>
      <button class="menu-btn" aria-label="Open menu" aria-expanded="false"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 8h16M4 16h16"/></svg></button>
    </div>
  </nav>
</header>`;
}

function crumbs(meta) {
  if (!meta.crumbs) return "";
  const items = [["Home", "index.html"], ...meta.crumbs];
  const html = items.map(([label, href], i) => i === items.length - 1 ? `<li aria-current="page">${label}</li>` : `<li><a href="{{root}}${href}">${label}</a></li>`).join("");
  return `<nav class="crumbs wrap" aria-label="Breadcrumb"><ol>${html}</ol></nav>`;
}

function breadcrumbSchema(meta) {
  if (!meta.crumbs) return null;
  const items = [["Home", "index.html"], ...meta.crumbs];
  return { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: items.map(([name, href], i) => ({ "@type": "ListItem", position: i + 1, name, item: SITE_URL + "/" + href.replace(/(^|\/)index\.html$/, "$1") })) };
}

const scriptTags = (list) => list.map((s) => `<script src="{{root}}assets/js/${s}"></script>`).join("\n");

function layoutSite(meta, body, rel) {
  const bc = breadcrumbSchema(meta);
  const m = { ...meta };
  if (bc) m.schema = m.schema ? [].concat(m.schema, bc) : bc;
  return `${head(m, rel, meta.css || [])}
<body${meta.bodyClass ? ` class="${meta.bodyClass}"` : ""}>
${partial("sprite")}
${header(meta)}
<main id="main">
${crumbs(meta)}
${body}
</main>
${partial("footer")}
${scriptTags(["config.js", "reviews.js", "api.js", "main.js", ...(meta.scripts || [])])}
</body>
</html>`;
}

function layoutFunnel(meta, body, rel) {
  return `${head(meta, rel, ["funnel.css", ...(meta.css || [])])}
<body class="funnel${meta.bodyClass ? " " + meta.bodyClass : ""}">
<header class="funnel-top">
  <div class="funnel-bar">
    ${meta.back ? '<button class="back" id="back" aria-label="Back" hidden><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M15 6l-6 6 6 6"/></svg></button>' : ""}
    <a href="{{root}}index.html" class="logo"><picture><source type="image/webp" srcset="{{root}}assets/img/brand/calyra-logo.webp"><img class="logo-img" src="{{root}}assets/img/brand/calyra-logo.png" alt="Calyra Health" width="297" height="128"></picture></a>
    <span class="secure"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg><span>Private &amp; secure</span></span>
  </div>
  ${meta.progress ? '<div class="progress"><i id="progress"></i></div>' : ""}
</header>
${body}
${scriptTags(["config.js", "api.js", "main.js", ...(meta.scripts || [])])}
</body>
</html>`;
}

function layoutPortal(meta, body, rel) {
  return `${head(meta, rel, ["portal.css", ...(meta.css || [])])}
<body class="portal-body">
<header class="portal-top">
  <div class="portal-bar">
    <a href="{{root}}index.html" class="logo"><picture><source type="image/webp" srcset="{{root}}assets/img/brand/calyra-logo.webp"><img class="logo-img" src="{{root}}assets/img/brand/calyra-logo.png" alt="Calyra Health" width="297" height="128"></picture></a>
    <div class="portal-user"><span id="pu-name"></span><button class="btn btn-ghost btn-sm" id="logout">Log out</button></div>
  </div>
</header>
${body}
${scriptTags(["config.js", "api.js", "main.js", ...(meta.scripts || [])])}
</body>
</html>`;
}

const LAYOUTS = { site: layoutSite, funnel: layoutFunnel, portal: layoutPortal };

/* {{photo name="x" alt="…" eager sizes="…"}} → responsive <picture> from site/assets/img/people/x(.webp|-640.webp|.jpg).
   Dimensions are read from the JPEG so the browser reserves space (no layout shift). */
function jpegSize(file) {
  const b = fs.readFileSync(file); let i = 2;
  while (i < b.length) { const m = b[i + 1], len = b.readUInt16BE(i + 2); if (m >= 0xc0 && m <= 0xc3) return { h: b.readUInt16BE(i + 5), w: b.readUInt16BE(i + 7) }; i += 2 + len; }
  throw new Error("no SOF in " + file);
}
function photos(html) {
  return html.replace(/\{\{photo ([^}]*)\}\}/g, (_, attrs) => {
    const a = Object.fromEntries([...attrs.matchAll(/(\w+)(?:="([^"]*)")?/g)].map((m) => [m[1], m[2] ?? true]));
    const dir = path.join(OUT, "assets", "img", "people");
    if (!fs.existsSync(path.join(dir, a.name + ".jpg"))) throw new Error("missing photo " + a.name);
    if (typeof a.alt !== "string") throw new Error("photo " + a.name + " needs alt text (alt=\"\" only for decorative images)");
    const { w, h } = jpegSize(path.join(dir, a.name + ".jpg"));
    const src = "{{root}}assets/img/people/" + a.name;
    return `<picture><source type="image/webp" srcset="${src}-640.webp 640w, ${src}.webp ${w}w" sizes="${a.sizes || "(max-width:1020px) 100vw, 50vw"}"><img src="${src}.jpg" alt="${a.alt}" width="${w}" height="${h}" ${a.eager ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async"></picture>`;
  });
}

/* ---------- build ---------- */
const pages = walk(path.join(SRC, "pages"));
const sitemap = [];
let count = 0;
for (const file of pages) {
  const rel = path.relative(path.join(SRC, "pages"), file).split(path.sep).join("/");
  let raw = read(file);
  const m = raw.match(/^<!--@\s*([\s\S]*?)\s*-->\s*\n?/);
  if (!m) throw new Error(`${rel}: missing <!--@ meta --> header`);
  const meta = { layout: "site", ...JSON.parse(m[1]) };
  const body = raw.slice(m[0].length);
  const layout = LAYOUTS[meta.layout];
  if (!layout) throw new Error(`${rel}: unknown layout ${meta.layout}`);
  const depth = rel.split("/").length - 1;
  const root = depth ? "../".repeat(depth) : "";
  const html = photos(layout(meta, body, rel)).split("{{root}}").join(root);
  const leftover = html.match(/\{\{[a-z]+\}\}/);
  if (leftover) throw new Error(`${rel}: unreplaced token ${leftover[0]}`);
  const dest = path.join(OUT, rel);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, html);
  count++;
  if (meta.layout === "site" && !meta.noSitemap) sitemap.push(SITE_URL + "/" + rel.replace(/(^|\/)index\.html$/, "$1"));
}

fs.writeFileSync(path.join(OUT, "sitemap.xml"),
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${sitemap.sort().map((u) => `  <url><loc>${u}</loc></url>`).join("\n")}\n</urlset>\n`);
fs.writeFileSync(path.join(OUT, "robots.txt"),
  `# PREVIEW: every page also carries noindex until launch.\nUser-agent: *\nDisallow: /account/\nDisallow: /checkout.html\nDisallow: /order-confirmed.html\nDisallow: /results.html\n\nSitemap: ${SITE_URL}/sitemap.xml\n`);
console.log(`Built ${count} pages, ${sitemap.length} in sitemap.`);
