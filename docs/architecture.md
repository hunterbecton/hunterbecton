# Why the portfolio builds to static pages

The portfolio has no signed-in views, server actions, or per-visitor data. Each visitor sees the same project list. The main interaction is following a link. Astro can render the entire site when the content changes, including the images each page needs.

## What changed

The comparison uses the production build at commit `9532a15` and the Astro build with the dark project features.

| Area | Previous site | Current site |
| --- | --- | --- |
| Rendering | Next.js 13.0.2 with the experimental app directory. Both the layout and homepage ran as React client components. | Astro generates the homepage, six project pages, and a 404 page. A static host serves them. |
| Project data | The homepage constructed records on each render. Its data types depended on modal and slider components. | One [typed project list](../src/data/projects.ts) supplies the homepage, project pages, next links, and sitemap. |
| Navigation | Each project had a modal. A shared store tracked which one was open. A global wheel listener moved the desktop gallery sideways. | Each project has a URL. Ordinary links support back, forward, bookmarks, and opening a new tab. Screenshots scroll with the page. |
| State | Three Zustand stores used persistence for the cursor, section, and open project. Mouse movement wrote cursor coordinates into the store. | The browser handles scrolling, focus, and history. Only the copy button needs local interaction code. |
| Presentation | Framer Motion controlled text and image visibility. The output included 33 inline zero-opacity styles. | Content starts visible. CSS adds hover and page transitions when the visitor allows motion. |
| Images | The portrait requested the full viewport width even when its column was narrower. Project features duplicated cropped screenshots. | Astro and Sharp generate responsive WebP files at build time. The archive keeps the full screenshots and drops six redundant crops. |
| Metadata | A separate SEO package described the homepage. The App Router layout subscribed to Pages Router events for analytics. | The [shared layout](../src/layouts/Site.astro) sets canonical URLs, titles, and social previews. The production Fathom script handles ordinary page loads on the existing domains. |
| Accessibility | The page lacked a language declaration and a main heading. The header and footer shared an ID. The contact action depended on clipboard access. | Every page declares English and has one main heading, a skip link, and a mail link. The optional copy button reports success and failure. |

## Local measurements

| Measurement | Previous | Current |
| --- | ---: | ---: |
| Direct dependencies, including development tools | 23 | 6 |
| First-party script requests on the homepage | 7 | 0 |
| Decoded external script bytes | 446,142 | 0 |
| Inline script bytes | 5,072 | 415 |
| Homepage HTML bytes, including inline scripts | 34,280 | 13,521 |

These measurements used fresh Chromium pages at 1360 × 850 against local production builds. They exclude Fathom. The browser reports these sizes after decompression. They do not measure load time. The HTML row already includes the inline scripts.

To repeat the measurement, run each production build on localhost. Load the homepage with an empty cache. After the page settles, run this in the browser console.

```js
const scripts = performance.getEntriesByType('resource').filter(
	(entry) => entry.initiatorType === 'script' && new URL(entry.name).origin === location.origin,
);
const inline = [...document.scripts].filter((script) => !script.src);
console.table({
	requests: scripts.length,
	external: scripts.reduce((sum, entry) => sum + entry.decodedBodySize, 0),
	inline: inline.reduce((sum, script) => sum + new TextEncoder().encode(script.textContent).length, 0),
	html: performance.getEntriesByType('navigation')[0].decodedBodySize,
});
```

Run `npm ls --depth=0` to list the direct dependencies and `npm audit` to check the current lockfile. The original lockfile returned 24 findings. The replacement returned zero on December 30, 2026. Advisory data can change.

## Maintenance decisions

- **Build tools.** Astro and Sharp run during the build. The host only needs the contents of `dist/`. Editing project data requires a rebuild.
- **Dependency overrides.** SVGO 4.1.0 requests older versions of `css-select` and `css-what`. The overrides in [package.json](../package.json) apply only to that SVGO release. Check the resolved versions and run the build and audit when upgrading Astro.
- **Content.** Shaders, Flight Deck, and Bones use draft copy and illustrative covers. Their pages omit public links until the URLs are confirmed. The Vidroad archive page omits its external link because both hostnames failed DNS checks during the refresh. The older projects show their start years without asserting that they are still active.
- **Verification.** The [browser tests](../tests/portfolio.spec.ts) run axe checks on the homepage and every project at two widths. They also check keyboard access with JavaScript disabled. They block analytics and check external link destinations locally. They cannot verify production analytics or the availability of third-party sites.
