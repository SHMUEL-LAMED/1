// יוצר הסרטונים: מעמוד האירוע ומהבחירה המרובה. התצוגה המקדימה מצוירת
// בדפדפן; "צור סרטון בענן" שולח בקשה ל-Worker (כאן מדומה) ולא מקליט במכשיר.
import { readFileSync } from 'node:fs';
import { test, expect, seedSession, imageRecord, DEFAULT_FOLDERS } from './fixtures.mjs';

const EVENT_FOLDERS = DEFAULT_FOLDERS.map(folder => (folder.id === '2' ? { ...folder, isDefault: false } : folder));

function openEventPage(page, folderName) {
    return page.locator('#folderList .collection-card', { hasText: folderName })
        .locator('button[aria-label^="פתיחת עמוד האירוע"]').click();
}

test('סרטון מעמוד האירוע: תצוגה מקדימה, ושליחה ליצירה בענן', async ({ page, worker }) => {
    test.setTimeout(90_000);
    worker.seedFolders(EVENT_FOLDERS).seedImages([
        imageRecord(1, { folderId: '2', title: 'פתיחת הארון', caption: 'כל הקהל עומד' }),
        imageRecord(2, { folderId: '2', title: 'הקפה שנייה' }),
        imageRecord(3, { folderId: '1', title: 'מתיקייה אחרת' })
    ]);
    await seedSession(page, { worker });
    await page.goto('/');
    await expect(page.locator('#photosGrid .gallery-card')).toHaveCount(3);

    await openEventPage(page, 'טיולים וסיורים');
    await page.locator('#eventPageModal').getByRole('button', { name: 'צור סרטון מהאלבום' }).click();
    const dialog = page.getByRole('dialog', { name: 'יצירת סרטון מהאלבום' });
    await expect(dialog).toBeVisible();
    await expect(dialog.locator('#videoMakerSummary')).toContainText('טיולים וסיורים · 2 תמונות');

    // סרטון קצר לבדיקה: שתי שניות לתמונה, בלי שקופיות פתיחה וסיום.
    await dialog.getByLabel('זמן לכל תמונה').selectOption('2');
    await dialog.getByLabel('שקופיות פתיחה וסיום').uncheck();
    await dialog.getByLabel('סגנון המעברים').selectOption('circle');
    await expect(dialog.getByLabel('איכות')).toHaveValue('hd');
    await dialog.getByLabel('סדר התמונות').selectOption('reverse');

    await dialog.getByRole('button', { name: 'תצוגה מקדימה' }).click();
    await expect(dialog).toHaveAttribute('data-mode', 'preview');
    await expect(dialog).toHaveAttribute('data-mode', 'idle', { timeout: 20_000 });
    // הבמה צוירה: יש פיקסלים לא שחורים בקנבס.
    const painted = await page.evaluate(() => {
        const canvas = document.getElementById('videoMakerCanvas');
        const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
        let lit = 0;
        for (let i = 0; i < data.length; i += 4 * 97) if (data[i] + data[i + 1] + data[i + 2] > 30) lit += 1;
        return lit;
    });
    expect(painted).toBeGreaterThan(50);

    let sent = null;
    await page.route('**/video/jobs', async route => {
        if (route.request().method() === 'POST') {
            const body = route.request().postDataBuffer().toString('utf8');
            sent = JSON.parse(/name="job"\r\n\r\n([\s\S]*?)\r\n--/.exec(body)[1]);
            return route.fulfill({ json: { success: true, skipped: 0, job: { id: 'vj_' + '0'.repeat(24), status: 'queued', title: 'טיולים וסיורים', itemCount: 2, progress: 0 } } });
        }
        return route.fulfill({ json: { success: true, jobs: [{ id: 'vj_' + '1'.repeat(24), status: 'done', title: 'סרטון קודם', size: 3 * 1024 * 1024, progress: 1 }] } });
    });
    await dialog.getByRole('button', { name: 'צור סרטון בענן' }).click();
    await expect(dialog.locator('#videoMakerCloudList')).toContainText('ממתין בתור');
    expect(sent).toMatchObject({ title: 'טיולים וסיורים', imageIds: ['img_e2e_2', 'img_e2e_1'], options: { slideSeconds: 2, titleCard: false, transition: 'circle', quality: 'hd', order: 'reverse' } });
    // במכשיר לא נוצרה הקלטה.
    await expect(dialog.locator('#videoMakerResultBox')).toBeHidden();
});

test('סרטון מהבחירה המרובה נפתח עם הנבחרים בלבד, וסגירה עוצרת אותו', async ({ page, worker }) => {
    worker.seedFolders(EVENT_FOLDERS).seedImages([
        imageRecord(1, { folderId: '1' }), imageRecord(2, { folderId: '2' }), imageRecord(3, { folderId: '2' })
    ]);
    await seedSession(page, { worker });
    await page.goto('/');
    await expect(page.locator('#photosGrid .gallery-card')).toHaveCount(3);
    await page.evaluate(() => {
        window.state.selectedMediaIds = new Set(['img_e2e_2', 'img_e2e_3']);
        window.openSelectionVideoMaker();
    });
    const dialog = page.getByRole('dialog', { name: 'יצירת סרטון מהאלבום' });
    await expect(dialog).toBeVisible();
    await expect(dialog.locator('#videoMakerSummary')).toContainText('טיולים וסיורים · 2 תמונות');
    await dialog.getByRole('button', { name: 'תצוגה מקדימה' }).click();
    await expect(dialog).toHaveAttribute('data-mode', 'preview');
    await dialog.getByRole('button', { name: 'סגירת יוצר הסרטונים' }).click();
    await expect(dialog).toBeHidden();
    await expect(page.locator('#videoMakerModal')).toHaveAttribute('data-mode', 'idle');
});

test('סרטון מהענן נטען כטקסט (JSON בחלקים) לנגן שבחלון, בלי כתובת אחרת ובלי בקשה לקובץ וידאו', async ({ page, worker }) => {
    worker.seedFolders(EVENT_FOLDERS).seedImages([imageRecord(1, { folderId: '2' })]);
    await seedSession(page, { worker });
    const id = 'vj_' + 'e'.repeat(24);
    const bytes = Buffer.from(Array.from({ length: 5000 }, (_, index) => index % 256));
    const parts = [bytes.subarray(0, 3000), bytes.subarray(3000)];
    const videoRequests = [];
    page.on('request', request => { if (/\/file|\.mp4/.test(request.url())) videoRequests.push(request.url()); });
    await page.route('**/video/jobs', route => route.fulfill({ json: { success: true, jobs: [{ id, status: 'done', title: 'שמחת תורה', size: bytes.length, progress: 1 }] } }));
    await page.route(`**/video/jobs/${id}/manifest`, route => route.fulfill({ json: { success: true, bytes: bytes.length, parts: 2, type: 'video/mp4' } }));
    await page.route(new RegExp(`/video/jobs/${id}/part/(\\d+)(?:\\?|$)`), route => {
        const index = Number(/part\/(\d+)/.exec(route.request().url())[1]);
        route.fulfill({ json: { success: true, index, data: parts[index].toString('base64') } });
    });
    await page.goto('/');
    await expect(page.locator('#photosGrid .gallery-card')).toHaveCount(1);
    await page.evaluate(() => { window.state.selectedMediaIds = new Set(['img_e2e_1']); window.openSelectionVideoMaker(); });
    const dialog = page.getByRole('dialog', { name: 'יצירת סרטון מהאלבום' });
    const startUrl = page.url();
    let downloaded = false;
    page.on('download', () => { downloaded = true; });
    // "הצג": הסרטון נטען לנגן שבחלון — בלי מעבר לכתובת אחרת ובלי הורדה אוטומטית.
    await dialog.locator('#videoMakerCloudList').getByRole('button', { name: 'הצג' }).click();
    await expect(dialog.locator('#videoMakerResultBox')).toBeVisible();
    await expect(dialog.locator('#videoMakerResult')).toHaveAttribute('src', /^blob:/);
    expect(page.url()).toBe(startUrl);
    expect(page.context().pages()).toHaveLength(1);
    expect(downloaded).toBe(false);
    const downloadPromise = page.waitForEvent('download');
    await dialog.getByRole('button', { name: 'הורדת הסרטון' }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe('שמחת תורה.mp4');
    const saved = readFileSync(await download.path());
    expect(Buffer.compare(saved, bytes)).toBe(0);
    await expect(dialog.locator('#videoMakerResultBox')).toBeVisible();
    expect(videoRequests).toEqual([]);
});

test('טעינת סרטון מהענן שנעצרה ממשיכה בלחיצה הבאה מאותו מקום, בלי להוריד שוב חלקים', async ({ page, worker }) => {
    test.setTimeout(90_000);
    worker.seedFolders(EVENT_FOLDERS).seedImages([imageRecord(1, { folderId: '2' })]);
    await seedSession(page, { worker });
    const id = 'vj_' + 'f'.repeat(24);
    const bytes = Buffer.from(Array.from({ length: 6000 }, (_, index) => (index * 7) % 256));
    const parts = [bytes.subarray(0, 2000), bytes.subarray(2000, 4000), bytes.subarray(4000)];
    const hits = [0, 0, 0];
    let failLast = true;
    await page.route('**/video/jobs', route => route.fulfill({ json: { success: true, jobs: [{ id, status: 'done', title: 'חנוכה', size: bytes.length, progress: 1 }] } }));
    await page.route(`**/video/jobs/${id}/manifest`, route => route.fulfill({ json: { success: true, bytes: bytes.length, parts: 3, etag: 'x1', type: 'video/mp4' } }));
    await page.route(new RegExp(`/video/jobs/${id}/part/(\\d+)(?:\\?|$)`), route => {
        const index = Number(/part\/(\d+)/.exec(route.request().url())[1]);
        hits[index] += 1;
        if (index === 2 && failLast) return route.fulfill({ status: 503, json: { success: false } });
        return route.fulfill({ json: { success: true, index, data: parts[index].toString('base64') } });
    });
    await page.goto('/');
    await expect(page.locator('#photosGrid .gallery-card')).toHaveCount(1);
    await page.evaluate(() => { window.state.selectedMediaIds = new Set(['img_e2e_1']); window.openSelectionVideoMaker(); });
    const dialog = page.getByRole('dialog', { name: 'יצירת סרטון מהאלבום' });
    const show = dialog.locator('#videoMakerCloudList').getByRole('button', { name: 'הצג' });
    await show.click();
    await expect(show).toBeEnabled({ timeout: 40_000 });
    await expect(dialog.locator('#videoMakerResultBox')).toBeHidden();
    expect(hits.slice(0, 2)).toEqual([1, 1]);
    expect(hits[2]).toBeGreaterThanOrEqual(6);
    const failedTries = hits[2];
    failLast = false;
    await show.click();
    await expect(dialog.locator('#videoMakerResult')).toHaveAttribute('src', /^blob:/);
    // רק החלק החסר ירד שוב.
    expect(hits).toEqual([1, 1, failedTries + 1]);
    const downloadPromise = page.waitForEvent('download');
    await dialog.getByRole('button', { name: 'הורדת הסרטון' }).click();
    expect(Buffer.compare(readFileSync(await (await downloadPromise).path()), bytes)).toBe(0);
});

test('סרטון מקוטע מתנגן בחלון כבר בזמן הטעינה, וחלק אחרון שנתקע מקבל בקשה נוספת ולא תוקע את הטעינה', async ({ page, worker }) => {
    test.setTimeout(90_000);
    worker.seedFolders(EVENT_FOLDERS).seedImages([imageRecord(1, { folderId: '2' })]);
    await seedSession(page, { worker });
    const id = 'vj_' + '1'.repeat(24);
    const bytes = readFileSync(new URL('./assets/fragmented.mp4', import.meta.url));
    const partBytes = 16 * 1024;
    const parts = [];
    for (let offset = 0; offset < bytes.length; offset += partBytes) parts.push(bytes.subarray(offset, offset + partBytes));
    const last = parts.length - 1;
    const hits = new Array(parts.length).fill(0);
    await page.route('**/video/jobs', route => route.fulfill({ json: { success: true, jobs: [{ id, status: 'done', title: 'חנוכה', size: bytes.length, progress: 1 }] } }));
    await page.route(`**/video/jobs/${id}/manifest`, route => route.fulfill({ json: {
        success: true, bytes: bytes.length, parts: parts.length, partBytes, etag: 's1', type: 'video/mp4',
        codecs: 'avc1.64000d', fragmented: true, duration: 4 } }));
    await page.route(new RegExp(`/video/jobs/${id}/part/(\\d+)(?:\\?|$)`), route => {
        const index = Number(/part\/(\d+)/.exec(route.request().url())[1]);
        hits[index] += 1;
        // הבקשה הראשונה לחלק האחרון לא נענית לעולם — כמו תשובה שנתקעה בסינון.
        if (index === last && hits[index] === 1) return;
        return route.fulfill({ json: { success: true, index, data: parts[index].toString('base64') } });
    });
    await page.goto('/');
    await expect(page.locator('#photosGrid .gallery-card')).toHaveCount(1);
    await page.evaluate(() => { window.state.selectedMediaIds = new Set(['img_e2e_1']); window.openSelectionVideoMaker(); });
    const dialog = page.getByRole('dialog', { name: 'יצירת סרטון מהאלבום' });
    const startUrl = page.url();
    await dialog.locator('#videoMakerCloudList').getByRole('button', { name: 'הצג' }).click();
    // הנגן שבחלון כבר מקבל וידאו, בזמן שהחלק האחרון עוד תקוע.
    const buffered = () => page.evaluate(() => {
        const video = document.getElementById('videoMakerResult');
        return video.readyState >= 2 && video.buffered.length ? video.buffered.end(0) : 0;
    });
    await expect.poll(buffered, { timeout: 15_000 }).toBeGreaterThan(1);
    await expect(dialog.locator('#videoMakerResultBox')).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'הורדת הסרטון' })).toBeDisabled();
    expect(hits[last]).toBe(1);
    expect(await page.evaluate(() => document.getElementById('videoMakerResult').duration)).toBeCloseTo(4, 0);
    // בקשה נוספת לחלק התקוע משלימה את הטעינה.
    const download = dialog.getByRole('button', { name: 'הורדת הסרטון' });
    await expect(download).toBeEnabled({ timeout: 30_000 });
    expect(hits[last]).toBe(2);
    expect(hits.slice(0, last).every(count => count === 1)).toBe(true);
    expect(await buffered()).toBeGreaterThan(3.5);
    expect(page.url()).toBe(startUrl);
    const downloadPromise = page.waitForEvent('download');
    await download.click();
    expect(Buffer.compare(readFileSync(await (await downloadPromise).path()), bytes)).toBe(0);
});

// MP3 סינתטי של seconds שניות: תגית ID3 ופריימים שקטים (MPEG-1 Layer III, ‏128kbps, ‏44.1kHz, מונו).
function silentMp3(seconds) {
    const id3 = Buffer.alloc(10 + 1000);
    id3.write('ID3', 0, 'latin1');
    id3[3] = 4;
    id3[8] = 0x07; id3[9] = 0x68; // 1000 בתים (syncsafe)
    const frame = Buffer.alloc(417);
    frame.set([0xff, 0xfb, 0x90, 0xc4]);
    const frames = Math.ceil(seconds * 44100 / 1152);
    return Buffer.concat([id3, ...Array.from({ length: frames }, () => frame)]);
}

test('מוזיקה ארוכה וגדולה נחתכת בדפדפן לאורך הסרטון לפני השליחה', async ({ page, worker }) => {
    test.setTimeout(60_000);
    worker.seedFolders(EVENT_FOLDERS).seedImages([imageRecord(1, { folderId: '2' }), imageRecord(2, { folderId: '2' })]);
    await seedSession(page, { worker });
    await page.goto('/');
    await expect(page.locator('#photosGrid .gallery-card')).toHaveCount(2);
    await page.evaluate(() => { window.state.selectedMediaIds = new Set(['img_e2e_1', 'img_e2e_2']); window.openSelectionVideoMaker(); });
    const dialog = page.getByRole('dialog', { name: 'יצירת סרטון מהאלבום' });
    await dialog.getByLabel('זמן לכל תמונה').selectOption('2');
    await dialog.getByLabel('שקופיות פתיחה וסיום').uncheck();
    const song = silentMp3(300);
    await dialog.locator('#videoMakerMusic').setInputFiles({ name: 'שיר ארוך.mp3', mimeType: 'audio/mpeg', buffer: song });
    let music = null;
    await page.route('**/video/jobs', async route => {
        if (route.request().method() === 'POST') {
            const boundary = /boundary=(.+)$/.exec(route.request().headers()['content-type'])[1];
            const body = route.request().postDataBuffer();
            const start = body.indexOf('\r\n\r\n', body.indexOf('name="music"')) + 4;
            music = body.subarray(start, body.indexOf(`\r\n--${boundary}`, start));
            return route.fulfill({ json: { success: true, skipped: 0, job: { id: 'vj_' + '2'.repeat(24), status: 'queued', title: 'בחירה', itemCount: 2, progress: 0 } } });
        }
        return route.fulfill({ json: { success: true, jobs: [] } });
    });
    await dialog.getByRole('button', { name: 'צור סרטון בענן' }).click();
    await expect(dialog.locator('#videoMakerCloudList')).toContainText('ממתין בתור');
    expect(music).not.toBeNull();
    // הסרטון כמה שניות; נשלחו התגית ותחילת השיר בלבד — פחות מ-5% מהקובץ, והבתים זהים למקור.
    expect(music.length).toBeLessThan(song.length * 0.05);
    expect(music.length).toBeGreaterThan(1010 + 417 * 20);
    expect(Buffer.compare(music, song.subarray(0, music.length))).toBe(0);
});
