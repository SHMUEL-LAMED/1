// הפתיח של הביקור הראשון (first-visit-intro.js, intro-flight.js) בדפדפן אמיתי.
// בדפדפן אוטומטי הוא מוצג רק עם ?intro=1, ולכן בדיקות המסלול הרגיל מסתירות
// את navigator.webdriver.
import { test, expect, seedSession, imageRecord } from './fixtures.mjs';

const intro = page => page.getByRole('dialog', { name: /שמחת התורה/ });
const enter = page => intro(page).getByRole('button', { name: 'כניסה לגלריה' });
const likeVisitor = page => page.addInitScript(() => Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }));

// 12 תיקיות ו-240 תמונות.
function seedArchive(worker) {
    worker.seedFolders(Array.from({ length: 12 }, (_, index) => ({ id: `event${index}`, name: `אירוע ${index}` })));
    worker.seedImages(Array.from({ length: 240 }, (_, index) => imageRecord(index + 1, { folderId: `event${index % 12}` })));
}
const sampled = worker => worker.requestsTo('GET', '/data/images').map(entry => new URL(entry.path, 'http://worker').searchParams).filter(params => params.get('folderId') && params.get('limit') === '10');

for (const [width, height] of [[1366, 768], [390, 844], [844, 390]]) {
    test(`הכותרת והכפתור בתוך המסך (${width}×${height})`, async ({ page, worker }) => {
        await page.setViewportSize({ width, height });
        await page.addInitScript(() => localStorage.setItem('simchat-motion', 'calm'));
        seedArchive(worker);
        await seedSession(page, { worker });
        await page.goto('/?intro=1');
        await expect(enter(page)).toBeInViewport({ ratio: 1 });
        await expect(page.locator('.intro-title')).toBeInViewport({ ratio: 1 });
        await enter(page).click();
        await expect(intro(page)).toHaveCount(0);
    });
}

test('התמונות מגיעות מתיקיות רבות, הכותרת מופיעה, והכניסה מנקה הכול', async ({ page, worker }) => {
    seedArchive(worker);
    await seedSession(page, { worker });
    await page.goto('/?intro=1');
    await expect(intro(page)).toHaveClass(/is-revealed/, { timeout: 15_000 });
    expect(new Set(sampled(worker).map(params => params.get('folderId'))).size).toBeGreaterThanOrEqual(10);
    await enter(page).click();
    await expect(intro(page)).toHaveCount(0);
    await expect(page.locator('html')).not.toHaveClass(/intro-open/);
    // אחרי הסגירה הפתיח אינו מבקש עוד דבר
    const requests = sampled(worker).length;
    await page.waitForTimeout(700);
    expect(sampled(worker).length).toBe(requests);
});

test('מקלדת: Tab נשאר בתוך הפתיח ו-Escape סוגר', async ({ page, worker }) => {
    seedArchive(worker);
    await seedSession(page, { worker });
    await page.goto('/?intro=1');
    await expect(intro(page)).toBeFocused();
    await expect(intro(page)).toHaveClass(/is-revealed/, { timeout: 15_000 });
    await page.keyboard.press('Tab');
    await expect(page.locator('.intro-enter')).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.locator('.intro-skip')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(intro(page)).toHaveCount(0);
});

test('מבקר שאינו מחובר רואה את מסך הכניסה, בלי פתיח', async ({ page }) => {
    await likeVisitor(page);
    await page.goto('/');
    await expect(page.locator('#galleryAccessGate')).toBeVisible();
    await page.waitForTimeout(1200);
    await expect(intro(page)).toHaveCount(0);
});

test('כשהגלריה נפתחת הפתיח מופיע פעם אחת בלבד', async ({ page, worker }) => {
    await likeVisitor(page);
    seedArchive(worker);
    await seedSession(page, { worker });
    await page.goto('/');
    await expect(intro(page)).toBeVisible();
    await page.locator('.intro-skip').click();
    await expect(intro(page)).toHaveCount(0);
    await page.reload();
    await expect(page.locator('#photosGrid .gallery-card').first()).toBeVisible();
    await page.waitForTimeout(1000);
    await expect(intro(page)).toHaveCount(0);
});

test('חיבור שפג: הפתיח נסגר בשקט ואינו נחשב כנצפה', async ({ page }) => {
    await likeVisitor(page);
    await page.addInitScript(() => localStorage.setItem('simchat-gallery.returning-account.v1', JSON.stringify({ name: 'בדיקה', email: 'viewer@example.com', savedAt: 1, reason: null })));
    await page.goto('/');
    await expect(page.locator('#galleryAccessGate')).toBeVisible();
    await expect(intro(page)).toHaveCount(0);
    expect(await page.evaluate(() => Object.keys(localStorage).filter(key => key.includes('intro_seen')))).toEqual([]);
});
