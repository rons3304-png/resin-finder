#!/usr/bin/env node
/**
 * Generate static SEO pages from the catalog embedded in index.html.
 *
 *   node scripts/generate-seo.mjs
 *
 * Reads window.RESIN_DATA only. Does not modify index.html or any property
 * value. Rewrites resin/, compare/, category/, sitemap.xml, and robots.txt.
 *
 * Comparison pages (limited on purpose):
 *   Same manufacturer and same catalog category.
 *   - A group of 2–4 resins: every pair.
 *   - A larger group is split by family. A family of 2–4: every pair.
 *     A family of 5 or more: only adjacent resins in name order.
 *
 * Category pages use an exact match on the category field:
 *   tough            → Tough / ABS-like
 *   high-temperature → High Temperature
 *   castable         → Castable / Wax
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BASE = "https://rons3304-png.github.io/resin-finder/";
const DASH = "\u2014";
const DEPTH_PREFIX = "../..";

const PROPS = [
  { key: "tensile_strength_mpa", label: "Tensile Strength", short: "Tensile strength", unit: "MPa", group: "Mechanical" },
  { key: "tensile_modulus_mpa", label: "Tensile Modulus", short: "Tensile modulus", unit: "MPa", group: "Mechanical" },
  { key: "elongation_at_break_pct", label: "Elongation at Break", short: "Elongation at break", unit: "%", group: "Mechanical" },
  { key: "flexural_strength_mpa", label: "Flexural Strength", short: "Flexural strength", unit: "MPa", group: "Mechanical" },
  { key: "flexural_modulus_mpa", label: "Flexural Modulus", short: "Flexural modulus", unit: "MPa", group: "Mechanical" },
  { key: "izod_impact_notched_j_m", label: "Izod Impact (notched)", short: "Izod impact", unit: "J/m", group: "Mechanical" },
  { key: "shore_hardness_a", label: "Shore A Hardness", short: "Shore A", unit: "A", group: "Mechanical" },
  { key: "shore_hardness_d", label: "Shore D Hardness", short: "Shore D", unit: "D", group: "Mechanical" },
  { key: "tear_strength_kn_m", label: "Tear Strength", short: "Tear strength", unit: "kN/m", group: "Mechanical" },
  { key: "hdt_0_45_mpa_c", label: "HDT @ 0.45 MPa (66 psi)", short: "HDT at 0.45 MPa", unit: "°C", group: "Thermal" },
  { key: "hdt_1_82_mpa_c", label: "HDT @ 1.82 MPa (264 psi)", short: "HDT at 1.82 MPa", unit: "°C", group: "Thermal" },
  { key: "tg_c", label: "Glass Transition (Tg)", short: "Glass transition", unit: "°C", group: "Thermal" },
  { key: "thermal_conductivity_w_mk", label: "Thermal Conductivity", short: "Thermal conductivity", unit: "W/m·K", group: "Thermal" },
  { key: "viscosity_mpa_s", label: "Viscosity @ 25 °C", short: "Viscosity", unit: "mPa·s", group: "General" },
  { key: "density_g_cm3", label: "Density", short: "Density", unit: "g/cm³", group: "General" },
  { key: "water_absorption_pct", label: "Water Absorption (24 h)", short: "Water absorption", unit: "%", group: "General" },
  { key: "shrinkage_pct", label: "Shrinkage", short: "Shrinkage", unit: "%", group: "General" },
  { key: "ash_content_pct", label: "Ash Content", short: "Ash content", unit: "%", group: "General" },
  { key: "price_usd_per_l", label: "Price", short: "Price", unit: "USD/L", group: "General" },
  { key: "shelf_life_months", label: "Shelf Life", short: "Shelf life", unit: "months", group: "General" },
  { key: "release_year", label: "Release Year", short: "Release year", unit: "", group: "General" },
];
const PROP_BY_KEY = Object.fromEntries(PROPS.map((p) => [p.key, p]));
const LISTING_KEYS = [
  "tensile_strength_mpa",
  "elongation_at_break_pct",
  "flexural_strength_mpa",
  "izod_impact_notched_j_m",
  "hdt_0_45_mpa_c",
  "shore_hardness_a",
  "shore_hardness_d",
  "price_usd_per_l",
];

/** Wording already used by the finder to define the catalog's confidence flag. */
const CONFIDENCE = {
  datasheet: "read from the technical data sheet",
  approximate: "recalled or rounded",
  estimated: "typical for the class",
};

const CATEGORY_DEFS = [
  {
    slug: "tough",
    nav: "Tough",
    category: "Tough / ABS-like",
    note(resins) {
      const n = resins.filter((r) => r.category !== "Tough / ABS-like" && r.special_properties.includes("Tough")).length;
      return `Membership uses the category field only. The special property Tough is also stored on ${n} materials filed under a different category; those materials are not listed on this page.`;
    },
  },
  {
    slug: "high-temperature",
    nav: "High temperature",
    category: "High Temperature",
    note(resins) {
      const n = resins.filter((r) => r.category !== "High Temperature" && r.special_properties.includes("High-temperature")).length;
      return `Membership uses the category field only. The special property High-temperature is also stored on ${n} materials filed under a different category; those materials are not listed on this page.`;
    },
  },
  {
    slug: "castable",
    nav: "Castable",
    category: "Castable / Wax",
    note(resins) {
      const ceramic = resins.filter((r) => r.category === "Ceramic").length;
      const tagged = resins.filter((r) => r.category !== "Castable / Wax" && (r.special_properties.includes("Castable") || r.special_properties.includes("Wax-like"))).length;
      return `Membership uses the category field only, and only the value Castable / Wax. Ceramic is a separate category (${ceramic} materials) and is not included. The special properties Castable and Wax-like are also stored on ${tagged} materials filed under a different category; those materials are not listed on this page.`;
    },
  },
];

const LOGO = `<svg class="logo" viewBox="0 0 32 32" aria-hidden="true"><path d="M16 3l11 6.5v13L16 29 5 22.5v-13z"/><path d="M16 3v26M5 9.5l11 6.5 11-6.5"/></svg>`;
const SITE_NAME = "MaterialFinder";
const PBF_TECHS = new Set(["SLS", "MJF", "SAF", "HSS"]);

function isPowder(resin) {
  return (resin.technologies || []).some((tech) => PBF_TECHS.has(tech));
}

function materialNoun(resin) {
  if (!isPowder(resin)) return "resin";
  const techs = (resin.technologies || []).filter((tech) => PBF_TECHS.has(tech));
  return techs.length === 1 ? `${techs[0]} material` : "powder bed fusion material";
}

function wavelengthsOf(resin) {
  return Array.isArray(resin.wavelength_nm) ? resin.wavelength_nm : [];
}

function processSentence(resin) {
  const techs = listJoin(resin.technologies || []);
  const waves = wavelengthsOf(resin).map((w) => `${w} nm`).join(", ");
  if (waves && resin.material_system) {
    return `The catalog lists it for ${techs} at ${waves}, with material system ${resin.material_system} and status ${resin.status}.`;
  }
  let sentence = `The catalog lists it for ${techs}`;
  if (waves) sentence += ` at ${waves}`;
  if (resin.material_system) sentence += `, with material system ${resin.material_system} and status ${resin.status}.`;
  else sentence += `, with status ${resin.status}.`;
  return sentence;
}

function listedOrNone(items) {
  return items && items.length ? listJoin(items) : "none listed";
}

function fail(message) {
  console.error(message);
  process.exit(1);
}

function assert(condition, message) {
  if (!condition) fail(message);
}

function loadCatalog() {
  const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
  const marker = "window.RESIN_DATA = ";
  const start = html.indexOf(marker);
  assert(start >= 0, "index.html has no window.RESIN_DATA assignment");
  let i = start + marker.length;
  let depth = 0;
  let inStr = false;
  let esc = false;
  for (let k = i; k < html.length; k++) {
    const c = html[k];
    if (inStr) {
      if (esc) esc = false;
      else if (c === "\\") esc = true;
      else if (c === "\"") inStr = false;
      continue;
    }
    if (c === "\"") inStr = true;
    else if (c === "{") depth++;
    else if (c === "}") {
      depth--;
      if (depth === 0) {
        const data = JSON.parse(html.slice(i, k + 1));
        assert(Array.isArray(data.resins) && data.resins.length > 0, "RESIN_DATA.resins is empty");
        return data;
      }
    }
  }
  fail("Could not parse window.RESIN_DATA");
}

function slugify(value) {
  return String(value)
    .toLowerCase()
    .replace(/\+/g, " plus ")
    .replace(/&/g, " and ")
    .replace(/[µμ]/g, "u")
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function slugFor(resin) {
  const slug = `${slugify(resin.manufacturer)}-${slugify(resin.name)}`;
  assert(/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug), `slug is not lowercase-stable for ${resin.id}: ${slug}`);
  return slug;
}

function groupBy(items, keyFn) {
  const map = new Map();
  for (const item of items) {
    const key = keyFn(item);
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(item);
  }
  return map;
}

function byName(a, b) {
  return a.name.localeCompare(b.name, "en") || a.id.localeCompare(b.id);
}

function allPairs(list) {
  const out = [];
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) out.push([list[i], list[j]]);
  }
  return out;
}

function adjacentPairs(list) {
  const out = [];
  for (let i = 0; i < list.length - 1; i++) out.push([list[i], list[i + 1]]);
  return out;
}

function selectPairs(resins) {
  const pairs = [];
  const seen = new Set();
  for (const members of groupBy(resins, (r) => `${r.manufacturer}\0${r.category}`).values()) {
    const groups = [];
    if (members.length >= 2 && members.length <= 4) groups.push(members);
    else if (members.length >= 5) {
      for (const family of groupBy(members, (r) => r.family || "").values()) {
        if (family.length >= 2) groups.push(family);
      }
    }
    for (const group of groups) {
      const sorted = group.slice().sort(byName);
      const chosen = sorted.length <= 4 ? allPairs(sorted) : adjacentPairs(sorted);
      for (const [left, right] of chosen) {
        const key = [left.id, right.id].sort().join("|");
        if (seen.has(key)) continue;
        seen.add(key);
        const [a, b] = left.slug < right.slug ? [left, right] : [right, left];
        const urlSlug = `${a.slug}-vs-${b.slug}`;
        pairs.push({ a, b, urlSlug });
      }
    }
  }
  pairs.sort((x, y) => x.urlSlug.localeCompare(y.urlSlug));
  const urls = new Set();
  for (const pair of pairs) {
    assert(!urls.has(pair.urlSlug), `duplicate comparison URL ${pair.urlSlug}`);
    urls.add(pair.urlSlug);
  }
  return pairs;
}

function esc(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function listJoin(items) {
  if (items.length === 0) return "";
  if (items.length === 1) return items[0];
  if (items.length === 2) return `${items[0]} and ${items[1]}`;
  return `${items.slice(0, -1).join(", ")}, and ${items[items.length - 1]}`;
}

function formatNumber(value) {
  const raw = JSON.stringify(value);
  const negative = raw.startsWith("-");
  const body = negative ? raw.slice(1) : raw;
  const [intPart, frac] = body.split(".");
  const withCommas = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const shown = frac != null ? `${withCommas}.${frac}` : withCommas;
  return negative ? `-${shown}` : shown;
}

function formatProp(key, value) {
  if (value == null || Number.isNaN(value)) return null;
  if (key === "release_year") return String(Math.round(value));
  const prop = PROP_BY_KEY[key];
  const num = formatNumber(value);
  return prop.unit ? `${num} ${prop.unit}` : num;
}

function formatBare(key, value) {
  if (value == null || Number.isNaN(value)) return null;
  if (key === "release_year") return String(Math.round(value));
  return formatNumber(value);
}

function headingWithUnit(label, unit) {
  if (!unit || label.includes(` ${unit}`) || label.endsWith(unit)) return esc(label);
  return `${esc(label)} <span class="u">${esc(unit)}</span>`;
}

function confidencePhrase(resin) {
  const gloss = CONFIDENCE[resin.data_confidence];
  return gloss ? `${resin.data_confidence} (${gloss})` : String(resin.data_confidence);
}

function href(sitePath) {
  if (!sitePath) return `${DEPTH_PREFIX}/`;
  return `${DEPTH_PREFIX}/${sitePath}`;
}

function absUrl(sitePath) {
  return sitePath ? `${BASE}${sitePath}` : BASE;
}

function jsonLdScript(data) {
  const json = JSON.stringify(data, null, 2).replace(/</g, "\\u003c");
  return `<script type="application/ld+json">\n${json}\n</script>`;
}

function nav(currentSlug) {
  const items = [
    { href: "", label: "Finder", slug: "" },
    ...CATEGORY_DEFS.map((c) => ({ href: `category/${c.slug}/`, label: c.nav, slug: c.slug })),
  ];
  return `<nav class="seo-nav" aria-label="Sections">${items.map((item) => {
    const current = item.slug && item.slug === currentSlug ? ` aria-current="page"` : "";
    return `<a href="${esc(href(item.href))}"${current}>${esc(item.label)}</a>`;
  }).join("")}</nav>`;
}

function crumbs(items) {
  const parts = [];
  items.forEach((item, index) => {
    if (index) parts.push(`<span aria-hidden="true">/</span>`);
    if (item.href && index !== items.length - 1) parts.push(`<a href="${esc(item.href)}">${esc(item.name)}</a>`);
    else parts.push(`<span>${esc(item.name)}</span>`);
  });
  return `<nav class="crumbs" aria-label="Breadcrumb">${parts.join(" ")}</nav>`;
}

function breadcrumbLd(items) {
  return {
    "@type": "BreadcrumbList",
    "itemListElement": items.map((item, index) => ({
      "@type": "ListItem",
      "position": index + 1,
      "name": item.name,
      "item": item.abs,
    })),
  };
}

function shell({ title, description, canonical, currentSlug, ld, body }) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${esc(canonical)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${esc(canonical)}">
<meta property="og:type" content="website">
<link rel="stylesheet" href="${esc(href("seo.css"))}">
${jsonLdScript(ld)}
</head>
<body>
<!-- Generated by scripts/generate-seo.mjs from window.RESIN_DATA in index.html. Do not edit by hand. -->
<a class="skip" href="#content">Skip to content</a>
<header class="topbar">
  <a class="brand" href="${esc(href(""))}">${LOGO}<span class="brand-name">${SITE_NAME}</span></a>
  ${nav(currentSlug)}
</header>
<main class="wrap" id="content">
${body}
</main>
<footer class="statusbar">
  <span>Catalog build ${esc(shell.build || "")}. Figures are copied from the catalog. A dash means no value is stored.</span>
  <span>Confirm with the linked datasheet before specifying a material.</span>
</footer>
</body>
</html>
`;
}

function paragraphs(list) {
  return `<div class="lead">${list.map((p) => `<p>${esc(p)}</p>`).join("")}</div>`;
}

function pillList(resin, categoryByName) {
  const cat = categoryByName.get(resin.category);
  const catHtml = cat
    ? `<a class="pill cat" href="${esc(href(`category/${cat.slug}/`))}">${esc(resin.category)}</a>`
    : `<span class="pill cat">${esc(resin.category)}</span>`;
  const bits = [
    catHtml,
    `<span class="pill">${esc(resin.category_group)}</span>`,
    `<span class="pill">${esc(resin.status)}</span>`,
    ...(resin.technologies || []).map((t) => `<span class="pill">${esc(t)}</span>`),
    ...(resin.wavelength_nm || []).map((w) => `<span class="pill">${esc(String(w))} nm</span>`),
    ...(resin.material_system ? [`<span class="pill">${esc(resin.material_system)} material system</span>`] : []),
    `<span class="pill">Confidence: ${esc(resin.data_confidence)}</span>`,
  ];
  if (resin.transparency) bits.push(`<span class="pill">${esc(resin.transparency)}</span>`);
  return `<div class="pills">${bits.join("")}</div>`;
}

function datasheetLink(resin) {
  const url = resin.datasheet_url;
  assert(typeof url === "string" && /^https?:\/\//i.test(url), `datasheet URL is not http(s) for ${resin.id}`);
  return `<p><a class="btn btn-primary" href="${esc(url)}" target="_blank" rel="noopener noreferrer">Datasheet ↗</a></p>`;
}

function kvRows(rows) {
  return rows.map((row) => {
    const missing = row.value == null || row.value === "";
    const cls = `${missing ? "null" : ""}${row.text && !missing ? " text" : ""}`.trim();
    const shown = missing ? DASH : row.value;
    return `<tr data-field="${esc(row.field)}"><th scope="row">${esc(row.label)}</th><td${cls ? ` class="${cls}"` : ""}>${missing ? DASH : esc(shown)}</td></tr>`;
  }).join("");
}

function propertyTables(resin) {
  const groups = ["Mechanical", "Thermal", "General"];
  return `<div class="detail-grid">${groups.map((group) => {
    const rows = PROPS.filter((p) => p.group === group).map((p) => ({
      field: p.key,
      label: p.label,
      value: formatProp(p.key, resin[p.key]),
    }));
    return `<section><h3>${esc(group)}</h3><table class="kv"><tbody>${kvRows(rows)}</tbody></table></section>`;
  }).join("")}</div>`;
}

function textOrDash(value) {
  if (value == null) return null;
  if (Array.isArray(value)) return value.length ? value.join(", ") : null;
  const text = String(value).trim();
  return text ? text : null;
}

function catalogFieldTable(resin) {
  const rows = [
    ["family", "Family", resin.family],
    ["category_group", "Segment", resin.category_group],
    ["technologies", "Technology", textOrDash(resin.technologies)],
    ["wavelength_nm", "Wavelength", (resin.wavelength_nm || []).length ? resin.wavelength_nm.map((w) => `${w} nm`).join(", ") : null],
    ["material_system", "Material system", resin.material_system],
    ["status", "Status", resin.status],
    ["colors", "Colors", textOrDash(resin.colors)],
    ["transparency", "Transparency", resin.transparency],
    ["layer_heights_um", "Layer heights", (resin.layer_heights_um || []).length ? `${resin.layer_heights_um.join(" / ")} µm` : null],
    ["wash_solvents", "Wash", textOrDash(resin.wash_solvents)],
    ["post_cure", "Post-cure", resin.post_cure],
    ["odor", "Odor", resin.odor],
    ["regulatory", "Regulatory", textOrDash(resin.regulatory)],
    ["validated_printers", "Validated printers", textOrDash(resin.validated_printers)],
    ["special_properties", "Special properties", textOrDash(resin.special_properties)],
    ["applications", "Applications", textOrDash(resin.applications)],
    ["data_confidence", "Data confidence", confidencePhrase(resin)],
  ].map(([field, label, value]) => ({ field, label, value, text: true }));
  return `<section class="panel"><h2>Catalog record</h2><table class="kv"><tbody>${kvRows(rows)}</tbody></table></section>`;
}

function linkList(items) {
  if (!items.length) return `<p class="notice">None in this generated set.</p>`;
  return `<ul class="link-list">${items.map((item) => `<li><a href="${esc(item.href)}">${esc(item.label)}</a></li>`).join("")}</ul>`;
}

function recordedProps(resin) {
  return PROPS.filter((p) => resin[p.key] != null && !Number.isNaN(resin[p.key]));
}

function resinParagraphs(resin) {
  const family = resin.family ? `, in the ${resin.family} family` : "";
  const recorded = recordedProps(resin).map((p) => `${p.short} ${formatProp(p.key, resin[p.key])}`);
  const flag = confidencePhrase(resin);
  const noun = materialNoun(resin);
  let numbers;
  if (recorded.length === 0) {
    numbers = `No numeric property values are stored for this record. Catalog confidence is ${flag}.`;
  } else if (recorded.length <= 4) {
    numbers = `Stored values, with catalog confidence ${flag}: ${listJoin(recorded)}. Properties with no stored value are shown as a dash.`;
  } else {
    numbers = `Stored values include ${listJoin(recorded.slice(0, 4))}, among ${recorded.length} recorded properties. Catalog confidence is ${flag}. Properties with no stored value are shown as a dash.`;
  }
  return [
    `${resin.name} is a ${resin.category} ${noun} from ${resin.manufacturer}${family}, in the ${resin.category_group} segment of this catalog.`,
    processSentence(resin),
    `Special properties listed: ${listedOrNone(resin.special_properties)}. Applications listed: ${listedOrNone(resin.applications)}.`,
    numbers,
  ];
}

function resinMeta(resin) {
  const bits = recordedProps(resin).slice(0, 2).map((p) => `${p.short} ${formatProp(p.key, resin[p.key])}`);
  let text = `${resin.name} by ${resin.manufacturer}: ${resin.category} ${materialNoun(resin)} (${resin.data_confidence} confidence).`;
  text += bits.length ? ` Includes ${listJoin(bits)}.` : ` No numeric properties are recorded.`;
  return text;
}

function additionalProperties(resin) {
  const props = [];
  for (const prop of PROPS) {
    const value = resin[prop.key];
    if (value == null || Number.isNaN(value)) continue;
    const entry = {
      "@type": "PropertyValue",
      "name": prop.label,
      "propertyID": prop.key,
      "value": prop.key === "release_year" ? Math.round(value) : value,
    };
    if (prop.unit) entry.unitText = prop.unit;
    props.push(entry);
  }
  const extras = [
    ["Technology", "technologies", textOrDash(resin.technologies)],
    ["Wavelength", "wavelength_nm", wavelengthsOf(resin).length ? wavelengthsOf(resin).map((w) => `${w} nm`).join(", ") : null],
    ["Material system", "material_system", resin.material_system],
    ["Status", "status", resin.status],
    ["Data confidence", "data_confidence", resin.data_confidence],
  ];
  for (const [name, propertyID, value] of extras) {
    if (value == null) continue;
    props.push({ "@type": "PropertyValue", "name": name, "propertyID": propertyID, "value": value });
  }
  return props;
}

function productLd(resin) {
  return {
    "@type": "Product",
    "name": resin.name,
    "sku": resin.id,
    "brand": { "@type": "Brand", "name": resin.manufacturer },
    "category": resin.category,
    "url": absUrl(`resin/${resin.slug}/`),
    "description": resinParagraphs(resin).join(" "),
    "additionalProperty": additionalProperties(resin),
  };
}

function categoryCrumb(resin, categoryByName) {
  const cat = categoryByName.get(resin.category);
  if (!cat) return null;
  return {
    name: cat.category,
    href: href(`category/${cat.slug}/`),
    abs: absUrl(`category/${cat.slug}/`),
  };
}

function renderResin(resin, categoryByName, pairsForResin, siblings) {
  const sitePath = `resin/${resin.slug}/`;
  const canonical = absUrl(sitePath);
  const title = `${resin.name} (${resin.manufacturer}) — ${resin.category} | ${SITE_NAME}`;
  const description = resinMeta(resin);
  const home = { name: SITE_NAME, href: href(""), abs: BASE };
  const trail = [home];
  const cat = categoryCrumb(resin, categoryByName);
  if (cat) trail.push(cat);
  trail.push({ name: resin.name, href: href(sitePath), abs: canonical });
  const comparisons = pairsForResin.map((pair) => {
    const other = pair.a.id === resin.id ? pair.b : pair.a;
    return { href: href(`compare/${pair.urlSlug}/`), label: `${resin.name} vs ${other.name}` };
  });
  const body = `
${crumbs(trail)}
<h1>${esc(resin.name)}</h1>
<p class="maker">${esc(resin.manufacturer)}${resin.family ? ` · ${esc(resin.family)}` : ""}</p>
${pillList(resin, categoryByName)}
${paragraphs(resinParagraphs(resin))}
${datasheetLink(resin)}
<section class="panel"><h2>Properties</h2>${propertyTables(resin)}</section>
${catalogFieldTable(resin)}
<section class="panel"><h2>Comparisons</h2>${linkList(comparisons)}</section>
<section class="panel"><h2>Other ${esc(resin.manufacturer)} materials</h2>${linkList(siblings)}</section>
<p class="notice"><a href="${esc(href(`#s=${resin.id}`))}">Show this material in the finder</a></p>`;
  const ld = {
    "@context": "https://schema.org",
    "@graph": [productLd(resin), breadcrumbLd(trail)],
  };
  return { title, description, canonical, html: shell({ title, description, canonical, currentSlug: cat ? categoryByName.get(resin.category).slug : "", ld, body }) };
}

function extremes(values) {
  const numbers = values.filter((v) => typeof v === "number" && !Number.isNaN(v));
  if (numbers.length < 2) return values.map(() => null);
  const min = Math.min(...numbers);
  const max = Math.max(...numbers);
  if (min === max) return values.map(() => null);
  return values.map((v) => (v === max ? "Higher" : v === min ? "Lower" : null));
}

function compareCell(value, mark) {
  if (value == null) return `<td class="num null">${DASH}</td>`;
  const cls = mark ? "num extreme" : "num";
  const label = mark ? `<span class="extreme-label">${mark}</span>` : "";
  return `<td class="${cls}">${esc(value)}${label}</td>`;
}

function renderCompare(pair, categoryByName) {
  const { a, b } = pair;
  const sitePath = `compare/${pair.urlSlug}/`;
  const canonical = absUrl(sitePath);
  const pairNoun = isPowder(a) && isPowder(b) ? "materials" : isPowder(a) || isPowder(b) ? "materials" : "resins";
  const title = `${a.name} vs ${b.name} (${a.manufacturer}) | ${SITE_NAME}`;
  const description = `${a.name} vs ${b.name}: ${a.category} ${pairNoun} from ${a.manufacturer}, compared using stored catalog properties only.`;
  const sameFamily = a.family && a.family === b.family;
  let intro;
  if (sameFamily) {
    intro = `${a.name} and ${b.name} are ${a.category} ${pairNoun} from ${a.manufacturer}, in the ${a.family} family.`;
  } else {
    const bit = (r) => (r.family ? `${r.family} family` : "no family recorded");
    intro = `${a.name} (${bit(a)}) and ${b.name} (${bit(b)}) are ${a.category} ${pairNoun} from ${a.manufacturer}.`;
  }
  const both = PROPS.filter((p) => a[p.key] != null && b[p.key] != null).length;
  const prose = [
    intro,
    `The table lists each catalogued property side by side. Both records have a stored value for ${both} of ${PROPS.length} properties. A dash means that record has no stored value, and it is not treated as zero.`,
    `Higher and Lower mark the two numbers only when both exist and they differ. The marks are not a recommendation.`,
    `Catalog confidence is ${confidencePhrase(a)} for ${a.name} and ${confidencePhrase(b)} for ${b.name}.`,
  ];
  const propRows = PROPS.map((prop) => {
    const marks = extremes([a[prop.key], b[prop.key]]);
    return `<tr data-field="${esc(prop.key)}"><th scope="row">${headingWithUnit(prop.label, prop.unit)}</th>${compareCell(formatBare(prop.key, a[prop.key]), marks[0])}${compareCell(formatBare(prop.key, b[prop.key]), marks[1])}</tr>`;
  }).join("");
  const attr = (label, left, right) => `<tr><th scope="row">${esc(label)}</th><td class="${left == null ? "null" : ""}">${left == null ? DASH : esc(left)}</td><td class="${right == null ? "null" : ""}">${right == null ? DASH : esc(right)}</td></tr>`;
  const attrRows = [
    attr("Data confidence", a.data_confidence, b.data_confidence),
    attr("Technology", textOrDash(a.technologies), textOrDash(b.technologies)),
    attr("Wavelength", wavelengthsOf(a).length ? wavelengthsOf(a).map((w) => `${w} nm`).join(", ") : null, wavelengthsOf(b).length ? wavelengthsOf(b).map((w) => `${w} nm`).join(", ") : null),
    attr("Material system", a.material_system, b.material_system),
    attr("Status", a.status, b.status),
    attr("Colors", textOrDash(a.colors), textOrDash(b.colors)),
    attr("Transparency", a.transparency, b.transparency),
    attr("Special properties", textOrDash(a.special_properties), textOrDash(b.special_properties)),
    attr("Applications", textOrDash(a.applications), textOrDash(b.applications)),
  ].join("");
  const home = { name: SITE_NAME, href: href(""), abs: BASE };
  const trail = [home];
  const cat = categoryCrumb(a, categoryByName);
  if (cat) trail.push(cat);
  trail.push({ name: `${a.name} vs ${b.name}`, href: href(sitePath), abs: canonical });
  const body = `
${crumbs(trail)}
<h1>${esc(a.name)} vs ${esc(b.name)}</h1>
<p class="maker">${esc(a.manufacturer)} · ${esc(a.category)}</p>
${paragraphs(prose)}
<p><a class="btn" href="${esc(href(`resin/${a.slug}/`))}">${esc(a.name)}</a> <a class="btn" href="${esc(href(`resin/${b.slug}/`))}">${esc(b.name)}</a> <a class="btn" href="${esc(href(`#s=${a.id},${b.id}`))}">Show both in the finder</a></p>
<section class="panel"><h2>Properties</h2>
<p class="legend">Higher and Lower use the same neutral highlight. They name which stored number is larger. They are not a quality rating.</p>
<div class="table-scroll"><table class="grid"><thead><tr><th>Property</th><th class="num">${esc(a.name)}</th><th class="num">${esc(b.name)}</th></tr></thead><tbody>${propRows}${attrRows}</tbody></table></div>
<p class="notice"><a href="${esc(a.datasheet_url)}" target="_blank" rel="noopener noreferrer">${esc(a.name)} datasheet ↗</a> · <a href="${esc(b.datasheet_url)}" target="_blank" rel="noopener noreferrer">${esc(b.name)} datasheet ↗</a></p>
</section>`;
  const ld = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebPage",
        "name": `${a.name} vs ${b.name}`,
        "description": prose.join(" "),
        "url": canonical,
        "about": [productLd(a), productLd(b)],
      },
      breadcrumbLd(trail),
    ],
  };
  return { title, description, canonical, html: shell({ title, description, canonical, currentSlug: cat ? categoryByName.get(a.category).slug : "", ld, body }) };
}

function renderCategory(def, members, resins, pairs) {
  const sitePath = `category/${def.slug}/`;
  const canonical = absUrl(sitePath);
  const title = `${def.category} materials | ${SITE_NAME}`;
  const makers = new Set(members.map((r) => r.manufacturer)).size;
  const description = `${members.length} ${def.category} materials from ${makers} manufacturers in the ${SITE_NAME} catalog, with datasheet links and stored properties.`;
  const prose = [
    `This page lists every material whose catalog category is exactly "${def.category}". There are ${members.length} materials from ${makers} manufacturers.`,
    def.note(resins),
    `Property cells show the stored catalog value. A dash means no value is stored. Higher and Lower mark the highest and lowest stored values in that column; they are not a recommendation.`,
  ];
  const memberIds = new Set(members.map((r) => r.id));
  const related = pairs.filter((pair) => memberIds.has(pair.a.id) && memberIds.has(pair.b.id));
  const columns = LISTING_KEYS.map((key) => {
    const values = members.map((r) => r[key]);
    return { key, marks: extremes(values) };
  });
  const head = `<tr><th>Material</th><th>Manufacturer</th><th>Confidence</th>${LISTING_KEYS.map((key) => {
    const prop = PROP_BY_KEY[key];
    return `<th class="num">${headingWithUnit(prop.short, prop.unit)}</th>`;
  }).join("")}<th>Datasheet</th></tr>`;
  const bodyRows = members.map((resin, row) => {
    const cells = columns.map((col) => compareCell(formatBare(col.key, resin[col.key]), col.marks[row])).join("");
    return `<tr><td><a href="${esc(href(`resin/${resin.slug}/`))}">${esc(resin.name)}</a></td><td>${esc(resin.manufacturer)}</td><td>${esc(resin.data_confidence)}</td>${cells}<td><a href="${esc(resin.datasheet_url)}" target="_blank" rel="noopener noreferrer">Datasheet ↗</a></td></tr>`;
  }).join("");
  const home = { name: SITE_NAME, href: href(""), abs: BASE };
  const trail = [home, { name: def.category, href: href(sitePath), abs: canonical }];
  const body = `
${crumbs(trail)}
<h1>${esc(def.category)}</h1>
${paragraphs(prose)}
<p><a class="btn" href="${esc(href(""))}">Open the finder</a></p>
<section class="panel"><h2>Materials in this category</h2>
<p class="legend">Higher and Lower use the same neutral highlight. They name the extreme stored values in the column. They are not a quality rating.</p>
<div class="table-scroll"><table class="grid"><thead>${head}</thead><tbody>${bodyRows}</tbody></table></div>
</section>
<section class="panel"><h2>Comparisons in this category</h2>${linkList(related.map((pair) => ({ href: href(`compare/${pair.urlSlug}/`), label: `${pair.a.name} vs ${pair.b.name}` })))}</section>`;
  const ld = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "CollectionPage",
        "name": title,
        "description": prose.join(" "),
        "url": canonical,
        "mainEntity": { "@id": `${canonical}#list` },
      },
      {
        "@type": "ItemList",
        "@id": `${canonical}#list`,
        "name": def.category,
        "numberOfItems": members.length,
        "itemListElement": members.map((resin, index) => ({
          "@type": "ListItem",
          "position": index + 1,
          "name": resin.name,
          "url": absUrl(`resin/${resin.slug}/`),
        })),
      },
      breadcrumbLd(trail),
    ],
  };
  return { title, description, canonical, html: shell({ title, description, canonical, currentSlug: def.slug, ld, body }) };
}

function siblingsFor(resin, resins) {
  return resins
    .filter((other) => other.id !== resin.id && other.manufacturer === resin.manufacturer)
    .sort((a, b) => {
      const ac = a.category === resin.category ? 0 : 1;
      const bc = b.category === resin.category ? 0 : 1;
      return ac - bc || byName(a, b);
    })
    .slice(0, 6)
    .map((other) => ({ href: href(`resin/${other.slug}/`), label: `${other.name} (${other.category})` }));
}

function writeOutputs(pages, sitemapUrls, built) {
  for (const dir of ["resin", "compare", "category"]) {
    fs.rmSync(path.join(ROOT, dir), { recursive: true, force: true });
  }
  for (const [rel, html] of pages) {
    const file = path.join(ROOT, rel);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, html);
  }
  const body = sitemapUrls.map((loc) => `  <url><loc>${loc}</loc><lastmod>${built}</lastmod></url>`).join("\n");
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>\n`;
  fs.writeFileSync(path.join(ROOT, "sitemap.xml"), xml);
  fs.writeFileSync(path.join(ROOT, "robots.txt"), `User-agent: *\nAllow: /\n\nSitemap: ${BASE}sitemap.xml\n`);
}

function cellText(html, field) {
  const re = new RegExp(`data-field="${field}"[\\s\\S]*?</tr>`);
  const row = html.match(re);
  assert(row, `missing row ${field}`);
  return row[0];
}

function validatePages(pages, resins, pairs) {
  const titles = new Map();
  const descriptions = new Map();
  const canonicals = new Set();
  for (const [rel, html] of pages) {
    const title = html.match(/<title>([^<]*)<\/title>/);
    const desc = html.match(/<meta name="description" content="([^"]*)">/);
    const canon = html.match(/<link rel="canonical" href="([^"]*)">/);
    const ld = html.match(/<script type="application\/ld\+json">\n([\s\S]*?)\n<\/script>/);
    assert(title && desc && canon && ld, `missing head tags in ${rel}`);
    assert(!titles.has(title[1]), `duplicate title ${title[1]}`);
    titles.set(title[1], rel);
    assert(!descriptions.has(desc[1]), `duplicate meta description for ${rel}`);
    descriptions.set(desc[1], rel);
    assert(canon[1].startsWith(BASE), `canonical is not absolute in ${rel}`);
    assert(!canonicals.has(canon[1]), `duplicate canonical ${canon[1]}`);
    canonicals.add(canon[1]);
    const data = JSON.parse(ld[1]);
    assert(data["@context"] === "https://schema.org", `JSON-LD context missing in ${rel}`);
    const graph = data["@graph"] || [];
    const types = graph.map((node) => node["@type"]);
    assert(types.includes("BreadcrumbList"), `BreadcrumbList missing in ${rel}`);
    if (rel.startsWith("resin/")) assert(types.includes("Product"), `Product missing in ${rel}`);
    if (rel.startsWith("category/")) assert(types.includes("ItemList") && types.includes("CollectionPage"), `category JSON-LD missing in ${rel}`);
    if (rel.startsWith("compare/")) assert(types.includes("WebPage"), `WebPage missing in ${rel}`);
    assert(!html.includes(">null<") && !html.includes(">undefined<") && !html.includes("NaN"), `bad token in ${rel}`);
    assert(!/#0ca30c|#d03b3b|#006300|var\(--good|var\(--critical/.test(html), `good/bad color in ${rel}`);
  }
  const sparse = resins.find((r) => r.tensile_strength_mpa == null && r.ash_content_pct === 0)
    || resins.find((r) => r.tensile_strength_mpa == null);
  const sparseHtml = pages.get(`resin/${sparse.slug}/index.html`);
  const tensile = cellText(sparseHtml, "tensile_strength_mpa");
  assert(tensile.includes(DASH), `null tensile not dashed for ${sparse.id}`);
  assert(!tensile.includes("0 MPa"), `null tensile rendered as zero for ${sparse.id}`);
  const zero = resins.find((r) => r.ash_content_pct === 0 || r.shrinkage_pct === 0);
  if (zero) {
    const html = pages.get(`resin/${zero.slug}/index.html`);
    const key = zero.ash_content_pct === 0 ? "ash_content_pct" : "shrinkage_pct";
    const row = cellText(html, key);
    assert(row.includes("0 %"), `stored zero not shown for ${zero.id} ${key}`);
  }
  const uneven = pairs.find((pair) => (pair.a.tensile_strength_mpa == null) !== (pair.b.tensile_strength_mpa == null));
  if (uneven) {
    const html = pages.get(`compare/${uneven.urlSlug}/index.html`);
    const row = cellText(html, "tensile_strength_mpa");
    assert(row.includes(DASH), `comparison null missing dash for ${uneven.urlSlug}`);
    const cells = [...row.matchAll(/<td class="([^"]*)">([^<]*)/g)];
    for (const cell of cells) {
      if (cell[2] === DASH) assert(!cell[1].includes("extreme"), `null cell highlighted in ${uneven.urlSlug}`);
    }
  }
  return { titles: titles.size, canonicals: canonicals.size, sparse: sparse.slug, zero: zero && zero.slug, uneven: uneven && uneven.urlSlug };
}

function resolveHref(fromRel, raw) {
  if (/^[a-z][a-z0-9+.-]*:/i.test(raw)) {
    assert(/^https?:/i.test(raw), `unexpected protocol ${raw} in ${fromRel}`);
    return;
  }
  const noHash = raw.split("#")[0];
  if (!noHash) return;
  const abs = path.normalize(path.join(ROOT, path.dirname(fromRel), noHash));
  assert(abs.startsWith(ROOT), `link escapes repo: ${raw} from ${fromRel}`);
  const asFile = abs.endsWith(path.sep) || !path.extname(abs) ? path.join(abs, "index.html") : abs;
  const target = abs === ROOT ? path.join(ROOT, "index.html") : asFile;
  assert(fs.existsSync(target), `broken link ${raw} from ${fromRel} → ${path.relative(ROOT, target)}`);
}

function validateLinks(pageRels) {
  const hrefRe = /href="([^"]+)"/g;
  let links = 0;
  for (const rel of pageRels) {
    const html = fs.readFileSync(path.join(ROOT, rel), "utf8");
    for (const match of html.matchAll(hrefRe)) {
      resolveHref(rel, match[1]);
      links++;
    }
  }
  return links;
}

function main() {
  const before = fs.readFileSync(path.join(ROOT, "index.html"));
  const catalog = loadCatalog();
  const built = catalog.meta && catalog.meta.built;
  assert(/^\d{4}-\d{2}-\d{2}$/.test(built), `unexpected catalog build date: ${built}`);
  shell.build = built;
  const resins = catalog.resins.map((resin) => ({ ...resin, slug: slugFor(resin) }));
  const slugCount = new Set(resins.map((r) => r.slug)).size;
  assert(slugCount === resins.length, "resin slugs are not unique");
  for (const def of CATEGORY_DEFS) {
    const n = resins.filter((r) => r.category === def.category).length;
    assert(n > 0, `category ${def.category} has no resins; refusing to invent a page`);
  }
  const pairs = selectPairs(resins);
  const categoryByName = new Map(CATEGORY_DEFS.map((def) => [def.category, def]));
  const pairsById = new Map(resins.map((r) => [r.id, []]));
  for (const pair of pairs) {
    pairsById.get(pair.a.id).push(pair);
    pairsById.get(pair.b.id).push(pair);
  }
  const pages = new Map();
  const sitemap = [BASE];
  for (const def of CATEGORY_DEFS) {
    const members = resins.filter((r) => r.category === def.category).sort(byName);
    const page = renderCategory(def, members, resins, pairs);
    const rel = `category/${def.slug}/index.html`;
    pages.set(rel, page.html);
    sitemap.push(page.canonical);
  }
  for (const resin of resins.slice().sort((a, b) => a.slug.localeCompare(b.slug))) {
    const page = renderResin(resin, categoryByName, pairsById.get(resin.id), siblingsFor(resin, resins));
    pages.set(`resin/${resin.slug}/index.html`, page.html);
    sitemap.push(page.canonical);
  }
  for (const pair of pairs) {
    const page = renderCompare(pair, categoryByName);
    pages.set(`compare/${pair.urlSlug}/index.html`, page.html);
    sitemap.push(page.canonical);
  }
  const report = validatePages(pages, resins, pairs);
  writeOutputs(pages, sitemap, built);
  const after = fs.readFileSync(path.join(ROOT, "index.html"));
  assert(before.equals(after), "generator modified index.html");
  const links = validateLinks([...pages.keys()]);
  const robots = fs.readFileSync(path.join(ROOT, "robots.txt"), "utf8");
  assert(robots.includes(`Sitemap: ${BASE}sitemap.xml`), "robots.txt does not reference the sitemap");
  const xml = fs.readFileSync(path.join(ROOT, "sitemap.xml"), "utf8");
  const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  assert(locs.length === sitemap.length, `sitemap count ${locs.length} != ${sitemap.length}`);
  assert(new Set(locs).size === locs.length, "sitemap has duplicate locs");
  for (const loc of locs) assert(sitemap.includes(loc), `unexpected sitemap loc ${loc}`);
  const counts = {
    resins: resins.length,
    comparisons: pairs.length,
    categories: CATEGORY_DEFS.map((def) => ({
      slug: def.slug,
      category: def.category,
      count: resins.filter((r) => r.category === def.category).length,
    })),
    sitemapUrls: locs.length,
    internalLinks: links,
    examples: report,
  };
  console.log(JSON.stringify(counts, null, 2));
}

main();
