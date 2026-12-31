// hero-mosaic.js — פסיפס הרגעים בפוסטר הכניסה: ההיגיון הטהור, בלי DOM.
//
// הפסיפס (מאז העיצוב של "ההקפות" — מעגל תמונות) מציג תמונות אקראיות מתוך כל
// מה שנטען בביקור, ומחליף מדי כמה
// שניות אריח אחד בתמונה אקראית אחרת. כדי שהפסיפס לא יקפוץ בכל רינדור של
// הגלריה (לב שנלחץ, עמוד נוסף מהענן), האריחים שכבר מוצגים נשמרים כל עוד
// הם עדיין במאגר; רק מקומות ריקים מתמלאים בתמונות חדשות.

// הכי הרבה תמונות במעגל, ובהתאם גם מספר המזהים שנשמרים לכניסה הבאה.
export const HERO_MOSAIC_LIMIT = 9;
// כמה תמונות במעגל הזה: במסך צר רק חלק מהמעגל נראה בבת אחת, ובחיסכון
// בנתונים יורדות פחות.
export function heroMosaicLimit({ width = 0, saveData = false } = {}) {
    if (saveData) return 5;
    return width > 0 && width < 768 ? 7 : HERO_MOSAIC_LIMIT;
}
// הזמן בין החלפה להחלפה. ארוך מספיק כדי שאפשר יהיה להתבונן בתמונה.
export const HERO_SWAP_INTERVAL_MS = 5000;

// הפסיפס של הכניסה הבאה: תמונות אקראיות אינן במטמון, ולכן הפסיפס היה יורד
// מחדש בכל כניסה. אחרי שהדף נרגע נבחרות התמונות של הכניסה הבאה ויורדות ברקע,
// והמזהים שלהן נשמרים כאן; בכניסה הבאה הן מוצגות מיד, ואז מוכן מעגל חדש.
export const HERO_NEXT_STORAGE_KEY = 'simchas_hero_next';
export const HERO_PREPARE_DELAY_MS = 3000;

// המזהים ששמורים לכניסה הזו; ערך חסר או פגום הוא רשימה ריקה.
export function parsePreparedHeroIds(text, limit = HERO_MOSAIC_LIMIT) {
    try {
        const ids = JSON.parse(text || '[]');
        return Array.isArray(ids) ? ids.filter(id => typeof id === 'string' && id).slice(0, limit) : [];
    } catch {
        return [];
    }
}

const keyOf = item => String(item?.id ?? '');

// מאחד כמה רשימות לרשימה אחת בלי כפילויות לפי המזהה; פריט בלי מזהה נזרק.
export function mergeHeroPool(lists) {
    const seen = new Set();
    const pool = [];
    for (const list of lists || []) {
        for (const item of list || []) {
            const key = keyOf(item);
            if (!key || seen.has(key)) continue;
            seen.add(key);
            pool.push(item);
        }
    }
    return pool;
}

// בוחר עד count פריטים אקראיים מהמאגר שאינם ב-exclude, בלי חזרות.
// usable(item) מסנן פריטים שאין להם תמונה להצגה.
export function pickRandomHeroItems(pool, count, { exclude = new Set(), usable = () => true, random = Math.random } = {}) {
    const candidates = (pool || []).filter(item => {
        const key = keyOf(item);
        return key && !exclude.has(key);
    });
    const picked = [];
    // Fisher–Yates חלקי: מספיק לערבב רק את המקומות שנבחרים.
    for (let index = 0; index < candidates.length && picked.length < count; index += 1) {
        const swap = index + Math.floor(random() * (candidates.length - index));
        [candidates[index], candidates[swap]] = [candidates[swap], candidates[index]];
        if (usable(candidates[index])) picked.push(candidates[index]);
    }
    return picked;
}

// האריחים לרינדור: מי שכבר מוצג ועדיין במאגר נשאר במקומו, והחסרים
// מתמלאים באקראי. currentIds — המזהים המוצגים כעת, לפי הסדר.
export function fillHeroTiles(currentIds, pool, { limit = HERO_MOSAIC_LIMIT, usable = () => true, random = Math.random } = {}) {
    const byKey = new Map((pool || []).map(item => [keyOf(item), item]));
    const kept = [];
    const keptKeys = new Set();
    for (const id of currentIds || []) {
        const item = byKey.get(String(id));
        if (!item || keptKeys.has(String(id)) || kept.length >= limit || !usable(item)) continue;
        kept.push(item);
        keptKeys.add(String(id));
    }
    const extra = pickRandomHeroItems(pool, limit - kept.length, { exclude: keptKeys, usable, random });
    return [...kept, ...extra];
}

// ההחלפה הבאה: איזה אריח (slot) מתחלף ובאיזה פריט. האריח שהוחלף בפעם
// הקודמת אינו נבחר שוב מיד, כדי שההחלפות יתפזרו על פני כל הפסיפס.
// מחזיר null כשאין במאגר תמונה שאינה מוצגת כבר.
export function nextHeroSwap(currentIds, pool, { lastSlot = -1, usable = () => true, random = Math.random } = {}) {
    const ids = (currentIds || []).map(String);
    if (!ids.length) return null;
    const [item] = pickRandomHeroItems(pool, 1, { exclude: new Set(ids), usable, random });
    if (!item) return null;
    const slots = ids.map((_, index) => index).filter(index => ids.length < 2 || index !== lastSlot);
    const slot = slots[Math.floor(random() * slots.length)];
    return { slot, item };
}

// דגימה לפתיח (first-visit-intro.js): תיקיות אקראיות, ומכל אחת קטע אקראי, כדי
// שיופיעו תמונות מכל האזורים ולא רק החדשות. counts: מספר הפריטים לכל תיקייה.
// הקטעים מיושרים לכפולות של perFolder, ולכן צופים שונים חולקים מטמון בשרת.
export function planGallerySample(counts, { folders = 12, perFolder = 10, random = Math.random } = {}) {
    const ids = Object.keys(counts || {}).filter(id => id && Number(counts[id]) > 0);
    for (let index = ids.length - 1; index > 0; index -= 1) {
        const other = Math.floor(random() * (index + 1));
        [ids[index], ids[other]] = [ids[other], ids[index]];
    }
    // מעט תיקיות: כמה קטעים מכל אחת, כדי שעדיין יהיה מספיק.
    const rounds = ids.length ? Math.ceil(folders / ids.length) : 0;
    const plan = new Map();
    for (let round = 0; round < rounds; round += 1) {
        for (const folderId of ids) {
            if (plan.size >= folders) break;
            const offset = Math.floor(random() * Math.ceil(counts[folderId] / perFolder)) * perFolder;
            plan.set(`${folderId}|${offset}`, { folderId, offset, limit: perFolder });
        }
    }
    return [...plan.values()];
}
