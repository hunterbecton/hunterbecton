import { expect, test, type Page } from '@playwright/test';
import content from '../src/data/copy.json' with { type: 'json' };

const names = content.projects;
const shaders = names.shaders.title;
const flightDeck = names['flight-deck'].title;
const bones = names.bones.title;

// Headless Chromium draws WebGL on the CPU only when asked.
test.use({ launchOptions: { args: ['--enable-unsafe-swiftshader'] } });

test.beforeEach(async ({ page }) => {
  await page.route('https://admire-creative.hunterbecton.com/**', (route) => route.abort());
});

/** Average color in the right half of the screen, away from the text. */
async function lightColor(page: Page, top = 0.2, height = 0.7) {
  const picture = await page.screenshot();
  return page.evaluate(async ({ data, top, height }) => {
    const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
    const canvas = new OffscreenCanvas(1, 1);
    const context = canvas.getContext('2d')!;
    context.imageSmoothingQuality = 'high';
    context.drawImage(image, image.width / 2, image.height * top, image.width / 2, image.height * height, 0, 0, 1, 1);
    const [red, green, blue] = context.getImageData(0, 0, 1, 1).data;
    return { red: red!, green: green!, blue: blue! };
  }, { data: picture.toString('base64'), top, height });
}

/** Largest change between neighboring rows around 60% of the way down, along the right edge. */
async function sharpestStep(page: Page) {
  const picture = await page.screenshot();
  return page.evaluate(async (data) => {
    const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
    const canvas = new OffscreenCanvas(1, image.height);
    const context = canvas.getContext('2d')!;
    context.drawImage(image, 4 - image.width, 0);
    const from = Math.round(image.height * 0.6) - 20;
    const { data: rows } = context.getImageData(0, from, 1, 40);
    let step = 0;
    for (let at = 4; at < rows.length; at++) step = Math.max(step, Math.abs(rows[at]! - rows[at - 4]!));
    return step;
  }, picture.toString('base64'));
}

function expectBrandColor(title: string, { red, green, blue }: Awaited<ReturnType<typeof lightColor>>) {
  if (title === shaders) expect(green).toBeGreaterThan(red);
  if (title === names.skillthrive.title) expect(green).toBeGreaterThan(red * 1.2);
  if (title === names.codeslider.title) expect(blue).toBeGreaterThan(green * 1.3);
  if (title === flightDeck) expect(red).toBeGreaterThan(green * 1.3);
  if (title === bones) expect(Math.max(red, green, blue) - Math.min(red, green, blue)).toBeLessThan(12);
}

const work = (page: Page) => page.locator('#work');
const copy = (page: Page, title: string) => page.getByRole('article', { name: title }).locator('.copy');

test.describe('with motion', () => {
  test.use({ reducedMotion: 'no-preference' });

  test('refresh keeps Flight Deck and its header in place before the shader loads', async ({ page }) => {
    await page.goto('/');
    await expect(work(page)).toHaveAttribute('data-light', 'moving');
    // The last 15% of the Shaders panel still sits behind the header here.
    const y = await page.evaluate(() => {
      scrollTo({ top: Math.round(innerHeight * 1.2), behavior: 'instant' });
      return scrollY;
    });
    const bar = page.locator('body > header .bar');
    const title = page.getByRole('heading', { name: flightDeck });
    await expect(copy(page, flightDeck)).toHaveCSS('opacity', '1');
    const positions = () => Promise.all([bar, title].map(el => el.evaluate(node => node.getBoundingClientRect().top)));
    const before = await positions();

    let resume!: () => void;
    const paused = new Promise<void>(resolve => { resume = resolve; });
    await page.route('**/_astro/Stage.*.js', async route => {
      await paused;
      await route.continue();
    });
    try {
      await page.reload({ waitUntil: 'commit' });
      await expect.poll(() => page.evaluate(() => scrollY)).toBe(y);
      await expect(work(page)).not.toHaveAttribute('data-light');
      await expect(bar).toBeInViewport({ ratio: 1 });
      const band = await lightColor(page, 0.1, 0.04);
      expect(band.green).toBeLessThanOrEqual(band.red + 2);
      expectBrandColor(flightDeck, await lightColor(page));
      expect(await positions()).toEqual(before);
    } finally {
      resume();
    }
    await expect(work(page)).toHaveAttribute('data-light', 'moving');
    expect(await positions()).toEqual(before);
    await page.locator('#archive').evaluate(node => node.scrollIntoView({ behavior: 'instant' }));
    await expect(bar).not.toBeInViewport();
  });

  test('refresh between projects shows no edge before the shader loads', async ({ page }) => {
    await page.route('**/_astro/Stage.*.js', route => route.abort());
    await page.goto('/');
    for (const title of [shaders, flightDeck, bones]) {
      // Put the end of this project in the middle of the screen, then refresh there.
      const y = await page.getByRole('article', { name: title }).evaluate((article) => {
        scrollTo({ top: Math.round(article.getBoundingClientRect().bottom + scrollY - innerHeight * 0.6), behavior: 'instant' });
        return scrollY;
      });
      await page.reload();
      await expect.poll(() => page.evaluate(() => scrollY)).toBe(y);
      expect(await sharpestStep(page), `below ${title}`).toBeLessThanOrEqual(4);
    }
  });

  test('the light takes on each project’s colors while its text is on screen', async ({ page }) => {
    await page.goto('/');
    await expect(work(page)).toHaveAttribute('data-light', 'moving');

    for (const title of [shaders, flightDeck, bones]) {
      await page.getByRole('article', { name: title }).evaluate((article) => {
        const { paddingTop } = getComputedStyle(article);
        const { top } = getComputedStyle(article.querySelector('.story')!);
        scrollTo({ top: (article as HTMLElement).offsetTop + parseFloat(paddingTop) - parseFloat(top), behavior: 'instant' });
      });
      await expect(copy(page, title)).toHaveCSS('opacity', '1');
      await expect(copy(page, title)).toBeInViewport({ ratio: 1 });
      await page.waitForTimeout(1500);
      expectBrandColor(title, await lightColor(page));
    }
  });

  test('each project’s page opens on its own light', async ({ page }) => {
    const projects = [
      ['shaders', shaders],
      ['flight-deck', flightDeck],
      ['bones', bones],
      ['skillthrive', names.skillthrive.title],
      ['codeslider', names.codeslider.title],
    ] as const;
    for (const [slug, title] of projects) {
      await page.goto(`/work/${slug}/`);
      await expect(page.locator('.stage')).toHaveAttribute('data-light', 'moving');
      await expect(page.getByRole('heading', { level: 1, name: title })).toBeInViewport({ ratio: 1 });
      await page.waitForTimeout(1000);
      expectBrandColor(title, await lightColor(page));
    }
  });

  test('tabbing to a project brings its text back', async ({ page }) => {
    await page.goto('/');
    await expect(work(page)).toHaveAttribute('data-light', 'moving');
    for (const [key, title] of [['Tab', shaders], ['Tab', flightDeck], ['Tab', bones], ['Shift+Tab', flightDeck]] as const) {
      if (title === shaders) await page.getByRole('link', { name: 'Contact', exact: true }).focus();
      await page.keyboard.press(key);
      await expect(page.getByRole('link', { name: `View project ${title}` })).toBeFocused();
      await expect(copy(page, title)).toHaveCSS('opacity', '1');
      await expect(copy(page, title)).toBeInViewport({ ratio: 1 });
    }
  });

  test('losing the graphics context brings back every project’s text', async ({ page }) => {
    await page.goto('/');
    await expect(work(page)).toHaveAttribute('data-light', 'moving');
    await expect(copy(page, bones)).toHaveCSS('opacity', '0');
    const context = await page.locator('.light canvas').evaluateHandle((canvas) =>
      (canvas as HTMLCanvasElement).getContext('webgl2')!.getExtension('WEBGL_lose_context')!,
    );
    await context.evaluate((extension) => extension.loseContext());
    await expect(work(page)).not.toHaveAttribute('data-light');
    await expect(copy(page, bones)).toHaveCSS('opacity', '1');
    await context.evaluate((extension) => extension.restoreContext());
    await expect(work(page)).toHaveAttribute('data-light', 'moving');
  });

  test('project text shows without the light', async ({ page }) => {
    await page.addInitScript(() => {
      HTMLCanvasElement.prototype.getContext = () => null;
    });
    await page.goto('/');
    for (const title of [shaders, flightDeck, bones]) {
      await copy(page, title).scrollIntoViewIfNeeded();
      await expect(copy(page, title)).toBeInViewport({ ratio: 1 });
      await expect(copy(page, title)).toHaveCSS('opacity', '1');
    }
    await expect(work(page)).not.toHaveAttribute('data-light');
  });
});

test('text over the light respects contrast preferences', async ({ page }) => {
  await page.goto('/');
  const header = page.locator('body > header');
  const story = work(page).locator('.story').first();
  await expect(header).toHaveCSS('mix-blend-mode', 'plus-lighter');
  await expect(story).toHaveCSS('mix-blend-mode', 'plus-lighter');

  await page.emulateMedia({ contrast: 'more' });
  await expect(header).toHaveCSS('mix-blend-mode', 'normal');
  await expect(story).toHaveCSS('mix-blend-mode', 'normal');
});

test('reduced motion shows a still picture for each project', async ({ page }) => {
  await page.goto('/');
  await expect(work(page)).toHaveAttribute('data-light', 'still');
  await expect(page.locator('#work article > canvas')).toHaveCount(3);
  await page.getByRole('article', { name: flightDeck }).evaluate((article) => article.scrollIntoView());
  await page.waitForTimeout(300);
  const first = await page.screenshot();
  expectBrandColor(flightDeck, await lightColor(page));
  await page.waitForTimeout(500);
  expect((await page.screenshot()).equals(first)).toBe(true);
});
