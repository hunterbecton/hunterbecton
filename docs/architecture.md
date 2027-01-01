# Why the portfolio builds to static pages

The portfolio has no signed-in views, server actions, or per-visitor data. Each visitor sees the same project list. The main interaction is following a link. Astro can render the entire site when the content changes, including the images each page needs.

## What changed

The comparison uses the production build at commit `9532a15` and the Astro build with the light.

| Area | Previous site | Current site |
| --- | --- | --- |
| Rendering | Next.js 13.0.2 with the experimental app directory. Both the layout and homepage ran as React client components. | Astro generates the homepage, five project pages, and a 404 page. A static host serves them. |
| Project data | The homepage constructed records on each render. Its data types depended on modal and slider components. | One [typed project list](../src/data/projects.ts) supplies the homepage, project pages, next links, and sitemap. |
| Navigation | Each project had a modal. A shared store tracked which one was open. A global wheel listener moved the desktop gallery sideways. | Each project has a URL. Ordinary links support back, forward, bookmarks, and opening a new tab. |
| State | Three Zustand stores used persistence for the cursor, section, and open project. Mouse movement wrote cursor coordinates into the store. | The browser handles scrolling, focus, and history. A single [cursor](../src/components/Cursor.astro) follows the mouse across each page. It reads action labels from `data-cursor` and saves nothing to storage. |
| Presentation | Framer Motion controlled text and image visibility. The output included 33 inline zero-opacity styles. | Content starts visible. CSS adds page transitions when the visitor allows motion. One [WebGL shader](../src/scripts/light.frag) changes with the scroll position on the homepage and opens every project page. |
| Images | The portrait requested the full viewport width even when its column was narrower. Project features duplicated cropped screenshots. | Astro and Sharp generate responsive WebP files for the portrait. Project pages share the same layout without screenshots. The shader also generates the images for link previews. |
| Metadata | A separate SEO package described the homepage. The App Router layout subscribed to Pages Router events for analytics. | The [shared layout](../src/layouts/Site.astro) sets canonical URLs, titles, and social previews. The production Fathom script handles ordinary page loads on the existing domains. |
| Accessibility | The page lacked a language declaration and a main heading. The header and footer shared an ID. The contact action depended on clipboard access. | Every page declares English and has one main heading and a skip link. The email address doubles as a copy button that announces the result. It works as a mail link if JavaScript or clipboard access is unavailable. |

## Local measurements

| Measurement | Previous | Current |
| --- | ---: | ---: |
| Direct dependencies, including development tools | 23 | 7 |
| First-party script requests on the homepage | 7 | 2 |
| Decoded external script bytes | 446,142 | 14,563 |
| Inline script bytes | 5,072 | 1,876 |
| Homepage HTML bytes, including inline scripts | 34,280 | 20,642 |

These measurements used fresh Chromium pages at 1360 × 850 against local production builds, before scrolling. They exclude Fathom. The browser reports these sizes after decompression. They do not measure load time. The HTML row already includes the inline scripts. The first pointer movement, scroll or key press loads another 16,037 bytes for link and copy sounds. With the lamp off, the browser loads a further 13,779 bytes for the lamp when the footer mark comes within 480 pixels of the viewport. With the lamp on, each page loads that code immediately to animate the header.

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

- **Slideshow reloads.** The [header](../src/layouts/Site.astro) and [slideshow](../src/components/Stage.astro) share the same CSS scroll distances. The browser can position the navigation before the shader loads. Until then, each project shows a CSS gradient that fades into the next project's darkest color. On reload, the slideshow uses the scroll position saved in the current history entry if available. The shader draws its first frame at the restored position and eases subsequent scrolls.
- **Link motion.** Hovering a featured project underlines “View project” and moves the arrow up and to the right. Earlier work keeps the underline on the project name. Both animations respect reduced motion. A click, tap, or keyboard activation copies the email address. A glint crosses the letters once in 1.1 seconds with a [quiet rising chime](../src/scripts/link-click.ts), and the copy icon briefly becomes a check where it shows. Reduced motion fades the color instead. Screen readers hear “Email copied”. The page shows a message only when copying fails.
- **Link sounds.** Links and the copy button play a [soft tap](../src/scripts/link-click.ts) that sounds as loud as the lamp switch, measured by A-weighted energy. [Foley](https://usefoley.dev/) synthesizes it. A mouse press plays the tap right away, so it can finish before the next page opens. Touch waits for the click, because a finger on a link may be starting a scroll. If the next page opens before audio starts, the tap is skipped. Links never wait for sound.
- **Footer mark.** The [lava renderer](../src/scripts/lava.ts) draws the [logo](../src/components/Logo.astro) with muted wax pooled at the bottom. Turning it on heats the wax over 2.5 seconds. Drag to push the wax. Turning it off dims the light and lets the wax settle. Reduced motion skips both transitions.
- **Lamp glow.** The lit lamp warms the page around it. Three CSS layers in the [footer](../src/components/Footer.astro) fade with distance. One tints white text, one brightens gray text and rules, and one adds a haze close to the lamp. They warm up and cool down with the bulb. Reduced motion switches them at once, and high-contrast modes leave them off. They cover the page from under the lamp and never take clicks.
- **Header mark.** Both logos share one animation clock. The header uses its own letter spacing and a 210 × 153 pixel canvas. Scrolling the footer out of view releases its larger canvas. Drawing stops when both logos are offscreen.
- **Lamp state.** The [lamp session](../src/scripts/lamp-session.ts) stores the switch-on time in `sessionStorage` until the visitor turns the lamp off or closes the tab. The [page head](../src/layouts/Site.astro) checks that time before the first paint. If the lamp is on, both logos show a lit SVG until the renderer draws its first frame. New pages, reloads and pages restored from browser history use the saved time to resume the motion silently. If the browser blocks storage, the switch still works on the current page.
- **Lamp resolution.** The footer uses a grid of at most 840 × 612 cells. On high-density screens, the renderer samples the edges of the wax and lettering at up to twice that resolution on each axis. It reduces the grid size after four consecutive frames take more than 24 ms each to draw.
- **Lamp switch.** The [switch](../src/scripts/lamp.ts) uses [Foley](https://usefoley.dev/) to [synthesize a mechanical click](../src/scripts/lamp-click.ts) with a slightly lower pitch on shutoff. The browser downloads no audio files. Pressing Escape while the switch has focus also turns the lamp off.
- **Light.** The shader uses WebGL 2 directly, so it adds no dependency. It draws only while it is on screen and lowers its resolution when a device can't keep up. The page has the same height with or without it. The [covers script](../scripts/covers.mjs) draws the link previews with the same code.
- **Build tools.** Astro and Sharp run during the build. The host only needs the contents of `dist/`. Editing project data requires a rebuild.
- **Dependency overrides.** SVGO 4.1.0 requests older versions of `css-select` and `css-what`. The overrides in [package.json](../package.json) apply only to that SVGO release. Check the resolved versions and run the build and audit when upgrading Astro.
- **Content.** Shaders, Flight Deck, and Bones link to their `camp.dev` addresses. On January 1, 2027, only Bones was live. Check the other two before publishing. The older projects show their start years without asserting that they are still active.
- **Verification.** The [browser tests](../tests/portfolio.spec.ts) run axe checks on the homepage and every project at two widths. They also check keyboard access with JavaScript disabled. They block analytics and check external link destinations locally. They cannot verify production analytics or the availability of third-party sites.
