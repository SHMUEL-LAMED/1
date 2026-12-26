// מעגל התמונות, החיפוש המהיר (Ctrl+K), פס התמונות שבתצוגה המלאה, מדף
// האירועים ועצירת התנועה (hakafa-*.js, command-palette.js, lightbox-filmstrip.js,
// motion.js) בדפדפן אמיתי. ובנוסף: כל תמונה שהם מציגים היא תמונה שהגלריה כבר
// מציגה, באותה כתובת — אין בהם דרך טעינה משלהם.
import { test, expect, seedSession, imageRecord, mediaUrl } from './fixtures.mjs';

const cards = page => page.locator('#photosGrid .gallery-card');
const tiles = page => page.locator('#heroMosaic > span');
const palette = page => page.getByRole('dialog', { name: 'חיפוש מהיר ופקודות' });
const placements = page => tiles(page).evaluateAll(nodes => nodes.map(node => node.style.transform));

async function openGallery(page, worker, images = 24) {
    worker.seedGallery({ images });
    await seedSession(page, { worker });
    await page.goto('/');
    await expect(cards(page).first()).toBeVisible();
    await expect(tiles(page).first()).toBeVisible();
}

test.describe('המעגל', () => {
    test('מסתובב לבדו, נעצר בכפתור, והבחירה נשמרת לביקור הבא', async ({ page, worker }) => {
        await openGallery(page, worker);
        const before = await placements(page);
        await expect.poll(() => placements(page)).not.toEqual(before);

        const toggle = page.locator('.hakafa [data-motion-toggle]');
        await expect(toggle).toHaveText(/עצירת התנועה/);
        await toggle.click();
        await expect(toggle).toHaveText(/הפעלת התנועה/);
        const stopped = await placements(page);
        await page.waitForTimeout(400);
        expect(await placements(page)).toEqual(stopped);

        await page.reload();
        await expect(tiles(page).first()).toBeVisible();
        await expect(page.locator('html')).toHaveAttribute('data-motion', 'calm');
        await expect(toggle).toHaveText(/הפעלת התנועה/);
        await expect.poll(async () => (await placements(page)).every(Boolean)).toBe(true);
        const calm = await placements(page);
        await page.waitForTimeout(400);
        expect(await placements(page)).toEqual(calm);
    });

    for (const [width, height] of [[1440, 900], [1366, 768], [390, 844]]) {
        test(`התמונות שבמעגל אינן נוגעות בכפתורים (${width}×${height})`, async ({ page, worker }) => {
            await page.setViewportSize({ width, height });
            // בתנועה רגועה המעגל פתוח מההתחלה; אחרת התמונות יוצאות מהמרכז בכניסה.
            await page.addInitScript(() => localStorage.setItem('simchat-motion', 'calm'));
            await openGallery(page, worker);
            await expect.poll(async () => (await placements(page)).every(Boolean)).toBe(true);
            // גרירה מעבירה תמונה אחרי תמונה מקדימה, ושם היא הכי גדולה וקרובה לכפתורים.
            const touching = () => page.evaluate(() => {
                const boxes = selector => [...document.querySelectorAll(selector)].map(node => node.getBoundingClientRect());
                const chips = boxes('.entry-quick > *');
                return boxes('#heroMosaic > span').filter(tile => chips.some(chip =>
                    tile.left < chip.right && tile.right > chip.left && tile.top < chip.bottom && tile.bottom > chip.top)).length;
            });
            const hero = await page.locator('.hakafa').boundingBox();
            const y = hero.y + hero.height * .5;
            const overlaps = [];
            const before = await placements(page);
            await page.mouse.move(width * .1, y);
            await page.mouse.down();
            for (let step = 1; step <= 24; step += 1) {
                await page.mouse.move(width * (.1 + step / 30), y);
                await page.evaluate(() => new Promise(requestAnimationFrame));
                overlaps.push(await touching());
            }
            await page.mouse.up();
            expect(await placements(page)).not.toEqual(before);
            expect(overlaps.filter(Boolean)).toEqual([]);
        });
    }

    test('גרירה מסובבת ואינה פותחת תמונה, ולחיצה פותחת את התמונות שבמעגל', async ({ page, worker }) => {
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await openGallery(page, worker);
        await expect.poll(async () => (await placements(page)).every(Boolean)).toBe(true);
        const count = await tiles(page).count();
        const lightbox = page.locator('#lightboxModal');

        const front = await tiles(page).first().boundingBox();
        const before = await placements(page);
        await page.mouse.move(front.x + front.width / 2, front.y + front.height * .8);
        await page.mouse.down();
        await page.mouse.move(front.x + front.width / 2 + 60, front.y + front.height * .8, { steps: 6 });
        await page.mouse.up();
        expect(await placements(page)).not.toEqual(before);
        await expect(lightbox).toBeHidden();

        const id = await tiles(page).first().getAttribute('data-hero-id');
        const moved = await tiles(page).first().boundingBox();
        await page.mouse.click(moved.x + moved.width / 2, moved.y + moved.height * .8);
        await expect(lightbox).toBeVisible();
        await expect(page.locator('#lightboxCounter')).toHaveText(`1 מתוך ${count}`);
        await expect(page.locator('#lightboxImage')).toHaveAttribute('src', mediaUrl(id));
    });
});

test.describe('חיפוש מהיר', () => {
    test('Ctrl+K פותח, אירוע נבחר מהמקלדת, ו-Escape מחזיר את הפוקוס', async ({ page, worker }) => {
        await openGallery(page, worker);
        const opener = page.locator('#searchInput');
        await opener.focus();
        await page.keyboard.press('Control+k');
        await expect(palette(page)).toBeVisible();
        const field = page.getByRole('combobox', { name: 'מה לחפש או לעשות' });
        await expect(field).toBeFocused();
        await expect(palette(page).getByRole('option').first()).toHaveAttribute('aria-selected', 'true');

        // החצים מזיזים את הבחירה, והפוקוס נשאר בשדה.
        await page.keyboard.press('ArrowDown');
        await expect(palette(page).getByRole('option').nth(1)).toHaveAttribute('aria-selected', 'true');
        await expect(field).toHaveAttribute('aria-activedescendant', 'paletteOption1');
        await expect(field).toBeFocused();
        // Tab נשאר בתוך החלון.
        await page.keyboard.press('Tab');
        await expect(palette(page).getByRole('button', { name: 'סגירת החיפוש המהיר' })).toBeFocused();
        await page.keyboard.press('Tab');
        await expect(field).toBeFocused();

        await page.keyboard.press('Escape');
        await expect(palette(page)).toBeHidden();
        await expect(opener).toBeFocused();

        await page.keyboard.press('Control+k');
        await field.fill('טיולים');
        await expect(palette(page).getByRole('option').first()).toContainText('טיולים וסיורים');
        await page.keyboard.press('Enter');
        await expect(palette(page)).toBeHidden();
        await expect(page.locator('#folderList .collection-card.is-active')).toHaveAttribute('data-folder-id', '2');
    });

    test('פקודה מפעילה את הכלי שבדף, וטקסט חופשי עובר לחיפוש הרגיל', async ({ page, worker }) => {
        await openGallery(page, worker);
        await page.locator('.entry-search').click();
        const field = page.getByRole('combobox', { name: 'מה לחפש או לעשות' });
        await field.fill('קיצורי');
        await palette(page).getByRole('option', { name: 'קיצורי מקלדת' }).click();
        await expect(page.getByRole('dialog', { name: 'קיצורי מקלדת' })).toBeVisible();
        // חלון פתוח אחר: Ctrl+K אינו פותח חלון מעליו.
        await page.keyboard.press('Control+k');
        await expect(palette(page)).toBeHidden();
        await page.keyboard.press('Escape');

        await page.keyboard.press('Control+k');
        await field.fill('תמונה 7');
        await palette(page).getByRole('option').last().click();
        await expect(page.locator('#searchInput')).toHaveValue('תמונה 7');
        await expect(cards(page)).toHaveCount(1);
    });

    test('בגלריה נעולה Ctrl+K אינו פותח דבר', async ({ page }) => {
        await page.goto('/');
        await expect(page.locator('body')).toHaveClass(/gallery-locked/);
        await page.keyboard.press('Control+k');
        await page.waitForTimeout(200);
        await expect(palette(page)).toBeHidden();
    });
});

test('פס התמונות: השכנות של הפריט, מעבר בלחיצה, ואותן כתובות של הכרטיסים', async ({ page, worker }) => {
    await openGallery(page, worker);
    const sources = await page.locator('#photosGrid .gallery-card img').evaluateAll(images => images.map(image => image.src));
    await cards(page).first().locator('.gallery-media').click();
    const strip = page.getByRole('group', { name: 'פריטים סמוכים' });
    await expect(strip.getByRole('button')).toHaveCount(9);
    await expect(strip.locator('[aria-current="true"]')).toHaveAccessibleName(/^1:/);
    for (const src of await strip.locator('img').evaluateAll(images => images.map(image => image.src))) expect(sources).toContain(src);

    await strip.getByRole('button', { name: /^4:/ }).click();
    await expect(page.locator('#lightboxCounter')).toHaveText('4 מתוך 24');
    await expect(strip.locator('[aria-current="true"]')).toHaveAccessibleName(/^4:/);
    await page.keyboard.press('ArrowLeft');
    await expect(strip.locator('[aria-current="true"]')).toHaveAccessibleName(/^5:/);

    // בסגירה התמונה מתכווצת אל הכרטיס, ואינה משאירה עותק בדף.
    await page.keyboard.press('Escape');
    await expect(page.locator('#lightboxModal')).toBeHidden();
    await expect(page.locator('.morph-ghost')).toHaveCount(0);
});

test('מדף האירועים נפרס לכל האירועים ומתכווץ, וכולם נשארים בתוך הדף', async ({ page, worker }) => {
    worker.seedFolders([
        { id: 'all', name: 'כל התמונות', icon: 'grid', isDefault: true },
        ...Array.from({ length: 14 }, (_, index) => ({ id: `e${index}`, name: `אירוע ${index + 1}`, icon: 'calendar', order: index }))
    ]);
    // אירוע בלי תמונות אינו מוצג במדף.
    worker.seedImages(Array.from({ length: 14 }, (_, index) => imageRecord(index + 1, { folderId: `e${index}` })));
    await seedSession(page, { worker });
    await page.goto('/');
    const list = page.locator('#folderList');
    await expect(list.locator('.collection-card')).toHaveCount(15);
    const hidden = () => list.evaluate(node => node.scrollWidth - node.clientWidth > 8);
    expect(await hidden()).toBe(true);

    const next = page.getByRole('button', { name: 'לאירועים הבאים' });
    await next.click();
    await expect.poll(() => list.evaluate(node => Math.abs(node.scrollLeft))).toBeGreaterThan(100);
    await expect(page.getByRole('button', { name: 'לאירועים הקודמים' })).toHaveAttribute('aria-disabled', 'false');

    await page.getByRole('button', { name: 'הצגת כולם' }).click();
    const collapse = page.getByRole('button', { name: 'כיווץ לשורה' });
    await expect(collapse).toHaveAttribute('aria-expanded', 'true');
    expect(await hidden()).toBe(false);
    await collapse.click();
    expect(await hidden()).toBe(true);
});

test('פאנל הפרופיל נסגר ב-Escape, בלחיצה מחוץ לו וכשנפתח חלון, והפוקוס חוזר לכפתור', async ({ page, worker }) => {
    await openGallery(page, worker);
    const button = page.locator('#floatingProfileButton');
    const panel = page.locator('#floatingProfilePanel');
    const open = async () => {
        await button.click();
        await expect(panel).toHaveClass(/\bactive\b/);
    };

    await open();
    await panel.getByRole('button').first().focus();
    await page.keyboard.press('Escape');
    await expect(panel).not.toHaveClass(/\bactive\b/);
    await expect(button).toBeFocused();

    await open();
    await page.locator('.brand-title').click();
    await expect(panel).not.toHaveClass(/\bactive\b/);

    await open();
    await page.evaluate(() => window.openPeopleDirectory());
    await expect(page.locator('#peopleDirectoryModal')).toBeVisible();
    await expect(panel).not.toHaveClass(/\bactive\b/);
});

test.describe('טלפון', () => {
    test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

    test('הסרגל, החיפוש המהיר ופס התמונות נוחים לאצבע, והדף אינו רחב מהמסך', async ({ page, worker }) => {
        await openGallery(page, worker);
        const small = locator => locator.evaluateAll(nodes => nodes
            .filter(node => node.checkVisibility())
            // הגודל בפריסה, בלי ההקטנה הרגעית של אנימציית הכניסה.
            .map(node => ({ name: node.textContent.trim() || node.getAttribute('aria-label'), width: node.offsetWidth, height: node.offsetHeight }))
            .filter(box => box.width < 44 || box.height < 44).map(box => `${box.name} ${box.width}×${box.height}`));
        const wide = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        expect(await small(page.locator('.dock button'))).toEqual([]);
        expect(await wide()).toBeLessThanOrEqual(0);

        await page.locator('.dock-palette').click();
        await expect(palette(page)).toBeVisible();
        expect(await small(palette(page).locator('button, [role="option"]'))).toEqual([]);
        await palette(page).getByRole('button', { name: 'סגירת החיפוש המהיר' }).click();

        // תווית החודש בשלמותה ובתוך הכרטיס, בכל צפיפות.
        for (const density of ['comfortable', 'compact']) {
            await page.evaluate(value => window.setGalleryDensity(value), density);
            const label = page.locator('#photosGrid .gallery-date-group:not([hidden])').first();
            await expect(label).toBeVisible();
            expect(await label.evaluate(node => {
                const card = node.closest('.gallery-card').getBoundingClientRect();
                const box = node.getBoundingClientRect();
                return { cut: node.scrollWidth > node.clientWidth, inside: box.left >= card.left && box.right <= card.right && box.bottom <= card.bottom };
            })).toEqual({ cut: false, inside: true });
        }

        await cards(page).first().locator('.gallery-media').click();
        const strip = page.getByRole('group', { name: 'פריטים סמוכים' });
        await expect(strip).toBeVisible();
        expect(await small(strip.getByRole('button'))).toEqual([]);
        expect(await wide()).toBeLessThanOrEqual(0);
        // כל הכלים בשורה אחת בתוך המסך, והסגירה למעלה.
        expect(await page.locator('.lightbox-actions button:visible').evaluateAll(nodes => nodes
            .map(node => node.getBoundingClientRect()).filter(box => box.left < 0 || box.right > innerWidth).length)).toBe(0);
        expect((await page.locator('#lightboxModal .lightbox-close').boundingBox()).y).toBeLessThan(60);
    });
});
