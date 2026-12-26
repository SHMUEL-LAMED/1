// first-visit-intro.js — הפתיח של הביקור הראשון בגלריה.
//
// מסך מלא שמופיע פעם אחת לכל דפדפן: שבעה מעגלים נארגים בזה אחר זה מארבעת
// החוטים (תכלת, ארגמן, תולעת שני ושש), עם ספירה מא' עד ז' כמו בהקפות, ואז
// הכותרת והכפתור. "כניסה" עוברת דרך המעגל, והדף מתגלה בתוכו.
// הציור ב-Canvas רגיל, בלי תמונות; הסגנון ב-hakafot.css (".first-intro").
//
// מתי לא מוצג:
// - אחרי שנסגר פעם אחת (localStorage, INTRO_SEEN_KEY) — חוץ ממנהל, שרואה אותו בכל טעינה;
// - בכניסה מקישור ישיר (hash בכתובת: תמונה, אדם, אירוע) — המבקר בא לראות משהו מסוים;
// - בדפדפן אוטומטי (navigator.webdriver), כדי שלא יחסום את הבדיקות.
// ?intro=1 בכתובת מציג אותו תמיד (לתצוגה מקדימה).
// כשהתנועה עצורה: שבעת המעגלים עומדים שלמים, והמעבר הוא דהייה קצרה.
import { motionIsCalm } from './motion.js';

export const INTRO_SEEN_KEY = 'simchas_gallery_intro_seen_v3';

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

function buildOverlay() {
    const root = document.createElement('div');
    root.className = 'first-intro';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-labelledby', 'firstIntroTitle');
    root.setAttribute('aria-describedby', 'firstIntroLede');
    root.innerHTML = `
        <canvas class="intro-threads" aria-hidden="true"></canvas>
        <span class="intro-count" aria-hidden="true"></span>
        <button type="button" class="intro-skip" data-intro-close>דילוג</button>
        <div class="intro-stage">
            <h2 id="firstIntroTitle" class="intro-title"><small>גלריית</small> שמחת התורה</h2>
            <p id="firstIntroLede" class="intro-lede">כל הרגעים מאירועי הישיבה, במקום אחד. אפשר לחפש אירוע, אדם או תאריך, ולמצוא את התמונות שלך.</p>
            <button type="button" class="intro-enter" data-intro-close data-intro-enter>כניסה לגלריה</button>
        </div>`;
    return root;
}

// --- שבעת המעגלים ---------------------------------------------------------------
const RINGS = 7;
const COUNT_LETTERS = ['א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ז'];
const STRANDS = ['#4DBDFF', '#C04FB0', '#FF5266', '#F6F0FF'];
const RING_EVERY_MS = 380;
const RING_WEAVE_MS = 900;
// הכותרת מופיעה כשהמעגל השביעי נסגר.
export const INTRO_REVEAL_MS = RINGS * RING_EVERY_MS + 300;
const LEAVE_MS = 1050;
const STEPS = 320;
// כל מעגל מצויר בקטעים, וכל קטע לפי המרחק שלו: מלפנים עבה ובהיר, מאחור דק.
const SEGMENTS = 20;

export const ringProgress = (elapsed, ring) => {
    const progress = Math.min(1, Math.max(0, (elapsed - ring * RING_EVERY_MS) / RING_WEAVE_MS));
    return 1 - Math.pow(1 - progress, 3);
};

function startWeaving(canvas, { calm, onRing, onReveal }) {
    const context = canvas.getContext('2d');
    let width = 0;
    let height = 0;
    let frame = 0;
    let counted = 0;
    let revealed = false;
    let leavingAt = 0;
    const started = performance.now();

    const resize = () => {
        const ratio = Math.min(window.devicePixelRatio || 1, 1.75);
        width = canvas.clientWidth;
        height = canvas.clientHeight;
        canvas.width = Math.round(width * ratio);
        canvas.height = Math.round(height * ratio);
        context?.setTransform(ratio, 0, 0, ratio, 0, 0);
    };

    const draw = (elapsed, dive) => {
        if (!context) return;
        context.clearRect(0, 0, width, height);
        context.globalCompositeOperation = 'lighter';
        const tilt = Math.min(.42, height / width * .5);
        const zoom = 1 + dive * dive * 5;
        for (let ring = 0; ring < RINGS; ring += 1) {
            const progress = ringProgress(elapsed, ring);
            if (!progress) continue;
            const radius = Math.max(width * .2, 150) * (1 + ring * .26) * zoom;
            const turns = 10 + ring * 3;
            const direction = ring % 2 ? -1 : 1;
            const spin = elapsed / 1000 * direction * (.5 + dive * 4);
            const from = -Math.PI / 2 + ring * .9;
            STRANDS.forEach((color, strand) => {
                context.strokeStyle = color;
                for (let segment = 0; segment < SEGMENTS * progress; segment += 1) {
                    const first = segment * STEPS / SEGMENTS;
                    const last = Math.min(first + STEPS / SEGMENTS, STEPS * progress);
                    context.beginPath();
                    for (let step = first; step <= last; step += 1) {
                        const angle = from + direction * step / STEPS * Math.PI * 2;
                        const weave = radius * (1 + .02 * Math.sin(angle * turns + spin * 3 + strand * Math.PI / 2));
                        const x = width / 2 + Math.cos(angle) * weave;
                        const y = height / 2 + Math.sin(angle) * weave * (tilt + dive * .4);
                        if (step === first) context.moveTo(x, y);
                        else context.lineTo(x, y);
                    }
                    const front = .5 + .5 * Math.sin(from + direction * (segment + .5) / SEGMENTS * Math.PI * 2);
                    context.globalAlpha = .16 + .7 * front;
                    context.lineWidth = .8 + 1.4 * front;
                    context.stroke();
                }
            });
        }
        context.globalAlpha = 1;
    };

    const step = now => {
        const elapsed = calm ? RINGS * RING_EVERY_MS + RING_WEAVE_MS : now - started;
        while (!calm && counted < RINGS && elapsed >= counted * RING_EVERY_MS) onRing(COUNT_LETTERS[counted++]);
        if (!revealed && (calm || elapsed >= INTRO_REVEAL_MS)) { revealed = true; onReveal(); }
        draw(elapsed, leavingAt ? Math.min(1, (now - leavingAt) / LEAVE_MS) : 0);
        frame = calm ? 0 : requestAnimationFrame(step);
    };
    const onResize = () => { resize(); if (calm) step(performance.now()); };
    resize();
    window.addEventListener('resize', onResize);
    step(started);
    return {
        leave: () => { leavingAt = performance.now(); },
        stop: () => { cancelAnimationFrame(frame); window.removeEventListener('resize', onResize); }
    };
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
    const count = overlay.querySelector('.intro-count');
    let ring = 0;
    const weaving = startWeaving(overlay.querySelector('.intro-threads'), {
        calm,
        onRing: letter => {
            count.textContent = letter;
            count.style.color = STRANDS[ring++ % STRANDS.length];
            count.classList.remove('is-counting');
            void count.offsetWidth; // מתחיל את האנימציה של הספירה מחדש
            count.classList.add('is-counting');
        },
        // הכפתור הראשי מקבל פוקוס כשהוא מופיע.
        onReveal: () => { overlay.classList.add('is-revealed'); enter.focus({ preventScroll: true }); }
    });
    // עד אז הפוקוס על "דילוג", ולא על הדף שמאחור.
    if (!overlay.contains(document.activeElement)) overlay.querySelector('.intro-skip').focus({ preventScroll: true });

    let closing = false;
    function close() {
        if (closing) return;
        closing = true;
        if (!force) markSeen();
        document.removeEventListener('keydown', onKey, true);
        weaving.leave();
        overlay.classList.add('is-leaving');
        window.setTimeout(() => {
            weaving.stop();
            overlay.remove();
            document.documentElement.classList.remove('intro-open');
            if (previousFocus instanceof HTMLElement && previousFocus.isConnected && previousFocus !== document.body) {
                previousFocus.focus({ preventScroll: true });
            }
        }, calm ? 220 : LEAVE_MS);
    }

    function onKey(event) {
        if (event.key === 'Escape') {
            event.preventDefault();
            close();
            return;
        }
        if (event.key !== 'Tab') return;
        // מלכודת פוקוס: שני הכפתורים של הפתיח בלבד.
        event.preventDefault();
        const skip = overlay.querySelector('.intro-skip');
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
