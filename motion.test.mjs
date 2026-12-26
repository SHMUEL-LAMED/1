import test from "node:test";
import assert from "node:assert/strict";
import {
    initMotionControls, motionIsCalm, MOTION_STORAGE_KEY, normalizeMotion, onMotionChange, setSiteMotion,
} from "./motion.js";

// חלון מינימלי: ערכת התנועה, האחסון והאירועים בלבד.
function fakeWindow({ reduce = false, motion = "full", storageBlocked = false } = {}) {
    const win = new EventTarget();
    const store = new Map();
    const label = { textContent: "" };
    win.CustomEvent = CustomEvent;
    win.matchMedia = () => Object.assign(new EventTarget(), { matches: reduce });
    win.localStorage = {
        getItem: key => store.get(key) ?? null,
        setItem: (key, value) => { if (storageBlocked) throw new Error("blocked"); store.set(key, value); },
    };
    win.document = {
        documentElement: { dataset: { motion } },
        querySelectorAll: () => [{ querySelector: () => label }],
    };
    return { win, store, label };
}

test("ערך לא מוכר הוא תנועה מלאה", () => {
    assert.equal(normalizeMotion("calm"), "calm");
    for (const value of ["full", "", null, undefined, "other"]) assert.equal(normalizeMotion(value), "full");
});

test("בקשת המערכת להפחית תנועה גוברת על הבחירה באתר", () => {
    assert.equal(motionIsCalm(fakeWindow().win), false);
    assert.equal(motionIsCalm(fakeWindow({ motion: "calm" }).win), true);
    assert.equal(motionIsCalm(fakeWindow({ reduce: true, motion: "full" }).win), true);
});

test("הבחירה נשמרת, ומודיעה למי שמאזין", () => {
    const { win, store } = fakeWindow();
    const heard = [];
    onMotionChange(calm => heard.push(calm), win);
    setSiteMotion("calm", { win });
    setSiteMotion("full", { win });
    assert.deepEqual(heard, [true, false]);
    assert.equal(store.get(MOTION_STORAGE_KEY), "full");
});

test("אחסון חסום: הבחירה תקפה לביקור הזה", () => {
    const { win } = fakeWindow({ storageBlocked: true });
    setSiteMotion("calm", { win });
    assert.equal(motionIsCalm(win), true);
});

test("התווית של הכפתור אומרת מה תעשה הלחיצה", () => {
    const { win, label } = fakeWindow();
    initMotionControls(win);
    assert.equal(label.textContent, "עצירת התנועה");
    win.toggleSiteMotion();
    assert.equal(label.textContent, "הפעלת התנועה");
    win.toggleSiteMotion();
    assert.equal(label.textContent, "עצירת התנועה");
});
