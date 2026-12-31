// הפתיח של הביקור הראשון: מתי מוצג (first-visit-intro.js, shouldShowIntro).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createPhotoSource, INTRO_ADMIN_KEY, INTRO_SEEN_KEY, shouldShowIntro } from './first-visit-intro.js';

test('ביקור ראשון בדף הבית: מוצג', () => {
    assert.equal(shouldShowIntro({}), true);
    assert.equal(shouldShowIntro({ hash: '#' }), true);
});

test('מי שכבר ראה אותו: אינו מוצג שוב', () => {
    assert.equal(shouldShowIntro({ seen: true }), false);
});

test('כניסה מקישור ישיר (hash): אינו מוצג', () => {
    assert.equal(shouldShowIntro({ hash: '#person/fp_1' }), false);
});

test('דפדפן אוטומטי: אינו מוצג, כדי לא לחסום את הבדיקות', () => {
    assert.equal(shouldShowIntro({ webdriver: true }), false);
});

test('?intro=1 מציג תמיד, גם למי שראה, בקישור ישיר ובדפדפן אוטומטי', () => {
    assert.equal(shouldShowIntro({ search: '?intro=1', seen: true, hash: '#x', webdriver: true }), true);
    assert.equal(shouldShowIntro({ search: '?intro=0', seen: true }), false);
});

test('מפתח האחסון קבוע ומגורסה', () => {
    assert.match(INTRO_SEEN_KEY, /intro_seen_v\d+$/);
});

test('מנהל: מוצג בכל טעינה, גם אחרי שראה וגם בקישור ישיר', () => {
    assert.equal(shouldShowIntro({ admin: true, seen: true }), true);
    assert.equal(shouldShowIntro({ admin: true, hash: '#person/fp_1' }), true);
    assert.equal(INTRO_ADMIN_KEY.length > 0, true);
});

test('מנהל בדפדפן אוטומטי: אינו מוצג, כדי לא לחסום את הבדיקות', () => {
    assert.equal(shouldShowIntro({ admin: true, webdriver: true }), false);
});

const record = (id, variant = true) => ({
    id, url: `https://media.example/${id}.jpg`,
    ...(variant ? { variants: { thumb: { url: `https://media.example/${id}-thumb.webp`, width: 480 } } } : {})
});
const fakeWindow = batches => ({
    safeImageUrl: url => url || '', isGalleryFeedActive: () => true, state: { folderCounts: { a: 1 } },
    sampleGalleryImages: async () => batches.shift() || []
});

test('ספק התמונות: תצוגות קטנות, בלי חזרות, וממשיך אחרי דגימה שכבר הוצגה', async () => {
    const source = createPhotoSource({ win: fakeWindow([[record('1'), record('2')], [record('2')], [record('3'), record('1')]]) });
    assert.deepEqual(await source.next(), ['https://media.example/1-thumb.webp', 'https://media.example/2-thumb.webp']);
    assert.deepEqual(await source.next(), ['https://media.example/3-thumb.webp']);
    assert.deepEqual(await source.next(), []);
});

test('ספק התמונות: רק מעט תמונות יורדות במקור המלא', async () => {
    const source = createPhotoSource({ win: fakeWindow([Array.from({ length: 80 }, (_, index) => record(String(index), false))]) });
    assert.equal((await source.next()).length, 24);
});

test('ספק התמונות מחכה עד שהגלריה נפתחת, ונעצר עם הפתיח', async () => {
    const win = { ...fakeWindow([[record('1')]]), isGalleryFeedActive: () => false };
    let waits = 0;
    const waiting = createPhotoSource({ win, pause: async () => { if ((waits += 1) === 3) win.isGalleryFeedActive = () => true; } });
    assert.equal((await waiting.next()).length, 1);
    assert.equal(waits, 3);
    win.isGalleryFeedActive = () => false;
    const stopped = createPhotoSource({ win, pause: async () => stopped.stop() });
    assert.deepEqual(await stopped.next(), []);
});
