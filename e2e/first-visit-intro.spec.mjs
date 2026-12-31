// הפתיח של הביקור הראשון (first-visit-intro.js) בדפדפן אמיתי. בדפדפן אוטומטי
// הוא מוצג רק עם ?intro=1.
import { test, expect, seedSession } from './fixtures.mjs';

const intro = page => page.getByRole('dialog', { name: /שמחת התורה/ });
const prints = page => page.locator('.intro-print');

for (const [width, height] of [[1440, 900], [1024, 640], [390, 844], [360, 640]]) {
    test(`שבע התמונות בתוך המסך ואינן מכסות את הכותרת (${width}×${height})`, async ({ page }) => {
        await page.setViewportSize({ width, height });
        await page.addInitScript(() => localStorage.setItem('simchat-motion', 'calm'));
        await page.goto('/?intro=1');
        await expect(intro(page).getByRole('button', { name: 'כניסה לגלריה' })).toBeInViewport({ ratio: 1 });
        await expect(prints(page)).toHaveCount(7);
        const title = await page.locator('.intro-title').boundingBox();
        for (const box of await prints(page).evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().toJSON()))) {
            expect(box.left).toBeGreaterThanOrEqual(0);
            expect(box.right).toBeLessThanOrEqual(width);
            expect(box.bottom).toBeLessThanOrEqual(title.y);
        }
    });
}

test('"כניסה" סוגרת, והדף חוזר להיגלל', async ({ page }) => {
    await page.goto('/?intro=1');
    await intro(page).getByRole('button', { name: 'כניסה לגלריה' }).click();
    await expect(intro(page)).toHaveCount(0);
    await expect(page.locator('html')).not.toHaveClass(/intro-open/);
});

test('מקלדת: Tab נשאר בתוך הפתיח ו-Escape סוגר', async ({ page }) => {
    await page.goto('/?intro=1');
    await expect(intro(page)).toBeFocused();
    await expect(intro(page)).toHaveClass(/is-revealed/);
    await page.keyboard.press('Tab');
    await expect(page.locator('.intro-enter')).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.locator('.intro-skip')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(intro(page)).toHaveCount(0);
});

test('מי שמחובר רואה את התמונות של המעגל, באותן כתובות', async ({ page, worker }) => {
    worker.seedGallery({ images: 24 });
    await seedSession(page, { worker });
    await page.goto('/?intro=1');
    const photos = page.locator('.intro-photo img');
    await expect(photos).toHaveCount(7);
    const shown = await photos.evaluateAll(nodes => nodes.map(node => node.src));
    const ring = await page.locator('#heroMosaic img').evaluateAll(nodes => nodes.map(node => node.currentSrc || node.src));
    expect(new Set(shown).size).toBe(7);
    // המעגל מחליף מדי פעם תמונה, ולכן אחת עשויה כבר לא להיות בו.
    expect(shown.filter(url => ring.includes(url)).length).toBeGreaterThanOrEqual(6);
});
