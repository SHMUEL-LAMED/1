// media-variants.js — תצוגות מקדימות למדיה: ההיגיון הטהור, בלי DOM.
//
// לכל פריט מדיה נשמרות לצד המקור גרסאות מוקטנות ("תצוגות") שנוצרות בדפדפן:
// לתמונה — thumb (צלע ארוכה 480px) ו-medium (1280px); לסרטון — poster (פריים
// מתוך הסרטון, 1280px) ו-thumb מאותו פריים. הן נשמרות ב-R2 תחת
// variants/<imageId>/<שם>.<webp|jpg>, והרשומה מקבלת שדה `variants`.
// דפדפן שיודע לקודד AVIF מוסיף לכל תצוגה גם עותק AVIF (קטן יותר), שנשמר
// ב-variants/<imageId>/<שם>.avif ונרשם בתוך התצוגה כ-`avif: { key, url }`.
// הגלריה מציעה אותו ב-<picture> עם <source type="image/avif">, כך שדפדפן
// שאינו מפענח AVIF מקבל את ה-WebP/JPEG כרגיל.
// המקור נשמר תמיד: הורדה וזום משתמשים בו, והתצוגות רק מאיצות את הגלריה.
//
// הקובץ הזה מחזיק רק את מה שאפשר לבדוק ב-Node: בחירת המקור להצגה ובחירת
// הפריטים שעדיין חסרות להם תצוגות. יצירת התצוגות עצמה (Canvas) נמצאת
// ב-media-variants-generate.js, וריצת ההשלמה מלוח הניהול ב-media-variants-admin.js.

export const MEDIA_VARIANTS_VERSION = 1;
// חייב להיות זהה ל-MAX_VARIANT_BYTES שב-Worker.
export const MEDIA_VARIANT_MAX_BYTES = 2 * 1024 * 1024;
export const MEDIA_VARIANT_SPECS = Object.freeze({
    thumb: Object.freeze({ maxSide: 480, quality: 0.8 }),
    medium: Object.freeze({ maxSide: 1280, quality: 0.85 }),
    poster: Object.freeze({ maxSide: 1280, quality: 0.85 })
});
// רוחב הכרטיס בגלריה, בקירוב לעמודות של #photosGrid (styles.css): בטלפון
// שתי עמודות, ובמסך רחב עמודות של 250px ומעלה. בצפיפות פיקסלים כפולה
// מסך רחב מקבל את medium, ומסך רגיל וטלפון את thumb.
// בטלפון הרוחב מוצהר כ-160px (ולא 50vw): מסך של פי 3 ביקש בגלל הפרש של
// פחות מעשירית את medium, ששוקלת פי כמה, לכל כרטיס קטן. בתצוגה הגדולה הכרטיס
// ממלא את רוחב הטלפון, ושם medium נחוצה.
export const CARD_IMAGE_SIZES = '(max-width: 640px) 160px, (max-width: 1024px) 33vw, 360px';
export const LARGE_CARD_IMAGE_SIZES = '(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 360px';
export const IMAGE_VARIANT_NAMES = Object.freeze(['thumb', 'medium']);
export const VIDEO_VARIANT_NAMES = Object.freeze(['poster', 'thumb']);

// ברירת המחדל לניקוי כתובות: רק https. גלריה שמכירה גם כתובות Drive או
// תצוגות blob: מעבירה את safeImageUrl שלה במקום.
function secureUrl(value) {
    const url = String(value ?? '').trim();
    return /^https:\/\//i.test(url) ? url : '';
}

function safeId(value) {
    return String(value ?? '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 120);
}

// זהה ל-isVideoRecord שב-app.js; משוכפל כאן כדי שהמודול יישאר בלי תלות ב-window.
export function isVideoLikeRecord(record) {
    return record?.mediaType === 'video'
        || /^video\/(?:mp4|webm)$/i.test(String(record?.mimeType || ''))
        || /\.(?:mp4|webm)(?:[?#].*)?$/i.test(String(record?.url || record?.title || ''));
}

// רשומת תצוגה אחת מתוך record.variants, רק אם יש לה כתובת מאובטחת.
export function variantEntry(record, name) {
    const entry = record?.variants?.[name];
    const url = secureUrl(entry?.url);
    if (!url) return null;
    const avifUrl = secureUrl(entry?.avif?.url);
    return {
        url,
        key: String(entry.key || ''),
        type: String(entry.type || ''),
        width: Math.max(0, Math.trunc(Number(entry.width)) || 0),
        height: Math.max(0, Math.trunc(Number(entry.height)) || 0),
        avifUrl
    };
}

// srcset לפי רוחב מתוך כמה תצוגות; format='avif' בונה את אותה רשימה מעותקי
// ה-AVIF, ורק אם לכל התצוגות שברשימה יש עותק כזה — אחרת דפדפן שתומך ב-AVIF
// היה מקבל רשימה חלקית ובוחר תצוגה קטנה מדי.
function widthSrcset(entries, format = '') {
    const usable = entries.filter(entry => entry && entry.width > 0);
    if (!usable.length) return '';
    if (format === 'avif') {
        if (!usable.every(entry => entry.avifUrl)) return '';
        return usable.map(entry => `${entry.avifUrl} ${entry.width}w`).join(', ');
    }
    return usable.map(entry => `${entry.url} ${entry.width}w`).join(', ');
}

export function requiredVariantNames(record) {
    return isVideoLikeRecord(record) ? ['poster'] : ['thumb', 'medium'];
}

// האם הפריט עדיין זקוק לריצת ההשלמה. זה מה שהופך אותה לאידמפוטנטית: פריט
// שכבר קיבל את התצוגות הנדרשות לסוגו נידלג בריצה הבאה.
export function needsMediaVariants(record) {
    if (!record || typeof record !== 'object') return false;
    if (!record.variants || typeof record.variants !== 'object') return true;
    if (Number(record.variantsVersion) !== MEDIA_VARIANTS_VERSION) return true;
    return requiredVariantNames(record).some(name => !variantEntry(record, name));
}

// כרטיס בגלריה: תמונה — thumb, ואם אין medium, ואם אין המקור. כשיש גם
// thumb וגם medium הכרטיס מקבל srcset של שתיהן עם sizes לפי רוחב העמודה,
// כך שמסך צפוף פיקסלים או עמודה רחבה מקבלים את הבינונית במקום להימתח.
// סרטון — thumb או poster כתמונת הפוסטר, ואם אין התמונה המקדימה הישנה.
export function pickCardSource(record, sanitize = secureUrl) {
    const original = sanitize(record?.url);
    if (isVideoLikeRecord(record)) {
        const entry = variantEntry(record, 'thumb') || variantEntry(record, 'poster');
        return { url: entry?.url || sanitize(record?.thumbnailUrl), srcset: '', avifSrcset: '', sizes: '', original, fallbackUrl: '', isVariant: Boolean(entry) };
    }
    const thumb = variantEntry(record, 'thumb');
    const medium = variantEntry(record, 'medium');
    const entry = thumb || medium;
    const url = entry?.url || original;
    const entries = [thumb, medium].filter(Boolean);
    const srcset = entries.length > 1 ? widthSrcset(entries) : '';
    const avifSrcset = entries.length > 1 ? widthSrcset(entries, 'avif') : (entry?.avifUrl || '');
    return {
        url,
        srcset,
        avifSrcset,
        sizes: srcset ? CARD_IMAGE_SIZES : '',
        original,
        fallbackUrl: entry && original && original !== url ? original : '',
        isVariant: Boolean(entry)
    };
}

// התצוגה המלאה: medium עם srcset של thumb ו-medium, כך שהדפדפן בוחר לפי
// רוחב המסך וצפיפות הפיקסלים. הורדה וזום נשארים על המקור (original).
export function pickLightboxSource(record, sanitize = secureUrl) {
    const original = sanitize(record?.url);
    const medium = isVideoLikeRecord(record) ? null : variantEntry(record, 'medium');
    if (!medium) return { url: original, srcset: '', avifSrcset: '', sizes: '', original, fallbackUrl: '' };
    const thumb = variantEntry(record, 'thumb');
    const srcset = widthSrcset([thumb, medium]);
    const avifSrcset = srcset ? widthSrcset([thumb, medium], 'avif') : (medium.avifUrl || '');
    return {
        url: medium.url,
        srcset,
        avifSrcset,
        sizes: srcset ? '100vw' : '',
        original,
        fallbackUrl: original && original !== medium.url ? original : ''
    };
}

// פוסטר לסרטון: בתצוגה המלאה poster, ובכרטיס (small) קודם thumb.
export function pickPosterSource(record, sanitize = secureUrl, { small = false } = {}) {
    if (!isVideoLikeRecord(record)) return '';
    const order = small ? ['thumb', 'poster'] : ['poster', 'thumb'];
    for (const name of order) {
        const entry = variantEntry(record, name);
        if (entry) return entry.url;
    }
    return sanitize(record?.thumbnailUrl);
}

// ההשתקפות המטושטשת ברקע התצוגה המלאה: מספיקה התצוגה הקטנה ביותר שקיימת.
export function pickBackdropSource(record, sanitize = secureUrl) {
    for (const name of ['thumb', 'poster', 'medium']) {
        const entry = variantEntry(record, name);
        if (entry) return entry.url;
    }
    return isVideoLikeRecord(record) ? sanitize(record?.thumbnailUrl) : sanitize(record?.url);
}

// הפריטים שריצת ההשלמה תעבד: בלי כפילויות, רק מי שיש לו מקור חוקי ועדיין
// חסרות לו תצוגות. isSupported מאפשר לסנן מקורות שאי אפשר לעבד (למשל קישור
// חיצוני בלי CORS); הם נספרים בנפרד ואינם נכנסים לריצה.
export function selectVariantCandidates(records, { sanitize = secureUrl, isSupported = () => true } = {}) {
    const candidates = [];
    const unsupported = [];
    const seen = new Set();
    for (const record of Array.isArray(records) ? records : []) {
        const imageId = safeId(record?.id);
        const url = sanitize(record?.url);
        if (!imageId || !url || seen.has(imageId)) continue;
        seen.add(imageId);
        if (!needsMediaVariants(record)) continue;
        const candidate = { imageId, url, isVideo: isVideoLikeRecord(record), title: String(record?.title || '') };
        (isSupported(candidate) ? candidates : unsupported).push(candidate);
    }
    return { candidates, unsupported };
}

// הלולאה של ריצת ההשלמה: מספר מסלולים מקבילים מוגבל, עצירה בין פריטים,
// וכישלון של פריט אחד אינו עוצר את השאר. processItem מקבל מועמד ומחזיר
// Promise; מה שהוא עושה (הורדה, יצירה, שליחה) אינו מעניין את הלולאה.
export async function runVariantBackfill(candidates, processItem, options = {}) {
    const list = Array.isArray(candidates) ? candidates : [];
    const concurrency = Math.max(1, Math.trunc(Number(options.concurrency)) || 1);
    const shouldStop = typeof options.shouldStop === 'function' ? options.shouldStop : () => false;
    const onProgress = typeof options.onProgress === 'function' ? options.onProgress : () => {};
    const summary = { total: list.length, processed: 0, succeeded: 0, failed: 0, remaining: list.length, stopped: false, failures: [] };
    let cursor = 0;

    const lane = async () => {
        while (cursor < list.length) {
            if (shouldStop()) {
                summary.stopped = true;
                return;
            }
            const candidate = list[cursor];
            cursor += 1;
            try {
                await processItem(candidate);
                summary.succeeded += 1;
            } catch (error) {
                summary.failed += 1;
                summary.failures.push({ imageId: candidate.imageId, title: candidate.title || '', message: String(error?.message || error || 'שגיאה לא ידועה') });
            }
            summary.processed += 1;
            summary.remaining = list.length - summary.processed;
            onProgress({ ...summary, candidate });
        }
    };

    await Promise.all(Array.from({ length: Math.min(concurrency, list.length) }, lane));
    return summary;
}

// --- הרקע המטושטש (placeholder) ---
// data URL זעיר שנוצר יחד עם התצוגות ונשמר ברשומה כשדה placeholder: התמונה
// מוקטנת לרשת של עד 8×8 צבעים ונכתבת כ-BMP של 24 ביט (encodePlaceholderBmp
// למטה) — בלי מקודד של הדפדפן, כי WebP של Canvas זעיר הוא כבר כ-550 בתים
// בגלל הכותרות, ו-PNG של תמונה אמיתית אינו נדחס בגודל כזה. הדפדפן מגדיל את
// הרשת בהחלקה ו-CSS מטשטש, וכך מתקבל כתם צבע רך של התמונה. הכרטיס והתצוגה
// המלאה מציגים אותו עד שהתמונה עצמה נטענת. הוא מוצב כ-CSS, ולכן רק תבנית
// אחת עוברת: data:image/<bmp|webp|png|jpeg>;base64,<base64>, עד
// PLACEHOLDER_MAX_LENGTH תווים — כמו normalizeMediaPlaceholder שב-Worker.
export const PLACEHOLDER_MAX_LENGTH = 400;
// היעד ביצירה: עד 300 תווים, כדי שהרשומה כמעט אינה גדלה.
export const PLACEHOLDER_TARGET_LENGTH = 300;
export const PLACEHOLDER_MAX_SIDE = 8;
const PLACEHOLDER_PATTERN = /^data:image\/(?:bmp|webp|png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/;

function toBase64(bytes) {
    let text = '';
    for (const byte of bytes) text += String.fromCharCode(byte);
    return btoa(text);
}

// BMP של 24 ביט מתוך פיקסלים של getImageData (RGBA). שורות מלמטה למעלה,
// BGR, וכל שורה מרופדת לכפולה של 4 בתים — כך כל דפדפן מציג אותו. השקיפות
// כבר "נצבעה" על רקע אפור לפני הקריאה, ולכן ערוץ האלפא אינו נכתב.
export function encodePlaceholderBmp(rgba, width, height) {
    const w = Math.trunc(width);
    const h = Math.trunc(height);
    if (!(w > 0 && h > 0 && w <= 64 && h <= 64) || !rgba || rgba.length < w * h * 4) return '';
    const rowSize = Math.ceil((w * 3) / 4) * 4;
    const pixelBytes = rowSize * h;
    const bytes = new Uint8Array(54 + pixelBytes);
    const view = new DataView(bytes.buffer);
    bytes[0] = 0x42; // B
    bytes[1] = 0x4d; // M
    view.setUint32(2, bytes.length, true);
    view.setUint32(10, 54, true);
    view.setUint32(14, 40, true);
    view.setInt32(18, w, true);
    view.setInt32(22, h, true);
    view.setUint16(26, 1, true);
    view.setUint16(28, 24, true);
    view.setUint32(34, pixelBytes, true);
    for (let y = 0; y < h; y += 1) {
        const row = 54 + (h - 1 - y) * rowSize;
        for (let x = 0; x < w; x += 1) {
            const source = (y * w + x) * 4;
            bytes[row + x * 3] = rgba[source + 2];
            bytes[row + x * 3 + 1] = rgba[source + 1];
            bytes[row + x * 3 + 2] = rgba[source];
        }
    }
    return `data:image/bmp;base64,${toBase64(bytes)}`;
}

export function normalizePlaceholder(value) {
    if (typeof value !== 'string') return '';
    const text = value.trim();
    return text.length <= PLACEHOLDER_MAX_LENGTH && PLACEHOLDER_PATTERN.test(text) ? text : '';
}

// הרקע של פריט, או '' כשאין או שאינו תקין.
export function pickPlaceholder(record) {
    return normalizePlaceholder(record?.placeholder);
}

// הערך של background-image: url("…"). התבנית שלמעלה אינה מכילה גרשיים,
// סוגריים או לוכסן הפוך, ולכן אין מה לברוח ממנו.
export function placeholderCssUrl(record) {
    const placeholder = pickPlaceholder(record);
    return placeholder ? `url("${placeholder}")` : '';
}

// פריט שחסר לו רקע, אבל יש לו כבר תצוגה קטנה שממנה אפשר ליצור אותו —
// השלמה זולה: רק התצוגה הקטנה יורדת, לא המקור, ונשלח רק השדה הזה.
export function needsPlaceholder(record) {
    if (!record || typeof record !== 'object' || pickPlaceholder(record)) return false;
    return Boolean(variantEntry(record, 'thumb') || variantEntry(record, 'poster'));
}

export function selectPlaceholderCandidates(records, { limit = Infinity } = {}) {
    const candidates = [];
    const seen = new Set();
    for (const record of Array.isArray(records) ? records : []) {
        const imageId = safeId(record?.id);
        if (!imageId || seen.has(imageId)) continue;
        seen.add(imageId);
        if (!needsPlaceholder(record)) continue;
        const source = variantEntry(record, 'thumb') || variantEntry(record, 'poster');
        candidates.push({ imageId, url: source.url, title: String(record?.title || '') });
    }
    return Number.isFinite(limit) ? candidates.slice(0, Math.max(0, Math.trunc(limit))) : candidates;
}

// --- כיוון הפריט: לאורך, לרוחב או ריבועי ---
// הרשומות אינן שומרות כיוון, אבל רובן יודעות את המידות: העלאה רושמת את
// width/height של התמונה כפי שפוענחה (upload-compress.js), וכל תצוגה מקדימה
// נשמרת עם המידות שלה — שתיהן אחרי הסיבוב שב-EXIF, ולכן הן הכיוון שרואים.
// תצוגה מוקטנת שומרת על יחס הצלעות, כך שגם סרטון (poster) מקבל כיוון.
// פריט בלי אף אחת מהן (מדיה ישנה שטרם עברה את ריצת ההשלמה של התצוגות)
// מחזיר '' — כיוון לא ידוע, ולא ניחוש מהתמונה שנטענה בכרטיס: כרטיס שעוד לא
// נגלל אליו לא נטען, וסינון שתלוי בזה היה משתנה תוך כדי גלילה.
export const MEDIA_ORIENTATIONS = Object.freeze(['portrait', 'landscape', 'square']);
// עד 5% הפרש בין הצלעות נחשב ריבועי: עיגול בהקטנה ל-480 פיקסלים, או חיתוך
// "ריבועי" של מצלמה שאינו מדויק בפיקסל.
export const SQUARE_TOLERANCE = 0.05;

function positiveDimension(value) {
    const number = Math.trunc(Number(value));
    return Number.isFinite(number) && number > 0 ? number : 0;
}

// המידות הידועות של הפריט, או null. המידות שנרשמו בהעלאה קודמות לתצוגות.
export function mediaDimensions(record) {
    const width = positiveDimension(record?.width);
    const height = positiveDimension(record?.height);
    if (width && height) return { width, height };
    for (const name of ['medium', 'poster', 'thumb']) {
        const entry = record?.variants?.[name];
        const variantWidth = positiveDimension(entry?.width);
        const variantHeight = positiveDimension(entry?.height);
        if (variantWidth && variantHeight) return { width: variantWidth, height: variantHeight };
    }
    return null;
}

export function orientationFromDimensions(width, height, tolerance = SQUARE_TOLERANCE) {
    const w = positiveDimension(width);
    const h = positiveDimension(height);
    if (!w || !h) return '';
    if (Math.abs(w - h) <= Math.max(w, h) * tolerance) return 'square';
    return w > h ? 'landscape' : 'portrait';
}

// 'portrait' | 'landscape' | 'square', או '' כשהמידות אינן ידועות.
export function mediaOrientation(record) {
    const dimensions = mediaDimensions(record);
    return dimensions ? orientationFromDimensions(dimensions.width, dimensions.height) : '';
}
