// יצירת סרטונים בענן — רץ ב-GitHub Actions (video-render.yml), לא במחשב של הצופה.
//
// 1. מתחבר ל-Worker עם אסימון OIDC של ה-workflow (כמו תהליך הרקע).
// 2. לוקח מהתור את הבקשה הבאה (/video/queue/next) וקורא את רשומות התמונות.
// 3. פותח דפדפן ללא ממשק ומצייר את הסרטון עם video-maker-ui.js — אותו ציור
//    בדיוק כמו בדפדפן — פריים אחר פריים (30 לשנייה, בלי פריימים שנופלים).
// 4. הפריימים (JPEG) זורמים ישר ל-ffmpeg, שמקודד MP4 ‏(H.264, מקוטע — מתנגן תוך כדי טעינה)
//    ומוסיף את המוזיקה, אם נשלחה, עם עמעום.
// 5. מעלה את התוצר בחלקים ומסמן את הבקשה כמוכנה; הצופה מוריד אותה מהגלריה.
import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { authenticate } from './background-jobs.mjs';

const UPLOAD_PART_BYTES = 48 * 1024 * 1024;
const STATIC_PORT = 8082;

// הסרטון כחלקי טקסט: JSON עם base64 של עד 2MB לכל חלק (כמו VIDEO_STREAM_PART_BYTES ב-worker/video.js).
export const TEXT_PART_BYTES = 2 * 1024 * 1024;
// MP4 מקוטע: moov ריק בהתחלה ואחריו קטעים (moof+mdat) — הדפדפן מנגן מהחלק הראשון.
export const FRAGMENT_FLAGS = '+frag_keyframe+empty_moov+default_base_moof';
export function videoTextParts(bytes, partBytes = TEXT_PART_BYTES) {
    const parts = [];
    for (let offset = 0, index = 0; offset < bytes.length; offset += partBytes, index++) {
        const data = Buffer.from(bytes.subarray(offset, offset + partBytes)).toString('base64');
        parts.push(Buffer.from(JSON.stringify({ success: true, index, data })));
    }
    return parts;
}

// הקלט: זרם JPEG רציף ב-stdin ‏(image2pipe), fps פריימים לשנייה.
export function ffmpegArgs({ music, output, duration, fps = 30 }) {
    const args = ['-y', '-hide_banner', '-loglevel', 'error',
        '-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'mjpeg', '-i', 'pipe:0'];
    if (music) args.push('-stream_loop', '-1', '-i', music);
    args.push('-map', '0:v:0');
    if (music) {
        const fadeOut = Math.max(0, duration - 2.2).toFixed(2);
        args.push('-map', '1:a:0', '-af', `afade=t=in:d=1.2,afade=t=out:st=${fadeOut}:d=2.2`, '-c:a', 'aac', '-b:a', '192k');
    }
    args.push('-t', duration.toFixed(3), '-r', String(fps), '-c:v', 'libx264', '-preset', 'medium', '-crf', '19',
        '-profile:v', 'high', '-pix_fmt', 'yuv420p', '-g', String(fps * 2), '-movflags', FRAGMENT_FLAGS, output);
    return args;
}

// מחרוזת codecs ל-MediaSource, מתוך הקובץ עצמו: avcC נותן פרופיל ורמה מדויקים.
// רק לקובץ מקוטע (mvex) — אחרת מחרוזת ריקה, והדפדפן טוען את כל הקובץ לפני הניגון.
export function streamCodecs(bytes) {
    const head = Buffer.from(bytes.buffer, bytes.byteOffset, Math.min(bytes.length, 4 * 1024 * 1024));
    const moof = head.indexOf('moof');
    const moov = moof > 0 ? head.subarray(0, moof) : head;
    const avc = moov.indexOf('avcC');
    if (moov.indexOf('mvex') < 0 || avc < 0 || avc + 8 > moov.length) return '';
    const hex = value => value.toString(16).padStart(2, '0');
    const codecs = [`avc1.${hex(moov[avc + 5])}${hex(moov[avc + 6])}${hex(moov[avc + 7])}`];
    if (moov.indexOf('mp4a') >= 0) codecs.push('mp4a.40.2');
    return codecs.join(', ');
}

// סרטון קיים (לא מקוטע) → MP4 מקוטע, בלי קידוד מחדש.
export function remuxArgs(input, output) {
    return ['-y', '-hide_banner', '-loglevel', 'error', '-i', input, '-map', '0', '-c', 'copy', '-movflags', FRAGMENT_FLAGS, output];
}

function runFfmpeg(args) {
    return new Promise((resolve, reject) => {
        const child = spawn('ffmpeg', args, { stdio: ['ignore', 'inherit', 'inherit'] });
        child.on('error', reject);
        child.on('exit', code => (code === 0 ? resolve() : reject(new Error(`ffmpeg exited with ${code}`))));
    });
}

// ffmpeg שמקבל פריימים ב-stdin; write ממתין כשהצינור מלא (כדי לא לצבור זיכרון).
export function startEncoder(args, spawnImpl = spawn) {
    const child = spawnImpl('ffmpeg', args, { stdio: ['pipe', 'inherit', 'inherit'] });
    const exited = new Promise((resolve, reject) => {
        child.on('error', reject);
        child.on('exit', code => (code === 0 ? resolve() : reject(new Error(`ffmpeg exited with ${code}`))));
    });
    exited.catch(() => {});
    child.stdin.on('error', () => {});
    return {
        write: chunk => new Promise((resolve, reject) => {
            if (child.exitCode !== null) { reject(new Error('ffmpeg_stopped')); return; }
            if (child.stdin.write(chunk)) resolve(); else child.stdin.once('drain', resolve);
        }),
        finish: () => { child.stdin.end(); return exited; },
        kill: () => { try { child.kill('SIGKILL'); } catch {} }
    };
}

export async function runVideoRender({ apiOrigin = process.env.GALLERY_API_ORIGIN, budgetMs = 50 * 60 * 1000, report = console.log } = {}) {
    const startedAt = Date.now();
    let token = await authenticate(apiOrigin);
    let tokenAt = Date.now();
    const freshToken = async () => {
        if (Date.now() - tokenAt > 20 * 60 * 1000) { token = await authenticate(apiOrigin); tokenAt = Date.now(); }
        return token;
    };
    const api = async (pathname, options = {}) => {
        const response = await fetch(`${apiOrigin}${pathname}`, {
            ...options, headers: { ...(options.headers || {}), Authorization: `Bearer ${await freshToken()}` },
            ...(options.body && typeof options.body !== 'string' ? { duplex: 'half' } : {}),
            signal: AbortSignal.timeout(options.timeoutMs || 120000)
        });
        if (options.raw) {
            if (!response.ok) throw new Error(`request_failed_${response.status}`);
            return response;
        }
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw Object.assign(new Error(data.code || `request_failed_${response.status}`), { status: response.status });
        return data;
    };
    const post = (pathname, data) => api(pathname, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data ?? {}) });
    // חלקי הצפייה (base64 ב-JSON) — מוכנים כאן, כדי שה-Worker רק יעביר אותם.
    const uploadStream = async (id, bytes) => {
        const parts = videoTextParts(bytes);
        for (let index = 0; index < parts.length; index++) {
            await api(`/video/jobs/${id}/upload/stream?part=${index}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: parts[index], timeoutMs: 300000 });
        }
        return { parts: parts.length, bytes: bytes.length, codecs: streamCodecs(bytes) };
    };

    let server, browser;
    const workDir = await fs.mkdtemp(path.join(os.tmpdir(), 'video-render-'));
    try {
        for (;;) {
            if (Date.now() - startedAt > budgetMs) { report(JSON.stringify({ stopped: 'budget' })); break; }
            const claim = await post('/video/queue/next');
            if (!claim.job && claim.streamJob) {
                // סרטון ישן בלי חלקי צפייה: מורידים את ה-MP4, ממירים למקוטע (בלי קידוד מחדש) ומעלים חלקים.
                const { id } = claim.streamJob;
                const input = path.join(workDir, `${id}-source.mp4`);
                const output = path.join(workDir, `${id}-stream.mp4`);
                try {
                    const source = await api(`/video/jobs/${id}/source`, { raw: true, timeoutMs: 600000 });
                    await fs.writeFile(input, Buffer.from(await source.arrayBuffer()));
                    await runFfmpeg(remuxArgs(input, output));
                    const bytes = await fs.readFile(output);
                    const stream = await uploadStream(id, bytes);
                    await post(`/video/jobs/${id}/stream-done`, { stream });
                    report(JSON.stringify({ streamJob: id, ...stream }));
                } catch (error) {
                    report(JSON.stringify({ streamJob: id, error: String(error?.message || error) }));
                } finally {
                    await Promise.all([input, output].map(file => fs.rm(file, { force: true })));
                }
                continue;
            }
            if (!claim.job) {
                if (claim.retry) continue;
                report(JSON.stringify({ queue: 'empty' }));
                break;
            }
            const job = claim.job;
            report(JSON.stringify({ job: job.id, items: job.imageIds.length }));
            let lastProgress = 0;
            const progress = async value => {
                if (Date.now() - lastProgress < 15000) return;
                lastProgress = Date.now();
                await post(`/video/jobs/${job.id}/progress`, { progress: value }).catch(() => {});
            };
            try {
                const records = [];
                for (const id of job.imageIds) {
                    try {
                        const result = await api(`/data/images/${encodeURIComponent(id)}`);
                        if (result.data) records.push({ ...result.data, id });
                    } catch (error) { report(JSON.stringify({ skippedImage: id, code: error.message })); }
                }
                if (!records.length) throw new Error('התמונות של הסרטון אינן זמינות עוד.');

                if (!server) {
                    server = spawn(process.execPath, ['e2e/static-server.mjs', String(STATIC_PORT)], { stdio: 'ignore', env: { ...process.env, E2E_ROOT: '.' } });
                    for (let attempt = 0; attempt < 50; attempt++) {
                        try { if ((await fetch(`http://127.0.0.1:${STATIC_PORT}/index.html`)).ok) break; } catch {}
                        await new Promise(resolve => setTimeout(resolve, 100));
                    }
                }
                browser ||= await chromium.launch({ headless: true });
                const page = await browser.newPage();
                let musicPath = '';
                if (job.hasMusic) {
                    const response = await api(`/video/jobs/${job.id}/music`, { raw: true });
                    musicPath = path.join(workDir, `${job.id}.music`);
                    await fs.writeFile(musicPath, Buffer.from(await response.arrayBuffer()));
                }
                const mp4Path = path.join(workDir, `${job.id}.mp4`);
                let encoder = null;
                // הדף מבקש תמונות מה-Worker (גם בכתובת הציבורית שלו); הבקשות עוברות דרך Node עם האסימון.
                await page.route(/^https:\/\//, async route => {
                    const target = new URL(route.request().url());
                    if (!target.pathname.startsWith('/media/')) return route.continue();
                    try {
                        const response = await api(target.pathname, { raw: true, timeoutMs: 90000 });
                        await route.fulfill({ status: 200, headers: { 'content-type': response.headers.get('content-type') || 'application/octet-stream', 'access-control-allow-origin': '*' }, body: Buffer.from(await response.arrayBuffer()) });
                    } catch { await route.abort(); }
                });
                // הפריימים יוצאים מהדף במנות ישר אל ffmpeg.
                await page.route('**/__video-start', async route => {
                    const info = JSON.parse(route.request().postData() || '{}');
                    encoder = startEncoder(ffmpegArgs({ music: musicPath, output: mp4Path, duration: Number(info.duration) || 1, fps: Number(info.fps) || 30 }));
                    await route.fulfill({ status: 204 });
                });
                await page.route('**/__video-frames', async route => {
                    try {
                        await encoder.write(route.request().postDataBuffer() || Buffer.alloc(0));
                        await route.fulfill({ status: 204 });
                    } catch { await route.fulfill({ status: 500 }); }
                });
                await page.exposeFunction('reportVideoProgress', (phase, value) => progress(phase === 'loading' ? value * 0.1 : 0.1 + value * 0.85));
                await page.route('**/video-runner.html', route => route.fulfill({ contentType: 'text/html', body:
                    '<!doctype html><html lang="he" dir="rtl"><head><meta charset="UTF-8"></head><body><canvas id="videoMakerCanvas"></canvas></body></html>' }));
                await page.goto(`http://127.0.0.1:${STATIC_PORT}/video-runner.html`);
                let rendered;
                try {
                    rendered = await page.evaluate(async ({ job, records }) => {
                        window.showNotification = () => {};
                        await import('/video-maker-ui.js');
                        const send = async (url, body) => {
                            const response = await fetch(url, { method: 'POST', body });
                            if (!response.ok) throw new Error('encoder_failed');
                        };
                        return window.renderVideoHeadless({
                            title: job.title, subtitle: job.subtitle, outro: job.outro || '', records, options: job.options,
                            brand: job.brand || {}, brandText: job.brand?.text || '',
                            onProgress: (phase, value) => window.reportVideoProgress(phase, value),
                            onStart: info => send('/__video-start', JSON.stringify(info)),
                            onFrames: blob => send('/__video-frames', blob)
                        });
                    }, { job, records });
                    await encoder.finish();
                } catch (error) {
                    encoder?.kill();
                    throw error;
                } finally {
                    await page.close();
                }
                report(JSON.stringify({ job: job.id, rendered }));
                await progress(0.96);

                const bytes = await fs.readFile(mp4Path);
                const { uploadId } = await post(`/video/jobs/${job.id}/upload/start`);
                const parts = [];
                for (let offset = 0, number = 1; offset < bytes.length; offset += UPLOAD_PART_BYTES, number++) {
                    const body = bytes.subarray(offset, offset + UPLOAD_PART_BYTES);
                    const result = await api(`/video/jobs/${job.id}/upload/part?uploadId=${encodeURIComponent(uploadId)}&part=${number}`, { method: 'PUT', body, timeoutMs: 300000 });
                    parts.push(result.part);
                }
                await post(`/video/jobs/${job.id}/upload/complete?uploadId=${encodeURIComponent(uploadId)}`, { parts });
                const stream = await uploadStream(job.id, bytes);
                await post(`/video/jobs/${job.id}/finish`, { ok: true, durationSeconds: rendered.duration, stream });
                report(JSON.stringify({ job: job.id, done: true, bytes: bytes.length }));
                await Promise.all([mp4Path, musicPath].filter(Boolean).map(file => fs.rm(file, { force: true })));
            } catch (error) {
                report(JSON.stringify({ job: job.id, failed: String(error.message || error).slice(0, 200) }));
                await post(`/video/jobs/${job.id}/finish`, { ok: false, error: 'יצירת הסרטון נכשלה. נסה שוב.' }).catch(() => {});
            }
        }
    } finally {
        await browser?.close();
        server?.kill('SIGTERM');
        await fs.rm(workDir, { recursive: true, force: true });
    }
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
    runVideoRender().catch(error => { console.error(`Video render failed: ${error.message}`); process.exitCode = 1; });
}
