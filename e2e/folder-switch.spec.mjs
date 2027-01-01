// מעבר תיקייה בזמן שהעמוד האחרון של התיקייה הקודמת עוד יורד: התשובה שלה אינה
// מסמנת את התיקייה החדשה כגמורה, ומי שחזר אליה מקבל את כל הפריטים.
import { test, expect, seedSession, imageRecord } from './fixtures.mjs';

const openFolder = (page, name) => page.locator('#folderList .collection-card-main', { hasText: name }).click();
const loaded = page => page.evaluate(() => window.state.images.length);

async function startHeldRequest(page, context, worker) {
    worker.seedFolders().seedImages([
        ...Array.from({ length: 125 }, (_, index) => imageRecord(index + 1, { folderId: '1' })),
        ...Array.from({ length: 130 }, (_, index) => imageRecord(200 + index, { folderId: '2' }))
    ]);
    await seedSession(page, { worker });
    let release;
    let held = 0;
    const gate = new Promise(resolve => { release = resolve; });
    await context.route(url => url.pathname.endsWith('/data/images') && url.searchParams.has('after')
        && url.searchParams.get('folderId') === '1', async route => { held += 1; await gate; return route.fallback(); });
    await page.goto('/');
    await expect(page.locator('#imageCounter')).toContainText('255');
    await openFolder(page, 'אירועים ופעילויות');
    await expect(page.locator('#imageCounter')).toHaveText('120 מתוך 125 פריטים');
    await page.evaluate(() => { window.fetchOlderImages(); });
    await expect.poll(() => held).toBe(1);
    await openFolder(page, 'טיולים וסיורים');
    await expect(page.locator('#imageCounter')).toHaveText('120 מתוך 130 פריטים');
    return release;
}

test('התיקייה החדשה נטענת עד הסוף', async ({ page, context, worker }) => {
    const release = await startHeldRequest(page, context, worker);
    const answered = page.waitForResponse(response => response.url().includes('after=') && response.url().includes('folderId=1'));
    release();
    await answered;
    await expect.poll(() => page.evaluate(() => window.state.imagesLoadingMore)).toBeFalsy();
    await page.evaluate(() => window.fetchOlderImages());
    await expect.poll(() => loaded(page)).toBe(130);
});

test('בקשה בתיקייה החדשה בזמן שהקודמת עוד רצה מביאה את הפריטים שלה', async ({ page, context, worker }) => {
    const release = await startHeldRequest(page, context, worker);
    const result = page.evaluate(() => window.loadMoreImages());
    release();
    expect(await result).toEqual({ added: 10, done: true });
    expect(await loaded(page)).toBe(130);
});

test('חזרה לתיקייה לפני שהעמוד הגיע מציגה את כל הפריטים', async ({ page, context, worker }) => {
    const release = await startHeldRequest(page, context, worker);
    await openFolder(page, 'אירועים ופעילויות');
    await expect(page.locator('#imageCounter')).toHaveText('120 מתוך 125 פריטים');
    release();
    await expect.poll(() => loaded(page)).toBe(125);
});
