import { expect, test } from '@playwright/test';

test('loads the production editor, reloads, and opens its connection dialog under the Pages path', async ({ page, baseURL }) => {
  if (!baseURL) throw new Error('Missing deployment base URL');
  const basePath = new URL(baseURL).pathname;
  const errors: string[] = [];
  const paths: string[] = [];
  const workers = new Set<string>();
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('requestfailed', (request) => {
    // NVL immediately terminates its unused hierarchical-layout worker in d3
    // mode. Verify that resource separately below instead of treating its
    // expected cancellation as a failed deployment.
    if (workers.has(request.url()) && request.failure()?.errorText === 'net::ERR_ABORTED') return;
    errors.push(`${request.method()} ${request.url()}: ${request.failure()?.errorText}`);
  });
  page.on('response', (response) => { if (response.status() >= 400) errors.push(`${response.status()} ${response.url()}`); });
  page.on('request', (request) => {
    if (request.url().includes('/HierarchicalLayout.worker-')) workers.add(request.url());
    if (['document', 'script', 'stylesheet', 'font', 'worker'].includes(request.resourceType())) paths.push(new URL(request.url()).pathname);
  });
  await page.goto('./');
  await expect(page.getByLabel('Cypher query')).toHaveCount(1);
  await expect(page.getByRole('region', { name: 'Graph workspace', exact: true })).toHaveCount(1);
  await expect.poll(() => page.evaluate(() => window.__Nvl_dumpNodes('workspace').length)).toBe(0);
  await expect(page.getByRole('button', { name: 'Run', exact: true })).toBeDisabled();
  await page.reload();
  await page.getByRole('button', { name: 'Connect', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.getByLabel('Password')).toHaveAttribute('type', 'password');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect.poll(() => workers.size).toBeGreaterThan(0);
  for (const url of workers) {
    const response = await page.request.get(url);
    expect(response.ok()).toBe(true);
    expect(response.headers()['content-type']).toMatch(/javascript/);
  }
  expect(paths.length).toBeGreaterThan(3);
  expect(paths.every((path) => path.startsWith(basePath))).toBe(true);
  expect(errors).toEqual([]);
  await page.screenshot({ path: test.info().outputPath('pages-editor.png') });
});

test('loads the lazy gesture demo and returns to the editor without leaving the project path', async ({ page, baseURL }) => {
  if (!baseURL) throw new Error('Missing deployment base URL');
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('response', (response) => { if (response.status() >= 400) errors.push(`${response.status()} ${response.url()}`); });
  await page.goto('./');
  await page.getByRole('link', { name: 'Gesture demo', exact: true }).click();
  await expect(page).toHaveURL(new URL('?demo', baseURL).href);
  await expect(page.getByText('Local demo · no database connected', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Fit graph', exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Return to editor', exact: true }).click();
  await expect(page).toHaveURL(baseURL);
  await expect(page.getByLabel('Cypher query')).toHaveCount(1);
  expect(errors).toEqual([]);
});
