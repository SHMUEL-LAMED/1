// דף הניהול: מי רואה את הלוח ומי מקבל את שער הגישה.
import { test, expect, seedSession } from './fixtures.mjs';

test('מנהל מאושר רואה את לוח הניהול', async ({ page, worker }) => {
    worker.seedGallery({ images: 1 });
    await seedSession(page, { worker, role: 'admin', name: 'מנהל הגלריה' });
    await page.goto('/admin.html');

    await expect(page.locator('#sidebarAdminPanel')).toBeVisible();
    await expect(page.locator('#adminAccessGate')).toBeHidden();
    await expect(page.locator('#headerConnectionStatus')).toHaveText('גישה מאושרת');
    await expect(page.locator('#adminCurrentUserName')).toHaveText('מנהל הגלריה');
    // הלוח מושך את התוכן הממתין לאישור — נתיב שרק מנהל רשאי לקרוא.
    await expect.poll(() => worker.requestsTo('GET', '/data/pendingImages').length).toBeGreaterThan(0);
});

test('צופה מאושר מקבל בדף הניהול שער גישה, לא לוח ריק', async ({ page, worker }) => {
    await seedSession(page, { worker, role: 'viewer' });
    await page.goto('/admin.html');

    await expect(page.locator('#adminAccessGate')).toBeVisible();
    await expect(page.locator('#adminAccessGateTitle')).toHaveText('החשבון אינו מורשה לניהול');
    await expect(page.locator('#sidebarAdminPanel')).toBeHidden();
    await expect(page.locator('#headerConnectionStatus')).toHaveText('גישה מאושרת');
});

test('אורח בדף הניהול מתבקש להתחבר', async ({ page }) => {
    await page.goto('/admin.html');

    await expect(page.locator('#adminAccessGate')).toBeVisible();
    await expect(page.locator('#adminAccessGateTitle')).toHaveText('לוח הניהול דורש התחברות');
    await expect(page.locator('#sidebarAdminPanel')).toBeHidden();
    await expect(page.locator('#adminAccessGate [data-official-google-button-host]')).toHaveText('[google]');
});

test('מסך הגיבוי אינו רחב מהחלון, והלשונית של המסך הפתוח נראית בתפריט', async ({ page, worker }) => {
    worker.seedGallery({ images: 1 });
    await seedSession(page, { worker, role: 'super_admin' });
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.goto('/admin.html#backup');
    await expect(page.locator('#view-backup')).toHaveClass(/is-active/);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);

    for (const size of [{ width: 1366, height: 600 }, { width: 390, height: 844 }]) {
        await page.setViewportSize(size);
        for (const view of ['tools', 'dashboard']) {
            await page.evaluate(id => window.openAdminView(id), view);
            await expect.poll(() => page.evaluate(() => {
                const nav = document.querySelector('.admin-nav').getBoundingClientRect();
                const item = document.querySelector('.admin-nav-item.is-active').getBoundingClientRect();
                const middle = [item.left + item.width / 2, item.top + item.height / 2];
                return middle[0] > nav.left && middle[0] < nav.right && middle[1] > nav.top && middle[1] < nav.bottom;
            })).toBe(true);
        }
    }
});
