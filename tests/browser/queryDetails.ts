import { expect } from '@playwright/test';
import type { Page } from '@playwright/test';

export async function openQueryDetails(page: Page) {
  const details = page.getByTestId('query-details');
  if (await details.getAttribute('open') === null) await details.locator(':scope > summary').click();
  await expect(details).toHaveJSProperty('open', true);
}
