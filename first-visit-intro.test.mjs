// הפתיח של הביקור הראשון: מתי מוצג (first-visit-intro.js, shouldShowIntro).
import test from 'node:test';
import assert from 'node:assert/strict';
import { INTRO_ADMIN_KEY, INTRO_REVEAL_MS, INTRO_SEEN_KEY, ringProgress, shouldShowIntro } from './first-visit-intro.js';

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

test('שבעת המעגלים נארגים זה אחר זה, והכניסה מופיעה אחרי כשלוש שניות', () => {
    for (let ring = 0; ring < 7; ring += 1) {
        assert.equal(ringProgress(0, ring), 0);
        assert.equal(ringProgress(60_000, ring), 1);
        if (ring) assert.ok(ringProgress(1500, ring) <= ringProgress(1500, ring - 1));
    }
    assert.ok(ringProgress(INTRO_REVEAL_MS, 6) > .5, 'המעגל האחרון כבר כמעט סגור');
    assert.ok(INTRO_REVEAL_MS <= 3500);
});
