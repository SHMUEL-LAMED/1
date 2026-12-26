// הטעינה הראשונה של דף הגלריה: מה יורד מיד ובעדיפות גבוהה (השורה הראשונה
// שבמסך והאריח הגדול של הפסיפס), החיבור מראש ל-Worker, הגלריה שאינה מחכה
// ל-lucide ופסיפס שגובהו אינו קופץ כשהתמונות מגיעות. המדידה עצמה:
// scripts/measure-first-load.mjs.
import { test, expect, seedSession, STAGING_API_ORIGIN, API_ORIGIN } from './fixtures.mjs';
import { aboveFoldCardCount } from '../first-load.js';
import { heroMosaicLimit } from '../hero-mosaic.js';

// כמה תמונות יש במעגל ברוחב הזה.
const RING = heroMosaicLimit({ width: 1366 });
const PHONE_RING = heroMosaicLimit({ width: 390 });

const cards = page => page.locator('#photosGrid .gallery-card');
const tiles = page => page.locator('#heroMosaic img');

// הראש של כל כרטיס ביחס למסך, ומצב הטעינה של התמונה שבו.
function cardStates(page) {
    return cards(page).evaluateAll(nodes => nodes.map(node => {
        const image = node.querySelector('img.gallery-card-img');
        const { top, bottom } = node.getBoundingClientRect();
        return { top, bottom, loading: image?.loading, priority: image?.fetchPriority };
    }));
}

test.describe('מסך רחב', () => {
    // המעגל ומדף האירועים ממלאים את המסך הראשון; במסך גבוה הרשת מתחילה בתוכו.
    test.use({ viewport: { width: 1366, height: 1400 } });

    test('השורה הראשונה יורדת מיד ובעדיפות גבוהה, כל השאר עצלים', async ({ page, worker }) => {
        worker.seedGallery({ images: 12 });
        await seedSession(page, { worker });
        await page.goto('/');
        await expect(cards(page)).toHaveCount(12);

        const states = await cardStates(page);
        const eager = aboveFoldCardCount(states, 1400);
        expect(eager).toBeGreaterThanOrEqual(3);
        expect(eager).toBeLessThan(12);
        states.forEach((state, index) => {
            expect(state, `כרטיס ${index + 1}`).toMatchObject(index < eager
                ? { loading: 'eager', priority: 'high' }
                : { loading: 'lazy', priority: 'auto' });
        });
        // הכרטיסים בשורה הראשונה באמת נטענו.
        await expect.poll(() => cards(page).first().locator('img').evaluate(image => image.complete && image.naturalWidth > 0)).toBe(true);
    });

    test('התמונה הקדמית במעגל בעדיפות גבוהה, וכל התמונות שבו אינן עצלות', async ({ page, worker }) => {
        worker.seedGallery({ images: RING + 2 });
        await seedSession(page, { worker });
        await page.goto('/');
        await expect(tiles(page)).toHaveCount(RING);
        await expect(tiles(page).first()).toHaveAttribute('fetchpriority', 'high');
        for (let index = 0; index < RING; index += 1) {
            await expect(tiles(page).nth(index)).toHaveAttribute('loading', 'eager');
            if (index > 0) await expect(tiles(page).nth(index)).toHaveAttribute('fetchpriority', 'auto');
        }
    });
});

test('הפסיפס מחליף מדי כמה שניות אריח אחד בתמונה אקראית שאינה מוצגת', async ({ page, worker }) => {
    worker.seedGallery({ images: 12 });
    await page.clock.install();
    await seedSession(page, { worker });
    await page.goto('/');
    await expect(tiles(page)).toHaveCount(RING);
    const shownIds = () => page.locator('#heroMosaic > span').evaluateAll(nodes => nodes.map(node => node.dataset.heroId));
    const before = await shownIds();
    expect(new Set(before).size).toBe(RING);
    await page.clock.runFor(5_500);
    await expect.poll(async () => (await shownIds()).filter((id, index) => id !== before[index]).length).toBe(1);
    const after = await shownIds();
    const changed = after.find((id, index) => id !== before[index]);
    expect(before).not.toContain(changed);
    expect(new Set(after).size).toBe(RING);
    // בסוף ההחלפה נשארת באריח תמונה אחת בלבד.
    await page.clock.runFor(1_500);
    await expect(tiles(page)).toHaveCount(RING);
});

test('הפסיפס של הכניסה הבאה יורד ברקע, ומוצג מיד בכניסה הבאה', async ({ page, worker }) => {
    // די תמונות לשני מעגלים מלאים: המוכנות מראש אינן מאלה שמוצגות עכשיו.
    worker.seedGallery({ images: RING * 2 + 2 });
    await seedSession(page, { worker });
    await page.goto('/');
    await expect(tiles(page)).toHaveCount(RING);
    const shownIds = () => page.locator('#heroMosaic > span').evaluateAll(nodes => nodes.map(node => node.dataset.heroId));
    const prepared = () => page.evaluate(() => JSON.parse(localStorage.getItem('simchas_hero_next') || '[]'));
    await expect.poll(async () => (await prepared()).length).toBe(RING);
    const next = await prepared();
    await page.reload();
    await expect(tiles(page)).toHaveCount(RING);
    expect(await shownIds()).toEqual(next);
});

test.describe('טלפון', () => {
    test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

    test('הרשת מתחת למסך: אף כרטיס אינו בעדיפות גבוהה, והפסיפס כן', async ({ page, worker }) => {
        worker.seedGallery({ images: 8 });
        await seedSession(page, { worker });
        await page.goto('/');
        await expect(cards(page)).toHaveCount(8);
        await expect(tiles(page)).toHaveCount(PHONE_RING);

        const states = await cardStates(page);
        expect(states[0].top).toBeGreaterThan(844);
        for (const state of states) expect(state).toMatchObject({ loading: 'lazy', priority: 'auto' });
        await expect(tiles(page).first()).toHaveAttribute('fetchpriority', 'high');
    });

    test('גובה הפסיפס זהה כשהוא ריק וכשהתמונות נכנסו אליו', async ({ page, worker }) => {
        worker.seedGallery({ images: 6 });
        await seedSession(page, { worker });
        // ב-DOMContentLoaded הנתונים עוד לא הגיעו, והפסיפס הוא המשטח הדקורטיבי.
        await page.addInitScript(() => {
            document.addEventListener('DOMContentLoaded', () => {
                const mosaic = document.getElementById('heroMosaic');
                // offsetHeight ולא getBoundingClientRect: הפוסטר נכנס באנימציה עם
                // scale, והגובה הנראה משתנה בה בלי שהפריסה זזה.
                window.__emptyMosaic = { empty: mosaic.childElementCount === 0, height: mosaic.offsetHeight };
            });
        });
        await page.goto('/');
        await expect(tiles(page)).toHaveCount(6);

        const before = await page.evaluate(() => window.__emptyMosaic);
        expect(before.empty).toBe(true);
        const after = await page.locator('#heroMosaic').evaluate(node => node.offsetHeight);
        expect(before.height).toBeGreaterThan(150);
        expect(Math.abs(after - before.height)).toBeLessThan(1);
    });

    test('בארכיון עם מעט תמונות הן מתחלקות על המעגל ואינן מכסות זו את זו', async ({ page, worker }) => {
        await page.emulateMedia({ reducedMotion: 'reduce' });
        worker.seedGallery({ images: 2 });
        await seedSession(page, { worker });
        await page.goto('/');
        await expect(tiles(page)).toHaveCount(2);
        const [front, back] = await page.locator('#heroMosaic > span').evaluateAll(nodes => nodes.map(node => {
            const { top, bottom, width } = node.getBoundingClientRect();
            return { top, bottom, width };
        }));
        expect(front.width).toBeGreaterThan(back.width);
        expect(back.bottom).toBeLessThan(front.top);
    });
});

test('חיבור מראש: הייצור כתוב בדף, וסביבת הניסוי מתווספת לפי api-environment.js', async ({ page, worker }) => {
    worker.seedGallery({ images: 1 });
    await seedSession(page, { worker });
    await page.goto('/');
    await expect(cards(page)).toHaveCount(1);

    const hints = await page.locator('link[rel="preconnect"]').evaluateAll(links => links.map(link => ({
        origin: new URL(link.href).origin, crossOrigin: link.crossOrigin
    })));
    // האתר מוגש מ-127.0.0.1, ולכן הוא פונה ל-Worker של הניסוי (ראו api-environment.js).
    for (const origin of [API_ORIGIN, STAGING_API_ORIGIN]) {
        const forOrigin = hints.filter(hint => hint.origin === origin);
        expect(forOrigin, origin).toHaveLength(2);
        expect(forOrigin.map(hint => hint.crossOrigin).sort()).toEqual(['anonymous', null].sort());
    }
});

test('הגלריה אינה מחכה ל-lucide, והאייקונים מצוירים בסריקה מלאה כשהיא מגיעה', async ({ page, worker }) => {
    worker.seedGallery({ images: 3 });
    await seedSession(page, { worker });
    let release;
    const arrived = new Promise(resolve => { release = resolve; });
    await page.route(url => url.hostname === 'unpkg.com', async route => {
        await arrived;
        await route.fulfill({
            status: 200,
            contentType: 'text/javascript; charset=utf-8',
            body: 'window.lucide = { createIcons(options) { (window.__iconScans ||= []).push(options?.node ? "node" : "all"); } };'
        });
    });
    // load של הדף מחכה גם לסקריפט async, ולכן לא מחכים לו כאן.
    await page.goto('/', { waitUntil: 'domcontentloaded' });

    // הספרייה עוד לא הגיעה, והגלריה כבר מוצגת.
    await expect(cards(page)).toHaveCount(3);
    expect(await page.evaluate(() => typeof window.lucide)).toBe('undefined');

    release();
    await expect.poll(() => page.evaluate(() => window.__iconScans || [])).toContain('all');
});
