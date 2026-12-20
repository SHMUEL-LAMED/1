// הפתיח של הביקור הראשון: מתי מוצג (first-visit-intro.js, shouldShowIntro).
import test from 'node:test';
import assert from 'node:assert/strict';
import { shouldShowIntro, INTRO_SEEN_KEY, INTRO_ADMIN_KEY } from './first-visit-intro.js';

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
