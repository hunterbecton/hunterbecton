// Exercise real saves in a disposable copy. Never write test copy into the checkout.
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { chromium, expect } from '@playwright/test';
import { dev } from 'astro';

test('edit local copy in place, across tabs and after reload', async t => {
  const original = process.cwd();
  const root = mkdtempSync(join(tmpdir(), 'portfolio-editor-'));
  let server, browser;
  t.after(async () => {
    await browser?.close();
    await server?.stop();
    process.chdir(original);
    rmSync(root, { recursive: true, force: true });
  });
  for (const path of ['astro.config.mjs', 'src', 'public', 'scripts', 'tsconfig.json', 'package.json']) {
    cpSync(path, join(root, path), { recursive: true });
  }
  symlinkSync(join(original, 'node_modules'), join(root, 'node_modules'), 'junction');
  process.chdir(root);
  server = await dev({
    root,
    logLevel: 'error',
    server: { host: '127.0.0.1', port: 4399 },
    // macOS can deliver the initial config copy as a late change, restarting Vite mid-edit.
    vite: { server: { watch: { usePolling: process.platform === 'darwin' } } },
  });
  const baseURL = 'http://127.0.0.1:' + server.address.port;
  browser = await chromium.launch();
  const context = await browser.newContext({ baseURL, reducedMotion: 'reduce' });
  context.setDefaultTimeout(5000);
  context.setDefaultNavigationTimeout(30000);
  const page = await context.newPage();
  const detail = await context.newPage();
  const read = () => JSON.parse(readFileSync(join(root, 'src/data/copy.json'), 'utf8'));
  const bar = page.getByRole('region', { name: 'Local copy editor' });
  const edit = page.getByRole('textbox', { name: 'Edit copy' });
  const field = id => page.locator('[data-copy="' + id + '"]');
  const title = 'Color & light <em>“quoted”</em>';
  const errors = [];
  context.on('weberror', error => errors.push(error.error().message));

  await page.goto('/');
  await detail.goto('/work/shaders/?edit');
  await expect(detail.getByRole('region', { name: 'Local copy editor' })).toBeVisible();
  await expect(bar).toBeHidden();
  await page.getByRole('button', { name: 'Edit copy' }).click();
  await field('shaders.title').click();
  await edit.fill(title);
  await field('shaders.summary').click();
  await expect(edit).toHaveAttribute('data-copy', 'shaders.summary');
  await expect(bar).toContainText('Homepage and project page');
  await expect(detail.locator('main h1')).toHaveText(title);
  await expect(detail.locator('main h1 em')).toHaveCount(0);
  await expect(edit).toBeFocused();
  await edit.fill('Edited on the homepage.');
  await edit.press('Control+s');
  await expect(bar).toContainText('Saved locally');
  assert.equal(read().projects.shaders.summary, 'Edited on the homepage.');
  await expect(detail.locator('.stage p')).toHaveText('Edited on the homepage.');
  await expect(detail.locator('meta[name="description"]')).toHaveAttribute('content', 'Edited on the homepage.');
  await detail.locator('.stage p').click();
  const summary = detail.getByRole('textbox', { name: 'Edit copy' });
  await summary.fill('Edited on the project page.');
  await summary.press('Control+s');
  await expect(field('shaders.summary')).toHaveText('Edited on the project page.');
  await detail.reload();
  await expect(detail).toHaveTitle(title + ' | Hunter Becton');
  await expect(detail.locator('.stage p')).toHaveText('Edited on the project page.');

  await field('site.headline').click();
  await edit.fill('Throw this edit away');
  await edit.press('Escape');
  await expect(field('site.headline')).toHaveText(read().site.headline);
  await field('site.email').click();
  await edit.fill('broken');
  await bar.getByText('Save', { exact: true }).click();
  await expect(bar).toContainText('email address');
  await expect(edit).toHaveText('broken');
  await edit.fill('new@example.com');
  await edit.press('Meta+s');
  await expect(bar).toContainText('Saved locally');
  await bar.getByText('Preview').click();
  await expect(page.locator('#copy-email')).toHaveText('new@example.com');
  await expect(page.locator('a[href="mailto:new@example.com"]')).toHaveCount(1);
  // This opens a page, so allow as long as any other navigation.
  await page.getByRole('link', { name: 'View project ' + title }).click({ timeout: 30000 });
  await expect(page).toHaveURL('/work/shaders/');
  await bar.getByText('Edit copy').click();

  // A competing edit must leave both the other tab's save and this draft intact.
  const story = 'shaders.story.0';
  await field(story).click();
  await edit.fill('My draft');
  const headers = { origin: baseURL, 'x-copy-editor': '1' };
  const data = { id: story, before: read().projects.shaders.story[0], text: 'Other tab' };
  const post = (body, h = headers) => page.request.post('/__copy', { headers: h, data: body });
  assert.equal((await post(data, { ...headers, origin: 'https://other.example' })).status(), 404);
  assert.equal((await post(data, { origin: baseURL })).status(), 404);
  assert.equal((await post({ ...data, id: 'shaders.slug' })).status(), 400);
  assert.equal((await post({ ...data, text: '  ' })).status(), 400);
  assert.equal((await post(data)).status(), 200);
  await expect(detail.locator('[data-copy="shaders.story.0"]')).toHaveText('Other tab');
  await expect(edit).toHaveText('My draft');
  await bar.getByText('Save', { exact: true }).click();
  await expect(bar).toContainText('changed elsewhere');
  assert.equal(read().projects.shaders.story[0], 'Other tab');
  await expect(edit).toHaveText('My draft');
  await bar.getByText('Cancel').click();
  await expect(field(story)).toHaveText('Other tab');

  // Paragraphs can be added and removed. Another open tab gains and loses the same tags.
  const saved = () => read().projects.shaders.story;
  const paragraphs = tab => tab.locator('.details .story p');
  const [first, last] = saved();
  await field(story).click();
  await edit.press('Control+Enter');
  await expect(edit).toBeFocused();
  await expect(edit).toBeEmpty();
  await expect(edit).toBeInViewport({ ratio: 1 });
  await edit.press('Control+Enter');
  await expect(paragraphs(page)).toHaveCount(3);
  await edit.press('Escape');
  await expect(paragraphs(page)).toHaveText([first, last]);
  await expect(field(story)).toBeFocused();
  await page.keyboard.press('Enter');
  await edit.press('End');
  await edit.pressSequentially(' More.');
  await edit.press('Control+Enter');
  await expect(edit).toBeEmpty();
  assert.deepEqual(saved(), [first + ' More.', last]);
  await edit.pressSequentially('A second one.');
  await edit.press('Control+Enter');
  await expect(edit).toBeEmpty();
  await edit.pressSequentially('A third one.');
  await edit.press('Control+s');
  await expect(bar).toContainText('Saved locally');
  const longer = [first + ' More.', 'A second one.', 'A third one.', last];
  assert.deepEqual(saved(), longer);
  for (const tab of [page, detail]) await expect(paragraphs(tab)).toHaveText(longer);
  // Tabs opened before the save can edit the paragraphs they gained.
  await paragraphs(detail).nth(2).click();
  await expect(summary).toHaveCSS('margin-top', await paragraphs(page).nth(1).evaluate(node => getComputedStyle(node).marginTop));
  await summary.fill('');
  await paragraphs(detail).nth(3).click();
  await expect(summary).toHaveText(last);
  await summary.press('Escape');
  for (const tab of [page, detail]) await expect(paragraphs(tab)).toHaveText([longer[0], longer[1], last]);

  // Pasting a paragraph into a new one gives two that read the same. Removing one keeps the other.
  await field('shaders.story.1').click();
  await edit.press('ControlOrMeta+a');
  await edit.press('ControlOrMeta+c');
  await edit.press('Control+Enter');
  await edit.press('ControlOrMeta+v');
  await edit.press('Control+s');
  await expect(bar).toContainText('Saved locally');
  await expect(paragraphs(detail)).toHaveText([longer[0], longer[1], longer[1], last]);
  await field('shaders.story.2').click();
  await edit.fill('');
  await edit.press('Control+s');
  await expect(bar).toContainText('Paragraph removed');
  await expect(paragraphs(detail)).toHaveText([longer[0], longer[1], last]);

  // An edit or a new paragraph that lost its place is kept and never lands somewhere else.
  await field('shaders.story.1').click();
  await edit.press('Control+Enter');
  await edit.pressSequentially('Where do I go?');
  assert.equal((await post({ id: 'shaders.story.1', before: longer[1], text: '', action: 'remove' })).status(), 200);
  await expect(paragraphs(detail)).toHaveText([longer[0], last]);
  await edit.press('Control+s');
  await expect(bar).toContainText('changed elsewhere');
  await expect(edit).toHaveText('Where do I go?');
  await edit.press('Escape');
  await expect(paragraphs(page)).toHaveText([longer[0], last]);
  assert.equal((await post({ id: 'shaders.story.1', before: last, text: '', action: 'remove' })).status(), 200);
  await expect(paragraphs(page)).toHaveCount(1);
  assert.equal((await post({ id: story, before: longer[0], text: '', action: 'remove' })).status(), 400);
  assert.equal((await post({ id: 'site.bio', before: read().site.bio, text: 'New', action: 'add' })).status(), 400);
  assert.deepEqual(saved(), [longer[0]]);
  await field('shaders.tools').click();
  await edit.press('Control+Enter');
  await expect(bar).toContainText('Only project stories');
  await edit.press('Escape');

  await bar.getByRole('button', { name: 'Minimize copy editor' }).click();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Edit copy' })).toBeVisible();
  await expect(paragraphs(page)).toHaveText([longer[0]]);
  assert.deepEqual(errors, []);
});
