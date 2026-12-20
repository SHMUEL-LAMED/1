// first-visit-intro.js — הפתיח של הביקור הראשון בגלריה.
//
// מסך מלא שמופיע פעם אחת לכל דפדפן: חלקיקי זהב, חותם שמצויר מעצמו, הכותרת
// שנחשפת אות אחר אות, שלוש מסגרות שנפרשות כמו אלבום, וכפתור "כניסה לגלריה".
// היציאה היא "פורטל": חור שגדל ממרכז המסך וחושף את הגלריה, עם פרץ קונפטי.
// הסגנון ב-aurora.css (".first-intro").
//
// מתי לא מוצג:
// - אחרי שנסגר פעם אחת (localStorage, INTRO_SEEN_KEY);
// - בכניסה מקישור ישיר (hash בכתובת: תמונה, אדם, אירוע) — המבקר בא לראות משהו מסוים;
// - בדפדפן אוטומטי (navigator.webdriver), כדי שלא יחסום את הבדיקות.
// ?intro=1 בכתובת מציג אותו תמיד (לתצוגה מקדימה).
// עם הפחתת תנועה: בלי חלקיקים וקונפטי, והמעברים הם דהייה קצרה בלבד.

export const INTRO_SEEN_KEY = 'simchas_gallery_intro_seen_v1';

export function shouldShowIntro({ search = '', hash = '', webdriver = false, seen = false } = {}) {
    const params = new URLSearchParams(search);
    if (params.get('intro') === '1') return true;
    if (webdriver || seen) return false;
    return !hash || hash === '#';
}

function readSeen() {
    try {
        return Boolean(window.localStorage.getItem(INTRO_SEEN_KEY));
    } catch {
        return true; // אחסון חסום: לא מציגים בכל טעינה מחדש
    }
}

function markSeen() {
    try {
        window.localStorage.setItem(INTRO_SEEN_KEY, String(Date.now()));
    } catch {
        /* אחסון חסום: הפתיח פשוט יופיע שוב בביקור הבא */
    }
}

const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;

// הכותרת אות אחר אות; רווח נשאר רווח כדי שהשורה תישבר במקום הנכון.
function splitLetters(text, startIndex) {
    const fragment = document.createDocumentFragment();
    let index = startIndex;
    for (const char of Array.from(text)) {
        const span = document.createElement('span');
        span.className = char === ' ' ? 'intro-space' : 'intro-letter';
        span.textContent = char;
        span.style.setProperty('--i', String(index++));
        span.setAttribute('aria-hidden', 'true');
        fragment.appendChild(span);
    }
    return { fragment, next: index };
}

const FRAME_ICONS = {
    camera: '<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3z"/><circle cx="12" cy="13" r="3.5"/>',
    film: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M7 3v18M17 3v18M3 7.5h4M3 12h18M3 16.5h4M17 7.5h4M17 16.5h4"/>',
    sparkle: '<path d="M12 3l1.9 5.8L20 11l-6.1 2.2L12 19l-1.9-5.8L4 11l6.1-2.2z"/><path d="M19 3v4M17 5h4"/>'
};

function frame(icon, label) {
    return `<figure class="intro-frame" data-icon="${icon}">
        <span class="intro-frame-photo"><svg viewBox="0 0 24 24" aria-hidden="true">${FRAME_ICONS[icon]}</svg></span>
        <figcaption>${label}</figcaption>
    </figure>`;
}

function buildOverlay() {
    const root = document.createElement('div');
    root.className = 'first-intro';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-labelledby', 'firstIntroTitle');
    root.setAttribute('aria-describedby', 'firstIntroLede');
    root.innerHTML = `
        <canvas class="intro-sparks" aria-hidden="true"></canvas>
        <div class="intro-rays" aria-hidden="true"></div>
        <div class="intro-glow" aria-hidden="true"></div>
        <button type="button" class="intro-skip" data-intro-close>דלג <span aria-hidden="true">›</span></button>
        <div class="intro-stage">
            <svg class="intro-seal" viewBox="0 0 120 120" aria-hidden="true">
                <defs>
                    <linearGradient id="introGold" x1="0" y1="0" x2="1" y2="1">
                        <stop offset="0" stop-color="#FBE7B5"/>
                        <stop offset=".45" stop-color="#E2B866"/>
                        <stop offset="1" stop-color="#A8742C"/>
                    </linearGradient>
                </defs>
                <circle class="seal-ring" cx="60" cy="60" r="54"/>
                <circle class="seal-ring seal-ring-inner" cx="60" cy="60" r="45"/>
                <g class="seal-ticks">${Array.from({ length: 24 }, (_, i) => `<line x1="60" y1="9" x2="60" y2="13" style="--t:${(i / 24).toFixed(3)}" transform="rotate(${i * 15} 60 60)"/>`).join('')}</g>
                <path class="seal-diamond" d="M60 30 L90 60 L60 90 L30 60 Z"/>
                <path class="seal-core" d="M60 44 L76 60 L60 76 L44 60 Z"/>
            </svg>
            <p class="intro-eyebrow">ברוכים הבאים לארכיון הדיגיטלי של הישיבה</p>
            <h2 id="firstIntroTitle" class="intro-title"><span class="sr-only">גלריית שמחת התורה</span><span class="intro-line intro-line-a" aria-hidden="true"></span><span class="intro-line intro-line-b" aria-hidden="true"></span></h2>
            <p id="firstIntroLede" class="intro-lede">כל הרגעים, כל השמחה — במקום אחד.</p>
            <div class="intro-frames" aria-hidden="true">
                ${frame('camera', 'תמונות')}
                ${frame('sparkle', 'רגעים')}
                ${frame('film', 'סרטונים')}
            </div>
            <ul class="intro-features">
                <li>מסודר לפי אירוע ותאריך עברי</li>
                <li>חיפוש חכם ומציאת התמונות שלך</li>
                <li>מצגת ומסך גדול לאולם</li>
            </ul>
            <button type="button" class="intro-enter" data-intro-close data-intro-enter>
                <span>כניסה לגלריה</span>
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12H5M11 18l-6-6 6-6"/></svg>
            </button>
        </div>`;

    const lineA = root.querySelector('.intro-line-a');
    const lineB = root.querySelector('.intro-line-b');
    const first = splitLetters('גלריית', 0);
    lineA.appendChild(first.fragment);
    lineB.appendChild(splitLetters('שמחת התורה', first.next + 2).fragment);
    return root;
}

// --- חלקיקי זהב ------------------------------------------------------------
function startSparks(canvas) {
    const context = canvas.getContext('2d');
    if (!context) return () => {};
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    let width = 0;
    let height = 0;
    let frameId = 0;
    let pointerX = 0.5;
    let pointerY = 0.5;
    const particles = [];

    function resize() {
        width = canvas.clientWidth;
        height = canvas.clientHeight;
        canvas.width = Math.round(width * ratio);
        canvas.height = Math.round(height * ratio);
        context.setTransform(ratio, 0, 0, ratio, 0, 0);
    }
    function spawn(initial) {
        return {
            x: Math.random() * width,
            y: initial ? Math.random() * height : height + 10,
            r: 0.6 + Math.random() * 2.2,
            speed: 0.15 + Math.random() * 0.55,
            drift: (Math.random() - 0.5) * 0.3,
            phase: Math.random() * Math.PI * 2,
            depth: 0.3 + Math.random() * 0.7
        };
    }
    resize();
    const count = Math.round(Math.min(140, (width * height) / 9000));
    for (let i = 0; i < count; i++) particles.push(spawn(true));

    function tick(time) {
        context.clearRect(0, 0, width, height);
        const offsetX = (pointerX - 0.5) * 30;
        const offsetY = (pointerY - 0.5) * 20;
        for (const p of particles) {
            p.y -= p.speed;
            p.x += p.drift + Math.sin(time / 1400 + p.phase) * 0.15;
            if (p.y < -10) Object.assign(p, spawn(false));
            const twinkle = 0.35 + 0.65 * Math.abs(Math.sin(time / 700 + p.phase));
            const x = p.x + offsetX * p.depth;
            const y = p.y + offsetY * p.depth;
            const gradient = context.createRadialGradient(x, y, 0, x, y, p.r * 4);
            gradient.addColorStop(0, `rgba(255, 236, 190, ${0.9 * twinkle})`);
            gradient.addColorStop(0.35, `rgba(226, 184, 102, ${0.45 * twinkle})`);
            gradient.addColorStop(1, 'rgba(226, 184, 102, 0)');
            context.fillStyle = gradient;
            context.beginPath();
            context.arc(x, y, p.r * 4, 0, Math.PI * 2);
            context.fill();
        }
        frameId = window.requestAnimationFrame(tick);
    }
    frameId = window.requestAnimationFrame(tick);

    const onMove = event => {
        pointerX = event.clientX / Math.max(1, window.innerWidth);
        pointerY = event.clientY / Math.max(1, window.innerHeight);
        canvas.parentElement?.style.setProperty('--px', pointerX.toFixed(3));
        canvas.parentElement?.style.setProperty('--py', pointerY.toFixed(3));
    };
    window.addEventListener('resize', resize);
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => {
        window.cancelAnimationFrame(frameId);
        window.removeEventListener('resize', resize);
        window.removeEventListener('pointermove', onMove);
    };
}

// --- קונפטי ביציאה ------------------------------------------------------------
function burstConfetti(originX, originY) {
    const canvas = document.createElement('canvas');
    canvas.className = 'intro-confetti';
    canvas.setAttribute('aria-hidden', 'true');
    document.body.appendChild(canvas);
    const context = canvas.getContext('2d');
    if (!context) {
        canvas.remove();
        return;
    }
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const width = window.innerWidth;
    const height = window.innerHeight;
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    const colors = ['#E2B866', '#FBE7B5', '#A8742C', '#2F6F8F', '#F4F1EA', '#1E4D5C'];
    const pieces = Array.from({ length: 160 }, () => {
        const angle = Math.random() * Math.PI * 2;
        const speed = 4 + Math.random() * 11;
        return {
            x: originX,
            y: originY,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed - 6,
            size: 5 + Math.random() * 7,
            rotation: Math.random() * Math.PI,
            spin: (Math.random() - 0.5) * 0.4,
            color: colors[Math.floor(Math.random() * colors.length)],
            shape: Math.random() < 0.3 ? 'circle' : 'rect'
        };
    });
    const started = performance.now();
    function tick(now) {
        const elapsed = now - started;
        context.clearRect(0, 0, width, height);
        const alpha = Math.max(0, 1 - elapsed / 1900);
        for (const p of pieces) {
            p.vy += 0.32;
            p.vx *= 0.985;
            p.x += p.vx;
            p.y += p.vy;
            p.rotation += p.spin;
            context.save();
            context.globalAlpha = alpha;
            context.translate(p.x, p.y);
            context.rotate(p.rotation);
            context.fillStyle = p.color;
            if (p.shape === 'circle') {
                context.beginPath();
                context.arc(0, 0, p.size / 2.4, 0, Math.PI * 2);
                context.fill();
            } else {
                context.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
            }
            context.restore();
        }
        if (elapsed < 1900) window.requestAnimationFrame(tick);
        else canvas.remove();
    }
    window.requestAnimationFrame(tick);
}

// --- הפתיח ---------------------------------------------------------------------
export function openFirstVisitIntro({ force = false } = {}) {
    if (document.querySelector('.first-intro')) return null;
    const overlay = buildOverlay();
    const motion = !reducedMotion();
    const previousFocus = document.activeElement;
    document.body.appendChild(overlay);
    document.documentElement.classList.add('intro-open');
    const stopSparks = motion ? startSparks(overlay.querySelector('.intro-sparks')) : () => {};

    // הכפתור הראשי מקבל פוקוס כשהוא מופיע (אחרי שהכותרת נחשפה).
    const enter = overlay.querySelector('[data-intro-enter]');
    const focusTimer = window.setTimeout(() => enter.focus({ preventScroll: true }), motion ? 2600 : 50);
    window.requestAnimationFrame(() => overlay.classList.add('is-playing'));

    let closing = false;
    function close(event) {
        if (closing) return;
        closing = true;
        window.clearTimeout(focusTimer);
        if (!force) markSeen();
        document.removeEventListener('keydown', onKey, true);
        const fromEnter = event?.currentTarget?.hasAttribute?.('data-intro-enter');
        if (motion && fromEnter) {
            const rect = enter.getBoundingClientRect();
            burstConfetti(rect.left + rect.width / 2, rect.top + rect.height / 2);
        }
        overlay.classList.add('is-leaving');
        const finish = () => {
            stopSparks();
            overlay.remove();
            document.documentElement.classList.remove('intro-open');
            if (previousFocus instanceof HTMLElement && previousFocus.isConnected && previousFocus !== document.body) {
                previousFocus.focus({ preventScroll: true });
            }
        };
        window.setTimeout(finish, motion ? 1150 : 220);
    }

    function onKey(event) {
        if (event.key === 'Escape') {
            event.preventDefault();
            close();
            return;
        }
        if (event.key !== 'Tab') return;
        // מלכודת פוקוס: שני הכפתורים של הפתיח בלבד.
        const focusables = Array.from(overlay.querySelectorAll('button'));
        const index = focusables.indexOf(document.activeElement);
        event.preventDefault();
        const next = event.shiftKey
            ? focusables[(index - 1 + focusables.length) % focusables.length]
            : focusables[(index + 1) % focusables.length];
        next?.focus();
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
        seen: readSeen()
    });
    if (!show) return;
    const force = new URLSearchParams(window.location.search).get('intro') === '1';
    openFirstVisitIntro({ force });
}

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    window.openFirstVisitIntro = () => openFirstVisitIntro({ force: true });
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initFirstVisitIntro, { once: true });
    } else {
        initFirstVisitIntro();
    }
}
