import { AxeBuilder } from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const origin = 'https://www.hunterbecton.com';
const email = 'hunter@hunterbecton.com';

test.beforeEach(async ({ page }) => {
  await page.route('https://admire-creative.hunterbecton.com/**', route => route.abort());
});

async function checkPage(page: Page, path: string) {
  await expect(page.locator('h1')).toHaveCount(1);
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

test('all published projects are reachable and have their own metadata', async ({ page, request }) => {
  await page.goto('/');
  await checkPage(page, '/');
  await expect(page.locator('#work h2')).toHaveText(['Shaders', 'Flight Deck', 'Bones']);
  const paths = await page.locator('main a[href^="/work/"]').evaluateAll(links =>
    links.map(link => link.getAttribute('href')!),
  );
  const sitemap = await (await request.get('/sitemap.xml')).text();
  await expect(page.locator('.archive h3')).toHaveText(['Skillthrive', 'CodeSlider']);
  expect(sitemap).not.toContain('/work/vidroad/');
  expect(new Set(paths).size).toBe(paths.length);
  for (const [index, path] of paths.entries()) {
    expect(sitemap).toContain(`<loc>${origin}${path}</loc>`);
    const response = await page.goto(path);
    expect(response?.status()).toBe(200);
    await checkPage(page, path);
    await expect(page.getByRole('link', { name: /Next project/ }))
      .toHaveAttribute('href', paths[(index + 1) % paths.length]);
    for (const link of await page.locator('article a[href^="/"]').all()) {
      const fullImage = await request.head((await link.getAttribute('href'))!);
      expect(fullImage.ok()).toBe(true);
    }
  }
});

test('each feature has a story and a clickable cover', async ({ page }) => {
  await page.goto('/');
  const features = page.getByRole('region', { name: 'Recent work' }).getByRole('article');
  await expect(features).toHaveCount(3);
  for (const feature of await features.all()) {
    const title = await feature.getByRole('heading').innerText();
    await expect(feature.locator('p')).not.toBeEmpty();
    const link = feature.getByRole('link', { name: `View project ${title}` });
    const path = await link.getAttribute('href');
    await feature.getByRole('img').scrollIntoViewIfNeeded();
    const cover = await feature.getByRole('img').boundingBox();
    if (!cover) throw new Error(`Missing cover for ${title}`);
    await page.mouse.click(cover.x + cover.width / 2, cover.y + cover.height / 2);
    await expect(page).toHaveURL(path!);
    await expect(page.locator('h1')).toHaveText(title);
    await expect(page.locator('article .story p').first()).not.toBeEmpty();
    await page.getByRole('link', { name: 'All work' }).click();
    await expect(page).toHaveURL('/#work');
  }
});

test.describe('progressive enhancement', () => {
  test.use({ javaScriptEnabled: false });

  test('keyboard navigation and browser history work without JavaScript', async ({ page }) => {
    await page.goto('/');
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

test('the live links lead to the two confirmed sites', async ({ page }) => {
  for (const [slug, host] of [['skillthrive', 'www.skillthrive.com'], ['codeslider', 'www.codeslider.com']]) {
    await page.goto(`/work/${slug}/`);
    await expect(page.getByRole('link', { name: /^Visit / }))
      .toHaveAttribute('href', `https://${host}?ref=hunterbecton`);
  }
  for (const slug of ['shaders', 'flight-deck', 'bones']) {
    await page.goto(`/work/${slug}/`);
    await expect(page.getByRole('link', { name: /^Visit / })).toHaveCount(0);
  }
});

test('copy reports success and explains what to do if the browser refuses', async ({ page }) => {
  await page.addInitScript(() => {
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
  const copy = page.getByRole('button', { name: 'Copy email' });
  await copy.click();
  await expect(page.locator('body')).toHaveAttribute('data-copied', email);
  await expect(page.getByRole('status')).toHaveText('Email copied');
  await copy.click();
  await expect(page.getByRole('status')).toContainText('manually');
});

test('a missing project sends readers back to the portfolio', async ({ page }) => {
  expect((await page.goto('/work/missing/'))?.status()).toBe(404);
  await page.getByRole('link', { name: 'Back to my work' }).click();
  await expect(page.locator('h1')).toHaveText('Hunter Becton');
});
