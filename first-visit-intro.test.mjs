// הפתיח של הביקור הראשון: מתי מוצג (first-visit-intro.js, shouldShowIntro).
import test from 'node:test';
import assert from 'node:assert/strict';
import { INTRO_ADMIN_KEY, INTRO_PRINTS, INTRO_REVEAL_MS, INTRO_SEEN_KEY, PRINT_EVERY_MS, shouldShowIntro } from './first-visit-intro.js';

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

test('שבע תמונות שונות על החבל, והכניסה מופיעה מהר', () => {
    assert.equal(INTRO_PRINTS.length, 7); // הפריסה ב-hakafot.css מחושבת לשבע
    assert.equal(new Set(INTRO_PRINTS.map(print => print.caption)).size, 7);
    for (const { caption, art } of INTRO_PRINTS) {
        assert.ok(caption && art.includes('<path'), caption);
        assert.doesNotMatch(art, /undefined|NaN|href/, caption);
    }
    assert.ok(INTRO_REVEAL_MS <= 2000);
    assert.ok(INTRO_PRINTS.length * PRINT_EVERY_MS <= 2000);
});
