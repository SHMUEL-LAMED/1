// מנוע ההנפשה של הפתיח (intro-flight.js): הצורות, הסדר, הזמנים וההיטל.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
    FORMATIONS, INTRO_REVEAL_MS, MORPH_MS, SHOW_HOLD_MS, flightBudget, flightPlan, flightStage, placePhoto, projectPhoto
} from './intro-flight.js';

const read = name => readFileSync(new URL(`./${name}`, import.meta.url), 'utf8');
const CAMERA = { yaw: 0, pitch: 0, z: 0 };

test('כל צורה מציבה כל תמונה במקום תקין, ורוב התמונות נראות', () => {
    for (const [name, formation] of Object.entries(FORMATIONS)) {
        for (const count of [1, 40, 80, 150]) {
            for (const time of [0, 3.7, 60]) {
                let seen = 0;
                for (let i = 0; i < count; i += 1) {
                    const place = formation(i, count, time, .5);
                    for (const key of ['x', 'y', 'z', 'yaw', 'pitch', 'roll']) assert.ok(Number.isFinite(place[key]), `${name}.${key}`);
                    if (projectPhoto(place, CAMERA)?.alpha > .05) seen += 1;
                }
                if (count > 1) assert.ok(seen > count * .6, `${name}: ${seen}/${count}`);
            }
        }
    }
});

test('הסדר משתנה בין כניסות, פותח במנהרה ומכיל כל צורה פעם אחת', () => {
    const plans = Array.from({ length: 30 }, () => flightPlan());
    for (const plan of plans) {
        assert.equal(plan[0], 'tunnel');
        assert.deepEqual([...plan].sort(), Object.keys(FORMATIONS).sort());
    }
    assert.ok(new Set(plans.map(String)).size > 5);
});

test('הצורות מתחלפות ברצף, בלי קפיצה לאחור', () => {
    let previous = 0;
    for (let time = 0; time < 60_000; time += 16) {
        const { index, morph } = flightStage(time);
        assert.ok(morph >= 0 && morph <= 1);
        assert.ok(index + morph >= previous - 1e-9, `ב-${time}`);
        assert.ok(index + morph - previous < .05, `קפיצה ב-${time}`);
        previous = index + morph;
    }
    assert.ok(previous >= 9);
    assert.ok(INTRO_REVEAL_MS > SHOW_HOLD_MS + MORPH_MS, 'לפחות מעבר אחד לפני הכותרת');
    assert.ok(INTRO_REVEAL_MS <= 5000);
});

test('המעבר מתחיל בצורה אחת ומסתיים בדיוק בבאה', () => {
    const plan = ['tunnel', 'sphere'];
    const near = (first, second) => ['x', 'y', 'z'].forEach(key => assert.ok(Math.abs(first[key] - second[key]) < 1e-3, key));
    near(placePhoto(plan, { index: 0, morph: .0001 }, 5, 40, 2, .7), FORMATIONS.tunnel(5, 40, 2, .7));
    near(placePhoto(plan, { index: 0, morph: 1 }, 5, 40, 2, .7), FORMATIONS.sphere(5, 40, 2, .7));
});

test('תמונה לעולם אינה מוצגת במראה, גם כשהיא עם הגב לצופה', () => {
    for (let yaw = 0; yaw < 6.3; yaw += .3) {
        for (let pitch = -1.5; pitch <= 1.5; pitch += .3) {
            const view = projectPhoto({ x: 0, y: 0, z: 0, yaw, pitch, roll: .2 }, CAMERA);
            assert.ok(view.a * view.d - view.b * view.c >= -1e-9);
        }
    }
});

test('פחות תמונות בטלפון, ומעט מאוד בחיסכון בנתונים', () => {
    const desktop = flightBudget({ width: 1366 });
    const phone = flightBudget({ width: 390 });
    assert.ok(phone.flying < desktop.flying && phone.downloads < desktop.downloads);
    assert.ok(flightBudget({ width: 1366, saveData: true }).downloads <= 20);
});

test('התמונות יורדות כמו בכרטיסים: בלי fetch, בלי CORS ובלי קריאת פיקסלים', () => {
    const code = read('intro-flight.js').replace(/^\s*\/\/.*$/gm, '');
    assert.doesNotMatch(code, /\bfetch\s*\(|XMLHttpRequest|crossOrigin|getImageData|toDataURL|toBlob|createObjectURL|https?:/);
});

test('intro-flight.js במעטפת של ה-Service Worker ובבדיקת התחביר', () => {
    assert.match(read('sw.js'), /"\.\/intro-flight\.js"/);
    assert.match(read('package.json'), /node --check intro-flight\.js/);
});
