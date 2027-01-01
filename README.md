# Hunter Becton

[Hunter's portfolio](https://www.hunterbecton.com/) builds to static HTML with Astro. The [architecture review](docs/architecture.md) explains the migration and how the two builds compare.

## Run the site

Use Node.js 24 and npm. If you use nvm, run `nvm use` in the project directory.

```sh
npm ci
npm run dev
```

Open the URL Astro prints. The default is `http://localhost:4321`.

## Edit text on the page

Run `npm run dev` and click the pencil at the bottom of the local site. To open the editor directly, add `?edit` to a page URL, such as `http://localhost:4321/work/shaders/?edit`.

Click a project name, description, story paragraph, project detail, section heading, About passage or contact address. Type directly on the page. Clicking another editable passage saves the first one. To finish, click **Save** or press **⌘ S**. **Cancel** or **Escape** discards the active draft.

In a project story, press **⌘ Enter** to save the paragraph and start a new one below it. To remove a paragraph, delete its text and save. Every story keeps at least one paragraph. On Windows and Linux, use **Ctrl** instead of **⌘**.

Use **Preview** to try links and **Edit copy** to resume. The down arrow minimizes the toolbar. If someone saves the same passage in another tab, copy your draft before reloading.

Saves update [copy.json](src/data/copy.json) and other open local pages. The homepage and project pages share each project's name and description. You can edit either one from either page. Review the changes in Git and deploy a new build to publish them. The editor runs only on localhost during development.

## Update a project

1. Choose a unique lowercase slug with hyphens. Keep it stable once you publish the page. The slug sets the address, such as `/work/flight-deck/`.
2. Add an entry under `projects` in [copy.json](src/data/copy.json) using that slug. Set `title`, `summary` and `tools`. Put each paragraph in its own `story` entry.
3. Add the project to `featured` or `archive` in [projects.ts](src/data/projects.ts), in display order. Use `...project('your-slug')` to include the copy.
4. Set the project’s `light` for its page and link preview.
5. Add the optional `url` when the project has a working public site. Until then, omit it to hide the external link.
6. Run `npm run covers` to draw the link preview.

Astro builds the project page and the sitemap from the same entry. If you change the featured lineup, update the [homepage test](tests/portfolio.spec.ts) and the [light test](tests/light.spec.ts).

Change social profile links in [Footer.astro](src/components/Footer.astro).

### Set the light

One shader fills the homepage behind the featured projects and opens every project page. Each project's `light` in [projects.ts](src/data/projects.ts) sets its five brand colors and eight values such as `angle` and `swirl`. The page works out every step between one project and the next. Scroll the page after a change to see both the new look and how it blends.

`npm run covers` draws the link previews in `public/social/` and [the homepage's](public/social.jpg) from the same settings. It needs the Chromium test browser below. Run it after you change a project's name, slug, position, or `light`.

[light.frag](src/scripts/light.frag) draws the picture. [light.ts](src/scripts/light.ts) follows the scroll position, fades the text, and dims the light behind it. In [Stage.astro](src/components/Stage.astro), `--hold` sets how far the page scrolls while a project's text stays put, and `--slot` sets how far it scrolls to the next one. Visitors who prefer less motion get a still picture for each project. If the browser can't run the shader, CSS gradients in the same colors stay in place.

## Check a change

Install the Chromium test browser once per Playwright version.

```sh
npx playwright install chromium --only-shell
npm run check
npm test
```

`npm run check` checks Astro templates and TypeScript. `npm test` builds the site and starts a temporary preview on port 4397. Playwright checks desktop and mobile layouts, links, metadata, keyboard access, the light, the copy button, and 404s. The suite then runs `npm run test:editor` in a disposable copy so test edits leave your files untouched.

## Preview and publish

```sh
npm run build
npm run preview
```

Vercel hosts the site. [vercel.json](vercel.json) selects its Astro preset, which overrides the framework in the project settings. On another host, select the Astro or static site preset. Install development dependencies during the build, run `npm run build`, and publish `dist/`. Serve each directory's `index.html` and use `404.html` for missing pages. Remove any rewrite that sends all requests to the homepage.

If you change the production domain, update [the canonical origin](astro.config.mjs), [robots.txt](public/robots.txt), the Fathom domain list in [Site.astro](src/layouts/Site.astro), and the expected origin in the tests.
