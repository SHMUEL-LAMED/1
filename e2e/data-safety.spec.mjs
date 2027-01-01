// שמירה על מידע שהמשתמש יצר: תיקייה ריקה אינה נמחקת מעצמה, והמועדפים הקיימים
// אינם נדרסים כשהטעינה הראשונה שלהם נכשלה.
import { test, expect, seedSession, imageRecord, DEFAULT_USER } from './fixtures.mjs';

const BASE_FOLDERS = [
    { id: 'all', name: 'הכול', isDefault: true },
    { id: '1', name: 'הקפות', isDefault: true }
];

test('תיקייה ריקה שמנהל יצר נשארת; רק תיקיית Drive ריקה מנוקה', async ({ page, worker }) => {
    await page.clock.install();
    worker.seedFolders([
        ...BASE_FOLDERS,
        { id: 'drive_empty', name: 'ריקה מ־Drive', syncedFromDrive: true },
        { id: 'drive_parent', name: 'הורה מ־Drive', syncedFromDrive: true },
        { id: 'manual_child', name: 'ילדה ידנית', parentId: 'drive_parent' }
    ]).seedImages([imageRecord(1, { folderId: '1' })]);
    await seedSession(page, { worker, role: 'super_admin' });
    await page.goto('/admin.html#folders');
    await page.waitForFunction(() => window.state?.isSuperAdmin && window.state.folders?.length === 5);
    await page.evaluate(() => window.saveFolderToCloud({ id: 'folder_new', name: 'אירוע הבא', icon: 'folder', isDefault: false }));

    await page.clock.fastForward(95_000);
    await expect.poll(() => worker.collection('folders').has('drive_empty')).toBe(false);
    expect([...worker.collection('folders').keys()].sort()).toEqual(['1', 'all', 'drive_parent', 'folder_new', 'manual_child']);
});

test('מועדפים שטעינתם נכשלה אינם נדרסים בהוספת מועדף חדש', async ({ page, context, worker }) => {
    worker.seedFolders(BASE_FOLDERS).seedImages([1, 2, 3, 4, 5].map(index => imageRecord(index, { folderId: '1' })));
    const saved = [1, 2, 3, 4].map(index => imageRecord(index).id);
    const added = imageRecord(5).id;
    worker.seed('userFavorites', DEFAULT_USER.uid, { mediaIds: saved });
    await seedSession(page, { worker });
    let failing = true;
    let failures = 0;
    await context.route(url => url.pathname.includes('/data/userFavorites/'), route => {
        if (route.request().method() !== 'GET' || !failing) return route.fallback();
        failures += 1;
        return route.fulfill({
            status: 503, headers: { 'access-control-allow-origin': '*' },
            contentType: 'application/json', body: '{"message":"זמני"}'
        });
    });
    await page.goto('/');
    await expect(page.locator('#photosGrid .gallery-card')).toHaveCount(5);
    await expect.poll(() => failures).toBeGreaterThan(0);

    // השרת עדיין לא עונה: דבר אינו נכתב.
    await page.evaluate(id => window.toggleFavorite(null, id), added);
    expect(worker.collection('userFavorites').get(DEFAULT_USER.uid).mediaIds).toEqual(saved);

    failing = false;
    await page.evaluate(id => window.toggleFavorite(null, id), added);
    expect(worker.collection('userFavorites').get(DEFAULT_USER.uid).mediaIds).toEqual([...saved, added]);
});

test('רשימת התיקיות בלוח הניהול מתעדכנת מיד כשנוצרת תיקייה', async ({ page, worker }) => {
    worker.seedFolders(BASE_FOLDERS).seedImages([imageRecord(1, { folderId: '1' })]);
    await seedSession(page, { worker, role: 'admin' });
    await page.goto('/admin.html#folders');
    const rows = page.locator('#adminFolderList .admin-row-title');
    await expect(rows.filter({ hasText: 'הקפות' })).toHaveCount(1);
    await page.locator('#emptyFolderName').fill('צילומי משפחה');
    await page.locator('#emptyFolderName').press('Enter');
    await page.locator('#confirmApproveBtn').click();
    await expect(rows.filter({ hasText: 'צילומי משפחה' })).toHaveCount(1);
});

test('חלון אישור שנפתח בזמן שפעולה קודמת מסתיימת נשאר פתוח ופועל', async ({ page, worker }) => {
    worker.seedFolders(BASE_FOLDERS).seedImages([imageRecord(1, { folderId: '1' })]);
    await seedSession(page, { worker, role: 'admin' });
    await page.goto('/admin.html#folders');
    await page.waitForFunction(() => window.state?.isAdminLoggedIn);
    await page.evaluate(async () => {
        let finish;
        window.showConfirm('ראשון', '', () => new Promise(resolve => { finish = resolve; }));
        const first = window.approveConfirmAction();
        window.showConfirm('שני', '', () => { window.secondApproved = true; });
        finish();
        await first;
    });
    await expect(page.locator('#confirmTitle')).toHaveText('שני');
    await page.locator('#confirmApproveBtn').click();
    await expect.poll(() => page.evaluate(() => window.secondApproved)).toBe(true);
    await expect(page.locator('#confirmModal')).toBeHidden();
});
