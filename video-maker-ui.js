import { driveUploadButton } from './drive-upload.js';
// video-maker-ui.js — יוצר הסרטונים: החלון, טעינת התמונות, הציור וההקלטה.
//
// נטען עצלה (app.js) מ"צור סרטון" בעמוד האירוע ומ"סרטון" בסרגל הבחירה
// המרובה. בדפדפן — תצוגה מקדימה בלבד; הסרטון עצמו נוצר בענן
// (scripts/video-render.mjs קורא ל-renderVideoHeadless):
//   1. התמונות נטענות ומפוענחות, עם התקדמות וביטול.
//   2. כל פריים מצויר ב-Canvas: כל שקופית מצוירת לשכבה משלה, והמעבר מרכיב
//      את שתי השכבות על הבמה (11 סוגי מעברים, תנועת מצלמה ושקופיות פתיחה וסיום).
//   3. בענן הפריימים נשלחים אחד אחד (JPEG) ל-ffmpeg, שמקודד MP4.
// ההחלטות (ציר הזמן, המעברים, עקומות ההאצה ותנועת המצלמה) — ב-video-maker.js.
//
// פרטיות: כמו האלבום להדפסה, הסרטון שייך למי שפתח את החלון. התנתקות או
// החלפת חשבון (resetVideoMaker מ-session-auth.js) עוצרות הכול ומוחקות את
// הסרטון מהדף.
import {
    VIDEO_PREFS_KEY, VIDEO_TRANSITIONS, VIDEO_ASPECTS, VIDEO_THEMES, VIDEO_QUALITIES, VIDEO_ORDERS, videoSize, VIDEO_FPS, VIDEO_MAX_ITEMS,
    normalizeVideoOptions, prepareVideoItems, buildTimeline, frameAt, kenBurnsPlan, kenBurnsAt,
    coverRect, easeInOutCubic, easeOutExpo, clamp01, hashSeed, pickRecorderType, videoFileName,
    formatDuration, musicKind, id3v2Size, mp3TrimLength, mp3LengthTagPatch, planWavTrim, VIDEO_MAX_MUSIC_BYTES
} from './video-maker.js';
import { drawBrandMark } from './brand-mark.js';

const LOAD_CONCURRENCY = 4;
const IMAGE_TIMEOUT_MS = 90_000; // קובץ מקור גדול בענן
// תמונה גדולה מזה מוקטנת בטעינה: מספיק לחדות של 1280px עם זום, וחוסך זיכרון בטלפון.
const MAX_BITMAP_SIDE = 1920;

let pendingAlbum = null; // { title, subtitle, folderId | records, ownerUid }
let activeJob = null;    // { cancelled, aborts:Set }
let assets = null;       // { key, items, bitmaps:Map, seed }
let player = null;       // { raf, recorder, audio, stop() }
let resultUrl = '';
// כתובת ה-MediaSource כשסרטון מהענן מתנגן תוך כדי טעינה.
let resultStreamUrl = '';
let brandSettings = null;

// --- עזרים ---

function approvedViewerUid() {
    const state = window.state;
    if (!state?.isGoogleUser || state.userApprovalStatus !== 'approved') return '';
    return String(state.currentUser?.uid || '');
}

function $(id) { return document.getElementById(id); }

function readPrefs() {
    try {
        return normalizeVideoOptions(JSON.parse(localStorage.getItem(VIDEO_PREFS_KEY) || 'null'));
    } catch {
        return normalizeVideoOptions(null);
    }
}

function writePrefs(options) {
    try { localStorage.setItem(VIDEO_PREFS_KEY, JSON.stringify(options)); } catch { /* מצב פרטי */ }
}

function readForm() {
    const form = $('videoMakerForm');
    if (!form) return readPrefs();
    const data = new FormData(form);
    return normalizeVideoOptions({
        transition: data.get('transition'),
        aspect: data.get('aspect'),
        theme: data.get('theme'),
        slideSeconds: Number(data.get('slideSeconds')),
        kenBurns: data.has('kenBurns'),
        titleCard: data.has('titleCard'),
        captions: data.has('captions'),
        logo: data.has('logo'),
        quality: data.get('quality'),
        order: data.get('order')
    });
}

function fillForm(options) {
    const form = $('videoMakerForm');
    if (!form) return;
    const transition = form.elements.transition;
    if (transition && !transition.options.length) {
        for (const item of VIDEO_TRANSITIONS) transition.add(new Option(item.label, item.id));
    }
    const aspect = form.elements.aspect;
    if (aspect && !aspect.options.length) {
        for (const [id, item] of Object.entries(VIDEO_ASPECTS)) aspect.add(new Option(item.label, id));
    }
    const theme = form.elements.theme;
    if (theme && !theme.options.length) {
        for (const [id, item] of Object.entries(VIDEO_THEMES)) theme.add(new Option(item.label, id));
    }
    for (const [name, list] of [['quality', VIDEO_QUALITIES], ['order', VIDEO_ORDERS]]) {
        const select = form.elements[name];
        if (select && !select.options.length) {
            for (const [id, item] of Object.entries(list)) select.add(new Option(item.label, id));
        }
        if (select) select.value = options[name];
    }
    if (transition) transition.value = options.transition;
    if (aspect) aspect.value = options.aspect;
    if (theme) theme.value = options.theme;
    if (form.elements.slideSeconds) form.elements.slideSeconds.value = String(options.slideSeconds);
    for (const key of ['kenBurns', 'titleCard', 'captions', 'logo']) {
        if (form.elements[key]) form.elements[key].checked = options[key];
    }
}

function setProgress(text, fraction = 0) {
    const box = $('videoMakerProgress');
    const bar = $('videoMakerProgressBar');
    const status = $('videoMakerStatus');
    if (box) box.hidden = !text;
    if (bar) bar.style.width = `${Math.round(clamp01(fraction) * 100)}%`;
    if (status) status.textContent = text || '';
}

function setBusy(busy, mode = '') {
    const modal = $('videoMakerModal');
    modal?.setAttribute('aria-busy', String(Boolean(busy)));
    modal?.setAttribute('data-mode', mode || 'idle');
    for (const id of ['videoMakerPreviewBtn', 'videoMakerRecordBtn', 'videoMakerCloudBtn']) {
        const button = $(id);
        if (button) button.disabled = Boolean(busy);
    }
    $('videoMakerForm')?.querySelectorAll('select, input').forEach(field => { field.disabled = Boolean(busy); });
    const stop = $('videoMakerStopBtn');
    if (stop) stop.hidden = !busy;
}

function updateSummary() {
    const summary = $('videoMakerSummary');
    if (!summary || !pendingAlbum) return;
    const options = readForm();
    const count = assets?.items?.length || Number(pendingAlbum.expected) || 0;
    const timeline = buildTimeline(count, options, 1);
    const countText = count === 1 ? 'תמונה אחת' : `${count} תמונות`;
    summary.textContent = `${pendingAlbum.title} · ${countText} · כ־${formatDuration(timeline.duration)} דקות`;
}

function clearResult() {
    $('videoMakerDriveUpload')?.remove();
    const video = $('videoMakerResult');
    if (video) {
        video.pause?.();
        video.removeAttribute('src');
        video.load?.();
    }
    $('videoMakerResultBox')?.setAttribute('hidden', '');
    if (resultUrl) URL.revokeObjectURL(resultUrl);
    resultUrl = '';
    if (resultStreamUrl) URL.revokeObjectURL(resultStreamUrl);
    resultStreamUrl = '';
}

function releaseAssets() {
    backdropCache.clear();
    if (!assets) return;
    for (const bitmap of assets.bitmaps.values()) bitmap?.close?.();
    assets = null;
}

// --- טעינת התמונות ---

async function fetchImageBlob(url, signal) {
    const headers = new Headers();
    if (window.R2_WORKER_BASE_URL && url.startsWith(window.R2_WORKER_BASE_URL)) {
        try {
            const token = await window.getFirebaseIdToken?.();
            if (token) headers.set('Authorization', `Bearer ${token}`);
        } catch { /* תמונות מאושרות ציבוריות */ }
    }
    const response = await fetch(url, { headers, signal });
    if (!response.ok) throw new Error(`טעינת התמונה נכשלה (${response.status}).`);
    return response.blob();
}

async function decodeBitmap(blob) {
    let bitmap;
    try {
        bitmap = await createImageBitmap(blob, { imageOrientation: 'from-image' });
    } catch {
        // דפדפן בלי createImageBitmap ל-Blob: דרך תמונה רגילה.
        const url = URL.createObjectURL(blob);
        try {
            const image = new Image();
            image.decoding = 'async';
            image.src = url;
            await image.decode();
            bitmap = await createImageBitmap(image);
        } finally {
            URL.revokeObjectURL(url);
        }
    }
    const longest = Math.max(bitmap.width, bitmap.height);
    if (longest <= MAX_BITMAP_SIDE) return bitmap;
    const scale = MAX_BITMAP_SIDE / longest;
    const resized = await createImageBitmap(bitmap, {
        resizeWidth: Math.round(bitmap.width * scale),
        resizeHeight: Math.round(bitmap.height * scale),
        resizeQuality: 'high'
    });
    bitmap.close?.();
    return resized;
}

async function loadImage(url, job) {
    const controller = new AbortController();
    const abort = () => controller.abort();
    job.aborts.add(abort);
    const timer = setTimeout(abort, IMAGE_TIMEOUT_MS);
    try {
        return await decodeBitmap(await fetchImageBlob(url, controller.signal));
    } finally {
        clearTimeout(timer);
        job.aborts.delete(abort);
    }
}

async function albumRecords(album, job) {
    if (Array.isArray(album.records)) return album.records;
    const loaded = window.getLoadedFolderImages?.(album.folderId) || [];
    if (typeof window.loadAllFolderImages !== 'function') return loaded;
    setProgress('אוסף את התמונות של האירוע…', 0.02);
    try {
        const all = await window.loadAllFolderImages(album.folderId, {
            limit: VIDEO_MAX_ITEMS * 2,
            shouldStop: () => job.cancelled
        });
        const items = Array.isArray(all) ? all : all?.items;
        return Array.isArray(items) && items.length ? items : loaded;
    } catch (error) {
        console.warn('Video maker: folder load failed, using loaded items.', error);
        return loaded;
    }
}

async function loadBrandSettings() {
    if (brandSettings) return brandSettings;
    try {
        const { loadDownloadSettings } = await import('./download-privacy-ui.js');
        const { watermarkTextFor } = await import('./download-privacy.js');
        const settings = await loadDownloadSettings();
        brandSettings = { ...settings, text: watermarkTextFor(settings) };
    } catch {
        brandSettings = { text: 'גלריית שמחת התורה' };
    }
    return brandSettings;
}

// טוען (פעם אחת לכל אלבום) את כל התמונות. מחזיר false כשבוטל או כשאין תמונות.
async function ensureAssets() {
    const album = pendingAlbum;
    const order = readForm().order;
    const key = `${album?.key}|${order}`;
    if (assets && assets.key === key) return true;
    releaseAssets();
    const job = { cancelled: false, aborts: new Set() };
    activeJob = job;
    setBusy(true, 'loading');
    try {
        const records = await albumRecords(album, job);
        if (job.cancelled) return false;
        const prepared = prepareVideoItems(records, { order });
        if (!prepared.items.length) {
            setProgress('');
            window.showNotification('אין באלבום תמונות שאפשר להכניס לסרטון.', false);
            return false;
        }
        const bitmaps = new Map();
        let next = 0;
        let done = 0;
        const total = prepared.items.length;
        const worker = async () => {
            while (next < total && !job.cancelled) {
                const item = prepared.items[next++];
                try {
                    bitmaps.set(item.id, await loadImage(item.src, job));
                } catch (error) {
                    if (!job.cancelled) console.warn('Video maker: image failed', item.id, error);
                }
                done += 1;
                if (!job.cancelled) setProgress(`טוען תמונות… ${done}/${total}`, 0.05 + 0.95 * (done / total));
            }
        };
        await Promise.all(Array.from({ length: Math.min(LOAD_CONCURRENCY, total) }, worker));
        if (job.cancelled) {
            for (const bitmap of bitmaps.values()) bitmap?.close?.();
            return false;
        }
        const items = prepared.items.filter(item => bitmaps.has(item.id));
        if (!items.length) {
            setProgress('');
            window.showNotification('התמונות לא נטענו. בדוק את החיבור ונסה שוב.', false);
            return false;
        }
        await loadBrandSettings();
        assets = { key, items, bitmaps, seed: hashSeed(`${album.title}|${items.map(item => item.id).join(',')}`) };
        const failed = total - items.length;
        if (failed || prepared.truncated) {
            const notes = [];
            if (prepared.truncated) notes.push(`הסרטון מוגבל ל־${VIDEO_MAX_ITEMS} תמונות.`);
            if (failed) notes.push(failed === 1 ? 'תמונה אחת לא נטענה.' : `${failed} תמונות לא נטענו.`);
            window.showNotification(notes.join(' '), false);
        }
        setProgress('');
        updateSummary();
        return true;
    } finally {
        if (activeJob === job) activeJob = null;
        setBusy(false);
    }
}

// --- הציור ---

function makeLayer(width, height) {
    const canvas = typeof OffscreenCanvas === 'function'
        ? new OffscreenCanvas(width, height)
        : Object.assign(document.createElement('canvas'), { width, height });
    return { canvas, context: canvas.getContext('2d') };
}

const fontStack = () => (getComputedStyle(document.documentElement).getPropertyValue('--font-body').trim() || 'sans-serif');
const serifStack = () => (getComputedStyle(document.documentElement).getPropertyValue('--font-serif').trim() || 'serif');

function supportsFilter(context) {
    return typeof context.filter === 'string';
}

// רקע מטושטש מהתמונה עצמה — לתמונה שהכיוון שלה שונה מהסרטון.
// הרקע המטושטש קבוע לכל תמונה, אבל הטשטוש יקר: מציירים אותו פעם אחת לשכבה
// ושומרים את האחרונים (בכל רגע מוצגות לכל היותר שתי שקופיות).
const BACKDROP_CACHE_SIZE = 4;
const backdropCache = new Map();

function drawBackdrop(context, bitmap, width, height, theme) {
    if (!bitmap) { paintBackdrop(context, null, width, height, theme); return; }
    const key = `${width}x${height}|${theme.background}`;
    let entry = backdropCache.get(bitmap);
    if (!entry || entry.key !== key) {
        const layer = makeLayer(width, height);
        paintBackdrop(layer.context, bitmap, width, height, theme);
        entry = { key, canvas: layer.canvas };
    }
    backdropCache.delete(bitmap);
    backdropCache.set(bitmap, entry);
    while (backdropCache.size > BACKDROP_CACHE_SIZE) backdropCache.delete(backdropCache.keys().next().value);
    context.drawImage(entry.canvas, 0, 0);
}

function paintBackdrop(context, bitmap, width, height, theme) {
    context.fillStyle = theme.background;
    context.fillRect(0, 0, width, height);
    if (!bitmap) return;
    const rect = coverRect(bitmap.width, bitmap.height, width, height, { scale: 1.15 });
    context.save();
    if (supportsFilter(context)) context.filter = `blur(${Math.round(Math.min(width, height) * 0.04)}px) saturate(1.2)`;
    context.globalAlpha = 0.55;
    context.drawImage(bitmap, rect.x, rect.y, rect.width, rect.height);
    context.restore();
    const shade = context.createRadialGradient(width / 2, height / 2, Math.min(width, height) * 0.2, width / 2, height / 2, Math.max(width, height) * 0.75);
    shade.addColorStop(0, 'rgba(0,0,0,0.15)');
    shade.addColorStop(1, 'rgba(0,0,0,0.65)');
    context.fillStyle = shade;
    context.fillRect(0, 0, width, height);
}

function drawPhoto(context, width, height, bitmap, motion, theme) {
    const frameRatio = width / height;
    const imageRatio = bitmap.width / bitmap.height;
    const fits = imageRatio / frameRatio > 0.72 && imageRatio / frameRatio < 1.4;
    if (fits) {
        const rect = coverRect(bitmap.width, bitmap.height, width, height, motion);
        context.drawImage(bitmap, rect.x, rect.y, rect.width, rect.height);
        return;
    }
    // תמונה לאורך בסרטון לרוחב (או להפך): התמונה כולה, על רקע מטושטש ממנה.
    drawBackdrop(context, bitmap, width, height, theme);
    const fit = Math.min(width / bitmap.width, height / bitmap.height) * 0.94 * (0.96 + (motion.scale - 1) * 0.5);
    const w = bitmap.width * fit;
    const h = bitmap.height * fit;
    const x = (width - w) / 2 + motion.x * width * 0.25;
    const y = (height - h) / 2 + motion.y * height * 0.25;
    context.save();
    context.shadowColor = 'rgba(0,0,0,0.6)';
    context.shadowBlur = Math.min(width, height) * 0.04;
    context.drawImage(bitmap, x, y, w, h);
    context.restore();
}

function wrapLines(context, text, maxWidth, maxLines = 2) {
    const words = String(text || '').split(' ');
    const lines = [];
    let line = '';
    for (const word of words) {
        const attempt = line ? `${line} ${word}` : word;
        if (context.measureText(attempt).width <= maxWidth || !line) {
            line = attempt;
        } else {
            lines.push(line);
            line = word;
            if (lines.length === maxLines) break;
        }
    }
    if (line && lines.length < maxLines) lines.push(line);
    return lines;
}

function drawCaption(context, width, height, text, local, theme) {
    if (!text) return;
    const appear = easeOutExpo(clamp01((local - 0.08) / 0.25)) * (1 - clamp01((local - 0.86) / 0.14));
    if (appear <= 0.01) return;
    const shortSide = Math.min(width, height);
    const band = context.createLinearGradient(0, height * 0.62, 0, height);
    band.addColorStop(0, 'rgba(0,0,0,0)');
    band.addColorStop(1, `rgba(0,0,0,${0.62 * appear})`);
    context.fillStyle = band;
    context.fillRect(0, height * 0.62, width, height * 0.38);
    const size = Math.round(shortSide * 0.042);
    context.save();
    context.globalAlpha = appear;
    context.font = `600 ${size}px ${fontStack()}`;
    context.direction = 'rtl';
    context.textAlign = 'center';
    context.textBaseline = 'alphabetic';
    context.shadowColor = 'rgba(0,0,0,0.7)';
    context.shadowBlur = size * 0.4;
    const lines = wrapLines(context, text, width * 0.8);
    const lift = (1 - appear) * size * 0.6;
    const baseY = height - shortSide * 0.1 + lift;
    lines.forEach((line, index) => {
        context.fillStyle = theme.ink === '#2A2118' ? '#FFFFFF' : theme.ink;
        context.fillText(line, width / 2, baseY - (lines.length - 1 - index) * size * 1.3);
    });
    // קו פליז דק מעל הכיתוב
    const lineWidth = width * 0.08 * appear;
    context.fillStyle = theme.accent;
    context.fillRect(width / 2 - lineWidth / 2, baseY - lines.length * size * 1.3 - size * 0.2, lineWidth, Math.max(2, size * 0.08));
    context.restore();
}

function drawOrnament(context, cx, cy, span, color, progress) {
    const reach = span * easeOutExpo(progress);
    context.save();
    context.strokeStyle = color;
    context.fillStyle = color;
    context.lineWidth = Math.max(1.5, span * 0.006);
    context.beginPath();
    context.moveTo(cx - reach, cy);
    context.lineTo(cx - span * 0.04, cy);
    context.moveTo(cx + span * 0.04, cy);
    context.lineTo(cx + reach, cy);
    context.stroke();
    const d = span * 0.025 * easeOutExpo(progress);
    context.beginPath();
    context.moveTo(cx, cy - d);
    context.lineTo(cx + d * 0.8, cy);
    context.lineTo(cx, cy + d);
    context.lineTo(cx - d * 0.8, cy);
    context.closePath();
    context.fill();
    context.restore();
}

function drawTitleCard(context, width, height, local, theme, bitmap, lines) {
    drawBackdrop(context, bitmap, width, height, theme);
    context.fillStyle = theme.background;
    context.globalAlpha = 0.55;
    context.fillRect(0, 0, width, height);
    context.globalAlpha = 1;
    // הילה נעה
    const glowX = width * (0.3 + 0.4 * local);
    const glow = context.createRadialGradient(glowX, height * 0.4, 0, glowX, height * 0.4, Math.max(width, height) * 0.6);
    glow.addColorStop(0, theme.glow);
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    context.fillStyle = glow;
    context.fillRect(0, 0, width, height);
    // חלקיקי אור
    const random = (n) => (Math.sin(n * 12.9898) * 43758.5453) % 1;
    context.save();
    for (let index = 0; index < 40; index += 1) {
        const px = Math.abs(random(index + 1)) * width;
        const py = (Math.abs(random(index + 50)) * height - local * height * 0.15 * (1 + (index % 3))) % height;
        const r = 1 + Math.abs(random(index + 90)) * Math.min(width, height) * 0.004;
        context.globalAlpha = 0.25 + 0.5 * Math.abs(Math.sin(local * 6 + index));
        context.fillStyle = theme.accent;
        context.beginPath();
        context.arc(px, py < 0 ? py + height : py, r, 0, Math.PI * 2);
        context.fill();
    }
    context.restore();

    const shortSide = Math.min(width, height);
    const enter = easeOutExpo(clamp01(local / 0.45));
    const cx = width / 2;
    const cy = height / 2;
    context.save();
    context.direction = 'rtl';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.globalAlpha = enter;

    context.font = `600 ${Math.round(shortSide * 0.035)}px ${fontStack()}`;
    context.fillStyle = theme.accent;
    context.fillText(lines.kicker, cx, cy - shortSide * 0.17 - (1 - enter) * 20);

    const titleSize = Math.round(shortSide * (lines.title.length > 22 ? 0.07 : 0.095));
    context.font = `700 ${titleSize}px ${serifStack()}`;
    context.fillStyle = theme.ink;
    context.shadowColor = theme.glow;
    context.shadowBlur = titleSize * 0.5;
    const titleLines = wrapLines(context, lines.title, width * 0.84);
    titleLines.forEach((line, index) => {
        context.fillText(line, cx, cy - shortSide * 0.04 + (index - (titleLines.length - 1) / 2) * titleSize * 1.15 + (1 - enter) * 30);
    });
    context.shadowBlur = 0;
    drawOrnament(context, cx, cy + shortSide * 0.09, Math.min(width * 0.32, shortSide * 0.5), theme.accent, clamp01((local - 0.1) / 0.5));
    if (lines.subtitle) {
        context.globalAlpha = easeOutExpo(clamp01((local - 0.25) / 0.4));
        context.font = `500 ${Math.round(shortSide * 0.034)}px ${fontStack()}`;
        context.fillStyle = theme.ink;
        context.fillText(lines.subtitle, cx, cy + shortSide * 0.16);
    }
    context.restore();
}

// מצייר שקופית אחת לשכבה שלה.
function drawSlide(layer, slide, local, ctx) {
    const { context, canvas } = layer;
    const { width, height } = canvas;
    const theme = VIDEO_THEMES[ctx.options.theme];
    context.save();
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.globalAlpha = 1;
    if (supportsFilter(context)) context.filter = 'none';
    context.clearRect(0, 0, width, height);
    if (slide.kind === 'photo') {
        const item = ctx.items[slide.item];
        const bitmap = ctx.bitmaps.get(item.id);
        const motion = kenBurnsAt(kenBurnsPlan(slide.item, ctx.seed), local, ctx.options.kenBurns);
        drawPhoto(context, width, height, bitmap, motion, theme);
        if (ctx.options.captions) drawCaption(context, width, height, item.caption, local, theme);
    } else {
        const firstBitmap = ctx.bitmaps.get(ctx.items[slide.kind === 'title' ? 0 : ctx.items.length - 1]?.id);
        const lines = slide.kind === 'title'
            ? { kicker: 'אלבום וידאו', title: ctx.title, subtitle: ctx.subtitle }
            : { kicker: ctx.brandText, title: 'תודה שצפיתם', subtitle: ctx.title };
        drawTitleCard(context, width, height, local, theme, firstBitmap, lines);
    }
    context.restore();
}

// --- המעברים: הרכבת שתי שכבות על הבמה ---

function drawLayer(context, layer, x = 0, y = 0, w, h) {
    context.drawImage(layer.canvas, x, y, w ?? layer.canvas.width, h ?? layer.canvas.height);
}

function composeTransition(context, width, height, from, to, type, rawProgress, ctx) {
    const p = easeInOutCubic(rawProgress);
    const theme = VIDEO_THEMES[ctx.options.theme];
    context.save();
    switch (type) {
    case 'zoom': {
        const s1 = 1 + p * 0.35;
        context.globalAlpha = 1 - p;
        drawLayer(context, from, (width - width * s1) / 2, (height - height * s1) / 2, width * s1, height * s1);
        const s2 = 0.82 + p * 0.18;
        context.globalAlpha = p;
        drawLayer(context, to, (width - width * s2) / 2, (height - height * s2) / 2, width * s2, height * s2);
        break;
    }
    case 'slide': {
        // בעברית "הבא" נכנס משמאל וה"נוכחי" יוצא לימין.
        drawLayer(context, from, p * width, 0);
        drawLayer(context, to, -(1 - p) * width, 0);
        context.fillStyle = 'rgba(0,0,0,0.35)';
        context.fillRect(p * width - 2, 0, 4, height);
        break;
    }
    case 'wipe': {
        drawLayer(context, from);
        const edge = (width + height) * p * 1.05;
        context.beginPath();
        context.moveTo(width, 0);
        context.lineTo(width - edge, 0);
        context.lineTo(width - edge + height, height);
        context.lineTo(width, height);
        context.closePath();
        context.save();
        context.clip();
        drawLayer(context, to);
        context.restore();
        context.strokeStyle = theme.accent;
        context.lineWidth = Math.max(2, Math.min(width, height) * 0.006);
        context.shadowColor = theme.glow;
        context.shadowBlur = 24;
        context.beginPath();
        context.moveTo(width - edge, 0);
        context.lineTo(width - edge + height, height);
        context.stroke();
        break;
    }
    case 'circle': {
        drawLayer(context, from);
        const radius = Math.hypot(width, height) / 2 * p;
        context.save();
        context.beginPath();
        context.arc(width / 2, height / 2, radius, 0, Math.PI * 2);
        context.clip();
        drawLayer(context, to);
        context.restore();
        context.strokeStyle = theme.accent;
        context.globalAlpha = 1 - p;
        context.lineWidth = Math.max(2, Math.min(width, height) * 0.008);
        context.beginPath();
        context.arc(width / 2, height / 2, radius, 0, Math.PI * 2);
        context.stroke();
        break;
    }
    case 'blinds': {
        drawLayer(context, from);
        const strips = 9;
        const stripWidth = width / strips;
        for (let index = 0; index < strips; index += 1) {
            const local = clamp01(rawProgress * 1.6 - (index / strips) * 0.6);
            const w = stripWidth * easeInOutCubic(local);
            const x = width - (index + 1) * stripWidth + (stripWidth - w) / 2;
            context.save();
            context.beginPath();
            context.rect(x, 0, w, height);
            context.clip();
            drawLayer(context, to);
            context.restore();
        }
        break;
    }
    case 'blur': {
        if (supportsFilter(context)) {
            const amount = Math.min(width, height) * 0.03;
            context.filter = `blur(${(p * amount).toFixed(1)}px)`;
            context.globalAlpha = 1;
            drawLayer(context, from);
            context.filter = `blur(${((1 - p) * amount).toFixed(1)}px)`;
            context.globalAlpha = p;
            drawLayer(context, to);
            context.filter = 'none';
        } else {
            drawLayer(context, from);
            context.globalAlpha = p;
            drawLayer(context, to);
        }
        break;
    }
    case 'flash': {
        drawLayer(context, rawProgress < 0.5 ? from : to);
        const white = 1 - Math.abs(rawProgress * 2 - 1);
        context.globalAlpha = Math.pow(white, 1.4) * 0.95;
        context.fillStyle = theme.ink === '#2A2118' ? '#FFFFFF' : '#FFF6E2';
        context.fillRect(0, 0, width, height);
        break;
    }
    case 'pixelate': {
        const source = rawProgress < 0.5 ? from : to;
        const amount = 1 - Math.abs(rawProgress * 2 - 1);
        const cells = Math.max(6, Math.round(Math.max(width, height) / (1 + amount * 48)));
        const tiny = ctx.scratch;
        const tw = Math.max(1, Math.round(cells));
        const th = Math.max(1, Math.round(cells * height / width));
        tiny.canvas.width = tw;
        tiny.canvas.height = th;
        tiny.context.imageSmoothingEnabled = true;
        tiny.context.drawImage(source.canvas, 0, 0, tw, th);
        context.imageSmoothingEnabled = amount < 0.05;
        context.drawImage(tiny.canvas, 0, 0, width, height);
        context.imageSmoothingEnabled = true;
        break;
    }
    case 'split': {
        drawLayer(context, to);
        const half = width / 2;
        const shift = half * p;
        context.save();
        context.beginPath();
        context.rect(0, 0, half - shift, height);
        context.clip();
        drawLayer(context, from, -shift, 0);
        context.restore();
        context.save();
        context.beginPath();
        context.rect(half + shift, 0, half, height);
        context.clip();
        drawLayer(context, from, shift, 0);
        context.restore();
        context.fillStyle = theme.accent;
        context.globalAlpha = 1 - p;
        context.fillRect(half - shift - 2, 0, 3, height);
        context.fillRect(half + shift - 1, 0, 3, height);
        break;
    }
    case 'cube': {
        // סיבוב קובייה: הנוכחי מתכווץ לצד ימין, הבא נפתח משמאל, עם הצללה.
        const fromWidth = width * (1 - p);
        const toWidth = width * p;
        context.fillStyle = '#000';
        context.fillRect(0, 0, width, height);
        const inset = height * 0.06 * Math.sin(Math.PI * p);
        drawLayer(context, to, 0, inset, toWidth, height - inset * 2);
        context.fillStyle = `rgba(0,0,0,${0.55 * (1 - p)})`;
        context.fillRect(0, inset, toWidth, height - inset * 2);
        drawLayer(context, from, toWidth, inset, fromWidth, height - inset * 2);
        context.fillStyle = `rgba(0,0,0,${0.55 * p})`;
        context.fillRect(toWidth, inset, fromWidth, height - inset * 2);
        break;
    }
    case 'crossfade':
    default: {
        drawLayer(context, from);
        context.globalAlpha = p;
        drawLayer(context, to);
    }
    }
    context.restore();
}

// פריים אחד ברגע time על הבמה.
function renderFrame(stage, ctx, time) {
    const { context, canvas } = stage;
    const frame = frameAt(ctx.timeline, time);
    if (!frame) return;
    drawSlide(ctx.layerA, frame.current, frame.local, ctx);
    if (frame.next) {
        drawSlide(ctx.layerB, frame.next, frame.nextLocal, ctx);
        context.clearRect(0, 0, canvas.width, canvas.height);
        composeTransition(context, canvas.width, canvas.height, ctx.layerA, ctx.layerB, frame.transition, frame.progress, ctx);
    } else {
        context.clearRect(0, 0, canvas.width, canvas.height);
        context.drawImage(ctx.layerA.canvas, 0, 0);
    }
    if (ctx.options.logo && ctx.brandText) {
        drawBrandMark(context, canvas.width, canvas.height, ctx.brandText, ctx.brand, fontStack());
    }
    // פס התקדמות דק בתחתית הבמה (רק בתצוגה המקדימה).
    if (ctx.preview) {
        context.fillStyle = VIDEO_THEMES[ctx.options.theme].accent;
        context.fillRect(canvas.width * (1 - time / ctx.timeline.duration), canvas.height - 4, canvas.width, 4);
    }
}

function buildRenderContext(options, preview) {
    // התצוגה המקדימה תמיד באיכות רגילה (קלה למכשיר); בענן — לפי האיכות שנבחרה.
    const aspect = videoSize(preview ? { ...options, quality: 'standard' } : options);
    const stageCanvas = $('videoMakerCanvas');
    stageCanvas.width = aspect.width;
    stageCanvas.height = aspect.height;
    const stage = { canvas: stageCanvas, context: stageCanvas.getContext('2d') };
    const timeline = buildTimeline(assets.items.length, options, assets.seed);
    return {
        stage,
        ctx: {
            options, preview, timeline,
            items: assets.items,
            bitmaps: assets.bitmaps,
            seed: assets.seed,
            title: pendingAlbum.title,
            subtitle: pendingAlbum.subtitle || (assets.items.length === 1 ? 'תמונה אחת' : `${assets.items.length} תמונות`),
            brand: brandSettings || {},
            brandText: brandSettings?.text || '',
            layerA: makeLayer(aspect.width, aspect.height),
            layerB: makeLayer(aspect.width, aspect.height),
            scratch: makeLayer(8, 8)
        }
    };
}

// --- מוזיקה (קובץ מקומי שהצופה בחר; אינו עולה לשום מקום) ---

// משך קובץ שמע מהמטא-דאטה (בלי לפענח את כל הקובץ). 0 אם לא ידוע.
function audioFileSeconds(file) {
    return new Promise(resolve => {
        const audio = document.createElement('audio');
        const url = URL.createObjectURL(file);
        let done = false;
        const finish = value => {
            if (done) return;
            done = true;
            URL.revokeObjectURL(url);
            audio.removeAttribute('src');
            resolve(Number.isFinite(value) && value > 0 ? value : 0);
        };
        audio.preload = 'metadata';
        audio.onloadedmetadata = () => finish(audio.duration);
        audio.onerror = () => finish(0);
        setTimeout(() => finish(0), 10_000);
        audio.src = url;
    });
}

// קובץ המוזיקה מקוצר לאורך הסרטון (+2 שניות): MP3 ו-WAV נחתכים בבתים, בלי פענוח,
// כך שגם קובץ ענק עולה כקובץ קטן. פורמט אחר נשלח כמו שהוא. נשמר לפי קובץ ואורך.
let musicPrepared = null;
async function preparedMusic(seconds) {
    const file = $('videoMakerMusic')?.files?.[0];
    if (!file) return null;
    const key = `${file.name}|${file.size}|${file.lastModified}|${Math.ceil(seconds)}`;
    if (musicPrepared?.key === key) return musicPrepared.file;
    const head = new Uint8Array(await file.slice(0, 256 * 1024).arrayBuffer());
    const kind = musicKind(head, file.name, file.type);
    let result = file;
    if (kind === 'wav') {
        const plan = planWavTrim(head, file.size, seconds);
        if (plan && plan.dataStart + plan.dataBytes < file.size) {
            result = new File([plan.header, file.slice(plan.dataStart, plan.dataStart + plan.dataBytes)], file.name, { type: file.type || 'audio/wav' });
        }
    } else if (kind === 'mp3') {
        const audioStart = id3v2Size(head);
        const length = mp3TrimLength(file.size, audioStart, await audioFileSeconds(file), seconds);
        if (length < file.size) {
            const patch = mp3LengthTagPatch(head, audioStart);
            const parts = patch && patch.length < length ? [patch, file.slice(patch.length, length)] : [file.slice(0, length)];
            result = new File(parts, file.name, { type: file.type || 'audio/mpeg' });
        }
    }
    musicPrepared = { key, file: result };
    return result;
}

async function buildAudio(duration) {
    const file = await preparedMusic(duration).catch(() => $('videoMakerMusic')?.files?.[0] || null);
    if (!file) return null;
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return null;
    const audioContext = new AudioContextClass();
    try {
        const buffer = await audioContext.decodeAudioData(await file.arrayBuffer());
        const source = audioContext.createBufferSource();
        source.buffer = buffer;
        source.loop = buffer.duration < duration;
        const gain = audioContext.createGain();
        const now = audioContext.currentTime;
        gain.gain.setValueAtTime(0, now);
        gain.gain.linearRampToValueAtTime(0.9, now + 1.2);
        gain.gain.setValueAtTime(0.9, now + Math.max(1.3, duration - 2.2));
        gain.gain.linearRampToValueAtTime(0, now + duration);
        const destination = audioContext.createMediaStreamDestination();
        source.connect(gain);
        gain.connect(destination);
        gain.connect(audioContext.destination);
        return {
            stream: destination.stream,
            start: () => source.start(),
            stop: () => {
                try { source.stop(); } catch { /* כבר נעצר */ }
                audioContext.close().catch(() => {});
            }
        };
    } catch (error) {
        audioContext.close().catch(() => {});
        window.showNotification('קובץ המוזיקה לא נקרא. הסרטון ייווצר בלי מוזיקה.', false);
        console.warn('Video maker: audio decode failed', error);
        return null;
    }
}

// --- הפעלה: תצוגה מקדימה או הקלטה ---

function stopPlayer() {
    const current = player;
    player = null;
    if (!current) return;
    cancelAnimationFrame(current.raf);
    current.audio?.stop();
    if (current.recorder && current.recorder.state !== 'inactive') {
        current.cancelled = true;
        try { current.recorder.stop(); } catch { /* כבר נעצר */ }
    }
}

async function play({ record }) {
    if (!pendingAlbum || player || activeJob) return;
    if (!pendingAlbum.ownerUid || pendingAlbum.ownerUid !== approvedViewerUid()) {
        resetVideoMaker();
        return;
    }
    const options = readForm();
    writePrefs(options);
    if (!(await ensureAssets())) return;
    if (!pendingAlbum) return;
    clearResult();

    const { stage, ctx } = buildRenderContext(options, !record);
    const duration = ctx.timeline.duration;
    const session = { raf: 0, recorder: null, audio: null, cancelled: false };
    player = session;
    setBusy(true, record ? 'recording' : 'preview');
    $('videoMakerStage')?.removeAttribute('hidden');

    let chunks = [];
    let mimeType = '';
    if (record) {
        if (typeof MediaRecorder !== 'function' || typeof stage.canvas.captureStream !== 'function') {
            player = null;
            setBusy(false);
            window.showNotification('הדפדפן הזה אינו יודע להקליט סרטון. נסה בכרום, באדג׳ או בספארי עדכני.', false);
            return;
        }
        mimeType = pickRecorderType(type => MediaRecorder.isTypeSupported(type));
        session.audio = await buildAudio(duration);
        if (player !== session) { session.audio?.stop(); return; }
        const stream = stage.canvas.captureStream(VIDEO_FPS);
        session.audio?.stream.getAudioTracks().forEach(track => stream.addTrack(track));
        const shortSide = Math.min(stage.canvas.width, stage.canvas.height);
        session.recorder = new MediaRecorder(stream, {
            ...(mimeType ? { mimeType } : {}),
            videoBitsPerSecond: shortSide >= 1000 ? 9_000_000 : 7_000_000,
            audioBitsPerSecond: 160_000
        });
        session.recorder.ondataavailable = event => { if (event.data?.size) chunks.push(event.data); };
        session.recorder.onstop = () => {
            stream.getTracks().forEach(track => track.stop());
            if (session.cancelled || !pendingAlbum) { chunks = []; return; }
            const type = session.recorder.mimeType || mimeType || 'video/webm';
            const blob = new Blob(chunks, { type });
            chunks = [];
            showResult(blob, type);
        };
        renderFrame(stage, ctx, 0);
        session.recorder.start(1000);
        session.audio?.start();
    }

    const startedAt = performance.now();
    const tick = () => {
        if (player !== session) return;
        const elapsed = (performance.now() - startedAt) / 1000;
        const time = Math.min(elapsed, duration);
        renderFrame(stage, ctx, time);
        const label = record ? 'מקליט את הסרטון' : 'תצוגה מקדימה';
        setProgress(`${label}… ${formatDuration(time)} / ${formatDuration(duration)}`, time / duration);
        if (elapsed >= duration) {
            player = null;
            session.audio?.stop();
            if (session.recorder) {
                setProgress('מסיים את הקובץ…', 1);
                // עוד רגע קצר כדי שהפריים האחרון ייכנס להקלטה.
                setTimeout(() => {
                    try { session.recorder.stop(); } catch { /* כבר נעצר */ }
                    setBusy(false);
                }, 250);
            } else {
                setProgress('');
                setBusy(false);
            }
            return;
        }
        session.raf = requestAnimationFrame(tick);
    };
    session.raf = requestAnimationFrame(tick);
}

function showResult(blob, type, title = pendingAlbum?.title) {
    clearResult();
    resultUrl = URL.createObjectURL(blob);
    const video = $('videoMakerResult');
    if (video) video.src = resultUrl;
    $('videoMakerResultBox')?.removeAttribute('hidden');
    attachResultFile(blob, type, title);
    setProgress('');
    window.showNotification('הסרטון מוכן! אפשר לצפות בו, להוריד או לשתף.', true);
    window.scheduleIconRefresh?.();
}

// כפתורי ההורדה והשיתוף של התוצאה — לקובץ שכבר כולו בזיכרון.
function attachResultFile(blob, type, title) {
    if (!resultUrl) resultUrl = URL.createObjectURL(blob);
    const sizeMb = (blob.size / 1024 / 1024).toFixed(1);
    const meta = $('videoMakerResultMeta');
    if (meta) meta.textContent = `${type.includes('mp4') ? 'MP4' : 'WebM'} · ${sizeMb}MB`;
    const download = $('videoMakerDownloadBtn');
    if (download) {
        download.disabled = false;
        download.onclick = () => {
            const link = document.createElement('a');
            link.href = resultUrl;
            link.download = videoFileName(title, type);
            document.body.appendChild(link);
            link.click();
            link.remove();
            window.countUsage?.('downloads');
        };
    }
    $('videoMakerDriveUpload')?.remove();
    if (download) {
        const drive = driveUploadButton(async () => ({ blob, name: videoFileName(title, type) }));
        drive.id = 'videoMakerDriveUpload';
        download.after(drive);
    }
    const share = $('videoMakerShareBtn');
    if (share) {
        const file = new File([blob], videoFileName(title, type), { type });
        const canShare = typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] });
        share.hidden = !canShare;
        share.onclick = canShare ? () => navigator.share({ files: [file], title: title || 'סרטון' }).catch(() => {}) : null;
    }
}

// --- פתיחה, עצירה ואיפוס ---

function openDialog(album) {
    const ownerUid = approvedViewerUid();
    if (!ownerUid) {
        window.showNotification('יצירת סרטון זמינה למשתמשים מחוברים ומאושרים.', false);
        return;
    }
    const key = album.folderId ? `folder:${album.folderId}` : `sel:${album.records.map(item => item.id).join(',')}`;
    if (pendingAlbum?.key !== key) {
        stopPlayer();
        releaseAssets();
        clearResult();
    }
    pendingAlbum = { ...album, ownerUid, key };
    fillForm(readPrefs());
    const form = $('videoMakerForm');
    if (form && !form.dataset.bound) {
        form.dataset.bound = '1';
        form.addEventListener('change', () => { writePrefs(readForm()); updateSummary(); });
    }
    setProgress('');
    setBusy(false);
    updateSummary();
    window.openModal('videoMakerModal');
    renderCloudJobs();
    refreshCloudJobs().catch(() => {});
    window.scheduleIconRefresh?.();
}

window.openFolderVideoMaker = function(folderId) {
    const id = window.safeRecordId(folderId);
    const folder = window.state.folders.find(item => window.safeRecordId(item.id) === id);
    if (!folder || id === 'all') return;
    const loaded = window.getLoadedFolderImages?.(id)?.length || 0;
    openDialog({
        title: folder.name || 'אירוע',
        subtitle: folder.description ? String(folder.description).slice(0, 80) : '',
        folderId: id,
        expected: Math.max(loaded, Number(window.state.folderCounts?.[id]) || 0)
    });
};

window.openSelectionVideoMaker = function() {
    const records = window.state.images.filter(item => window.state.selectedMediaIds.has(window.safeRecordId(item.id)));
    if (!records.length) {
        window.showNotification('לא נבחרו פריטים לסרטון.', false);
        return;
    }
    const folderIds = new Set(records.map(item => window.safeRecordId(item.folderId)));
    const folder = folderIds.size === 1
        ? window.state.folders.find(item => window.safeRecordId(item.id) === [...folderIds][0])
        : null;
    openDialog({ title: folder?.name || 'רגעים נבחרים', subtitle: '', records, expected: records.length });
};

// --- סרטון בענן: שליחה, מעקב והורדה ---
// "צור סרטון" שולח את הבקשה ל-Worker, והסרטון נוצר ב-GitHub Actions
// (scripts/video-render.mjs) — לא במכשיר. אפשר לסגור את החלון ולחזור אחר כך.

const CLOUD_POLL_MS = 15_000;
const CLOUD_STATUS = { queued: 'ממתין בתור', rendering: 'נוצר בענן', done: 'מוכן', failed: 'נכשל' };
let cloudJobs = [];
let cloudPoll = 0;
let cloudSending = false;

function stopCloudPolling() {
    clearTimeout(cloudPoll);
    cloudPoll = 0;
}

function scheduleCloudPolling() {
    stopCloudPolling();
    const modalOpen = !$('videoMakerModal')?.classList.contains('hidden');
    if (!modalOpen || !cloudJobs.some(job => ['queued', 'rendering'].includes(job.status))) return;
    cloudPoll = setTimeout(() => { refreshCloudJobs().catch(() => {}); }, CLOUD_POLL_MS);
}

// הסרטון יורד כטקסט (JSON עם base64 בחלקים) ונבנה מחדש בדפדפן, כי סינון כמו
// נטפרי חוסם או מעכב קבצי וידאו שמגיעים מהרשת.
// • סרטון מקוטע (manifest.codecs): מתנגן בחלון כבר מהחלקים הראשונים (MediaSource),
//   והשאר ממשיך להיטען ברקע. בלי MediaSource — מנגנים כשהכול ירד.
// • חלק שלא מתקדם 20 שניות נעצר ומנוסה שוב. בסוף הטעינה חלק איטי מקבל בקשה
//   כפולה, והראשונה שמסתיימת מנצחת — כך הטעינה לא נתקעת על החלק האחרון.
// • חלקים שירדו נשמרים, כך שלחיצה נוספת על "הצג" ממשיכה מאותה נקודה.
const PART_CONCURRENCY = 6;
const PART_ATTEMPTS = 6;
const PART_STALL_MS = 20_000;
const PART_HEDGE_MIN_MS = 6_000;
const partCache = new Map();
// הסרטון האחרון שנטען במלואו — פתיחה חוזרת שלו מיידית.
let cloudBlobCache = null;
// הטעינה הנוכחית: טעינה חדשה או סגירת החלון עוצרות אותה (החלקים שירדו נשמרים).
let cloudLoad = null;

function base64ToBytes(text) {
    if (typeof Uint8Array.fromBase64 === 'function') return Uint8Array.fromBase64(text);
    const binary = atob(text);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
    return bytes;
}

function cancelledError() {
    return Object.assign(new Error('cancelled'), { name: 'AbortError' });
}

// מוריד את כל החלקים (מה שעוד חסר), onPart(index, bytes) לכל חלק שמוכן — גם לחלקים
// שכבר היו בזיכרון — ומחזיר את כל החלקים לפי הסדר.
async function loadCloudVideoParts(job, manifest, { signal, onProgress, onPart }) {
    const base = `/video/jobs/${encodeURIComponent(job.id)}`;
    const total = Number(manifest.parts);
    const bytesTotal = Number(manifest.bytes) || 0;
    const partBytes = Number(manifest.partBytes) || Math.ceil(bytesTotal / total) || 1;
    const cacheKey = `${job.id}|${manifest.etag || ''}|${total}|${bytesTotal}`;
    let cached = partCache.get(job.id);
    if (!cached || cached.key !== cacheKey) {
        cached = { key: cacheKey, parts: new Array(total) };
        partCache.clear();
        partCache.set(job.id, cached);
    }
    const parts = cached.parts;
    // התקדמות לפי בתים שהגיעו (גם בתוך חלק), כדי שהאחוזים יזוזו ברציפות.
    const expected = index => Math.ceil(Math.max(1, Math.min(partBytes, bytesTotal - index * partBytes)) / 3) * 4 + 48;
    let expectedTotal = 0;
    for (let index = 0; index < total; index++) expectedTotal += expected(index);
    const received = new Map();
    let doneUnits = 0;
    const report = () => {
        let inflight = 0;
        for (const [index, count] of received) inflight += Math.min(count, expected(index));
        onProgress?.(Math.min(1, (doneUnits + inflight) / expectedTotal));
    };
    const queue = [];
    for (let index = 0; index < total; index++) {
        if (parts[index]) { doneUnits += expected(index); onPart?.(index, parts[index]); } else queue.push(index);
    }
    report();
    let next = 0;
    const durations = [];
    const hedgeDelay = () => {
        if (!durations.length) return 20_000;
        const sorted = [...durations].sort((a, b) => a - b);
        return Math.max(PART_HEDGE_MIN_MS, sorted[Math.floor(sorted.length / 2)] * 2.5);
    };
    const loadPart = index => new Promise((resolve, reject) => {
        const controllers = new Set();
        const startedAt = Date.now();
        let settled = false, failures = 0, running = 0, attempts = 0, hedgeTimer = null;
        const settle = (error, value) => {
            if (settled) return;
            settled = true;
            clearInterval(hedgeTimer);
            signal?.removeEventListener('abort', onAbort);
            for (const controller of controllers) controller.abort();
            if (error) reject(error); else resolve(value);
        };
        const onAbort = () => settle(cancelledError());
        if (signal?.aborted) { settle(cancelledError()); return; }
        signal?.addEventListener('abort', onAbort, { once: true });
        const attempt = () => {
            if (settled) return;
            const controller = new AbortController();
            controllers.add(controller);
            running += 1;
            attempts += 1;
            let got = 0;
            // a= שונה בכל ניסיון, כדי שאף מטמון בדרך לא יחזיר תשובה שנקטעה.
            window.r2FetchJson(`${base}/part/${index}?a=${attempts}`, {
                signal: controller.signal,
                stallMs: PART_STALL_MS,
                onBytes: count => {
                    got += count;
                    if (got > (received.get(index) || 0)) { received.set(index, got); report(); }
                }
            }).then(payload => {
                if (typeof payload?.data !== 'string' || !payload.data) throw new Error('part_empty');
                const bytes = base64ToBytes(payload.data);
                durations.push(Date.now() - startedAt);
                settle(null, bytes);
            }).catch(error => {
                controllers.delete(controller);
                running -= 1;
                if (settled) return;
                failures += 1;
                if (failures >= PART_ATTEMPTS) { if (!running) settle(error); return; }
                if (!running) setTimeout(() => tracked(), Math.min(8000, 1000 * failures));
            });
        };
        // בקשה כפולה רק בסוף (אין עוד חלקים שממתינים), כדי לא להעמיס באמצע. נבדק כל
        // שנייה, כי הזמן הצפוי לחלק מתעדכן ככל שחלקים אחרים מסתיימים.
        let lastAttemptAt = Date.now();
        const baseAttempt = attempt;
        const tracked = () => { lastAttemptAt = Date.now(); baseAttempt(); };
        hedgeTimer = setInterval(() => {
            if (settled || running !== 1 || next < queue.length) return;
            if (Date.now() - lastAttemptAt >= hedgeDelay()) tracked();
        }, 1000);
        tracked();
    });
    let failure = null;
    const worker = async () => {
        while (next < queue.length && !failure) {
            const index = queue[next++];
            try {
                parts[index] = await loadPart(index);
            } catch (error) {
                failure = failure || error;
                return;
            }
            received.delete(index);
            doneUnits += expected(index);
            report();
            onPart?.(index, parts[index]);
        }
    };
    await Promise.all(Array.from({ length: Math.min(PART_CONCURRENCY, queue.length) }, worker));
    if (signal?.aborted) throw cancelledError();
    if (failure) throw failure;
    return parts;
}

// ניגון תוך כדי טעינה: החלקים נכנסים ל-MediaSource לפי הסדר. כל תקלה כאן
// (דפדפן, זיכרון) לא עוצרת את הטעינה — בסוף מנגנים מהקובץ המלא.
function createCloudStreamer(MediaSourceType, mime, duration, onFirstData) {
    const video = $('videoMakerResult');
    const mediaSource = new MediaSourceType();
    const url = URL.createObjectURL(mediaSource);
    if (window.ManagedMediaSource && MediaSourceType === window.ManagedMediaSource) video.disableRemotePlayback = true;
    let sourceBuffer = null;
    let failed = false;
    let nextIndex = 0;
    const pending = new Map();
    const opened = new Promise((resolve, reject) => {
        mediaSource.addEventListener('sourceopen', resolve, { once: true });
        setTimeout(() => reject(new Error('mediasource_not_opened')), 15_000);
    });
    video.src = url;
    const appendOnce = bytes => new Promise((resolve, reject) => {
        const cleanup = () => {
            sourceBuffer.removeEventListener('updateend', onEnd);
            sourceBuffer.removeEventListener('error', onError);
        };
        const onEnd = () => { cleanup(); resolve(); };
        const onError = () => { cleanup(); reject(new Error('append_failed')); };
        sourceBuffer.addEventListener('updateend', onEnd);
        sourceBuffer.addEventListener('error', onError);
        try { sourceBuffer.appendBuffer(bytes); } catch (error) { cleanup(); reject(error); }
    });
    const removeRange = (start, end) => new Promise(resolve => {
        sourceBuffer.addEventListener('updateend', resolve, { once: true });
        try { sourceBuffer.remove(start, end); } catch { resolve(); }
    });
    const append = async bytes => {
        try {
            await appendOnce(bytes);
        } catch (error) {
            // אין מקום: מפנים את מה שכבר נוגן ומנסים שוב פעם אחת.
            const until = (video.currentTime || 0) - 10;
            if (error?.name !== 'QuotaExceededError' || until <= 0) throw error;
            await removeRange(0, until);
            await appendOnce(bytes);
        }
    };
    let chain = opened.then(() => {
        sourceBuffer = mediaSource.addSourceBuffer(mime);
        if (duration > 0) { try { mediaSource.duration = duration; } catch { /* יתעדכן מהקטעים */ } }
    });
    const fail = error => {
        if (!failed) console.warn('Cloud video streaming fell back to the full file', error);
        failed = true;
        pending.clear();
    };
    const pump = () => {
        chain = chain.then(async () => {
            while (!failed && pending.has(nextIndex)) {
                const bytes = pending.get(nextIndex);
                pending.delete(nextIndex);
                await append(bytes);
                nextIndex += 1;
                if (nextIndex === 1) onFirstData?.();
            }
        }).catch(fail);
    };
    chain.catch(fail);
    return {
        url,
        push(index, bytes) {
            if (failed || index < nextIndex) return;
            pending.set(index, bytes);
            pump();
        },
        async finish(total) {
            await chain.catch(() => {});
            if (failed || nextIndex < total) return false;
            try { mediaSource.endOfStream(); } catch { /* כבר נסגר */ }
            return true;
        }
    };
}

// "הצג": הסרטון נטען כטקסט בחלקים ומוצג בנגן שבתוך החלון — בלי לעבור לכתובת
// אחרת ובלי הורדה אוטומטית. "הורדת הסרטון" שומרת אותו מהזיכרון.
async function downloadCloudVideo(job, button) {
    if (button?.disabled) return;
    cloudLoad?.abort();
    const controller = new AbortController();
    const load = { abort: () => controller.abort() };
    cloudLoad = load;
    const label = button?.textContent || '';
    const setLabel = text => { if (button) button.textContent = text; };
    if (button) button.disabled = true;
    setLabel('טוען…');
    const video = $('videoMakerResult');
    const resumeAt = video && resultStreamUrl && video.currentTime > 1 ? video.currentTime : 0;
    let streaming = null;
    try {
        if (cloudBlobCache?.jobId === job.id) {
            showResult(cloudBlobCache.blob, 'video/mp4', job.title);
            revealCloudResult(true);
            return;
        }
        const manifest = await window.r2Request(`/video/jobs/${encodeURIComponent(job.id)}/manifest`);
        const total = Number(manifest?.parts);
        if (!Number.isInteger(total) || total < 1 || total > 2000) throw new Error('manifest_invalid');
        const MediaSourceType = window.ManagedMediaSource || window.MediaSource;
        const mime = manifest.fragmented && manifest.codecs ? `video/mp4; codecs="${manifest.codecs}"` : '';
        if (mime && MediaSourceType?.isTypeSupported?.(mime)) {
            clearResult();
            streaming = createCloudStreamer(MediaSourceType, mime, Number(manifest.duration) || 0, () => {
                if (cloudLoad !== load) return;
                if (resumeAt) video.currentTime = resumeAt;
                revealCloudResult(true);
            });
            resultStreamUrl = streaming.url;
            const download = $('videoMakerDownloadBtn');
            if (download) { download.disabled = true; download.onclick = null; }
            const share = $('videoMakerShareBtn');
            if (share) share.hidden = true;
            const meta = $('videoMakerResultMeta');
            if (meta) meta.textContent = `MP4 · ${(Number(manifest.bytes) / 1024 / 1024).toFixed(1)}MB`;
        }
        const parts = await loadCloudVideoParts(job, manifest, {
            signal: controller.signal,
            onProgress: fraction => { if (cloudLoad === load) setLabel(`טוען… ${Math.round(fraction * 100)}%`); },
            onPart: (index, bytes) => streaming?.push(index, bytes)
        });
        const blob = new Blob(parts, { type: 'video/mp4' });
        if (Number(manifest.bytes) && blob.size !== Number(manifest.bytes)) throw new Error('size_mismatch');
        partCache.delete(job.id);
        cloudBlobCache = { jobId: job.id, blob };
        if (cloudLoad !== load) return;
        if (streaming && await streaming.finish(total)) {
            attachResultFile(blob, 'video/mp4', job.title);
            window.showNotification('הסרטון נטען במלואו. אפשר גם להוריד או לשתף.', true);
            return;
        }
        const at = streaming && video ? video.currentTime : resumeAt;
        showResult(blob, 'video/mp4', job.title);
        if (at && video) video.currentTime = at;
        revealCloudResult(true);
    } catch (error) {
        if (error?.name === 'AbortError' || cloudLoad !== load) return;
        console.warn('Cloud video load failed', error);
        const message = error?.message && !/^[a-z_]+$/.test(error.message) && error.code !== 'stalled' ? error.message : '';
        window.showNotification(message || (streaming ? 'הטעינה נעצרה. לחץ שוב על "הצג" כדי להמשיך מאותה נקודה.' : 'טעינת הסרטון נכשלה. בדוק את החיבור ולחץ שוב על "הצג".'), false);
    } finally {
        if (cloudLoad === load) cloudLoad = null;
        if (button) { button.disabled = false; button.textContent = label; }
    }
}

function revealCloudResult(play) {
    const box = $('videoMakerResultBox');
    box?.removeAttribute('hidden');
    box?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
    if (play) $('videoMakerResult')?.play?.()?.catch?.(() => {});
}

async function deleteCloudVideo(job) {
    try {
        await window.r2Request(`/video/jobs/${encodeURIComponent(job.id)}`, { method: 'DELETE' });
        cloudJobs = cloudJobs.filter(item => item.id !== job.id);
        renderCloudJobs();
    } catch (error) {
        window.showNotification(error.message || 'המחיקה נכשלה.', false);
    }
}

function renderCloudJobs() {
    const box = $('videoMakerCloudBox');
    const list = $('videoMakerCloudList');
    if (!box || !list) return;
    box.hidden = !cloudJobs.length;
    list.replaceChildren(...cloudJobs.map(job => {
        const row = document.createElement('li');
        row.className = 'video-maker-cloud-row';
        row.dataset.status = job.status;
        const text = document.createElement('span');
        text.className = 'video-maker-cloud-text';
        const name = document.createElement('strong');
        name.textContent = job.title;
        const status = document.createElement('span');
        status.className = 'u-num';
        let label = CLOUD_STATUS[job.status] || job.status;
        if (job.status === 'rendering' && job.progress) label += ` · ${Math.round(job.progress * 100)}%`;
        if (job.status === 'done' && job.size) label += ` · ${(job.size / 1024 / 1024).toFixed(1)}MB`;
        if (job.status === 'failed' && job.error) label += ` · ${job.error}`;
        status.textContent = label;
        text.append(name, status);
        row.append(text);
        if (job.status === 'done') {
            const download = document.createElement('button');
            download.type = 'button';
            download.className = 'btn btn-primary';
            download.textContent = 'הצג';
            download.onclick = () => downloadCloudVideo(job, download);
            row.append(download, driveUploadButton(async () => {
                if (!approvedViewerUid()) throw new Error('יש להתחבר לחשבון מאושר.');
                const manifest = await window.r2Request(`/video/jobs/${encodeURIComponent(job.id)}/manifest`);
                const total = Number(manifest?.parts);
                if (!Number.isInteger(total) || total < 1 || total > 2000) throw new Error('הסרטון אינו זמין.');
                const parts = await loadCloudVideoParts(job, manifest, { signal: new AbortController().signal });
                const blob = new Blob(parts, { type: 'video/mp4' });
                if (Number(manifest.bytes) && blob.size !== Number(manifest.bytes)) throw new Error('הסרטון נטען באופן חלקי.');
                return { blob, name: videoFileName(job.title, 'video/mp4') };
            }));
        }
        if (job.status !== 'rendering') {
            const remove = document.createElement('button');
            remove.type = 'button';
            remove.className = 'btn btn-secondary';
            remove.textContent = 'מחיקה';
            remove.setAttribute('aria-label', `מחיקת הסרטון ${job.title}`);
            remove.onclick = () => deleteCloudVideo(job);
            row.append(remove);
        }
        return row;
    }));
}

async function refreshCloudJobs() {
    if (!approvedViewerUid()) return;
    const before = new Map(cloudJobs.map(job => [job.id, job.status]));
    try {
        const payload = await window.r2Request('/video/jobs');
        cloudJobs = Array.isArray(payload?.jobs) ? payload.jobs : [];
    } catch (error) {
        console.warn('Cloud video list failed', error);
    }
    for (const job of cloudJobs) {
        if (job.status === 'done' && before.get(job.id) && before.get(job.id) !== 'done') {
            window.showNotification(`הסרטון "${job.title}" מוכן להורדה!`, true);
        }
    }
    renderCloudJobs();
    scheduleCloudPolling();
}

async function sendCloudVideo() {
    if (!pendingAlbum || cloudSending || player || activeJob) return;
    if (!pendingAlbum.ownerUid || pendingAlbum.ownerUid !== approvedViewerUid()) {
        resetVideoMaker();
        return;
    }
    const options = readForm();
    writePrefs(options);
    cloudSending = true;
    setBusy(true, 'cloud');
    try {
        const job = { cancelled: false, aborts: new Set() };
        activeJob = job;
        const records = await albumRecords(pendingAlbum, job);
        activeJob = null;
        if (job.cancelled) return;
        const prepared = prepareVideoItems(records, { order: options.order });
        if (!prepared.items.length) {
            window.showNotification('אין באלבום תמונות שאפשר להכניס לסרטון.', false);
            return;
        }
        setProgress('שולח את הבקשה לענן…', 0.5);
        const brand = await loadBrandSettings();
        const form = new FormData();
        form.append('job', JSON.stringify({
            title: pendingAlbum.title,
            subtitle: pendingAlbum.subtitle || '',
            options,
            brand,
            imageIds: prepared.items.map(item => item.id)
        }));
        if ($('videoMakerMusic')?.files?.[0]) {
            const seconds = buildTimeline(prepared.items.length, options).duration;
            setProgress(`מכין את המוזיקה לאורך הסרטון (${formatDuration(seconds)})…`, 0.5);
            const music = await preparedMusic(seconds);
            if (music.size > VIDEO_MAX_MUSIC_BYTES) {
                window.showNotification('קובץ המוזיקה גדול מ־50MB ואי אפשר לקצר אותו בפורמט הזה. נסה קובץ MP3 או WAV.', false);
                setProgress('');
                return;
            }
            form.append('music', music, music.name);
        }
        const payload = await window.r2Request('/video/jobs', { method: 'POST', body: form, timeoutMs: 120_000 });
        setProgress('');
        const skipped = Number(payload?.skipped) || 0;
        window.showNotification(
            `הסרטון נוצר עכשיו בענן. אפשר לסגור את החלון — כשיהיה מוכן הוא יופיע כאן להורדה.${skipped ? ` (${skipped} פריטים שאינם מאושרים לא נכללו.)` : ''}`,
            true
        );
        if (payload?.job) cloudJobs = [payload.job, ...cloudJobs.filter(item => item.id !== payload.job.id)];
        renderCloudJobs();
        scheduleCloudPolling();
    } catch (error) {
        setProgress('');
        window.showNotification(error.message || 'שליחת הסרטון לענן נכשלה. נסה שוב.', false);
    } finally {
        activeJob = null;
        cloudSending = false;
        setBusy(false);
    }
}

window.sendCloudVideoMaker = sendCloudVideo;

// --- ציור בענן ---
// video-render.yml פותח דף ריק עם Canvas בשם videoMakerCanvas וקורא לפונקציה
// הזו: אותו ציור בדיוק, אבל בלי חלון, בלי בדיקת צופה ובלי מוזיקה (המוזיקה
// מתווספת ב-ffmpeg). הציור הוא פריים אחר פריים (לא הקלטה בזמן אמת): כל פריים
// מצויר ברגע המדויק שלו (i / 30) ונשלח כ-JPEG ל-onFrames — כך אין פריימים
// שנופלים והתנועה חלקה לגמרי, גם כשהמחשב בענן איטי.
const HEADLESS_JPEG_QUALITY = 0.93;
const HEADLESS_BATCH_FRAMES = 15;

function canvasJpeg(canvas) {
    return new Promise((resolve, reject) => {
        canvas.toBlob(blob => (blob ? resolve(blob) : reject(new Error('frame_encode_failed'))), 'image/jpeg', HEADLESS_JPEG_QUALITY);
    });
}

window.renderVideoHeadless = async function({ title, subtitle = '', records, options, brandText = '', brand = {}, onProgress, onStart, onFrames } = {}) {
    const normalized = normalizeVideoOptions(options);
    const job = { cancelled: false, aborts: new Set() };
    const prepared = prepareVideoItems(records, { preferOriginal: true, order: normalized.order });
    const bitmaps = new Map();
    let next = 0;
    let done = 0;
    const loadOne = async () => {
        while (next < prepared.items.length) {
            const item = prepared.items[next++];
            try { bitmaps.set(item.id, await loadImage(item.src, job)); } catch (error) { console.warn('Cloud video: image failed', item.id, error?.message); }
            done += 1;
            onProgress?.('loading', done / prepared.items.length);
        }
    };
    await Promise.all(Array.from({ length: Math.min(LOAD_CONCURRENCY, prepared.items.length) }, loadOne));
    const items = prepared.items.filter(item => bitmaps.has(item.id));
    if (!items.length) throw new Error('אף תמונה לא נטענה.');
    pendingAlbum = { title: title || 'סרטון', subtitle, key: 'cloud' };
    brandSettings = { ...brand, text: brandText };
    assets = { key: 'cloud', items, bitmaps, seed: hashSeed(`${pendingAlbum.title}|${items.map(item => item.id).join(',')}`) };
    try {
        const { stage, ctx } = buildRenderContext(normalized, false);
        const duration = ctx.timeline.duration;
        const frames = Math.max(1, Math.round(duration * VIDEO_FPS));
        await onStart?.({ duration, frames, fps: VIDEO_FPS, width: stage.canvas.width, height: stage.canvas.height });
        let batch = [];
        for (let index = 0; index < frames; index += 1) {
            renderFrame(stage, ctx, Math.min(index / VIDEO_FPS, duration));
            batch.push(await canvasJpeg(stage.canvas));
            if (batch.length >= HEADLESS_BATCH_FRAMES || index === frames - 1) {
                await onFrames(new Blob(batch, { type: 'image/jpeg' }), batch.length);
                batch = [];
                onProgress?.('recording', (index + 1) / frames);
            }
        }
        return { duration, frames, width: stage.canvas.width, height: stage.canvas.height, items: items.length, skipped: prepared.items.length - items.length };
    } finally {
        releaseAssets();
        pendingAlbum = null;
        brandSettings = null;
    }
};

window.previewVideoMaker = () => play({ record: false });
window.recordVideoMaker = () => play({ record: true });

// "עצור" וסגירת החלון: עוצרים טעינה, תצוגה מקדימה או הקלטה.
window.stopVideoMaker = function() {
    const job = activeJob;
    if (job) {
        job.cancelled = true;
        for (const abort of [...job.aborts]) abort();
        activeJob = null;
    }
    stopPlayer();
    cloudLoad?.abort();
    cloudLoad = null;
    setProgress('');
    setBusy(false);
};

function resetVideoMaker() {
    window.stopVideoMaker();
    stopCloudPolling();
    partCache.clear();
    cloudBlobCache = null;
    cloudJobs = [];
    renderCloudJobs();
    releaseAssets();
    clearResult();
    pendingAlbum = null;
    brandSettings = null;
    const music = $('videoMakerMusic');
    if (music) music.value = '';
    musicPrepared = null;
    const canvas = $('videoMakerCanvas');
    canvas?.getContext('2d')?.clearRect(0, 0, canvas.width, canvas.height);
    const modal = $('videoMakerModal');
    if (modal && !modal.classList.contains('hidden')) window.closeModal?.('videoMakerModal');
}
window.resetVideoMaker = resetVideoMaker;
