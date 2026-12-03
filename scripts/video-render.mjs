// יצירת סרטונים בענן — רץ ב-GitHub Actions (video-render.yml), לא במחשב של הצופה.
//
// 1. מתחבר ל-Worker עם אסימון OIDC של ה-workflow (כמו תהליך הרקע).
// 2. לוקח מהתור את הבקשה הבאה (/video/queue/next) וקורא את רשומות התמונות.
// 3. פותח דפדפן ללא ממשק ומצייר את הסרטון עם video-maker-ui.js — אותו ציור
//    בדיוק כמו בדפדפן — ומקליט אותו (WebM).
// 4. ffmpeg ממיר ל-MP4 (H.264, faststart) ומוסיף את המוזיקה, אם נשלחה, עם עמעום.
// 5. מעלה את התוצר בחלקים ומסמן את הבקשה כמוכנה; הצופה מוריד אותה מהגלריה.
import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { authenticate } from './background-jobs.mjs';

const UPLOAD_PART_BYTES = 48 * 1024 * 1024;
const PAGE_CHUNK_BYTES = 8 * 1024 * 1024;
const STATIC_PORT = 8082;

export function ffmpegArgs({ input, music, output, duration }) {
    const args = ['-y', '-hide_banner', '-loglevel', 'error', '-i', input];
    if (music) args.push('-stream_loop', '-1', '-i', music);
    args.push('-map', '0:v:0');
    if (music) {
        const fadeOut = Math.max(0, duration - 2.2).toFixed(2);
        args.push('-map', '1:a:0', '-af', `afade=t=in:d=1.2,afade=t=out:st=${fadeOut}:d=2.2`, '-c:a', 'aac', '-b:a', '160k');
    }
    args.push('-t', duration.toFixed(2), '-r', '30', '-c:v', 'libx264', '-preset', 'medium', '-crf', '20',
        '-pix_fmt', 'yuv420p', '-movflags', '+faststart', output);
    return args;
}

function run(command, args) {
    return new Promise((resolve, reject) => {
        const child = spawn(command, args, { stdio: ['ignore', 'inherit', 'inherit'] });
        child.on('error', reject);
        child.on('exit', code => (code === 0 ? resolve() : reject(new Error(`${command} exited with ${code}`))));
    });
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

    let server, browser;
    const workDir = await fs.mkdtemp(path.join(os.tmpdir(), 'video-render-'));
    try {
        for (;;) {
            if (Date.now() - startedAt > budgetMs) { report(JSON.stringify({ stopped: 'budget' })); break; }
            const claim = await post('/video/queue/next');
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
                const webmPath = path.join(workDir, `${job.id}.webm`);
                await fs.writeFile(webmPath, Buffer.alloc(0));
                // הדף מבקש תמונות מה-Worker (גם בכתובת הציבורית שלו); הבקשות עוברות דרך Node עם האסימון.
                await page.route(/^https:\/\//, async route => {
                    const target = new URL(route.request().url());
                    if (!target.pathname.startsWith('/media/')) return route.continue();
                    try {
                        const response = await api(target.pathname, { raw: true, timeoutMs: 90000 });
                        await route.fulfill({ status: 200, headers: { 'content-type': response.headers.get('content-type') || 'application/octet-stream', 'access-control-allow-origin': '*' }, body: Buffer.from(await response.arrayBuffer()) });
                    } catch { await route.abort(); }
                });
                // ההקלטה יוצאת מהדף בחלקים אל קובץ מקומי.
                await page.route('**/__video-chunk', async route => {
                    await fs.appendFile(webmPath, route.request().postDataBuffer() || Buffer.alloc(0));
                    await route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } });
                });
                await page.exposeFunction('reportVideoProgress', (phase, value) => progress(phase === 'loading' ? value * 0.1 : 0.1 + value * 0.8));
                await page.route('**/video-runner.html', route => route.fulfill({ contentType: 'text/html', body:
                    '<!doctype html><html lang="he" dir="rtl"><head><meta charset="UTF-8"></head><body><canvas id="videoMakerCanvas"></canvas></body></html>' }));
                await page.goto(`http://127.0.0.1:${STATIC_PORT}/video-runner.html`);
                const rendered = await page.evaluate(async ({ job, records, chunkBytes }) => {
                    window.showNotification = () => {};
                    await import('/video-maker-ui.js');
                    const result = await window.renderVideoHeadless({
                        title: job.title, subtitle: job.subtitle, records, options: job.options,
                        brand: job.brand || {}, brandText: job.brand?.text || '',
                        onProgress: (phase, value) => window.reportVideoProgress(phase, value)
                    });
                    for (let offset = 0; offset < result.blob.size; offset += chunkBytes) {
                        const response = await fetch('/__video-chunk', { method: 'POST', body: result.blob.slice(offset, offset + chunkBytes) });
                        if (!response.ok) throw new Error('chunk_failed');
                    }
                    return { duration: result.duration, type: result.type, size: result.blob.size, items: result.items };
                }, { job, records, chunkBytes: PAGE_CHUNK_BYTES });
                await page.close();
                report(JSON.stringify({ job: job.id, recorded: rendered }));

                let musicPath = '';
                if (job.hasMusic) {
                    const response = await api(`/video/jobs/${job.id}/music`, { raw: true });
                    musicPath = path.join(workDir, `${job.id}.music`);
                    await fs.writeFile(musicPath, Buffer.from(await response.arrayBuffer()));
                }
                const mp4Path = path.join(workDir, `${job.id}.mp4`);
                await run('ffmpeg', ffmpegArgs({ input: webmPath, music: musicPath, output: mp4Path, duration: rendered.duration }));
                await progress(0.95);

                const bytes = await fs.readFile(mp4Path);
                const { uploadId } = await post(`/video/jobs/${job.id}/upload/start`);
                const parts = [];
                for (let offset = 0, number = 1; offset < bytes.length; offset += UPLOAD_PART_BYTES, number++) {
                    const body = bytes.subarray(offset, offset + UPLOAD_PART_BYTES);
                    const result = await api(`/video/jobs/${job.id}/upload/part?uploadId=${encodeURIComponent(uploadId)}&part=${number}`, { method: 'PUT', body, timeoutMs: 300000 });
                    parts.push(result.part);
                }
                await post(`/video/jobs/${job.id}/upload/complete?uploadId=${encodeURIComponent(uploadId)}`, { parts });
                await post(`/video/jobs/${job.id}/finish`, { ok: true, durationSeconds: rendered.duration });
                report(JSON.stringify({ job: job.id, done: true, bytes: bytes.length }));
                await Promise.all([webmPath, mp4Path, musicPath].filter(Boolean).map(file => fs.rm(file, { force: true })));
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
