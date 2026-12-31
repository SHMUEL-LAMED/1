// first-visit-intro.js — הפתיח של הביקור הראשון בגלריה.
//
// מסך מלא שמופיע פעם אחת לכל דפדפן: תמונות אמיתיות מכל רחבי הגלריה מסתחררות
// בחלל, מחליפות צורה שוב ושוב, ואז מופיעים הכותרת והכפתור. התמונות והסדר
// אחרים בכל פעם. "כניסה" צוללת דרך התמונות, והאתר מתגלה בצמצם שנפתח.
// ההנפשה עצמה ב-intro-flight.js; הסגנון ב-hakafot.css (".first-intro").
//
// התמונות פתוחות רק למי שמחובר ומאושר, ולכן:
// - מי שהתחבר כבר מהמכשיר הזה רואה את הפתיח מיד, והתמונות נכנסות כשהן מגיעות;
// - מבקר חדש רואה קודם את מסך הכניסה, והפתיח מופיע ברגע שהגלריה נפתחת לו;
// - אם מתברר שהחיבור פג, הפתיח נסגר בשקט ואינו נחשב כנצפה.
//
// מתי לא מוצג:
// - אחרי שנסגר פעם אחת (localStorage, INTRO_SEEN_KEY) — חוץ ממנהל, שרואה אותו בכל טעינה;
// - בכניסה מקישור ישיר (hash בכתובת: תמונה, אדם, אירוע) — המבקר בא לראות משהו מסוים;
// - בדפדפן אוטומטי (navigator.webdriver), כדי שלא יחסום את הבדיקות.
// ?intro=1 בכתובת מציג אותו תמיד (לתצוגה מקדימה).
// כשהתנועה עצורה: התמונות עומדות בטבעות, והמעבר מיידי.
import { motionIsCalm } from './motion.js';
import { pickCardSource } from './media-variants.js';
import { readRememberedAccount } from './returning-account.js';
import { flightBudget, startFlight } from './intro-flight.js';

export const INTRO_SEEN_KEY = 'simchas_gallery_intro_seen_v5';

// מנהל רואה את הפתיח בכל טעינה של הדף. ההרשאה ידועה רק אחרי ההתחברות
// (session-auth.js), ולכן נשמרת כאן סימן לטעינה הבאה.
export const INTRO_ADMIN_KEY = 'simchas_gallery_intro_admin';

export function shouldShowIntro({ search = '', hash = '', webdriver = false, seen = false, admin = false } = {}) {
    const params = new URLSearchParams(search);
    if (params.get('intro') === '1') return true;
    if (webdriver) return false;
    if (admin) return true;
    if (seen) return false;
    return !hash || hash === '#';
}

function readSeen() {
    try {
        return Boolean(window.localStorage.getItem(INTRO_SEEN_KEY));
    } catch {
        return true; // אחסון חסום: לא מציגים בכל טעינה מחדש
    }
}

function readAdmin() {
    try {
        return window.localStorage.getItem(INTRO_ADMIN_KEY) === '1';
    } catch {
        return false;
    }
}

export function rememberIntroAdmin(isAdmin) {
    try {
        if (isAdmin) window.localStorage.setItem(INTRO_ADMIN_KEY, '1');
        else window.localStorage.removeItem(INTRO_ADMIN_KEY);
    } catch {
        /* אחסון חסום: המנהל יראה את הפתיח כמו כל מבקר */
    }
}

function markSeen() {
    try {
        window.localStorage.setItem(INTRO_SEEN_KEY, String(Date.now()));
    } catch {
        /* אחסון חסום: הפתיח פשוט יופיע שוב בביקור הבא */
    }
}

const LEAVE_MS = 1100;

function buildOverlay() {
    const root = document.createElement('div');
    root.className = 'first-intro';
    root.tabIndex = -1;
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-labelledby', 'firstIntroTitle');
    root.setAttribute('aria-describedby', 'firstIntroLede');
    root.innerHTML = `
        <canvas class="intro-sky" aria-hidden="true"></canvas>
        <button type="button" class="intro-skip" data-intro-close>דילוג</button>
        <div class="intro-stage">
            <h2 id="firstIntroTitle" class="intro-title"><small>גלריית</small> שמחת התורה</h2>
            <p id="firstIntroLede" class="intro-lede">כל הרגעים מאירועי הישיבה, במקום אחד.</p>
            <button type="button" class="intro-enter" data-intro-close data-intro-enter>כניסה לגלריה</button>
        </div>`;
    return root;
}

const wait = ms => new Promise(resolve => window.setTimeout(resolve, ms));
// כמה תמונות בלי תצוגה קטנה (רשומות ישנות) מותר להוריד במקור המלא.
const MAX_ORIGINALS = 24;

// ספק התמונות של הטיסה: בכל קריאה דגימה אקראית חדשה מתיקיות שונות
// (sampleGalleryImages ב-gallery-feed.js), בלי לחזור על תמונה.
export function createPhotoSource({ win = window, folders = 12, perFolder = 10, pause = wait } = {}) {
    const used = new Set();
    let originals = 0;
    let open = true;
    const pick = records => records.flatMap(record => {
        const source = pickCardSource(record, win.safeImageUrl);
        if (!source.url || used.has(source.url)) return [];
        if (!source.isVariant && (originals += 1) > MAX_ORIGINALS) return [];
        used.add(source.url);
        return [source.url];
    });
    return {
        stop() { open = false; },
        async next() {
            // הגלריה נפתחת רק אחרי שהחשבון אומת, והמונים של התיקיות מגיעים אחריה.
            while (open && !(win.isGalleryFeedActive?.() && win.state?.folderCounts)) await pause(150);
            // דגימה שכולה תמונות שכבר הוצגו אינה סוף הגלריה: מנסים עוד מעט.
            for (let attempt = 0; open && attempt < 3; attempt += 1) {
                const urls = pick(await win.sampleGalleryImages({ folders, perFolder }));
                if (urls.length) return urls;
            }
            return [];
        }
    };
}

// השער מוצג: החיבור השמור לא הביא לגלריה.
function gateIsShown() {
    const { classList } = document.body;
    return Boolean(window.state?.authResolved) && classList.contains('gallery-locked') && !classList.contains('session-resolving');
}

// --- הפתיח ---------------------------------------------------------------------
export function openFirstVisitIntro({ force = false } = {}) {
    if (document.querySelector('.first-intro')) return null;
    const overlay = buildOverlay();
    const calm = motionIsCalm();
    const previousFocus = document.activeElement;
    document.body.appendChild(overlay);
    document.documentElement.classList.add('intro-open');
    const enter = overlay.querySelector('[data-intro-enter]');
    const skip = overlay.querySelector('.intro-skip');
    const saveData = Boolean(navigator.connection?.saveData);
    const small = window.innerWidth < 768;
    const source = createPhotoSource({ folders: small || saveData ? 8 : 12, perFolder: saveData ? 2 : 10 });
    const flight = startFlight(overlay.querySelector('.intro-sky'), {
        calm,
        budget: flightBudget({ width: window.innerWidth, saveData, calm }),
        nextPhotos: source.next,
        onReveal: () => overlay.classList.add('is-revealed')
    });
    const gateTimer = window.setInterval(() => { if (!force && gateIsShown()) close({ seen: false }); }, 400);
    // הפוקוס על החלון עצמו, ולא על הדף שמאחור.
    overlay.focus({ preventScroll: true });

    let closing = false;
    function close({ seen = true } = {}) {
        if (closing) return;
        closing = true;
        if (seen && !force) markSeen();
        window.clearInterval(gateTimer);
        source.stop();
        flight.leave();
        document.removeEventListener('keydown', onKey, true);
        overlay.classList.add('is-leaving');
        window.setTimeout(() => {
            flight.stop();
            overlay.remove();
            document.documentElement.classList.remove('intro-open');
            if (previousFocus instanceof HTMLElement && previousFocus.isConnected && previousFocus !== document.body) {
                previousFocus.focus({ preventScroll: true });
            }
        }, calm ? 60 : LEAVE_MS);
    }

    function onKey(event) {
        if (event.key === 'Escape' || (event.key === 'Enter' && document.activeElement === overlay)) {
            event.preventDefault();
            close();
            return;
        }
        if (event.key !== 'Tab') return;
        // מלכודת פוקוס: שני הכפתורים של הפתיח בלבד.
        event.preventDefault();
        (document.activeElement === enter || !overlay.classList.contains('is-revealed') ? skip : enter).focus();
    }

    overlay.querySelectorAll('[data-intro-close]').forEach(button => button.addEventListener('click', () => close()));
    document.addEventListener('keydown', onKey, true);
    return { close, flight };
}

export function initFirstVisitIntro() {
    const show = shouldShowIntro({
        search: window.location.search,
        hash: window.location.hash,
        webdriver: navigator.webdriver === true,
        seen: readSeen(),
        admin: readAdmin()
    });
    if (!show) return;
    const force = new URLSearchParams(window.location.search).get('intro') === '1';
    const account = readRememberedAccount(window.localStorage);
    if (force || (account && !account.reason)) {
        openFirstVisitIntro({ force });
        return;
    }
    // מבקר שעוד לא נכנס: הפתיח מחכה לרגע שבו הגלריה נפתחת לו.
    const opening = window.setInterval(() => {
        if (!window.isGalleryFeedActive?.()) return;
        window.clearInterval(opening);
        openFirstVisitIntro();
    }, 400);
}

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    window.openFirstVisitIntro = () => openFirstVisitIntro({ force: true });
    window.rememberIntroAdmin = rememberIntroAdmin;
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initFirstVisitIntro, { once: true });
    } else {
        initFirstVisitIntro();
    }
}
