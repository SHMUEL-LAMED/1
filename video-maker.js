// video-maker.js — סרטון מתמונות האלבום: ההיגיון הטהור, בלי DOM.
//
// "צור סרטון" בעמוד האירוע ובסרגל הבחירה המרובה בונה סרטון מהתמונות, עם
// תנועת מצלמה עדינה על כל תמונה (Ken Burns), מעברים מעוצבים ביניהן, שקופית
// פתיחה וסיום עם שם האירוע, והלוגו של הגלריה (brand-mark.js) בפינה.
//
// הסרטון נוצר כולו בדפדפן: Canvas מצייר כל פריים, ו-MediaRecorder מקליט אותו
// (video-maker-ui.js). כאן רק ההחלטות: האפשרויות, מה נכנס, ציר הזמן (איזו
// שקופית מוצגת בכל רגע ואיזה מעבר רץ), עקומות ההאצה ותנועת המצלמה — כולן
// דטרמיניסטיות לפי זרע, כך שהתצוגה המקדימה וההקלטה זהות. הבדיקות
// ב-video-maker.test.mjs.
import { pickPosterSource, variantEntry, isVideoLikeRecord } from './media-variants.js';
import { compareCaptureAsc } from './capture-date.js';

export const VIDEO_PREFS_KEY = 'simchat-gallery-video-maker';

// המעברים. 'mix' בוחר מעבר שונה לכל צמד שקופיות, לפי הזרע.
export const VIDEO_TRANSITIONS = Object.freeze([
    { id: 'mix', label: 'מגוון (מומלץ)' },
    { id: 'crossfade', label: 'עמעום רך' },
    { id: 'zoom', label: 'צלילה פנימה' },
    { id: 'slide', label: 'החלקה' },
    { id: 'wipe', label: 'מחיקה אלכסונית' },
    { id: 'circle', label: 'פתיחת עדשה' },
    { id: 'blinds', label: 'תריסים' },
    { id: 'blur', label: 'טשטוש ומיקוד' },
    { id: 'flash', label: 'הבזק אור' },
    { id: 'pixelate', label: 'פסיפס' },
    { id: 'split', label: 'פיצול מהמרכז' },
    { id: 'cube', label: 'קובייה מסתובבת' },
    { id: 'lightleak', label: 'אור דולף' },
    { id: 'spin', label: 'סחרור' },
    { id: 'diamond', label: 'יהלום' },
    { id: 'glide', label: 'דפדוף אנכי' }
]);
export const TRANSITION_IDS = Object.freeze(VIDEO_TRANSITIONS.map(item => item.id).filter(id => id !== 'mix'));

export const VIDEO_ASPECTS = Object.freeze({
    landscape: { label: 'רוחב 16:9', width: 1280, height: 720 },
    portrait: { label: 'סטורי 9:16', width: 720, height: 1280 },
    square: { label: 'ריבוע 1:1', width: 1080, height: 1080 }
});

// איכות: רגילה (720p) או Full HD (1080p). בריבוע — 1080 בשתיהן.
export const VIDEO_QUALITIES = Object.freeze({
    standard: { label: 'רגילה (720p)', scale: 1 },
    hd: { label: 'Full HD ‏(1080p)', scale: 1.5 }
});

// סדר התמונות בסרטון.
export const VIDEO_ORDERS = Object.freeze({
    chronological: { label: 'לפי זמן הצילום' },
    reverse: { label: 'מהחדשה לישנה' },
    shuffle: { label: 'מעורבב' }
});

// גודל הפריים לפי הפורמט והאיכות; מספרים זוגיים (נדרש ל-H.264).
export function videoSize(rawOptions) {
    const options = normalizeVideoOptions(rawOptions);
    const aspect = VIDEO_ASPECTS[options.aspect];
    const shortest = Math.min(aspect.width, aspect.height);
    const scale = Math.min(VIDEO_QUALITIES[options.quality].scale, 1080 / shortest);
    const even = value => Math.round(value * scale / 2) * 2;
    return { width: even(aspect.width), height: even(aspect.height) };
}

export const VIDEO_THEMES = Object.freeze({
    gold: { label: 'זהב לילי', background: '#0B0D1A', accent: '#E2B866', ink: '#FFF4DC', glow: 'rgba(226, 184, 102, 0.35)' },
    royal: { label: 'כחול מלכותי', background: '#081232', accent: '#8FB5FF', ink: '#EEF3FF', glow: 'rgba(110, 150, 255, 0.35)' },
    ivory: { label: 'שנהב', background: '#F4EEE2', accent: '#9A6A26', ink: '#2A2118', glow: 'rgba(154, 106, 38, 0.25)' },
    emerald: { label: 'אזמרגד', background: '#05140F', accent: '#5FD3A2', ink: '#E9FFF5', glow: 'rgba(95, 211, 162, 0.32)' },
    silver: { label: 'כסף ושיש', background: '#0E1014', accent: '#C9D2DE', ink: '#F7F9FC', glow: 'rgba(201, 210, 222, 0.30)' },
    stone: { label: 'אבן ירושלמית', background: '#1C1610', accent: '#E8C98F', ink: '#FFF6E6', glow: 'rgba(232, 201, 143, 0.35)' }
});

// "מראה" — שכבת צבע ואווירה מעל כל הסרטון (מצויר על הבמה בסוף כל פריים).
export const VIDEO_LOOKS = Object.freeze({
    clean: { label: 'נקי וחד' },
    cinematic: { label: 'קולנועי (פסים, וינייט וגרעין)' },
    warm: { label: 'חם וזוהר' },
    vintage: { label: 'סרט ישן' },
    noir: { label: 'שחור־לבן אמנותי' }
});

// הגדרות הצבע של כל מראה, לציור: מסנן CSS ל-Canvas, וינייט (0–1), גרעין (0–1),
// פסי קולנוע (חלק מהגובה), זוהר (0–1), וריצוד בהירות של סרט ישן.
export const LOOK_STYLES = Object.freeze({
    clean: { filter: 'none', vignette: 0, grain: 0, letterbox: 0, bloom: 0, flicker: 0 },
    cinematic: { filter: 'contrast(1.12) saturate(1.08)', vignette: 0.55, grain: 0.06, letterbox: 0.1, bloom: 0, flicker: 0 },
    warm: { filter: 'saturate(1.18) sepia(0.18) brightness(1.04)', vignette: 0.35, grain: 0.02, letterbox: 0, bloom: 0.22, flicker: 0 },
    vintage: { filter: 'sepia(0.55) contrast(1.08) saturate(0.85)', vignette: 0.7, grain: 0.12, letterbox: 0, bloom: 0, flicker: 0.04 },
    noir: { filter: 'grayscale(1) contrast(1.22) brightness(1.03)', vignette: 0.6, grain: 0.08, letterbox: 0, bloom: 0, flicker: 0 }
});

export const SLIDE_SECONDS_OPTIONS = Object.freeze([2, 3, 4, 5, 6]);
// קולאז': אחרי כל COLLAGE_EVERY תמונות בודדות — שקופית אחת עם COLLAGE_SIZE תמונות יחד.
export const COLLAGE_EVERY = 4;
export const COLLAGE_SIZE = 3;
export const COLLAGE_SECONDS_FACTOR = 1.5;
// סנכרון לקצב: הטווח שבו הקצב נחשב אמין.
export const BPM_MIN = 60;
export const BPM_MAX = 200;
export const BEAT_OFFSET_MAX_MS = 4000;
export const TRANSITION_SECONDS = 0.9;
export const TITLE_SECONDS = 3.2;
export const OUTRO_SECONDS = 2.6;
export const VIDEO_FPS = 30;
export const VIDEO_MAX_ITEMS = 120;

export const DEFAULT_VIDEO_OPTIONS = Object.freeze({
    transition: 'mix',
    aspect: 'landscape',
    theme: 'gold',
    slideSeconds: 4,
    kenBurns: true,
    titleCard: true,
    captions: true,
    logo: true,
    quality: 'hd',
    order: 'chronological',
    look: 'cinematic',
    collage: true,
    beatSync: true,
    bpm: 0,
    beatOffset: 0
});

export function normalizeVideoOptions(raw) {
    const source = raw && typeof raw === 'object' ? raw : {};
    const transition = VIDEO_TRANSITIONS.some(item => item.id === source.transition) ? source.transition : DEFAULT_VIDEO_OPTIONS.transition;
    const aspect = Object.hasOwn(VIDEO_ASPECTS, source.aspect) ? source.aspect : DEFAULT_VIDEO_OPTIONS.aspect;
    const theme = Object.hasOwn(VIDEO_THEMES, source.theme) ? source.theme : DEFAULT_VIDEO_OPTIONS.theme;
    const seconds = Number(source.slideSeconds);
    const slideSeconds = SLIDE_SECONDS_OPTIONS.includes(seconds) ? seconds : DEFAULT_VIDEO_OPTIONS.slideSeconds;
    const quality = Object.hasOwn(VIDEO_QUALITIES, source.quality) ? source.quality : DEFAULT_VIDEO_OPTIONS.quality;
    const order = Object.hasOwn(VIDEO_ORDERS, source.order) ? source.order : DEFAULT_VIDEO_OPTIONS.order;
    const look = Object.hasOwn(VIDEO_LOOKS, source.look) ? source.look : DEFAULT_VIDEO_OPTIONS.look;
    const flag = (key) => (typeof source[key] === 'boolean' ? source[key] : DEFAULT_VIDEO_OPTIONS[key]);
    const bpmRaw = Number(source.bpm);
    const bpm = bpmRaw >= BPM_MIN && bpmRaw <= BPM_MAX ? Math.round(bpmRaw * 100) / 100 : 0;
    const offsetRaw = Number(source.beatOffset);
    const beatOffset = bpm && offsetRaw > 0 ? Math.min(BEAT_OFFSET_MAX_MS, Math.round(offsetRaw)) : 0;
    return {
        transition, aspect, theme, slideSeconds,
        kenBurns: flag('kenBurns'),
        titleCard: flag('titleCard'),
        captions: flag('captions'),
        logo: flag('logo'),
        quality, order, look,
        collage: flag('collage'),
        beatSync: flag('beatSync'),
        bpm, beatOffset
    };
}

// הקצב שהסרטון נצמד אליו (שניות לפעמה), או 0 כשאין סנכרון.
export function beatSeconds(rawOptions) {
    const options = normalizeVideoOptions(rawOptions);
    return options.beatSync && options.bpm ? 60 / options.bpm : 0;
}

function secureUrl(value) {
    const url = String(value ?? '').trim();
    return /^https:\/\//i.test(url) ? url : '';
}

function safeId(value) {
    return String(value ?? '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 120);
}

// המקור לשקופית: התצוגה הבינונית (1280px) — חדה מספיק ל-720p ו-1080 בריבוע,
// וקלה בהרבה מהמקור; בלעדיה המקור. סרטון — הפוסטר שלו (תמונה, לא הסרטון).
// preferOriginal (יצירה בענן): קובץ המקור השמור בענן באיכות מלאה, והתצוגה הבינונית רק כגיבוי.
export function pickVideoSource(record, sanitize = secureUrl, { preferOriginal = false } = {}) {
    if (isVideoLikeRecord(record)) return pickPosterSource(record, sanitize);
    if (preferOriginal) return sanitize(record?.url) || variantEntry(record, 'medium')?.url || '';
    return variantEntry(record, 'medium')?.url || sanitize(record?.url);
}

// הפריטים שייכנסו לסרטון: בלי כפילויות, לפי סדר הצילום, רק מי שיש לו תמונה,
// ועד max. skipped — בלי תמונה; truncated — מה שנחתך בתקרה.
// order: chronological (ברירת מחדל), reverse — מהחדשה, shuffle — מעורבב באופן קבוע
// (אותן תמונות → אותו סדר, כך שהתצוגה המקדימה והסרטון מהענן זהים).
export function prepareVideoItems(records, { sanitize = secureUrl, max = VIDEO_MAX_ITEMS, preferOriginal = false, order = 'chronological' } = {}) {
    const seen = new Set();
    const list = [];
    for (const record of Array.isArray(records) ? records : []) {
        const id = safeId(record?.id);
        if (!id || seen.has(id)) continue;
        seen.add(id);
        list.push(record);
    }
    list.sort(compareCaptureAsc);
    const items = [];
    let skipped = 0;
    for (const record of list) {
        const src = pickVideoSource(record, sanitize, { preferOriginal });
        if (!src) { skipped += 1; continue; }
        const caption = String(record?.caption ?? '').replace(/\s+/g, ' ').trim();
        const title = String(record?.title ?? '').replace(/\s+/g, ' ').trim();
        items.push({ id: safeId(record.id), src, caption: caption || title });
    }
    if (order === 'reverse') items.reverse();
    else if (order === 'shuffle') {
        const random = seededRandom(hashSeed(items.map(item => item.id).join(',')));
        for (let index = items.length - 1; index > 0; index -= 1) {
            const swap = Math.floor(random() * (index + 1));
            [items[index], items[swap]] = [items[swap], items[index]];
        }
    }
    const truncated = Math.max(0, items.length - max);
    return { items: items.slice(0, max), skipped, truncated };
}

// --- זרע ומספרים אקראיים דטרמיניסטיים ---

export function hashSeed(text) {
    let hash = 2166136261;
    for (const char of String(text ?? '')) {
        hash ^= char.codePointAt(0);
        hash = Math.imul(hash, 16777619);
    }
    return hash >>> 0;
}

// mulberry32: מהיר, קטן ודטרמיניסטי.
export function seededRandom(seed) {
    let state = seed >>> 0;
    return () => {
        state = (state + 0x6D2B79F5) >>> 0;
        let t = state;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

// --- עקומות האצה ---

export const clamp01 = value => Math.min(1, Math.max(0, Number(value) || 0));
export const easeInOutCubic = t => {
    const x = clamp01(t);
    return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
};
export const easeOutExpo = t => {
    const x = clamp01(t);
    return x === 1 ? 1 : 1 - Math.pow(2, -10 * x);
};
export const easeInOutSine = t => -(Math.cos(Math.PI * clamp01(t)) - 1) / 2;

// --- תנועת המצלמה (Ken Burns) ---

// לכל שקופית: זום מ-from ל-to, ותזוזה ממרכז אחד לאחר. השקופיות מתחלפות בין
// התקרבות להתרחקות, כדי שהסרטון ינשום.
export function kenBurnsPlan(index, seed) {
    const random = seededRandom((seed ^ Math.imul(index + 1, 2654435761)) >>> 0);
    const zoomIn = index % 2 === 0;
    const near = 1.04 + random() * 0.04;
    const far = 1.14 + random() * 0.08;
    const pan = () => (random() - 0.5) * 0.12;
    return {
        fromScale: zoomIn ? near : far,
        toScale: zoomIn ? far : near,
        fromX: pan(), fromY: pan(),
        toX: pan(), toY: pan()
    };
}

export function kenBurnsAt(plan, progress, enabled = true) {
    if (!enabled) return { scale: 1, x: 0, y: 0 };
    const t = easeInOutSine(progress);
    return {
        scale: plan.fromScale + (plan.toScale - plan.fromScale) * t,
        x: plan.fromX + (plan.toX - plan.fromX) * t,
        y: plan.fromY + (plan.toY - plan.fromY) * t
    };
}

// גודל ומיקום של תמונה בגודל imageW×imageH שממלאת מסגרת frameW×frameH
// ("cover"), עם זום ותזוזה יחסית (x/y ביחידות של רוחב/גובה המסגרת).
export function coverRect(imageW, imageH, frameW, frameH, { scale = 1, x = 0, y = 0 } = {}) {
    const iw = Math.max(1, Number(imageW) || 1);
    const ih = Math.max(1, Number(imageH) || 1);
    const base = Math.max(frameW / iw, frameH / ih) * Math.max(1, scale);
    const width = iw * base;
    const height = ih * base;
    // התזוזה מוגבלת כך שהתמונה לעולם אינה חושפת את הרקע.
    const maxX = Math.max(0, (width - frameW) / 2);
    const maxY = Math.max(0, (height - frameH) / 2);
    const dx = Math.max(-maxX, Math.min(maxX, x * frameW));
    const dy = Math.max(-maxY, Math.min(maxY, y * frameH));
    return {
        x: (frameW - width) / 2 + dx,
        y: (frameH - height) / 2 + dy,
        width,
        height
    };
}

// --- ציר הזמן ---

// המעבר בין שקופית index לבאה אחריה.
export function transitionFor(options, index, seed) {
    const { transition } = normalizeVideoOptions(options);
    if (transition !== 'mix') return transition;
    // מגוון בלי חזרה על אותו מעבר פעמיים ברצף.
    const random = seededRandom((seed ^ Math.imul(index + 7, 40503)) >>> 0);
    const previous = index > 0 ? transitionFor(options, index - 1, seed) : '';
    let pick = TRANSITION_IDS[Math.floor(random() * TRANSITION_IDS.length)];
    if (pick === previous) pick = TRANSITION_IDS[(TRANSITION_IDS.indexOf(pick) + 1) % TRANSITION_IDS.length];
    return pick;
}

// סדר השקופיות של התמונות: בודדות, ואחרי כל COLLAGE_EVERY — קולאז' של
// COLLAGE_SIZE תמונות (רק כשנשארו מספיק תמונות). לא תלוי בזרע, כך שאורך
// הסרטון ידוע מראש (המוזיקה נחתכת לפיו לפני השליחה).
export function photoSlidePlan(count, collage = true) {
    const total = Math.max(0, Math.trunc(Number(count)) || 0);
    const plan = [];
    let singles = 0;
    for (let index = 0; index < total;) {
        if (collage && singles >= COLLAGE_EVERY && total - index >= COLLAGE_SIZE) {
            plan.push({ kind: 'collage', items: Array.from({ length: COLLAGE_SIZE }, (_, offset) => index + offset) });
            index += COLLAGE_SIZE;
            singles = 0;
        } else {
            plan.push({ kind: 'photo', item: index });
            index += 1;
            singles += 1;
        }
    }
    return plan;
}

// היחידה שהמעברים נצמדים אליה: פעמה אחת, או שתיים בשיר מהיר (פחות מ-0.4 שנ' לפעמה).
export function beatUnit(beat) {
    if (!(beat > 0)) return 0;
    return beat < 0.4 ? beat * 2 : beat;
}

// הנקודה הקרובה על רשת הפעמות (offset + k·unit) שאינה מוקדמת מ-minimum.
export function snapToBeat(time, unit, offset = 0, minimum = -Infinity) {
    if (!(unit > 0)) return time;
    let k = Math.round((time - offset) / unit);
    let snapped = offset + k * unit;
    while (snapped < minimum - 1e-9) { k += 1; snapped = offset + k * unit; }
    return snapped;
}

// השקופיות של הסרטון: פתיחה (אם נבחרה), התמונות (וקולאז'ים), וסיום. כל שקופית
// מתחילה TRANSITION_SECONDS לפני שהקודמת מסתיימת — זה זמן המעבר. בסנכרון לקצב
// כל מעבר מתחיל בדיוק על פעמה של המוזיקה.
export function buildTimeline(itemCount, rawOptions = {}, seed = 1) {
    const options = normalizeVideoOptions(rawOptions);
    const count = Math.max(0, Math.trunc(Number(itemCount)) || 0);
    const slides = [];
    if (count && options.titleCard) slides.push({ kind: 'title', seconds: TITLE_SECONDS });
    for (const entry of photoSlidePlan(count, options.collage)) {
        const seconds = entry.kind === 'collage' ? options.slideSeconds * COLLAGE_SECONDS_FACTOR : options.slideSeconds;
        slides.push({ ...entry, seconds });
    }
    if (count && options.titleCard) slides.push({ kind: 'outro', seconds: OUTRO_SECONDS });

    const unit = beatUnit(beatSeconds(options));
    const offset = options.beatOffset / 1000;
    let cursor = 0;
    const timeline = slides.map((slide, index) => {
        const start = cursor;
        const last = index === slides.length - 1;
        let seconds = slide.seconds;
        if (!last) {
            let next = start + seconds - TRANSITION_SECONDS;
            // המעבר הבא על פעמה; לפחות שנייה וחצי של שקופית לפני שהוא מתחיל.
            if (unit) next = snapToBeat(next, unit, offset, start + 1.5);
            seconds = next - start + TRANSITION_SECONDS;
            cursor = next;
        }
        return { ...slide, seconds, index, start, end: start + seconds, transition: last ? null : transitionFor(options, index, seed) };
    });
    const duration = timeline.length ? timeline[timeline.length - 1].end : 0;
    return { slides: timeline, duration, options, beat: beatSeconds(options), beatOffset: offset };
}

// "דופק" קטן בכל פעמה: 1 ברגע הפעמה ודועך במהירות. 0 בלי סנכרון.
export function beatPulse(time, beat, offset = 0) {
    if (!(beat > 0)) return 0;
    const since = time - offset;
    if (since < 0) return 0;
    const phase = (since % beat) / beat;
    return Math.exp(-phase * 7);
}

// --- זיהוי הקצב של המוזיקה (בדפדפן, מהשמע המפוענח) ---

// עוצמת ה"התחלות" (onsets) לאורך הזמן: אנרגיה בחלונות של hop דגימות, והעלייה
// החיובית בלוגריתם שלה. מחזיר { envelope, rate } — rate נקודות לשנייה.
export function onsetEnvelope(samples, sampleRate, hop = 512) {
    const data = samples || [];
    const step = Math.max(1, Math.trunc(hop));
    const frames = Math.floor(data.length / step);
    const energy = new Float32Array(frames);
    for (let frame = 0; frame < frames; frame += 1) {
        let sum = 0;
        const base = frame * step;
        for (let index = 0; index < step; index += 1) {
            const value = data[base + index] || 0;
            sum += value * value;
        }
        energy[frame] = Math.log1p(1000 * sum / step);
    }
    const envelope = new Float32Array(frames);
    for (let frame = 1; frame < frames; frame += 1) envelope[frame] = Math.max(0, energy[frame] - energy[frame - 1]);
    return { envelope, rate: sampleRate / step };
}

// הקצב (BPM) וזמן הפעמה הראשונה (ms) ממעטפת ההתחלות, בשיטת אוטוקורלציה.
// מעדיף קצבים סביב 120 כשיש כפילות (60/120/240). null כשאין קצב ברור.
export function estimateTempo(envelope, rate, { min = BPM_MIN + 10, max = BPM_MAX - 20 } = {}) {
    const env = envelope || [];
    if (!(rate > 0) || env.length < rate * 4) return null;
    let mean = 0;
    for (const value of env) mean += value;
    mean /= env.length;
    const centered = Float32Array.from(env, value => value - mean);
    const minLag = Math.max(1, Math.floor(rate * 60 / max));
    const maxLag = Math.ceil(rate * 60 / min);
    let best = null;
    let zero = 0;
    for (const value of centered) zero += value * value;
    if (!(zero > 0)) return null;
    for (let lag = minLag; lag <= maxLag; lag += 1) {
        let sum = 0;
        for (let index = lag; index < centered.length; index += 1) sum += centered[index] * centered[index - lag];
        // משקל עדין לקצבים "רגילים" (לוג-נורמלי סביב 120).
        const bpm = rate * 60 / lag;
        const weight = Math.exp(-0.5 * Math.pow(Math.log2(bpm / 120) / 0.9, 2));
        const score = (sum / zero) * weight;
        if (!best || score > best.score) best = { lag, score };
    }
    if (!best || best.score < 0.02) return null;
    // דיוק תת-דגימה בעזרת פרבולה סביב השיא.
    const corr = lag => {
        let sum = 0;
        for (let index = lag; index < centered.length; index += 1) sum += centered[index] * centered[index - lag];
        return sum;
    };
    const a = corr(best.lag - 1), b = corr(best.lag), c = corr(best.lag + 1);
    const shift = (a - 2 * b + c) !== 0 ? 0.5 * (a - c) / (a - 2 * b + c) : 0;
    const period = best.lag + Math.max(-0.5, Math.min(0.5, shift));
    const bpm = Math.round((rate * 60 / period) * 100) / 100;
    // הפאזה: ההיסט שבו סכום ההתחלות על הרשת הוא הגבוה ביותר.
    let bestPhase = 0, bestSum = -Infinity;
    const steps = Math.max(1, Math.round(period));
    for (let phase = 0; phase < steps; phase += 1) {
        let sum = 0;
        for (let position = phase; position < env.length; position += period) sum += env[Math.round(position)] || 0;
        if (sum > bestSum) { bestSum = sum; bestPhase = phase; }
    }
    return { bpm, offsetMs: Math.round(bestPhase / rate * 1000), confidence: Math.round(best.score * 1000) / 1000 };
}

// מה מוצג ברגע time: השקופית הנוכחית, ואם רץ מעבר — גם הבאה וההתקדמות שלו.
export function frameAt(timeline, time) {
    const slides = timeline?.slides || [];
    if (!slides.length) return null;
    const t = Math.max(0, Math.min(Number(time) || 0, timeline.duration));
    let index = slides.findIndex(slide => t < slide.end);
    if (index === -1) index = slides.length - 1;
    // ברגע החפיפה הקודמת עדיין "נוכחית" והבאה נכנסת.
    while (index > 0 && t < slides[index].start + 1e-9) index -= 1;
    const current = slides[index];
    const next = slides[index + 1];
    const local = clamp01((t - current.start) / current.seconds);
    if (next && t >= next.start) {
        return {
            current, next,
            local,
            nextLocal: clamp01((t - next.start) / next.seconds),
            transition: current.transition,
            progress: clamp01((t - next.start) / TRANSITION_SECONDS)
        };
    }
    return { current, next: null, local, nextLocal: 0, transition: null, progress: 0 };
}

// שם הקובץ: שם האירוע, בלי תווים שאסורים בשמות קבצים.
export function videoFileName(title, mimeType = 'video/webm') {
    const base = String(title ?? '').replace(/[\\/:*?"<>|\u0000-\u001F]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'סרטון';
    const extension = String(mimeType).includes('mp4') ? 'mp4' : 'webm';
    return `${base}.${extension}`;
}

// סוג ההקלטה הטוב ביותר שהדפדפן תומך בו: MP4 (ספארי, כרום חדש) נפתח בכל
// טלפון; WebM ככל הנראה בכל השאר.
export const RECORDER_TYPES = Object.freeze([
    'video/mp4;codecs=avc1.42E01F,mp4a.40.2',
    'video/mp4;codecs=avc1',
    'video/mp4',
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm'
]);

export function pickRecorderType(isSupported = () => false) {
    return RECORDER_TYPES.find(type => {
        try { return Boolean(isSupported(type)); } catch { return false; }
    }) || '';
}

export function formatDuration(seconds) {
    const total = Math.max(0, Math.round(Number(seconds) || 0));
    const minutes = Math.floor(total / 60);
    const rest = String(total % 60).padStart(2, '0');
    return `${minutes}:${rest}`;
}

// --- קיצור קובץ המוזיקה לאורך הסרטון, לפני ההעלאה ---
// MP3 ו-WAV נחתכים ישירות בבתים (בלי פענוח), כך שגם קובץ ענק הופך לכמה MB.
// הענן חותך בדיוק לאורך הסרטון ועושה עמעום; כאן משאירים מרווח קטן.
export const MUSIC_TRIM_MARGIN_SECONDS = 2;
export const VIDEO_MAX_MUSIC_BYTES = 50 * 1024 * 1024;

export function musicKind(head, name = '', type = '') {
    const bytes = head instanceof Uint8Array ? head : new Uint8Array(head || []);
    const text = (start, length) => String.fromCharCode(...bytes.subarray(start, start + length));
    if (bytes.length >= 12 && text(0, 4) === 'RIFF' && text(8, 4) === 'WAVE') return 'wav';
    if (bytes.length >= 3 && text(0, 3) === 'ID3') return 'mp3';
    if (bytes.length >= 2 && bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0 && (bytes[1] & 0x06) !== 0) return 'mp3';
    if (/audio\/(mpeg|mp3)/i.test(type) || /\.mp3$/i.test(name)) return 'mp3';
    return '';
}

// גודל תגית ID3v2 בתחילת MP3 (שם יכולה להיות תמונת אלבום גדולה) — לא נכלל בחישוב היחסי.
export function id3v2Size(head) {
    const bytes = head instanceof Uint8Array ? head : new Uint8Array(head || []);
    if (bytes.length < 10 || String.fromCharCode(bytes[0], bytes[1], bytes[2]) !== 'ID3') return 0;
    const size = ((bytes[6] & 0x7f) << 21) | ((bytes[7] & 0x7f) << 14) | ((bytes[8] & 0x7f) << 7) | (bytes[9] & 0x7f);
    return 10 + size + (bytes[5] & 0x10 ? 10 : 0);
}

// כמה בתים לשמור מ-MP3 כדי לכסות seconds (לפי משך הקובץ). מחזיר את הגודל המלא אם אין צורך לחתוך.
export function mp3TrimLength(size, audioStart, fileSeconds, seconds) {
    const total = Math.max(0, Number(size) || 0);
    const start = Math.min(total, Math.max(0, Number(audioStart) || 0));
    const length = Number(fileSeconds);
    const keep = Number(seconds) + MUSIC_TRIM_MARGIN_SECONDS;
    if (!(length > 0) || !(keep > 0) || keep >= length) return total;
    return Math.min(total, start + Math.ceil((total - start) * (keep / length)));
}

// WAV: מוצא את קטע ה-data, וכותרת מעודכנת לאורך החדש. null אם הכותרת לא מוכרת.
export function planWavTrim(head, totalSize, seconds) {
    const bytes = head instanceof Uint8Array ? head : new Uint8Array(head || []);
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const text = (start, length) => String.fromCharCode(...bytes.subarray(start, start + length));
    let byteRate = 0, blockAlign = 0;
    for (let offset = 12; offset + 8 <= bytes.length;) {
        const id = text(offset, 4);
        const chunkSize = view.getUint32(offset + 4, true);
        if (id === 'fmt ' && offset + 22 <= bytes.length) {
            byteRate = view.getUint32(offset + 16, true);
            blockAlign = view.getUint16(offset + 20, true);
        } else if (id === 'data') {
            if (!byteRate || !blockAlign) return null;
            const dataStart = offset + 8;
            const available = Math.max(0, Math.min(chunkSize || Infinity, Number(totalSize) - dataStart));
            const wanted = Math.ceil((Number(seconds) + MUSIC_TRIM_MARGIN_SECONDS) * byteRate / blockAlign) * blockAlign;
            const dataBytes = Math.min(available, wanted);
            const header = bytes.slice(0, dataStart);
            const headerView = new DataView(header.buffer);
            headerView.setUint32(4, dataStart - 8 + dataBytes, true);
            headerView.setUint32(offset + 4, dataBytes, true);
            return { header, dataStart, dataBytes };
        }
        offset += 8 + chunkSize + (chunkSize % 2);
    }
    return null;
}

// אחרי חיתוך MP3, תגית Xing/Info/VBRI בפריים הראשון עדיין מצהירה על האורך המקורי.
// מחזיר עותק של תחילת הקובץ (עד סוף התגית) שבו התגית מנוטרלת, או null אם אין תגית.
export function mp3LengthTagPatch(head, audioStart) {
    const bytes = head instanceof Uint8Array ? head : new Uint8Array(head || []);
    const start = Math.max(0, Number(audioStart) || 0);
    const end = Math.min(bytes.length - 4, start + 200);
    for (let offset = start; offset <= end; offset += 1) {
        const tag = String.fromCharCode(bytes[offset], bytes[offset + 1], bytes[offset + 2], bytes[offset + 3]);
        if (tag === 'Xing' || tag === 'Info' || tag === 'VBRI') {
            const prefix = bytes.slice(0, offset + 4);
            prefix.fill(0, offset, offset + 4);
            return prefix;
        }
    }
    return null;
}
