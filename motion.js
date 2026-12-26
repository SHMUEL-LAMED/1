// motion.js — הגדרת התנועה של האתר, במקום אחד.
//
// שני מצבים: "full" (המעגל מסתובב, הכרטיסים נוטים אחרי הסמן) ו-"calm" (הכול
// עומד במקומו). הבחירה נשמרת בדפדפן ונקבעת על html[data-motion] לפני הציור
// הראשון (הסקריפט שבראש index.html); כאן מחליפים אותה. מי שביקש במערכת
// ההפעלה להפחית תנועה מקבל תמיד את המצב השקט, בלי קשר לבחירה.

export const MOTION_STORAGE_KEY = 'simchat-motion';
export const MOTION_EVENT = 'simchat:motion';

export function normalizeMotion(value) {
    return value === 'calm' ? 'calm' : 'full';
}

export function systemReducesMotion(win = globalThis.window) {
    try {
        return Boolean(win?.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
    } catch {
        return false;
    }
}

// האם לעצור תנועה: בקשת המערכת, או הכפתור שבאתר.
export function motionIsCalm(win = globalThis.window) {
    return systemReducesMotion(win) || win?.document?.documentElement?.dataset?.motion === 'calm';
}

export function setSiteMotion(value, { win = globalThis.window, persist = true } = {}) {
    const next = normalizeMotion(value);
    win.document.documentElement.dataset.motion = next;
    if (persist) {
        try {
            win.localStorage.setItem(MOTION_STORAGE_KEY, next);
        } catch { /* אחסון חסום: הבחירה תקפה לביקור הזה בלבד */ }
    }
    win.dispatchEvent(new win.CustomEvent(MOTION_EVENT, { detail: { motion: next } }));
    return next;
}

// קורא ל-listener בכל שינוי — מהכפתור או מהגדרת המערכת.
export function onMotionChange(listener, win = globalThis.window) {
    const run = () => listener(motionIsCalm(win));
    win.addEventListener(MOTION_EVENT, run);
    win.matchMedia?.('(prefers-reduced-motion: reduce)').addEventListener?.('change', run);
}

// הכפתור שבמעגל והכפתור שבמגירה. התווית אומרת מה תעשה הלחיצה, ולכן אין כאן
// aria-pressed (תווית שמתחלפת יחד עם מצב "לחוץ" נקראת הפוך).
function paintToggles(win) {
    const calm = win.document.documentElement.dataset.motion === 'calm';
    win.document.querySelectorAll('[data-motion-toggle]').forEach(button => {
        const label = button.querySelector('[data-motion-label]');
        if (label) label.textContent = calm ? 'הפעלת התנועה' : 'עצירת התנועה';
    });
}

export function initMotionControls(win = globalThis.window) {
    win.toggleSiteMotion = () => setSiteMotion(
        win.document.documentElement.dataset.motion === 'calm' ? 'full' : 'calm',
        { win }
    );
    onMotionChange(() => paintToggles(win), win);
    paintToggles(win);
}
