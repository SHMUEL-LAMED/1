// media-text-video.js — ניגון סרטון כמו באתר הצ'אטים: הסרטון יורד כטקסט מעורבל
// (base64 + XOR) דרך הגשר ב-Supabase, נבנה בדפדפן לקובץ blob, ומנוגן ממנו.
// נטפרי לא רואה הורדת וידאו בכלל. כשתחילת הסרטון כבר הגיעה (ו-moov בתחילתו),
// הנגינה מתחילה ממנה, ומוחלפת בקובץ המלא באותה נקודה כשהוא מוכן.

export const MEDIA_TEXT_BRIDGE = 'https://ydcfafijktzasrkkxyux.supabase.co/functions/v1/gallery-media';
const API_HOST = /^simchas-gallery-api(-staging)?\.[a-z0-9-]+\.workers\.dev$/i;
const STEP = 2 * 1024 * 1024;
const PARALLEL = 4;
const TRIES = 5;
const WAIT_MS = 30000;
const EARLY_BYTES = 6 * 1024 * 1024;

const maskKey = index => (index * 13 + 91) & 255;

function base64ToBytes(text) {
    if (typeof Uint8Array.fromBase64 === 'function') return Uint8Array.fromBase64(text);
    const binary = atob(text);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
}

export function partBytes(part) {
    const bytes = base64ToBytes(part.data || '');
    if (part.x) {
        const start = Number(part.start) || 0;
        for (let i = 0; i < bytes.length; i++) bytes[i] ^= maskKey(start + i);
    }
    return bytes;
}

// כתובת הגשר לקובץ מדיה של ה-Worker, או '' כשזה לא קובץ של ה-Worker שלנו.
export function bridgeBaseUrl(mediaUrl) {
    let url;
    try { url = new URL(mediaUrl, globalThis.location?.href); } catch { return ''; }
    const match = url.hostname.match(API_HOST);
    if (!match || !url.pathname.startsWith('/media/')) return '';
    const target = new URL(MEDIA_TEXT_BRIDGE + url.pathname);
    if (match[1]) target.searchParams.set('env', 'staging');
    target.searchParams.set('b64', '1');
    return target.href;
}

export function moovFirst(u) {
    for (let o = 0; o + 8 <= u.length;) {
        const size = ((u[o] << 24) >>> 0) + (u[o + 1] << 16) + (u[o + 2] << 8) + u[o + 3];
        const type = String.fromCharCode(u[o + 4], u[o + 5], u[o + 6], u[o + 7]);
        if (type === 'moov') return true;
        if (type === 'mdat' || size < 8) return false;
        o += size;
    }
    return false;
}

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const abortError = () => Object.assign(new Error('aborted'), { name: 'AbortError' });

async function fetchPart(base, start, headers, signal) {
    let lastError = null;
    for (let attempt = 0; attempt < TRIES; attempt++) {
        if (signal?.aborted) throw abortError();
        if (attempt) await sleep(700 * attempt);
        const controller = new AbortController();
        const onAbort = () => controller.abort();
        signal?.addEventListener('abort', onAbort, { once: true });
        const timer = setTimeout(() => controller.abort(), WAIT_MS);
        try {
            const url = new URL(base);
            url.searchParams.set('range', `bytes=${start}-${start + STEP - 1}`);
            const response = await fetch(url, { headers, mode: 'cors', credentials: 'omit', cache: 'no-store', signal: controller.signal });
            if (response.status === 416) return null;
            if (!response.ok) {
                lastError = new Error(`טעינת הסרטון נכשלה (${response.status}).`);
                if (response.status < 500) break;
                continue;
            }
            const part = await response.json();
            if (typeof part?.data !== 'string') throw new Error('תשובה לא צפויה מהשרת.');
            return part;
        } catch (error) {
            if (signal?.aborted) throw abortError();
            lastError = error;
        } finally {
            clearTimeout(timer);
            signal?.removeEventListener('abort', onAbort);
        }
    }
    throw lastError || new Error('טעינת הסרטון נכשלה.');
}

// מוריד את כל הסרטון. onEarly(url) — כשאפשר כבר להתחיל לנגן; מחזיר { url, blob }.
export async function loadVideoBlob(mediaUrl, { token, signal, onProgress, onEarly } = {}) {
    const base = bridgeBaseUrl(mediaUrl);
    if (!base) throw new Error('not_bridged');
    const headers = token ? { Authorization: `Bearer ${token}` } : {};
    const first = await fetchPart(base, 0, headers, signal);
    if (!first) throw new Error('הסרטון ריק.');
    const head = partBytes(first);
    const type = first.type || 'video/mp4';
    const total = Number(first.total) || Number(first.size) || head.length;
    const offsets = [];
    for (let o = STEP; o < total; o += STEP) offsets.push(o);
    const rest = new Array(offsets.length);
    let done = 1;
    const count = offsets.length + 1;
    onProgress?.(done / count);
    let early = Boolean(onEarly) && offsets.length >= 2 && moovFirst(head);
    const tryEarly = () => {
        if (!early) return;
        let k = 0;
        while (k < offsets.length && rest[k]) k++;
        if ((k + 1) * STEP >= Math.min(EARLY_BYTES, total)) {
            early = false;
            onEarly(URL.createObjectURL(new Blob([head, ...rest.slice(0, k)], { type })));
        }
    };
    let next = 0;
    await Promise.all(Array.from({ length: Math.min(PARALLEL, offsets.length) }, async () => {
        while (next < offsets.length) {
            const i = next++;
            const part = await fetchPart(base, offsets[i], headers, signal);
            rest[i] = part ? partBytes(part) : new Uint8Array(0);
            done++;
            onProgress?.(done / count);
            tryEarly();
        }
    }));
    const blob = new Blob([head, ...rest], { type });
    return { url: URL.createObjectURL(blob), blob };
}
