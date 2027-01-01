// רגרסיות של ממצאי סקירת העיצוב: כותרת בטלפון, הסרגל הצף, תיקייה ריקה,
// ושמות נגישים ושטחי לחיצה בלוח הניהול.
import { test, expect, seedSession, imageRecord } from './fixtures.mjs';

const fits = locator => locator.evaluate(element => element.scrollWidth <= element.clientWidth + 1);

test.describe('טלפון', () => {
    for (const width of [360, 390]) {
        test(`מסך הכניסה ברוחב ${width}: שם האתר מוצג במלואו`, async ({ page }) => {
            await page.setViewportSize({ width, height: 740 });
            await page.goto('/');
            await expect(page.locator('body.gallery-locked')).toBeAttached();
            await expect(page.locator('.brand-title')).toHaveText('גלריית שמחת התורה');
            expect(await fits(page.locator('.brand-title'))).toBe(true);
        });
    }

    test('הסרגל הצף מציג כפתורים שלמים, וחץ רק כשיש עוד בגלילה', async ({ page, worker }) => {
        await page.setViewportSize({ width: 360, height: 740 });
        worker.seedFolders().seedImages([imageRecord(1, { folderId: '1' })]);
        await seedSession(page, { worker });
        await page.goto('/');
        await expect(page.locator('#photosGrid .gallery-card')).toHaveCount(1);
        const dock = page.locator('#galleryDock');
        await expect(dock).toHaveAttribute('data-more', '');
        // החץ מכסה 26 פיקסלים בשמאל; אף כפתור אינו נחתך בקצה שלהם או בימין.
        const cut = () => dock.evaluate(element => {
            const track = element.querySelector('.dock-track').getBoundingClientRect();
            const start = track.left + (element.hasAttribute('data-more') ? 27 : 1);
            return [...element.querySelectorAll('.tool-button')].map(button => button.getBoundingClientRect())
                .filter(box => box.width && ((box.left < start - 1 && box.right > start + 1) || (box.left < track.right - 1 && box.right > track.right + 1))).length;
        });
        expect(await cut()).toBe(0);
        await dock.locator('.dock-track').evaluate(track => { track.scrollLeft = -9999; });
        await expect(dock).not.toHaveAttribute('data-more', '');
        await expect.poll(cut).toBe(0);
    });
});

test('תיקייה ריקה, סינון וחיפוש בלי תוצאות מוסברים כל אחד במילים שלו', async ({ page, worker }) => {
    worker.seedFolders().seedImages([imageRecord(1, { folderId: '1' })]);
    await seedSession(page, { worker });
    await page.goto('/');
    await expect(page.locator('#photosGrid .gallery-card')).toHaveCount(1);
    const title = page.locator('#emptyStateTitle');
    await page.evaluate(() => window.setActiveFolder('2'));
    await expect(title).toHaveText('התיקייה ריקה');
    await expect(title).toBeVisible();
    await page.evaluate(() => window.setActiveFolder('favorites'));
    await expect(title).toHaveText('עדיין אין מועדפים');
    await page.evaluate(() => { window.setActiveFolder('1'); window.setGalleryMediaType('video'); });
    await expect(title).toHaveText('אין פריטים שמתאימים לסינון');
});

test('תיקייה שטעינתה נכשלה אינה מוצגת כריקה', async ({ page, context, worker }) => {
    worker.seedFolders().seedImages([imageRecord(1, { folderId: '1' })]);
    await seedSession(page, { worker });
    await context.route(url => url.pathname.endsWith('/data/images') && url.searchParams.get('folderId') === '2', route => route.fulfill({
        status: 400, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: '{"message":"שגיאה"}'
    }));
    await page.goto('/');
    await expect(page.locator('#photosGrid .gallery-card')).toHaveCount(1);
    await page.evaluate(() => window.setActiveFolder('2'));
    await expect(page.locator('#emptyStateTitle')).toHaveText('הפריטים לא נטענו');
});

test('ניהול: לתפריטי הדרגה ולכפתורי הבקשה יש שם, ותיבות הסימון גדולות מספיק', async ({ page, worker }) => {
    worker.seedFolders().seed('userProfiles', 'waiting-1', {
        uid: 'waiting-1', displayName: 'יוסף מזרחי', email: 'waiting@example.com', role: 'viewer', status: 'pending'
    });
    await seedSession(page, { worker, role: 'super_admin' });
    await page.goto('/admin.html#users');
    const view = page.locator('#view-users');
    await expect(view.getByRole('combobox', { name: 'דרגת ההרשאה ליוסף מזרחי אחרי האישור' })).toBeVisible();
    await expect(view.getByRole('button', { name: 'שליחת הודעה אל יוסף מזרחי' })).toBeVisible();
    await expect(view.getByRole('button', { name: 'שליחת דוא״ל אל יוסף מזרחי' })).toBeVisible();
    const box = await view.locator('.user-bulk-checkbox').first().boundingBox();
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(24);
    await expect(page.locator('.admin-table-wrap')).toHaveAttribute('tabindex', '0');
});
