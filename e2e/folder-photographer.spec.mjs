// סינון רשימת התיקיות לפי צלם: הבורר שמעל התיקיות (#folderPhotographerSelect)
// ואותה בחירה ליד המיון (#photographerSelect) — שניהם מסננים גם תיקיות וגם תמונות.
import { test, expect, seedSession, imageRecord, DEFAULT_FOLDERS } from './fixtures.mjs';

const HANANYA = '1Hb8mCpdnKcax8T6Xulq8PLXzlGcJaBhF';
const RAFI = '1FHADdrxL3VXXbJClBAj3JvmLx1f8pbHI';

const FOLDERS = [
    ...DEFAULT_FOLDERS,
    { id: 'drivefolder_hananya_wedding', name: 'חתונה של חנניה', icon: 'folder-sync', driveRootFolderId: HANANYA },
    { id: 'drivefolder_rafi_bar', name: 'בר מצווה של רפי', icon: 'folder-sync', driveRootFolderId: RAFI },
    { id: 'year', name: 'תשפ״ו', icon: 'calendar' },
    { id: 'drivefolder_rafi_event', name: 'שמחת תורה', icon: 'folder-sync', parentId: 'year', driveRootFolderId: RAFI }
];

test('בחירת צלם מעל התיקיות מציגה רק את התיקיות שלו, ומסנכרנת את הבורר שליד המיון', async ({ page, worker }) => {
    worker.seedFolders(FOLDERS).seedImages([
        imageRecord(1, { folderId: 'drivefolder_hananya_wedding', title: 'חופה', driveRootFolderId: HANANYA }),
        imageRecord(2, { folderId: 'drivefolder_rafi_bar', title: 'עלייה לתורה', driveRootFolderId: RAFI }),
        imageRecord(3, { folderId: 'drivefolder_rafi_event', title: 'הקפות', driveRootFolderId: RAFI }),
        imageRecord(4, { folderId: '1', title: 'כללי' })
    ]);
    await seedSession(page, { worker });
    await page.goto('/');

    const folderList = page.locator('#folderList');
    const cards = folderList.locator('.collection-card');
    // "כל הארכיון", "אירועים ופעילויות", שתי תיקיות הצלמים ו"תשפ״ו" —
    // שלוש ברירות המחדל הריקות אינן מוצגות.
    await expect(cards).toHaveCount(5);
    await expect(folderList.locator('.collection-card[data-folder-id="3"]')).toHaveCount(0);

    await page.locator('#folderPhotographerSelect').selectOption(RAFI);
    await expect(page.locator('#photographerSelect')).toHaveValue(RAFI);
    // "כל הארכיון", "בר מצווה של רפי" ו"תשפ״ו" (בזכות תת־התיקייה שלו).
    await expect(cards).toHaveCount(3);
    await expect(folderList.locator('.collection-card[data-folder-id="drivefolder_rafi_bar"]')).toBeVisible();
    await expect(folderList.locator('.collection-card[data-folder-id="year"]')).toBeVisible();
    await expect(folderList.locator('.collection-card[data-folder-id="drivefolder_hananya_wedding"]')).toHaveCount(0);
    await expect(folderList.locator('.collection-card[data-folder-id="all"] .collection-card-count strong')).toHaveText('2');
    await expect(page.locator('#photosGrid .gallery-card')).toHaveCount(2);

    // הבורר שליד המיון משנה גם את רשימת התיקיות.
    await page.locator('#photographerSelect').selectOption(HANANYA);
    await expect(page.locator('#folderPhotographerSelect')).toHaveValue(HANANYA);
    await expect(cards).toHaveCount(2);
    await expect(folderList.locator('.collection-card[data-folder-id="drivefolder_hananya_wedding"]')).toBeVisible();
    await expect(page.locator('#photosGrid .gallery-card .gallery-title')).toHaveText(['חופה']);

    await page.locator('#folderPhotographerSelect').selectOption('');
    await expect(cards).toHaveCount(5);
    await expect(page.locator('#photosGrid .gallery-card')).toHaveCount(4);
});
