// first-visit-intro.js — הפתיח של הביקור הראשון בגלריה.
//
// מסך מלא שמופיע פעם אחת לכל דפדפן: חבל כביסה של חדר חושך. שבע תמונות מאירועי
// השנה בישיבה נתלות עליו זו אחר זו ומתפתחות מנייר לבן לתמונה, ומתחתיהן הכותרת
// והכפתור. "כניסה" פותחת צמצם של מצלמה, והאתר מתגלה בתוכו.
// התמונות הן איורי SVG שבקובץ הזה. מי שכבר מחובר רואה במקומם את התמונות האמיתיות
// שבמעגל של דף הבית, ברגע שהן מגיעות (אותה כתובת, בלי הורדה נוספת).
// הסגנון והתנועה ב-hakafot.css (".first-intro").
//
// מתי לא מוצג:
// - אחרי שנסגר פעם אחת (localStorage, INTRO_SEEN_KEY) — חוץ ממנהל, שרואה אותו בכל טעינה;
// - בכניסה מקישור ישיר (hash בכתובת: תמונה, אדם, אירוע) — המבקר בא לראות משהו מסוים;
// - בדפדפן אוטומטי (navigator.webdriver), כדי שלא יחסום את הבדיקות.
// ?intro=1 בכתובת מציג אותו תמיד (לתצוגה מקדימה).
// כשהתנועה עצורה: התמונות כבר תלויות, והמעבר מיידי.
import { motionIsCalm } from './motion.js';

export const INTRO_SEEN_KEY = 'simchas_gallery_intro_seen_v4';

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

// --- התמונות שעל החבל -------------------------------------------------------------
// לפי סדר השנה. כל איור הוא חפץ של האירוע, על 100×110.
const star = (x, y, r = .9) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#FFF3CF"/>`;
const flame = (x, y) => `<path d="M${x} ${y - 9}q4 5 0 9q-4-4 0-9z" fill="#FFC65C"/>`;
const menorahArm = r => `<path d="M${50 - r} 46v4a${r} ${r * .8} 0 0 0 ${r * 2} 0v-4"/>`;

export const INTRO_PRINTS = [
    { caption: 'סוכות', art: `
        <path fill="#1F4E79" d="M0 0h100v110H0z"/>${star(14, 14)}${star(37, 8)}${star(82, 12)}${star(64, 19, .7)}
        <path fill="#17344F" d="M0 92h100v18H0z"/>
        <path fill="#E9C893" d="M16 40h68v56H16z"/><path fill="#C99B5E" d="M16 40h5v56h-5zM79 40h5v56h-5z"/>
        <path fill="#FFE3A3" d="M34 54h32v42H34z"/>
        <path stroke="#8A5A2B" stroke-width="1.2" d="M50 38v16"/><path fill="#FF7A59" d="M45 54h10l-2 9h-6z"/>
        <path fill="#FFF" d="M38 80h24v3H38z"/><path fill="#8A5A2B" d="M41 83h2v13h-2zM57 83h2v13h-2z"/>
        <path fill="#2F7D4F" d="M8 40q6-13 14-5q4-13 13-3q6-12 14-1q8-12 14 1q9-10 14 3q9-8 15 5l-4 4H12z"/>
        <path fill="#58A86B" d="M16 41q8-8 15 0zM42 41q8-9 16 0zM69 41q8-8 15 0z"/>` },
    { caption: 'שמחת תורה', art: `
        <path fill="#6E1F57" d="M0 0h100v110H0z"/><circle cx="50" cy="56" r="42" fill="#8F2F72"/>
        <path fill="#B98343" d="M34 14h5v88h-5zM61 14h5v88h-5z"/>
        <path fill="#E3B15F" d="M30 21h13v4H30zM57 21h13v4H57zM30 91h13v4H30zM57 91h13v4H57z"/>
        <path fill="#1F6FB5" d="M29 29q21-9 42 0v60q-21 6-42 0z"/>
        <path fill="none" stroke="#F3CE7F" stroke-width="1.6" d="M33 33q17-6 34 0v51q-17 5-34 0z"/>
        <path fill="#F3CE7F" d="M39 53v-10l5.5 5 5.5-8 5.5 8 5.5-5v10zM39 55h22v3H39zM42 66h16v2H42zM42 71h16v2H42z"/>` },
    { caption: 'חנוכה', art: `
        <path fill="#2B1B45" d="M0 0h100v110H0z"/><circle cx="50" cy="38" r="40" fill="#5A3566"/><circle cx="50" cy="36" r="25" fill="#80486C"/>
        <path fill="#1B1030" d="M0 94h100v16H0z"/>
        <g fill="none" stroke="#EDBB62" stroke-width="3">${[8, 17, 26, 35].map(menorahArm).join('')}<path d="M50 40v50"/></g>
        <path fill="#EDBB62" d="M34 94q2-7 16-7t16 7z"/>
        <path fill="#FBE7BD" d="M48.5 34h3v7h-3z"/>${flame(50, 33)}
        ${[-35, -26, -17, -8, 8, 17, 26, 35].map(x => flame(50 + x, 44)).join('')}` },
    { caption: 'פורים', art: `
        <path fill="#D9553F" d="M0 0h100v110H0z"/><path fill="#E9745A" d="M0 74h100v36H0z"/>
        <path fill="#F8E7C4" d="M24 31h58v50H24z"/>
        <path stroke="#6B4A34" stroke-width="1.7" stroke-dasharray="7 1.5 4 1.5 9 1.5" d="M31 39h20M31 45h20M31 51h20M31 57h20M31 63h20M31 69h20M57 39h19M57 45h19M57 51h19M57 57h19M57 63h19M57 69h19"/>
        <path fill="#E9CD98" d="M15 29h11v54H15z"/><path fill="#8A4F28" d="M18 15h5v14h-5zM18 83h5v14h-5z"/><circle cx="20.5" cy="14" r="4" fill="#F2BD5B"/><circle cx="20.5" cy="98" r="4" fill="#F2BD5B"/>
        <path fill="#E9CD98" d="M80 31q6 25 0 50q-3-25 0-50z"/>` },
    { caption: 'פסח', art: `
        <path fill="#2E6A63" d="M0 0h100v110H0z"/><path fill="#C9D8E8" d="M0 82h100v28H0z"/><path fill="#9FB6CC" d="M0 82h100v3H0z"/>
        <circle cx="38" cy="60" r="28" fill="#E8C48A"/><circle cx="38" cy="60" r="28" fill="none" stroke="#C4935A" stroke-width="2"/>
        <path stroke="#A97440" stroke-width="2" stroke-linecap="round" stroke-dasharray=".1 6" d="M24 44h30M18 52h42M16 60h46M18 68h42M24 76h30"/>
        <path fill="#D9DEE8" d="M58 48h28q0 24-11 27v13h7v4H62v-4h7V75q-11-3-11-27z"/><path fill="#8E1F3D" d="M60 52h24q-1 8-3 12H63q-2-4-3-12z"/>` },
    { caption: 'ל״ג בעומר', art: `
        <path fill="#141B3A" d="M0 0h100v110H0z"/>${star(12, 18)}${star(30, 9)}${star(74, 10)}${star(90, 24)}${star(86, 48, .7)}
        <path fill="#26305C" d="M0 84q24-16 50-7t50-3v36H0z"/><ellipse cx="50" cy="96" rx="40" ry="9" fill="#6A3B3C"/>
        <path fill="#F0602F" d="M50 20q22 24 22 46t-22 28q-22-6-22-26q0-12 9-20q1 8 6 10q-3-20 7-38z"/>
        <path fill="#FFB03B" d="M52 45q13 15 13 29t-14 20q-15-5-15-17q0-8 6-13q2 6 5 6q-2-14 5-25z"/>
        <path fill="#FFE9A8" d="M51 68q7 8 6 16t-7 9q-7-2-7-9q1-8 8-16z"/>
        <path stroke="#7A4A2A" stroke-width="6" stroke-linecap="round" d="M26 98l48-9M26 89l48 9"/>` },
    { caption: 'סיום מסכת', art: `
        <path fill="#C99A5B" d="M0 0h100v110H0z"/><path fill="#6B3F22" d="M0 88h100v22H0z"/><path fill="#8A5530" d="M0 88h100v4H0z"/>
        <path fill="#5B1E35" d="M18 74h64v14H18z"/><path fill="#1E4B70" d="M23 61h57v13H23z"/><path fill="#2F5B3D" d="M20 49h58v12H20z"/>
        <path fill="#F0C873" d="M26 74h3v14h-3zM71 74h3v14h-3zM31 61h3v13h-3zM69 61h3v13h-3zM28 49h3v12h-3zM67 49h3v12h-3z"/>
        <path fill="#5A3018" d="M12 44q20-9 38-1q18-8 38 1v3H12z"/>
        <path fill="#FFF8E8" d="M14 42V20q20-8 36 1v22q-17-8-36-1zM86 42V20q-20-8-36 1v22q17-8 36-1z"/>
        <path fill="none" stroke="#8B7355" stroke-width="1.3" d="M20 23q13-4 24 1M20 28q13-4 24 1M20 33q13-4 24 1M80 23q-13-4-24 1M80 28q-13-4-24 1M80 33q-13-4-24 1M50 21v22"/>` }
];

export const PRINT_EVERY_MS = 230;
// הכותרת והכפתור מופיעים כשרוב התמונות כבר תלויות.
export const INTRO_REVEAL_MS = 1500;
const LEAVE_MS = 1000;

const ROPE = '<svg viewBox="0 0 100 10" preserveAspectRatio="none"><path d="M0 0Q50 20 100 0" vector-effect="non-scaling-stroke"/></svg>';

function buildOverlay() {
    const root = document.createElement('div');
    root.className = 'first-intro';
    root.tabIndex = -1;
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-labelledby', 'firstIntroTitle');
    root.setAttribute('aria-describedby', 'firstIntroLede');
    root.style.setProperty('--every', `${PRINT_EVERY_MS}ms`);
    root.innerHTML = `
        <div class="intro-line" aria-hidden="true">
            <span class="intro-rope">${ROPE}</span><span class="intro-rope intro-rope-low">${ROPE}</span>
            ${INTRO_PRINTS.map(({ caption, art }, index) => `
            <figure class="intro-print" style="--i:${index}">
                <div class="intro-photo"><svg viewBox="0 0 100 110" preserveAspectRatio="xMidYMid slice">${art}</svg></div>
                <figcaption>${caption}</figcaption>
            </figure>`).join('')}
        </div>
        <button type="button" class="intro-skip" data-intro-close>דילוג</button>
        <div class="intro-stage">
            <h2 id="firstIntroTitle" class="intro-title"><small>גלריית</small> שמחת התורה</h2>
            <p id="firstIntroLede" class="intro-lede">התמונות והסרטונים מאירועי הישיבה, במקום אחד. אפשר לחפש אירוע, אדם או תאריך, ולמצוא את התמונות שלך.</p>
            <button type="button" class="intro-enter" data-intro-close data-intro-enter>כניסה לגלריה</button>
        </div>`;
    return root;
}

// תמונה אמיתית מהמעגל של דף הבית מחליפה איור, אחת לכל מסגרת. הכיתוב יורד
// איתו, כי הוא שם האירוע המאויר ולא של התמונה.
function hangRealPhotos(overlay) {
    const mosaic = document.getElementById('heroMosaic');
    if (!mosaic) return () => {};
    const waiting = [...overlay.querySelectorAll('.intro-print')];
    const used = new Set();
    const hang = image => {
        const url = image.currentSrc || image.src;
        if (!waiting.length || !url || !image.naturalWidth || used.has(url)) return;
        used.add(url);
        const print = waiting.shift();
        const photo = document.createElement('img');
        photo.alt = '';
        photo.src = url;
        print.querySelector('.intro-photo').append(photo);
        print.querySelector('figcaption').textContent = '';
    };
    const onLoad = event => { if (event.target instanceof HTMLImageElement) hang(event.target); };
    mosaic.querySelectorAll('img').forEach(hang);
    mosaic.addEventListener('load', onLoad, true);
    return () => mosaic.removeEventListener('load', onLoad, true);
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
    const stopHanging = hangRealPhotos(overlay);
    const reveal = () => overlay.classList.add('is-revealed');
    const revealTimer = window.setTimeout(reveal, calm ? 0 : INTRO_REVEAL_MS);
    // הפוקוס על החלון עצמו, ולא על הדף שמאחור.
    overlay.focus({ preventScroll: true });

    let closing = false;
    function close() {
        if (closing) return;
        closing = true;
        if (!force) markSeen();
        window.clearTimeout(revealTimer);
        stopHanging();
        document.removeEventListener('keydown', onKey, true);
        overlay.classList.add('is-leaving');
        window.setTimeout(() => {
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

    overlay.querySelectorAll('[data-intro-close]').forEach(button => button.addEventListener('click', close));
    document.addEventListener('keydown', onKey, true);
    return { close };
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
    openFirstVisitIntro({ force });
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
