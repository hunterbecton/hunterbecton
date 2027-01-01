import { AxeBuilder } from '@axe-core/playwright';
import { expect, test, type Locator, type Page } from '@playwright/test';
import copy from '../src/data/copy.json' with { type: 'json' };

const origin = 'https://www.hunterbecton.com';
const { site, projects } = copy;
const email = site.email;
const featuredNames = [projects.shaders.title, projects['flight-deck'].title, projects.bones.title];
const archiveNames = [projects.skillthrive.title, projects.codeslider.title];

test.beforeEach(async ({ page }) => {
  await page.route('https://admire-creative.hunterbecton.com/**', route => route.abort());
});

async function checkPage(page: Page, path: string) {
  await expect(page.locator('h1')).toHaveCount(1);
  const header = page.getByRole('banner');
  const mark = path === '/'
    ? header.getByRole('heading', { name: 'Hunter Becton', level: 1 })
    : header.getByRole('link', { name: 'Hunter Becton home' });
  await expect(mark.locator('svg')).toBeVisible();
  await expect(header).not.toContainText('Hunter Becton');
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', origin + path);
  await expect(page.locator('meta[property="og:url"]')).toHaveAttribute('content', origin + path);
  const social = await page.locator('meta[property="og:image"]').getAttribute('content');
  const image = await page.request.get(new URL(social!).pathname);
  expect(image.headers()['content-type']).toContain('image/jpeg');

  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all([...document.images].map((img) => {
      img.loading = 'eager';
      return img.decode();
    }));
  });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  expect(results.violations).toEqual([]);
}

test('production pages have no local copy editor or save route', async ({ page, request, baseURL }) => {
  await page.goto('/?edit');
  await expect(page.locator('#copy-editor, [data-copy], script[src*="editor"]')).toHaveCount(0);
  const response = await request.post('/__copy', {
    headers: { 'x-copy-editor': '1', origin: baseURL! }, data: {},
  });
  expect(response.status()).toBe(404);
});

test('all published projects are reachable and have their own metadata', async ({ page, request }) => {
  await page.goto('/');
  await checkPage(page, '/');
  await expect(page).toHaveTitle(/Design engineer/);
  await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', /[^.]\. Explore /);
  await expect(page.locator('#work h2')).toHaveText(featuredNames);
  const paths = await page.locator('main a[href^="/work/"]').evaluateAll(links =>
    links.map(link => link.getAttribute('href')!),
  );
  const sitemap = await (await request.get('/sitemap.xml')).text();
  await expect(page.locator('.archive h3')).toHaveText(archiveNames);
  expect(sitemap).not.toContain('/work/vidroad/');
  expect(new Set(paths).size).toBe(paths.length);
  for (const [index, path] of paths.entries()) {
    expect(sitemap).toContain(`<loc>${origin}${path}</loc>`);
    const response = await page.goto(path);
    expect(response?.status()).toBe(200);
    await checkPage(page, path);
    await expect(page.locator('main img')).toHaveCount(0);
    const next = page.getByRole('link', { name: /Next project/ });
    await expect(next).toHaveAttribute('href', paths[(index + 1) % paths.length]);
    await expect(next).toHaveCSS('align-items', 'baseline');
  }
});

test('each feature has a story and leads to its project', async ({ page }) => {
  await page.goto('/');
  const features = page.getByRole('region', { name: 'Recent work' }).getByRole('article');
  await expect(features).toHaveCount(3);
  for (const feature of await features.all()) {
    const title = await feature.getByRole('heading').innerText();
    await expect(feature.locator('p')).not.toBeEmpty();
    const description = await feature.locator('p').innerText();
    const link = feature.getByRole('link', { name: `View project ${title}` });
    const path = await link.getAttribute('href');
    // The title is part of the link's click area.
    const heading = feature.getByRole('heading');
    await heading.scrollIntoViewIfNeeded();
    const box = await heading.boundingBox();
    if (!box) throw new Error(`Missing title for ${title}`);
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await expect(page).toHaveURL(path!);
    await expect(page.locator('h1')).toHaveText(title);
    await expect(page.locator('.stage p')).toHaveText(description);
    await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', description);
    await expect(page.locator('meta[property="og:description"]')).toHaveAttribute('content', description);
    await expect(page.locator('article .story p').first()).not.toBeEmpty();
    await page.getByRole('link', { name: 'All work' }).click();
    await expect(page).toHaveURL('/#work');
  }
});

test.describe('progressive enhancement', () => {
  test.use({ javaScriptEnabled: false });

  test('keyboard navigation and browser history work without JavaScript', async ({ page }) => {
    await page.goto('/');
    await page.mouse.move(50, 200);
    await expect(page.locator('.cursor')).toBeHidden();
    await expect(page.locator('body')).toHaveCSS('cursor', 'auto');
    await page.keyboard.press('Tab');
    await expect(page.getByRole('link', { name: 'Skip to content' })).toBeFocused();
    await page.keyboard.press('Enter');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/work\/shaders\/$/);
    await page.goBack();
    await page.getByRole('link', { name: 'About', exact: true }).click();
    await expect(page.locator('#about')).toBeInViewport();
    await page.getByRole('link', { name: 'Contact', exact: true }).click();
    await expect(page.getByRole('link', { name: email })).toHaveAttribute('href', 'mailto:' + email);
    await expect(page.locator('#copy-email')).toBeHidden();
  });
});

test('project links open in a new tab and leave the portfolio in place', async ({ page, context }) => {
  const sites = [
    ['shaders', 'shaders.camp.dev'],
    ['flight-deck', 'flightdeck.camp.dev'],
    ['bones', 'bones.camp.dev'],
    ['skillthrive', 'www.skillthrive.com'],
    ['codeslider', 'www.codeslider.com'],
  ];
  for (const [slug, host] of sites) {
    await context.route(`https://${host}/**`, route => route.fulfill({ contentType: 'text/html', body: 'Example' }));
    await page.goto(`/work/${slug}/`);
    const link = page.getByRole('link', { name: /^Visit / });
    await expect(link).toHaveAttribute('target', '_blank');
    const opened = context.waitForEvent('page');
    await link.click();
    const tab = await opened;
    await expect(tab).toHaveURL(`https://${host}/?ref=hunterbecton`);
    expect(await tab.evaluate(() => window.opener === null)).toBe(true);
    await expect(page).toHaveURL(`/work/${slug}/`);
    await tab.close();
  }
});

test('one cursor changes shape across the page and leaves touch alone', async ({ page, hasTouch }) => {
  await page.goto('/');
  const cursor = page.locator('.cursor');
  await expect(cursor).toHaveCount(1);
  await page.mouse.move(500, 250);
  if (hasTouch) {
    await expect(cursor).toBeHidden();
    await expect(page.locator('body')).not.toHaveCSS('cursor', 'none');
  } else {
    await expect(page.locator('body')).toHaveCSS('cursor', 'none');
    await expect(cursor).toHaveAttribute('data-shape', 'dot');
    await expect(cursor).toHaveCSS('pointer-events', 'none');
    await expect(cursor).toHaveCSS('transition-duration', '0s');
    const dot = await cursor.boundingBox();
    if (!dot) throw new Error('Missing cursor');
    expect(dot.x + dot.width / 2).toBeCloseTo(500);
    expect(dot.y + dot.height / 2).toBeCloseTo(250);
    await page.getByRole('link', { name: 'About', exact: true }).hover();
    await expect(cursor).toHaveAttribute('data-shape', 'ring');
    await expect(cursor).toBeEmpty();
  }

  for (const link of [
    page.getByRole('link', { name: 'View project ' + projects.shaders.title }),
    page.getByRole('link', { name: projects.skillthrive.title }),
  ]) {
    await link.hover();
    if (hasTouch) {
      await expect(cursor).toBeHidden();
      await expect(link).not.toHaveCSS('cursor', 'none');
    } else {
      await expect(link).toHaveCSS('cursor', 'none');
      await expect(cursor).toHaveText('View');
      await expect(cursor).toHaveAttribute('data-shape', 'label');
      await page.mouse.move(5, 5);
      await expect(cursor).toHaveAttribute('data-shape', 'dot');
      await expect(cursor).toBeEmpty();
    }
  }
});

test('scrolling to an earlier project expands the cursor only for a mouse', async ({ page, hasTouch }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/');
  await page.evaluate(() => document.fonts.ready);
  const cursor = page.locator('.cursor');
  const project = page.getByRole('link', { name: projects.skillthrive.title });
  if (hasTouch) {
    await project.scrollIntoViewIfNeeded();
    await expect(cursor).toBeHidden();
    await project.tap();
    await expect(page).toHaveURL('/work/skillthrive/');
    return;
  }

  await page.mouse.move(600, 130);
  await expect(cursor).toHaveAttribute('data-shape', 'dot');
  const dot = await cursor.boundingBox();
  if (!dot) throw new Error('Missing cursor');
  await project.evaluate(el => {
    const box = el.getBoundingClientRect();
    window.scrollBy({ top: box.top + box.height / 2 - 130, behavior: 'instant' });
  });
  await expect(cursor).toHaveText('View');
  await expect(cursor).toHaveCSS('transition-property', /transform/);
  await cursor.evaluate(async el => {
    await Promise.all(el.getAnimations().map(animation => animation.finished));
  });
  const label = await cursor.boundingBox();
  if (!label) throw new Error('Missing cursor');
  expect(label.width).toBeGreaterThan(dot.width);
  expect(label.x + label.width / 2).toBeCloseTo(600);
  expect(label.y + label.height / 2).toBeCloseTo(130);
});

test('project pages keep the cursor and respect forced colors', async ({ page, hasTouch }) => {
  await page.goto('/work/skillthrive/');
  const cursor = page.locator('.cursor');
  const next = page.getByRole('link', { name: /Next project/ });
  await next.hover();
  if (!hasTouch) {
    await expect(cursor).toHaveText('View');
    await expect(next).toHaveCSS('cursor', 'none');
  }
  await page.emulateMedia({ forcedColors: 'active' });
  await next.hover();
  await expect(cursor).toBeHidden();
  await expect(next).toHaveCSS('cursor', 'pointer');
});

test('the address copies on click or tap and falls back to a mail link on denial', async ({ page, hasTouch }) => {
  await page.addInitScript(() => {
    // The link tap has one tone and the chime has five.
    const start = OscillatorNode.prototype.start;
    OscillatorNode.prototype.start = function (...args) {
      document.documentElement.dataset.tones = String(Number(document.documentElement.dataset.tones ?? 0) + 1);
      start.apply(this, args);
    };
    let copied = false;
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        async writeText(value: string) {
          if (copied) throw new DOMException('Denied', 'NotAllowedError');
          document.body.dataset.copied = value;
          copied = true;
        },
      },
    });
  });
  await page.goto('/#contact');
  const copy = page.getByRole('button', { name: `Copy email address ${email}` });
  const cursor = page.locator('.cursor');
  await expect(copy).toContainText(email);
  if (hasTouch) {
    await expect(copy.locator('svg')).toBeVisible();
    await copy.tap();
    await expect(cursor).toBeHidden();
    await expect(copy.locator('.check')).toBeVisible();
  } else {
    await copy.hover();
    await expect(cursor).toHaveText('Copy');
    await expect(cursor).toBeVisible();
    await copy.click();
    await expect(cursor).toHaveText('Done!');
  }
  await expect(page.locator('body')).toHaveAttribute('data-copied', email);
  // Screen readers hear it. On screen, the color of the address says it instead.
  const status = page.getByRole('status');
  const letters = copy.locator('span');
  await expect(status).toHaveText('Email copied');
  await expect(status).toHaveCSS('clip-path', 'inset(50%)');
  const animation = () => letters.evaluate(node => getComputedStyle(node).animationName);
  expect(await animation()).toMatch(/^copied/);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  expect(await animation()).toMatch(/^glint/);
  await expect(page.locator('html')).toHaveAttribute('data-tones', '6');
  await expect(copy).not.toHaveAttribute('data-copied');
  await expect(copy.locator('.check')).toBeHidden();
  await copy.press('Enter');
  await expect(status).toContainText('manually');
  await expect(status).toHaveCSS('clip-path', 'none');
  // A failed copy taps without the chime.
  await expect(page.locator('html')).toHaveAttribute('data-tones', '7');
  await expect(page.getByRole('link', { name: email })).toHaveAttribute('href', 'mailto:' + email);
  await expect(copy).toBeHidden();
  await expect(cursor).not.toHaveText('Done!');
});

test('the email stays a normal link when the clipboard is unavailable', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', { value: undefined }));
  await page.goto('/work/bones/#contact');
  await expect(page.getByRole('link', { name: email })).toHaveAttribute('href', 'mailto:' + email);
  await expect(page.locator('#copy-email')).toBeHidden();
});

test('a missing project sends readers back to the portfolio', async ({ page }) => {
  expect((await page.goto('/work/missing/'))?.status()).toBe(404);
  await page.getByRole('link', { name: 'Back to my work' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Hunter Becton' })).toBeVisible();
});

test('hovering the project title animates the View project label and arrow', async ({ page, hasTouch }) => {
  await page.goto('/');
  const project = page.getByRole('article', { name: projects.shaders.title });
  const heading = project.getByRole('heading');
  const link = project.getByRole('link', { name: 'View project ' + projects.shaders.title });
  const arrow = link.locator('svg');
  const label = link.locator('.sweep');
  await expect(heading.locator('.sweep')).toHaveCount(0);
  await expect(label).toHaveText('View project');
  await expect(page.locator('.archive h3 .sweep')).toHaveText(archiveNames);
  const hoverTitle = async () => {
    const box = await heading.boundingBox();
    if (!box) throw new Error('Missing project heading');
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  };
  await hoverTitle();
  await expect(arrow).toHaveCSS('transform', 'none');
  await page.mouse.move(1, 1);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await hoverTitle();
  if (hasTouch) {
    await expect(arrow).toHaveCSS('transform', 'none');
    return;
  }
  await expect(arrow).toHaveCSS('transform', 'matrix(1, 0, 0, 1, 3, -3)');
  await expect.poll(() => label.evaluate(el => new DOMMatrix(getComputedStyle(el, '::after').transform).a)).toBe(1);
  await page.mouse.move(1, 1);
  await expect(arrow).toHaveCSS('transform', 'none');
});

test('the underline sweeps across a link only with a fine pointer and motion enabled', async ({ page, hasTouch }) => {
  await page.goto('/');
  const link = page.getByRole('link', { name: 'About', exact: true });
  const line = link.locator('.sweep');
  const scale = () => line.evaluate(el => new DOMMatrix(getComputedStyle(el, '::after').transform).a);
  const transition = () => line.evaluate(el => getComputedStyle(el, '::after').transitionDuration);
  await link.hover();
  await expect.poll(transition).toBe('0s');
  await page.mouse.move(1, 1);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  if (hasTouch) {
    expect(await line.evaluate(el => getComputedStyle(el, '::after').content)).toBe('none');
    return;
  }
  await expect.poll(scale).toBe(0);
  await link.hover();
  await expect.poll(transition).not.toBe('0s');
  await expect.poll(scale).toBe(1);
  await page.mouse.move(1, 1);
  await expect.poll(scale).toBe(0);
});

// Measure the wax and the logo outline relative to the SVG.
async function wax(canvas: Locator) {
  return canvas.evaluate((el: HTMLCanvasElement) => {
    const svg = el.parentElement!.querySelector('svg')!.getBoundingClientRect();
    const box = el.getBoundingClientRect();
    const { width, height } = el;
    const { data } = el.getContext('2d')!.getImageData(0, 0, width, height);
    let hot = 0, upper = 0, pooled = 0, vivid = 0, outside = 0, signature = 0, edgePeak = 0;
    for (let i = 0; i < width * height; i += 13) {
      if (data[4 * i + 3]! < 200) continue;
      const x = box.left + (i % width) * box.width / width;
      if (x < svg.left - 1 || x > svg.right + 1) outside++;
      const y = box.top + Math.floor(i / width) * box.height / height;
      const red = data[4 * i]!, green = data[4 * i + 1]!, blue = data[4 * i + 2]!;
      // In both still frames the upper left curve of the h is clear of wax.
      if (x > svg.left && x < svg.left + svg.width * .22 && y > svg.top && y < svg.top + svg.height / 3)
        edgePeak = Math.max(edgePeak, green);
      if (red > 230 && green - blue > 50) {
        hot++;
        if (y < svg.top + svg.height * .4) upper++;
      }
      if (red - green > 50) vivid++;
      if (red - green > 12 && red < 110 && y > svg.top + svg.height * .7) pooled++;
      signature = (signature * 31 + green) | 0;
    }
    const x = Math.floor((svg.left - box.left + svg.width * .70) * width / box.width);
    const y = Math.floor((svg.top - box.top + svg.height * .55) * height / box.height);
    return {
      counter: data[(x + y * width) * 4 + 3],
      hot, upper, pooled, vivid, outside, signature, edgePeak,
    };
  });
}

async function expectCooled(canvas: Locator) {
  await expect.poll(() => wax(canvas)).toMatchObject({ hot: 0, vivid: 0, counter: 0, outside: 0 });
  await expect.poll(async () => (await wax(canvas)).pooled).toBeGreaterThan(100);
}

test.describe('high-density lamp', () => {
  test.use({ deviceScaleFactor: 2 });

  test('the canvas follows the display and escaping drops keep a clean edge', async ({ page }) => {
    await page.goto('/#contact');
    const mark = page.getByRole('button', { name: 'Hunter Becton’s lava lamp' });
    const canvas = mark.locator('canvas');
    await mark.click();
    await expect.poll(async () => (await wax(canvas)).outside).toBeGreaterThan(0);
    const sizeError = () => canvas.evaluate((el: HTMLCanvasElement) => {
      const rect = el.getBoundingClientRect();
      return Math.max(
        Math.abs(el.width - rect.width * devicePixelRatio),
        Math.abs(el.height - rect.height * devicePixelRatio),
      );
    });
    await expect.poll(sizeError).toBeLessThan(2);

    // Partly covered pixels outside the initials should have the same
    // bright red channel as the wax, with opacity alone fading the edge.
    const edge = await canvas.evaluate((el: HTMLCanvasElement) => {
      const box = el.getBoundingClientRect();
      const left = el.parentElement!.querySelector('svg')!.getBoundingClientRect().left;
      const width = Math.floor((left - box.left - 2) * el.width / box.width);
      const { data } = el.getContext('2d')!.getImageData(0, 0, width, el.height);
      let count = 0, red = 0;
      for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3]! < 25 || data[i + 3]! > 230) continue;
        count++;
        red += data[i]!;
      }
      return { count, meanRed: red / count };
    });
    expect(edge.count).toBeGreaterThan(30);
    expect(edge.meanRed).toBeGreaterThan(240);

    const { width, height } = page.viewportSize()!;
    await page.setViewportSize({ width: width < 500 ? 430 : 1020, height });
    await expect.poll(sizeError).toBeLessThan(2);
    await expect(mark).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(async () => (await wax(canvas)).outside).toBeGreaterThan(0);
  });
});

test('reduced motion switches straight to still lava and the address only copies', async ({ page, hasTouch }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: { async writeText(text: string) { document.body.dataset.copied = text; } },
    });
  });
  await page.goto('/#contact');
  const mark = page.getByRole('button', { name: 'Hunter Becton’s lava lamp' });
  const canvas = mark.locator('canvas');
  const copy = page.locator('#copy-email');
  await expect(mark).toBeEnabled();
  await expect(mark).toHaveAttribute('aria-pressed', 'false');
  await mark.scrollIntoViewIfNeeded();
  await expectCooled(canvas);
  await expect(mark.locator('svg')).toBeHidden();
  expect((await wax(canvas)).edgePeak).toBeLessThan(65);
  const box = (await mark.boundingBox())!;
  const position = { x: box.width * .24, y: box.height * .57 };
  if (hasTouch) await mark.tap({ position });
  else await mark.click({ position });

  await expect(mark).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(async () => (await wax(canvas)).outside).toBeGreaterThan(0);
  const still = await wax(canvas);
  expect(still.edgePeak).toBeLessThan(65);
  expect(still.counter).toBe(0);
  expect(still.upper).toBeGreaterThan(0);
  expect(still.hot).toBeGreaterThan(100);
  await page.waitForTimeout(180);
  expect(await wax(canvas)).toEqual(still);

  await mark.press('Enter');
  await expectCooled(canvas);
  await expect(mark.locator('svg')).toBeHidden();
  await mark.press('Space');
  await expect.poll(async () => (await wax(canvas)).hot).toBeGreaterThan(100);
  await expect(page.locator('body')).not.toHaveAttribute('data-copied');

  await expect(copy.locator('.sweep')).toHaveCount(0);
  await copy.click({ delay: 450 });
  await expect(page.locator('body')).toHaveAttribute('data-copied', email);
  await expect(copy.locator('canvas')).toHaveCount(0);
  await page.emulateMedia({ forcedColors: 'active' });
  await expect(canvas).toHaveCount(0);
  await expect(mark.locator('svg')).toBeVisible();
});

test('the lamp heats from below, stays on during drags, and switches off', async ({ page, hasTouch }) => {
  // Group the spring and rocker impacts into one click without muting Foley.
  await page.addInitScript(() => {
    const start = AudioBufferSourceNode.prototype.start;
    let previous = -Infinity;
    let clicks = 0;
    AudioBufferSourceNode.prototype.start = function (when = 0, ...args) {
      if (when - previous > 0.01) document.documentElement.dataset.clicks = String(++clicks);
      previous = when;
      start.call(this, when, ...args);
    };
  });
  const root = page.locator('html');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/#contact');
  const mark = page.locator('#contact .monogram');
  const canvas = mark.locator('canvas');
  const cursor = page.locator('.cursor');
  await expect(mark).toBeEnabled();
  await mark.scrollIntoViewIfNeeded();
  await expectCooled(canvas);
  await expect(root).not.toHaveAttribute('data-clicks');
  const box = (await mark.boundingBox())!;
  if (hasTouch) await mark.tap();
  else {
    await mark.hover();
    await expect(cursor).toHaveText('Turn on');
    await mark.click();
    await expect(cursor).toHaveAttribute('data-shape', 'ring');
  }
  await expect(root).toHaveAttribute('data-clicks', '1');
  await expect.poll(async () => (await wax(canvas)).hot).toBeGreaterThan(100);
  const cold = await wax(canvas);
  expect(cold.upper).toBe(0);
  expect(cold.outside).toBe(0);
  await expect.poll(async () => (await wax(canvas)).upper).toBeGreaterThan(100);
  await expect.poll(async () => (await wax(canvas)).outside).toBeGreaterThan(0);
  const full = await wax(canvas);
  expect(full.counter).toBe(0);
  await expect.poll(async () => (await wax(canvas)).signature).not.toBe(full.signature);
  if (!hasTouch) await expect(cursor).toHaveText('Turn off');
  await page.mouse.move(box.x + box.width * .35, box.y + box.height * .6);
  await page.mouse.down();
  await page.mouse.move(box.x + 1, box.y + box.height * .7, { steps: 8 });
  await page.mouse.up();
  await expect(mark).toHaveAttribute('aria-pressed', 'true');
  await expect(root).toHaveAttribute('data-clicks', '1');
  await expect(canvas).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
  if (hasTouch) await mark.tap();
  else await mark.click();
  await expect(mark).toHaveAttribute('aria-pressed', 'false');
  await expect(root).toHaveAttribute('data-clicks', '2');
  await expectCooled(canvas);
  // The bulb goes dark before the wax finishes sinking.
  await expect(async () => {
    const settled = await wax(canvas);
    await page.waitForTimeout(180);
    expect(await wax(canvas)).toEqual(settled);
  }).toPass({ timeout: 4000 });
  if (!hasTouch) await expect(cursor).toHaveText('Turn on');
  await mark.press('Space');
  await mark.press('Escape');
  await expect(mark).toHaveAttribute('aria-pressed', 'false');
  await expectCooled(canvas);
  await mark.press('Enter');
  await expect.poll(async () => (await wax(canvas)).hot).toBeGreaterThan(100);
  const beforeScroll = await root.getAttribute('data-clicks');
  await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
  await expect(canvas).toHaveCount(0);
  await expect(mark).toHaveAttribute('aria-pressed', 'true');
  const header = page.getByRole('heading', { name: 'Hunter Becton', level: 1 });
  const mini = header.locator('canvas');
  await expect(mini).toBeVisible();
  await expect(header.locator('svg')).toBeHidden();
  await expect.poll(async () => (await wax(mini)).upper).toBeGreaterThan(0);
  const lit = await wax(mini);
  expect(lit.counter).toBe(0);
  await expect.poll(async () => (await wax(mini)).signature).not.toBe(lit.signature);

  await mark.scrollIntoViewIfNeeded();
  await expect(mini).toHaveCount(0);
  await expect.poll(async () => (await wax(canvas)).upper).toBeGreaterThan(0);
  await expect(root).toHaveAttribute('data-clicks', beforeScroll!);
  await mark.click();
  await expect(mark).toHaveAttribute('aria-pressed', 'false');
  await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
  await expect(canvas).toHaveCount(0);
  await expect(header.locator('svg')).toBeVisible();
  await expect(mini).toHaveCount(0);
});

test('the project home link mirrors the lamp with a still frame under reduced motion', async ({ page }) => {
  await page.goto('/work/flight-deck/');
  const home = page.getByRole('link', { name: 'Hunter Becton home' });
  const mini = home.locator('canvas');
  await expect(home.locator('svg')).toBeVisible();
  await expect(mini).toHaveCount(0);
  const mark = page.locator('#contact .monogram');
  await mark.scrollIntoViewIfNeeded();
  await mark.click();
  await expect(mark).toHaveAttribute('aria-pressed', 'true');
  await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
  await expect(mini).toBeVisible();
  const still = await wax(mini);
  expect(still.upper).toBeGreaterThan(0);
  expect(still.outside).toBeGreaterThan(0);
  await page.waitForTimeout(180);
  expect(await wax(mini)).toEqual(still);
  await home.click();
  await expect(page).toHaveURL('/');
  await expect(mark).toHaveAttribute('aria-pressed', 'true');
  const header = page.locator('header .lamp-mark canvas');
  await expect(header).toBeVisible();
  expect((await wax(header)).upper).toBeGreaterThan(0);
});

test('the lit logo paints before any JavaScript bundles arrive', async ({ page }) => {
  const mark = page.locator('#contact .monogram');
  const header = page.locator('header .lamp-mark');
  const logo = header.locator('svg');
  await page.goto('/#contact');
  await expect(logo).not.toHaveCSS('fill', /lit-lamp/);
  await mark.click();
  await expect(mark).toHaveAttribute('aria-pressed', 'true');

  // Only HTML and styles are available for the first paint.
  let resume!: () => void;
  const paused = new Promise<void>(resolve => { resume = resolve; });
  await page.route('**/_astro/*.js', async route => {
    await paused;
    await route.continue();
  });
  try {
    await page.goto('/work/bones/', { waitUntil: 'commit' });
    await expect(logo).toBeVisible();
    await expect(logo).toHaveCSS('fill', /lit-lamp/);
    await expect(header.locator('canvas')).toHaveCount(0);
  } finally {
    resume();
  }
  await expect(header.locator('canvas')).toBeVisible();
  await expect(logo).toBeHidden();
  await mark.click();
  await expect(logo).not.toHaveCSS('fill', /lit-lamp/);
});

test('links tap once per click, and the page loads without the sound', async ({ page, hasTouch }) => {
  // Count taps across page loads. Each tap has one tone, and the lamp switch has none.
  await page.addInitScript(() => {
    const start = OscillatorNode.prototype.start;
    OscillatorNode.prototype.start = function (...args) {
      sessionStorage.taps = Number(sessionStorage.taps ?? 0) + 1;
      start.apply(this, args);
    };
  });
  const taps = () => page.evaluate(() => Number(sessionStorage.taps ?? 0));
  const requests: string[] = [];
  page.on('request', request => requests.push(request.url()));
  await page.goto('/work/bones/', { waitUntil: 'networkidle' });
  expect(requests.filter(url => /foley|link-click/.test(url))).toEqual([]);

  const top = page.getByRole('link', { name: 'Back to top' });
  await top.scrollIntoViewIfNeeded();
  await (hasTouch ? top.tap() : top.click());
  await expect.poll(taps).toBe(1);
  // Foley ignores repeats within 60 ms.
  await page.waitForTimeout(100);
  await top.press('Enter');
  await expect.poll(taps).toBe(2);
  await page.locator('.details p').first().click();
  await page.locator('#contact .monogram').click();
  await page.waitForTimeout(150);
  expect(await taps()).toBe(2);

  // The engine is running by now, so the sound starts before the next page opens.
  await page.locator('a.next').click();
  await expect(page).toHaveURL('/work/skillthrive/');
  expect(await taps()).toBe(3);
});

test('links still open when Web Audio is unavailable', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'AudioContext', { value: undefined });
    Object.defineProperty(window, 'webkitAudioContext', { value: undefined });
  });
  const errors: Error[] = [];
  page.on('pageerror', error => errors.push(error));
  await page.goto('/work/bones/');
  const top = page.getByRole('link', { name: 'Back to top' });
  await top.click();
  await top.press('Enter');
  await page.locator('a.next').click();
  await expect(page).toHaveURL('/work/skillthrive/');
  expect(errors).toEqual([]);
});

test('the lamp follows the tab across projects, refresh and history without replaying the switch', async ({ page, context }) => {
  await page.addInitScript(() => {
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      document.documentElement.dataset.played = 'true';
      start.apply(this, args);
    };
  });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/work/flight-deck/');
  const mark = page.locator('#contact .monogram');
  const mini = page.locator('header .lamp-mark canvas');
  const root = page.locator('html');
  await mark.scrollIntoViewIfNeeded();
  await mark.click();
  await expect(root).toHaveAttribute('data-played', 'true');
  await expect.poll(async () => (await wax(mark.locator('canvas'))).upper).toBeGreaterThan(0);
  await page.locator('a.next').click();
  await expect(page).toHaveURL('/work/bones/');
  await expect(mini).toBeVisible();
  expect((await wax(mini)).upper).toBeGreaterThan(0);
  await expect(mark).toHaveAttribute('aria-pressed', 'true');
  await expect(mark).toHaveAttribute('data-cursor', 'Turn off');
  await expect(mark).not.toHaveAttribute('data-ignition');
  await expect(root).not.toHaveAttribute('data-played');

  await page.reload();
  await expect(mini).toBeVisible();
  const lit = await wax(mini);
  expect(lit.upper).toBeGreaterThan(0);
  await expect.poll(async () => (await wax(mini)).signature).not.toBe(lit.signature);
  await expect(root).not.toHaveAttribute('data-played');

  const otherTab = await context.newPage();
  await otherTab.route('https://admire-creative.hunterbecton.com/**', route => route.abort());
  await otherTab.goto('/#contact');
  const otherMark = otherTab.locator('#contact .monogram');
  await expect(otherMark).toBeEnabled();
  await expect(otherMark).toHaveAttribute('aria-pressed', 'false');
  await otherTab.close();

  await mark.scrollIntoViewIfNeeded();
  await expect(mark).toHaveAttribute('aria-pressed', 'true');
  await mark.click();
  await expect(mark).toHaveAttribute('aria-pressed', 'false');
  await expect(root).toHaveAttribute('data-played', 'true');
  await page.goBack();
  await expect(page).toHaveURL('/work/flight-deck/');
  await mark.scrollIntoViewIfNeeded();
  await expectCooled(mark.locator('canvas'));
  await expect(mark).toHaveAttribute('aria-pressed', 'false');
  await mark.click();
  await page.goForward();
  await expect(page).toHaveURL('/work/bones/');
  await expect(mark).toHaveAttribute('aria-pressed', 'true');
});

test('the lit lamp warms the page around it without changing its size', async ({ page }) => {
  await page.goto('/work/bones/#contact');
  const mark = page.locator('#contact .monogram');
  await mark.scrollIntoViewIfNeeded();
  await expect(mark).toBeEnabled();
  await expect(mark.locator('canvas')).toBeVisible();
  const size = () => page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.scrollHeight]);
  const before = await size();
  // How much redder than blue the brightest pixels are at each end of the email address.
  const warmth = async () => {
    const box = (await page.locator('#copy-email > span').boundingBox())!;
    const picture = await page.screenshot({ clip: box });
    return page.evaluate(async data => {
      const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
      const context = new OffscreenCanvas(image.width, image.height).getContext('2d')!;
      context.drawImage(image, 0, 0);
      const end = (left: number) => {
        const { data } = context.getImageData(Math.floor(left), 0, Math.floor(image.width / 8), image.height);
        let brightest = 0, warmth = 0;
        for (let i = 0; i < data.length; i += 4) {
          if (data[i]! + data[i + 1]! <= brightest) continue;
          brightest = data[i]! + data[i + 1]!;
          warmth = data[i]! - data[i + 2]!;
        }
        return warmth;
      };
      return { far: end(0), near: end(image.width * 7 / 8) };
    }, picture.toString('base64'));
  };
  const off = await warmth();
  expect(off.near).toBeLessThan(5);

  await mark.click();
  await page.mouse.move(0, 0);
  await expect.poll(async () => (await warmth()).near).toBeGreaterThan(40);
  const on = await warmth();
  expect(on.near).toBeGreaterThan(on.far + 20);
  expect(await size()).toEqual(before);

  await page.emulateMedia({ contrast: 'more' });
  await expect.poll(async () => (await warmth()).near).toBeLessThan(5);
  await page.emulateMedia({ contrast: 'no-preference' });
  await expect.poll(async () => (await warmth()).near).toBeGreaterThan(40);
  await mark.click();
  await page.mouse.move(0, 0);
  await expect.poll(warmth).toEqual(off);
});

test('changing motion or contrast preferences preserves the switch setting', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/work/flight-deck/');
  const mark = page.getByRole('button', { name: 'Hunter Becton’s lava lamp' });
  const canvas = mark.locator('canvas');
  // The lamp initializes only after it enters the viewport.
  await mark.scrollIntoViewIfNeeded();
  await expect(mark).toBeEnabled();
  await expect(canvas).toBeVisible();
  await expectCooled(canvas);
  await mark.click();
  await expect.poll(async () => (await wax(canvas)).hot).toBeGreaterThan(0);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(mark).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(async () => (await wax(canvas)).upper).toBeGreaterThan(0);
  const still = await wax(canvas);
  await page.waitForTimeout(180);
  expect(await wax(canvas)).toEqual(still);
  await page.emulateMedia({ forcedColors: 'active' });
  await expect(mark).toBeDisabled();
  await expect(canvas).toHaveCount(0);
  await page.emulateMedia({ forcedColors: 'none' });
  await expect(mark).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(async () => (await wax(canvas)).upper).toBeGreaterThan(0);
});

test('the lamp works on the current page when session storage is blocked', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'sessionStorage', {
      get() { throw new DOMException('Storage blocked', 'SecurityError'); },
    });
  });
  await page.goto('/#contact');
  const mark = page.locator('#contact .monogram');
  await mark.click();
  await expect(mark).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(async () => (await wax(mark.locator('canvas'))).upper).toBeGreaterThan(0);
  await mark.click();
  await expectCooled(mark.locator('canvas'));
});

test('the lamp still switches when Web Audio is unavailable', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'AudioContext', { value: undefined });
    Object.defineProperty(window, 'webkitAudioContext', { value: undefined });
  });
  const errors: Error[] = [];
  page.on('pageerror', error => errors.push(error));
  await page.goto('/#contact');
  const mark = page.getByRole('button', { name: 'Hunter Becton’s lava lamp' });
  const canvas = mark.locator('canvas');
  await mark.click();
  await expect.poll(async () => (await wax(canvas)).upper).toBeGreaterThan(0);
  await mark.click();
  await expectCooled(canvas);
  expect(errors).toEqual([]);
});
