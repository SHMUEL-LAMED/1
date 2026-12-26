import test from "node:test";
import assert from "node:assert/strict";
import { filmstripWindow, morphFrame } from "./lightbox-filmstrip.js";

test("הפס מציג שכנים לשני הצדדים, בלי לצאת מהרשימה", () => {
    assert.deepEqual(filmstripWindow(50, 100, 8), { start: 42, end: 59 });
    assert.deepEqual(filmstripWindow(0, 100, 8), { start: 0, end: 9 });
    assert.deepEqual(filmstripWindow(99, 100, 8), { start: 91, end: 100 });
});

test("פריט יחיד או מיקום לא תקין: אין פס", () => {
    for (const [index, count] of [[0, 1], [0, 0], [-1, 5], [5, 5], [0, undefined]]) {
        assert.deepEqual(filmstripWindow(index, count), { start: 0, end: 0 });
    }
});

test("הפתיחה מתחילה בדיוק מהכרטיס", () => {
    const from = { left: 100, top: 50, width: 200, height: 200 };
    const to = { left: 300, top: 0, width: 600, height: 900 };
    const { x, y, scale, clipX, clipY } = morphFrame(from, to);
    const visible = { width: (to.width - 2 * clipX) * scale, height: (to.height - 2 * clipY) * scale };
    assert.ok(Math.abs(visible.width - from.width) < 1e-9);
    assert.ok(Math.abs(visible.height - from.height) < 1e-9);
    assert.equal(to.left + to.width / 2 + x, from.left + from.width / 2);
    assert.equal(to.top + to.height / 2 + y, from.top + from.height / 2);
});

test("בלי מידות אין אנימציה", () => {
    assert.equal(morphFrame({ width: 0, height: 10 }, { width: 10, height: 10 }), null);
    assert.equal(morphFrame(null, null), null);
});
