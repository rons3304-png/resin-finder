# MaterialFinder

MaterialFinder compares photopolymer resins and polymer powder-bed materials. The interactive tool is the single static file `index.html`. GitHub Pages serves this repository (`resin-finder`) as-is (`.nojekyll` is present). There is no site build and no GitHub Actions workflow. The live site remains at `https://rons3304-png.github.io/resin-finder/`.

## Static SEO pages

`scripts/generate-seo.mjs` reads `window.RESIN_DATA` from `index.html` and writes static HTML. It does not modify `index.html` or any catalog value. Missing values stay null in the data and are rendered as a dash. A stored zero is shown as zero.

Generated output, all committed:

- `resin/<maker>-<name>/` — one page per resin
- `compare/<slug-a>-vs-<slug-b>/` — a limited set of same-maker, same-category pairs
- `category/tough/`, `category/high-temperature/`, `category/castable/`
- `sitemap.xml` and `robots.txt`
- `seo.css` — shared styles for those pages only (the finder does not load it)

After any catalog change, regenerate and commit the output:

```sh
node scripts/generate-seo.mjs
```

Do not edit generated HTML by hand. The script rewrites `resin/`, `compare/`, `category/`, `sitemap.xml`, and `robots.txt`.

### Slugs

Lowercase. Non-letters become hyphens. `+` becomes `plus`, `&` becomes `and`, and `µ` / `μ` becomes `u`, so `Resin Model` and `Resin Model+` stay distinct. The script exits if two resins would share a slug.

### Comparison pages

Pairs are only the same manufacturer and the same catalog `category`.

- A maker/category group of 2–4 resins: every pair.
- A larger group is split by `family`. A family of 2–4: every pair. A family of 5 or more: only adjacent resins in name order.

Higher and Lower in a comparison table use one neutral highlight. They name which stored number is larger. They are not a rating, and a missing value is never marked.

### Category pages

Membership is an exact match on the catalog `category` field:

| Path | Category value |
| --- | --- |
| `/category/tough/` | Tough / ABS-like |
| `/category/high-temperature/` | High Temperature |
| `/category/castable/` | Castable / Wax |

Special-property tags such as Tough, High-temperature, or Castable are not used for membership, because those tags also appear on resins in other categories. Ceramic is not included on the castable page. Each category page states the counts.
