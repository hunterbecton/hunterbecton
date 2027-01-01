// Draws the link preview images from the light in src/data/projects.ts: npm run covers
import { mkdir } from 'node:fs/promises';
import { dev } from 'astro';
import { chromium } from '@playwright/test';

const server = await dev({ logLevel: 'error', server: { port: 4398 } });
const browser = await chromium.launch();

try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
  await page.route('**/covers', (route) => route.fulfill({
    contentType: 'text/html',
    body: `<!doctype html>
      <style>
        @font-face { font-family: Aspekta; src: url('/AspektaVF.woff2'); font-weight: 100 900; }
        :root { --paper: #121110; }
        body { margin: 0; }
        canvas { display: block; width: 100vw; height: 100vh; }
        h1 { position: absolute; left: 60px; bottom: 56px; margin: 0; color: #f5f5f4; font: 480 128px/1 Aspekta; letter-spacing: -0.042em; }
      </style>
      <canvas></canvas><h1></h1>`,
  }));
  await page.goto(`http://localhost:${server.address.port}/covers`);
  await page.evaluate(() => document.fonts.load('480 128px Aspekta'));

  /** `project` is a position in the list. 0.5 is halfway between the first two projects. */
  const save = async (path, title, project) => {
    await page.evaluate(async ({ title, project }) => {
      const { createRenderer } = await import('/src/scripts/light.ts');
      const { projects } = await import('/src/data/projects.ts');
      const heading = document.querySelector('h1');
      heading.textContent = title;
      const canvas = document.createElement('canvas');
      document.querySelector('canvas').replaceWith(canvas);
      const text = [(60 + heading.offsetWidth) / innerWidth, (innerHeight - heading.offsetTop) / innerHeight];
      createRenderer(canvas, projects.map(({ light }) => light)).draw(
        { project, drift: project + 0.5, text, textLift: 0, textOpacity: 1, leaving: 0 },
        { width: innerWidth, height: innerHeight, density: 1, header: 0, pointer: [0, 0], grain: 0 },
      );
    }, { title, project });
    await page.screenshot({ path, type: 'jpeg', quality: 92 });
    console.log(path);
  };

  const projects = await page.evaluate(async () =>
    (await import('/src/data/projects.ts')).projects.map(({ slug, title }) => ({ slug, title })));
  await mkdir('public/social', { recursive: true });
  for (const [index, { slug, title }] of projects.entries()) await save(`public/social/${slug}.jpg`, title, index);
  await save('public/social.jpg', 'Hunter Becton', 0.36);
} finally {
  await browser.close();
  await server.stop();
}
