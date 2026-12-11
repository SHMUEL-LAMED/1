import { test, expect, seedSession, DEFAULT_FOLDERS } from './fixtures.mjs';

for (const width of [390, 1280]) {
    test('חיפוש תיקייה פנימית ומעבר לצפייה רחבה ברוחב ' + width, async ({ page, worker }) => {
        await page.setViewportSize({ width, height: 850 });
        worker.seedFolders([...DEFAULT_FOLDERS, { id: 'nested', name: 'הקפות', parentId: '1' }]);
        await seedSession(page, { worker });
        await page.goto('/');
        await page.locator('#eventFinder').fill('הקפות');
        await page.getByRole('button', { name: /אירועים ופעילויות › הקפות/ }).click();
        await expect.poll(() => page.evaluate(() => window.state.activeFolderId)).toBe('nested');
        const toggle = page.locator('#archiveFocus');
        await toggle.click();
        await expect(page.locator('.folder-rail')).toBeHidden();
        await toggle.click();
        await expect(page.locator('.folder-rail')).toBeVisible();
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    });
}
