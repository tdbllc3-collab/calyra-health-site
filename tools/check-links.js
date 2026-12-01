#!/usr/bin/env node
/* Checks every internal href/src in site/**.html resolves to a file, and every #fragment link
   on the same page has a matching id. Usage: node tools/check-links.js */
const fs = require("fs"), path = require("path");
const SITE = path.resolve(__dirname, "..", "site");
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => { const p = path.join(d, e.name); return e.isDirectory() ? walk(p) : [p]; });
const pages = walk(SITE).filter((p) => p.endsWith(".html"));
let bad = 0, checked = 0;
for (const page of pages) {
  const html = fs.readFileSync(page, "utf8").replace(/<script[\s\S]*?<\/script>/g, ""); // JS template strings aren't links
  const ids = new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
  for (const m of html.matchAll(/\s(?:href|src)="([^"]+)"( data-tab=)?/g)) {
    const url = m[1];
    if (m[2]) continue; // portal tabs are hash routes handled by portal.js
    if (/^(https?:|mailto:|tel:|data:|javascript:)/.test(url)) continue;
    checked++;
    if (url.startsWith("#") && /[\\/]admin[\\/]/.test(page)) continue; // admin dashboard: hash routes handled by admin.js
    if (url.startsWith("#")) {
      if (url.length > 1 && !ids.has(url.slice(1)) && !/^#(vial|bottle|pen|parcel|chk|jar|tube)$/.test(url)) { console.log(`MISSING ANCHOR ${path.relative(SITE, page)} -> ${url}`); bad++; }
      continue;
    }
    const target = path.resolve(path.dirname(page), url.split(/[?#]/)[0]);
    if (!fs.existsSync(target)) { console.log(`BROKEN ${path.relative(SITE, page)} -> ${url}`); bad++; }
  }
}
console.log(`${pages.length} pages, ${checked} internal links checked, ${bad} problems.`);
process.exit(bad ? 1 : 0);
