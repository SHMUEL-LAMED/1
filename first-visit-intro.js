// first-visit-intro.js — הפתיח של הביקור הראשון בגלריה.
//
// מסך מלא שמופיע פעם אחת לכל דפדפן, כסצנה קולנועית בארבע מערכות:
// 1. "צמצם": חושך וניצוץ זהב, הבזק של מצלמה, ולהבי צמצם שנפתחים עם גל הדף;
// 2. מנהרה: תמונות מהגלריה (או מסגרות, כשעוד לא נטענו) עפות לעבר הצופה בתלת־ממד;
// 3. הכותרת נבנית מאלפי ניצוצות שעפים מההבזק אל צורת האותיות, והטקסט החד מחליף אותם;
// 4. חותם, יכולות וכפתור "כניסה לגלריה". היציאה: "פורטל" מהמרכז ופרץ קונפטי.
// הסגנון ב-aurora.css (".first-intro").
//
// מתי לא מוצג:
// - אחרי שנסגר פעם אחת (localStorage, INTRO_SEEN_KEY) — חוץ ממנהל, שרואה אותו בכל טעינה;
// - בכניסה מקישור ישיר (hash בכתובת: תמונה, אדם, אירוע) — המבקר בא לראות משהו מסוים;
// - בדפדפן אוטומטי (navigator.webdriver), כדי שלא יחסום את הבדיקות.
// ?intro=1 בכתובת מציג אותו תמיד (לתצוגה מקדימה).
// עם הפחתת תנועה: בלי חלקיקים וקונפטי, והמעברים הם דהייה קצרה בלבד.

export const INTRO_SEEN_KEY = 'simchas_gallery_intro_seen_v2';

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

function buildOverlay() {
    const root = document.createElement('div');
    root.className = 'first-intro';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-labelledby', 'firstIntroTitle');
    root.setAttribute('aria-describedby', 'firstIntroLede');
    root.innerHTML = `
        <canvas class="intro-sparks" aria-hidden="true"></canvas>
        <div class="intro-tunnel" aria-hidden="true"></div>
        <div class="intro-captions" aria-hidden="true"><span>ההקפות</span><span>הריקודים</span><span>השמחה</span></div>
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
            <ul class="intro-features">
                <li>מסודר לפי אירוע ותאריך עברי</li>
                <li>חיפוש חכם ומציאת התמונות שלך</li>
                <li>מצגת ומסך גדול לאולם</li>
            </ul>
            <button type="button" class="intro-enter" data-intro-close data-intro-enter>
                <span>כניסה לגלריה</span>
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12H5M11 18l-6-6 6-6"/></svg>
            </button>
        </div>
        <canvas class="intro-fx" aria-hidden="true"></canvas>`;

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

// --- המנהרה: תמונות מהגלריה שעפות לעבר הצופה ----------------------------------
// התמונות מהפסיפס ומהרשת, אם כבר נטענו; אחרת מסגרות בגוני זהב וים.
function gallerySources() {
    const seen = new Set();
    const sources = [];
    document.querySelectorAll('#heroMosaic img, #photosGrid img').forEach(image => {
        const src = image.currentSrc || image.src;
        if (src && image.complete && image.naturalWidth > 0 && !seen.has(src)) {
            seen.add(src);
            sources.push(src);
        }
    });
    return sources;
}

const TUNNEL_TINTS = [
    'linear-gradient(135deg, #1d4f5e, #0f2f38)',
    'linear-gradient(135deg, #6a4a1c, #2c2010)',
    'linear-gradient(135deg, #24405e, #111f30)',
    'linear-gradient(135deg, #3d5a3a, #172414)',
    'linear-gradient(135deg, #5e2f24, #24110c)'
];

function buildTunnel(tunnel) {
    const sources = gallerySources();
    const count = 26;
    for (let i = 0; i < count; i++) {
        const frameElement = document.createElement('span');
        frameElement.className = 'tunnel-frame';
        // מחוץ למרכז, כדי שהמסגרות יחלפו לצדדים ולא ייכנסו לצופה בפנים.
        const angle = (i / count) * Math.PI * 2 + Math.random() * 0.4;
        const radius = 22 + Math.random() * 26;
        frameElement.style.setProperty('--x', `${(Math.cos(angle) * radius).toFixed(1)}vw`);
        frameElement.style.setProperty('--y', `${(Math.sin(angle) * radius * 0.75).toFixed(1)}vh`);
        frameElement.style.setProperty('--r', `${((Math.random() - 0.5) * 24).toFixed(1)}deg`);
        frameElement.style.setProperty('--w', `${(12 + Math.random() * 10).toFixed(1)}vmin`);
        frameElement.style.setProperty('--d', `${(1250 + i * 52 + Math.random() * 60).toFixed(0)}ms`);
        const source = sources.length ? sources[i % sources.length] : '';
        if (source) frameElement.style.backgroundImage = `url("${source.replace(/"/g, '%22')}")`;
        else frameElement.style.backgroundImage = TUNNEL_TINTS[i % TUNNEL_TINTS.length];
        tunnel.appendChild(frameElement);
    }
}

// --- הצמצם, ההבזק והכותרת מניצוצות (קנבס אחד מעל הבמה) ------------------------
// ציר הזמן (באלפיות שנייה מתחילת הפתיח). את אותם זמנים משקפים העיכובים ב-aurora.css.
const APERTURE_START = 500;
const APERTURE_END = 1700;
const WARP_START = 1400;
const WARP_END = 4200;
const PARTICLES_AT = 3900;
const PARTICLES_FADE = 6300;
const HAKAFOT_START = 6100;
const HAKAFOT_END = 8400;
const FIREWORKS = [8400, 9100, 9600, 10200, 10800];
const FX_END = 12500;

const clamp01 = value => Math.min(1, Math.max(0, value));
const easeInOutCubic = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeOutExpo = t => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t));

// נקודות היעד של הניצוצות: כל שורת כותרת מצוירת על קנבס נסתר באותו מקום,
// בגופן ובגודל שלה, ונדגמת כל כמה פיקסלים.
function sampleTitle(overlay, width, height) {
    const lines = Array.from(overlay.querySelectorAll('.intro-line'));
    const buffer = document.createElement('canvas');
    buffer.width = Math.max(1, Math.round(width));
    buffer.height = Math.max(1, Math.round(height));
    const context = buffer.getContext('2d', { willReadFrequently: true });
    if (!context || !lines.length) return [];
    const overlayRect = overlay.getBoundingClientRect();
    const points = [];
    for (const line of lines) {
        const rect = line.getBoundingClientRect();
        if (!rect.width) continue;
        const style = getComputedStyle(line);
        const fontSize = Number.parseFloat(style.fontSize) || 64;
        context.clearRect(0, 0, buffer.width, buffer.height);
        context.font = `${style.fontWeight} ${fontSize}px ${style.fontFamily}`;
        context.direction = 'rtl';
        context.textAlign = 'center';
        context.textBaseline = 'middle';
        context.fillStyle = '#fff';
        const centerX = rect.left - overlayRect.left + rect.width / 2;
        const centerY = rect.top - overlayRect.top + rect.height / 2;
        context.fillText(line.textContent, centerX, centerY);
        const step = Math.max(3, Math.round(fontSize / 22));
        const x0 = Math.max(0, Math.floor(rect.left - overlayRect.left - fontSize));
        const y0 = Math.max(0, Math.floor(rect.top - overlayRect.top - fontSize * 0.3));
        const w = Math.min(buffer.width - x0, Math.ceil(rect.width + fontSize * 2));
        const h = Math.min(buffer.height - y0, Math.ceil(rect.height + fontSize * 0.6));
        if (w <= 0 || h <= 0) continue;
        const data = context.getImageData(x0, y0, w, h).data;
        const gold = line.classList.contains('intro-line-b');
        for (let y = 0; y < h; y += step) {
            for (let x = 0; x < w; x += step) {
                if (data[(y * w + x) * 4 + 3] > 140) points.push({ x: x0 + x, y: y0 + y, gold });
            }
        }
    }
    // תקרה, כדי שגם מסך ענק יישאר חלק.
    const max = 2600;
    if (points.length <= max) return points;
    const ratio = points.length / max;
    return Array.from({ length: max }, (_, i) => points[Math.floor(i * ratio)]);
}

const GOLD_SPARKS = ['#FBE7B5', '#E2B866', '#F6D58E', '#C99A48', '#FFF3D1'];
const WHITE_SPARKS = ['#FFFFFF', '#F4F1EA', '#FFF6DC', '#E8E2D4'];

// --- הקפות: שבעה כדורי אור שמקיפים את הכותרת, ואז מתפוצצים לזיקוקים ------
const HAKAFOT_COUNT = 7;
const FIREWORK_COLORS = ['#FBE7B5', '#E2B866', '#FFF6DC', '#8FD3E8', '#F6D58E', '#FFFFFF'];

function makeBurst(x, y, size) {
    const sparks = [];
    const count = Math.round(46 * size);
    const color = FIREWORK_COLORS[Math.floor(Math.random() * FIREWORK_COLORS.length)];
    for (let i = 0; i < count; i++) {
        const angle = (i / count) * Math.PI * 2 + Math.random() * 0.2;
        const speed = (1.6 + Math.random() * 2.6) * size;
        sparks.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, life: 0, color: Math.random() < 0.25 ? '#FFFFFF' : color });
    }
    return sparks;
}

function startFx(canvas, overlay) {
    const context = canvas.getContext('2d');
    if (!context) return () => {};
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    let width = 0;
    let height = 0;
    function resize() {
        width = canvas.clientWidth;
        height = canvas.clientHeight;
        canvas.width = Math.round(width * ratio);
        canvas.height = Math.round(height * ratio);
        context.setTransform(ratio, 0, 0, ratio, 0, 0);
    }
    resize();
    const started = performance.now();
    let particles = null;
    let frameId = 0;
    let titleBox = null;
    let fireworks = [];
    let lastTick = 0;
    const firedBursts = new Set();
    const warpStars = Array.from({ length: 220 }, () => ({
        angle: Math.random() * Math.PI * 2,
        depth: Math.random(),
        speed: 0.35 + Math.random() * 0.9
    }));

    function readTitleBox() {
        const title = overlay.querySelector('.intro-title');
        if (!title) return null;
        const rect = title.getBoundingClientRect();
        const base = overlay.getBoundingClientRect();
        return { cx: rect.left - base.left + rect.width / 2, cy: rect.top - base.top + rect.height / 2, rx: rect.width / 2 + 40, ry: rect.height / 2 + 34 };
    }

    // מנהרת אור: כוכבים שנמתחים לפסים מהמרכז החוצה, כמו מעבר למהירות האור
    function drawWarp(t) {
        const k = clamp01((t - WARP_START) / (WARP_END - WARP_START));
        const intensity = Math.sin(k * Math.PI);
        const cx = width / 2;
        const cy = height / 2;
        const reach = Math.hypot(width, height) / 2;
        context.save();
        context.globalCompositeOperation = 'lighter';
        context.lineCap = 'round';
        for (const star of warpStars) {
            star.depth += star.speed * 0.018 * (0.4 + intensity * 1.6);
            if (star.depth > 1) {
                star.depth -= 1;
                star.angle = Math.random() * Math.PI * 2;
            }
            const r1 = Math.pow(star.depth, 2.2) * reach;
            const r0 = Math.max(0, r1 - (12 + intensity * 120) * star.depth);
            const cos = Math.cos(star.angle);
            const sin = Math.sin(star.angle);
            context.strokeStyle = `rgba(251, 231, 181, ${(0.15 + star.depth * 0.75) * intensity})`;
            context.lineWidth = 0.6 + star.depth * 2;
            context.beginPath();
            context.moveTo(cx + cos * r0, cy + sin * r0);
            context.lineTo(cx + cos * r1, cy + sin * r1);
            context.stroke();
        }
        context.restore();
    }

    function orbPosition(index, t) {
        const k = clamp01((t - HAKAFOT_START) / (HAKAFOT_END - HAKAFOT_START));
        // מתחילים לאט, מאיצים, ומתכנסים מעט לקראת הפיצוץ
        const turns = easeInOutCubic(k) * 1.75;
        const angle = -Math.PI / 2 + (index / HAKAFOT_COUNT) * Math.PI * 2 + turns * Math.PI * 2;
        const pull = 1 - 0.12 * easeInOutCubic(k);
        return {
            x: titleBox.cx + Math.cos(angle) * titleBox.rx * pull,
            y: titleBox.cy + Math.sin(angle) * titleBox.ry * pull
        };
    }

    function drawHakafot(t) {
        if (!titleBox) titleBox = readTitleBox();
        if (!titleBox) return;
        const appear = clamp01((t - HAKAFOT_START) / 400);
        context.save();
        context.globalCompositeOperation = 'lighter';
        for (let i = 0; i < HAKAFOT_COUNT; i++) {
            // שובל: כמה מיקומים קודמים, דוהים
            for (let trail = 10; trail >= 0; trail--) {
                const { x, y } = orbPosition(i, t - trail * 22);
                const alpha = appear * (1 - trail / 11) * (trail === 0 ? 1 : 0.45);
                const size = trail === 0 ? 5 : 3.2 * (1 - trail / 12);
                const glow = context.createRadialGradient(x, y, 0, x, y, size * 4);
                glow.addColorStop(0, `rgba(255, 248, 225, ${alpha})`);
                glow.addColorStop(0.35, `rgba(240, 200, 120, ${alpha * 0.7})`);
                glow.addColorStop(1, 'rgba(226, 184, 102, 0)');
                context.fillStyle = glow;
                context.beginPath();
                context.arc(x, y, size * 4, 0, Math.PI * 2);
                context.fill();
            }
        }
        context.restore();
    }

    function launchBursts(t) {
        FIREWORKS.forEach((at, index) => {
            if (t < at || firedBursts.has(at)) return;
            firedBursts.add(at);
            if (index === 0 && titleBox) {
                // סוף ההקפות: כל כדור מתפוצץ במקומו
                for (let i = 0; i < HAKAFOT_COUNT; i++) {
                    const { x, y } = orbPosition(i, HAKAFOT_END);
                    fireworks.push(...makeBurst(x, y, 0.8));
                }
                return;
            }
            const x = width * (0.15 + Math.random() * 0.7);
            const y = height * (0.12 + Math.random() * 0.3);
            fireworks.push(...makeBurst(x, y, 1 + Math.random() * 0.5));
        });
    }

    function drawFireworks(delta) {
        if (!fireworks.length) return;
        const step = Math.min(delta, 50) / 16.7;
        context.save();
        context.globalCompositeOperation = 'lighter';
        fireworks = fireworks.filter(spark => {
            spark.life += delta / 1500;
            if (spark.life >= 1) return false;
            spark.vx *= Math.pow(0.965, step);
            spark.vy = spark.vy * Math.pow(0.965, step) + 0.045 * step;
            spark.x += spark.vx * step;
            spark.y += spark.vy * step;
            const alpha = (1 - spark.life) * (0.75 + 0.25 * Math.sin(spark.life * 40));
            context.globalAlpha = Math.max(0, alpha);
            context.fillStyle = spark.color;
            const size = 2.4 * (1 - spark.life * 0.6);
            context.fillRect(spark.x - size / 2, spark.y - size / 2, size, size);
            return true;
        });
        context.restore();
    }

    function buildParticles() {
        const cx = width / 2;
        const cy = height / 2;
        const reach = Math.hypot(width, height) / 2;
        particles = sampleTitle(overlay, width, height).map(point => {
            const angle = Math.random() * Math.PI * 2;
            const distance = reach * (0.15 + Math.random() * 0.9);
            const palette = point.gold ? GOLD_SPARKS : WHITE_SPARKS;
            return {
                sx: cx + Math.cos(angle) * distance,
                sy: cy + Math.sin(angle) * distance,
                tx: point.x,
                ty: point.y,
                swirl: (Math.random() - 0.5) * 2,
                // מימין לשמאל, כמו הקריאה
                start: PARTICLES_AT + (1 - point.x / Math.max(1, width)) * 800 + Math.random() * 300,
                size: 1 + Math.random() * 1.8,
                color: palette[Math.floor(Math.random() * palette.length)]
            };
        });
    }

    function drawAperture(open, t) {
        const cx = width / 2;
        const cy = height / 2;
        const reach = Math.hypot(width, height) / 2 * 1.08;
        const radius = open * reach;
        if (radius >= reach) return;
        const turn = (1 - open) * 1.25;
        const vertices = Array.from({ length: 6 }, (_, i) => {
            const angle = turn + (i * Math.PI) / 3;
            return [cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius];
        });
        const shade = context.createRadialGradient(cx, cy, radius, cx, cy, reach);
        shade.addColorStop(0, '#20252c');
        shade.addColorStop(0.4, '#11151a');
        shade.addColorStop(1, '#050709');
        context.save();
        context.beginPath();
        context.rect(0, 0, width, height);
        context.moveTo(vertices[0][0], vertices[0][1]);
        for (let i = 1; i < 6; i++) context.lineTo(vertices[i][0], vertices[i][1]);
        context.closePath();
        context.fillStyle = shade;
        context.fill('evenodd');
        // קצות הלהבים: קו זהב דק מכל קודקוד, בכיוון הצלע הבאה
        context.lineWidth = 1.4;
        for (let i = 0; i < 6; i++) {
            const [x1, y1] = vertices[i];
            const [x2, y2] = vertices[(i + 1) % 6];
            const dx = x2 - x1;
            const dy = y2 - y1;
            const length = Math.hypot(dx, dy) || 1;
            const gradient = context.createLinearGradient(x1, y1, x1 + (dx / length) * reach * 2, y1 + (dy / length) * reach * 2);
            gradient.addColorStop(0, 'rgba(240, 205, 140, .75)');
            gradient.addColorStop(1, 'rgba(240, 205, 140, 0)');
            context.strokeStyle = gradient;
            context.beginPath();
            context.moveTo(x1, y1);
            context.lineTo(x1 + (dx / length) * reach * 2, y1 + (dy / length) * reach * 2);
            context.stroke();
        }
        context.restore();
        // הניצוץ שבמרכז, לפני שהצמצם נפתח
        if (t < APERTURE_START + 200) {
            const pulse = 0.6 + 0.4 * Math.sin(t / 60);
            const size = 4 + (t / APERTURE_START) * 22 * pulse;
            const glow = context.createRadialGradient(cx, cy, 0, cx, cy, size * 3);
            glow.addColorStop(0, 'rgba(255, 248, 225, 1)');
            glow.addColorStop(0.3, 'rgba(240, 200, 120, .8)');
            glow.addColorStop(1, 'rgba(226, 184, 102, 0)');
            context.fillStyle = glow;
            context.beginPath();
            context.arc(cx, cy, size * 3, 0, Math.PI * 2);
            context.fill();
        }
    }

    function tick(now) {
        const t = now - started;
        const delta = lastTick ? now - lastTick : 16.7;
        lastTick = now;
        context.clearRect(0, 0, width, height);

        if (t >= WARP_START && t < WARP_END) drawWarp(t);
        if (t >= HAKAFOT_START && t < HAKAFOT_END) drawHakafot(t);
        launchBursts(t);
        drawFireworks(delta);

        // הכותרת מניצוצות
        if (!particles && t >= PARTICLES_AT - 150) buildParticles();
        if (particles && t < PARTICLES_FADE + 700) {
            const fade = t > PARTICLES_FADE ? 1 - (t - PARTICLES_FADE) / 700 : 1;
            context.save();
            context.globalCompositeOperation = 'lighter';
            for (const p of particles) {
                const local = clamp01((t - p.start) / 1500);
                if (local <= 0) continue;
                const eased = easeOutExpo(local);
                const wobble = (1 - eased) * 90 * p.swirl;
                const x = p.sx + (p.tx - p.sx) * eased + Math.sin(local * 6 + p.swirl) * wobble;
                const y = p.sy + (p.ty - p.sy) * eased + Math.cos(local * 6) * wobble * 0.5;
                const twinkle = local >= 1 ? 0.7 + 0.3 * Math.sin(t / 90 + p.tx) : 1;
                context.globalAlpha = Math.max(0, fade * twinkle * Math.min(1, local * 3));
                context.fillStyle = p.color;
                const size = p.size * (local < 1 ? 1.4 - local * 0.4 : 1);
                context.fillRect(x - size / 2, y - size / 2, size, size);
            }
            context.restore();
        }

        // ההבזק של המצלמה
        if (t >= APERTURE_START - 40 && t < APERTURE_START + 520) {
            const k = (t - APERTURE_START + 40) / 560;
            context.fillStyle = `rgba(255, 250, 235, ${Math.max(0, 0.95 * (1 - k) * (1 - k))})`;
            context.fillRect(0, 0, width, height);
        }

        // גל ההדף
        if (t >= APERTURE_START && t < APERTURE_START + 1100) {
            const k = (t - APERTURE_START) / 1100;
            const reach = Math.hypot(width, height) / 2;
            context.save();
            context.strokeStyle = `rgba(240, 205, 140, ${0.7 * (1 - k)})`;
            context.lineWidth = 2 + 10 * (1 - k);
            context.beginPath();
            context.arc(width / 2, height / 2, easeOutExpo(k) * reach, 0, Math.PI * 2);
            context.stroke();
            context.restore();
        }

        // הצמצם
        if (t < APERTURE_END) {
            const open = t < APERTURE_START ? 0 : easeInOutCubic(clamp01((t - APERTURE_START) / (APERTURE_END - APERTURE_START)));
            drawAperture(open, t);
        }

        if (t < FX_END) frameId = window.requestAnimationFrame(tick);
        else context.clearRect(0, 0, width, height);
    }
    frameId = window.requestAnimationFrame(tick);
    window.addEventListener('resize', resize);
    return () => {
        window.cancelAnimationFrame(frameId);
        window.removeEventListener('resize', resize);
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
    let stopFx = () => {};
    if (motion) {
        buildTunnel(overlay.querySelector('.intro-tunnel'));
        stopFx = startFx(overlay.querySelector('.intro-fx'), overlay);
    }

    // הכפתור הראשי מקבל פוקוס כשהוא מופיע (אחרי שהכותרת נחשפה).
    const enter = overlay.querySelector('[data-intro-enter]');
    const focusTimer = window.setTimeout(() => enter.focus({ preventScroll: true }), motion ? 8900 : 50);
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
            stopFx();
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
