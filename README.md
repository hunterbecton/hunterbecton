# Hunter Becton

[Hunter's portfolio](https://www.hunterbecton.com/) builds to static HTML with Astro. The [architecture review](docs/architecture.md) explains the migration and how the two builds compare.

## Run the site

Use Node.js 24 and npm. If you use nvm, run `nvm use` in the project directory.

```sh
npm ci
npm run dev
```

Open the URL Astro prints. The default is `http://localhost:4321`.

## Update a project

1. Put the cover and any screenshots in `src/assets/`.
2. Import the images in [projects.ts](src/data/projects.ts). Add the project to `featured` or `archive` in display order.
3. Choose a unique lowercase slug with hyphens. Keep it stable once you publish the page. The slug sets the address, such as `/work/flight-deck/`.
4. Describe the image in `cover.alt`. Write a short `summary` and add each project paragraph to `story`. For featured work, write a `teaser` for the homepage.
5. Add the optional `url` when the project has a working public site. Until then, omit it to hide the external link.

Astro builds the project page, its social image, and the sitemap from the same entry. If you change the featured lineup, update [the homepage share image](public/social.jpg) and the [homepage test](tests/portfolio.spec.ts).

Edit the introduction in [Site.astro](src/layouts/Site.astro) and the About section in [index.astro](src/pages/index.astro). Change the contact address and social profiles in [Footer.astro](src/components/Footer.astro).

## Check a change

Install the Chromium test browser once per Playwright version.

```sh
npx playwright install chromium --only-shell
npm run check
npm test
```

`npm run check` checks Astro templates and TypeScript. `npm test` runs a production build and starts a temporary preview on port 4397. Playwright checks desktop and mobile layouts, links, metadata, keyboard access, the copy button, and 404s.

## Preview and publish

```sh
npm run build
npm run preview
```

For hosting, select the Astro or static site preset. Install development dependencies during the build, run `npm run build`, and publish `dist/`. Serve each directory's `index.html` and use `404.html` for missing pages. Remove any rewrite that sends all requests to the homepage.

If you change the production domain, update [the canonical origin](astro.config.mjs), [robots.txt](public/robots.txt), the Fathom domain list in [Site.astro](src/layouts/Site.astro), and the expected origin in the tests.
