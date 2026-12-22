# Value contexts: performance

Replacing references adds **under 1 ms** to a request for a page with up to 100 of them, and about **3 ms** at 1,000.

![Median time added per request, for HTML and JSON, by number of references](performance/added-time.svg)

## Time added per request

| Page | HTML median | HTML p95 | JSON median | JSON p95 |
|------|------------:|---------:|------------:|---------:|
| No context applies to the page | 0.05 ms | 0.11 ms | 0.05 ms | 0.11 ms |
| A context applies, 0 references, short page (13 KB HTML) | 0.41 ms | 0.99 ms | 0.15 ms | 0.18 ms |
| A context applies, 0 references, long page (93 KB HTML) | 0.46 ms | 1.02 ms | 0.35 ms | 0.69 ms |
| 10 references | 0.60 ms | 1.35 ms | 0.39 ms | 0.56 ms |
| 100 references | 0.78 ms | 1.93 ms | 0.62 ms | 1.08 ms |
| 1,000 references | 2.95 ms | 4.51 ms | 2.58 ms | 4.80 ms |

"JSON" is the Sling Model export, `.model.json`. Plain `.json` and `.infinity.json` are never rewritten. For scale, the
median whole request took 31 to 71 ms as HTML and 19 to 29 ms as JSON.

## Eight requests at once

Change in throughput with the filter on, compared with it off:

| Page | HTML | JSON |
|------|-----:|-----:|
| 100 references | +1.7% (± 10.0) | -0.5% (± 5.7) |
| 1,000 references | +3.0% (± 6.5) | **-13.3% (± 5.1)** |

Only the last one is a measurable change (200 to 174 requests a second). The ± is two standard errors; the others are
within it. JSON shows the cost sooner because it is quicker to produce, so the same milliseconds are a larger share.

## What to take from it

- The number of references matters most: roughly 0.003 ms each.
- A response is held in memory until its references are replaced. This was fine up to the 105 KB tested; memory use and
  much larger pages were not measured.
- A response the Dispatcher serves from its cache does not reach the filter, so it has no added time.
- A context of your own adds whatever its `lookup` takes. If that is slow, [cache it](value-contexts.md#caching).

## How it was measured

On 22 December 2026, on a local AEM author instance, with the test client on the same machine. Compare the added
milliseconds with your own servers, not the percentages: a publish instance has different totals.

- **Added time** is the filter's own time (`outer`) in Sling's *Recent requests* console, for 60 requests per page and
  format (45 where no context applies), one at a time, after warming up.
- **Throughput** compares the filter enabled and disabled in alternating pairs of runs: 12 pairs for JSON, 10 for HTML.
- Two thirds of the references were design tokens, from a library of 500. The rest were page properties, half of them with a
  `date` transform.

## Sample page content

The page with 100 references: 20 text components with five each. One component as it is stored:

```json
"text1": {
  "sling:resourceType": "mysite/components/text",
  "textIsRich": "true",
  "text": "<p>Light layers … ${page:jcr:created|date:d MMM yyyy} … ${design:token.space.s6} … ${design:token.color.c7} … ${design:token.space.s8} … ${design:token.color.c9} … </p>"
}
```

and as visitors get it: `22 Dec 2026`, `7px`, `#c25ced`, `9px`, `#300e5d`.

| File | What it is |
|------|------------|
| [`sample-pages.json`](performance/sample-pages.json) | Two pages: `references-100`, and `plain-100` with the values typed in |
| [`sample-tokens.json`](performance/sample-tokens.json) | The design tokens the page refers to (only those, not all 500) |
| [`sample-conf.json`](performance/sample-conf.json) | The configuration that chooses that token library for the pages |

The pages use the components and the page template of a project named `mysite`, from the AEM archetype. For another project, change
`mysite` in `sample-pages.json`. They also need the [design tokens](../../design-tokens/README.md) product, and the
[page properties](../README.md#page-properties) context turned on.

To put them on a local author instance, from this folder's `performance` directory (in Windows PowerShell, write
`curl.exe`):

```
curl -u admin:admin -d action=createLibrary -d id=value-contexts-sample -d "title=Value contexts sample" --data-urlencode "tokens@sample-tokens.json" http://localhost:4502/bin/twu-design-tokens/tokens.json
curl -u admin:admin -F ":operation=import" -F ":contentType=json" -F ":name=value-contexts-sample" -F ":contentFile=@sample-conf.json" http://localhost:4502/conf
curl -u admin:admin -F ":operation=import" -F ":contentType=json" -F ":name=value-contexts-sample" -F ":contentFile=@sample-pages.json" http://localhost:4502/content
```

Then open:

- `http://localhost:4502/content/value-contexts-sample/references-100.html?wcmmode=disabled` (values)
- `http://localhost:4502/content/value-contexts-sample/references-100.model.json` (values)
- `http://localhost:4502/content/value-contexts-sample/references-100.infinity.json` (the stored references)

To remove them:

```
curl -u admin:admin -F ":operation=delete" http://localhost:4502/content/value-contexts-sample
curl -u admin:admin -F ":operation=delete" http://localhost:4502/conf/value-contexts-sample
curl -u admin:admin -d action=deleteLibrary -d library=value-contexts-sample http://localhost:4502/bin/twu-design-tokens/tokens.json
```
