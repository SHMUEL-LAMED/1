// media-worker.js — מוודא שה-Service Worker שולט בדף לפני שהגלריה מבקשת תמונות.
//
// תמונות שיורדות בלעדיו מגיעות ישירות מ-workers.dev, ונטפרי חוסם אותן. לפעמים
// החסימה היא תמונה תקינה ("חסום") ולא שגיאה, ולכן אי אפשר לזהות אותה בדיעבד
// ולתקן: צריך לא לבקש אותה מלכתחילה. יש שני מצבים שבהם הדף עולה בלי שליטה:
//   כניסה ראשונה — מתקינים מיד ומחכים שיתפוס שליטה (clients.claim ב-sw.js).
//   רענון קשה (Ctrl+F5) — הדפדפן עוקף אותו. מבקשים ממנו שליטה, ואם היא לא
//   הגיעה הדף נטען שוב פעם אחת, הפעם דרכו.
// אם אין תמיכה או שההתקנה נכשלה, הגלריה עולה כרגיל ולא נתקעת.
export const MEDIA_WORKER_RELOAD_KEY = 'simchas_media_worker_reload';
export const INSTALL_WAIT_MS = 10000;
export const CLAIM_WAIT_MS = 1200;

export function createMediaWorkerGate({
    container, storage, reload, installWaitMs = INSTALL_WAIT_MS, claimWaitMs = CLAIM_WAIT_MS
}) {
    const waitForControl = ms => new Promise(resolve => {
        if (container.controller) { resolve(true); return; }
        const done = () => {
            clearTimeout(timer);
            container.removeEventListener('controllerchange', done);
            resolve(Boolean(container.controller));
        };
        const timer = setTimeout(done, ms);
        container.addEventListener('controllerchange', done);
    });

    // פעם אחת בלבד עד לטעינה הבאה שבשליטה; בלי אחסון לא מסתכנים בלולאה.
    const reloadOnce = () => {
        try {
            if (storage.getItem(MEDIA_WORKER_RELOAD_KEY) === '1') return false;
            storage.setItem(MEDIA_WORKER_RELOAD_KEY, '1');
        } catch {
            return false;
        }
        reload();
        return true;
    };

    async function run() {
        if (!container?.register || container.controller) return true;
        try {
            const existing = await container.getRegistration();
            const installed = Boolean(existing?.active);
            const registration = existing || await container.register('./sw.js');
            if (!registration) return false;
            const controlled = waitForControl(installed ? claimWaitMs : installWaitMs);
            registration.active?.postMessage('claim-clients');
            if (await controlled) return true;
            // הדף עומד להיטען מחדש: לא ממשיכים, כדי שאף תמונה לא תצא בינתיים.
            if (registration.active && reloadOnce()) return new Promise(() => {});
        } catch { /* ההתקנה חסומה בדפדפן הזה */ }
        return Boolean(container.controller);
    }

    let pending = null;
    return () => (pending ||= run());
}

let gate = null;
export function whenMediaWorkerControls() {
    gate ||= createMediaWorkerGate({
        container: globalThis.navigator?.serviceWorker,
        storage: { getItem: key => window.sessionStorage.getItem(key), setItem: (key, value) => window.sessionStorage.setItem(key, value) },
        reload: () => window.location.reload()
    });
    return gate();
}
