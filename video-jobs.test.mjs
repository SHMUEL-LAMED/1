// תור הסרטונים בענן (worker/video.js) והרשאות תהליך הסרטונים (worker/background.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeVideoJobOptions, sanitizeVideoBrand, publicVideoJob, VIDEO_JOB_KEEP_MS } from './worker/video.js';
import { videoRendererAllowedPath, backgroundAllowedPath } from './worker/background.js';
import { ffmpegArgs, startEncoder } from './scripts/video-render.mjs';

test('האפשרויות והלוגו מסוננים לערכים פשוטים בלבד', () => {
    assert.deepEqual(sanitizeVideoJobOptions({ transition: 'circle<script>', slideSeconds: 3, logo: false, evil: 'x', aspect: { a: 1 } }),
        { transition: 'circlescript', slideSeconds: 3, logo: false });
    const brand = sanitizeVideoBrand({ text: 'גלריה\n', position: 'bottom-left', opacity: 0.5, nested: { a: 1 }, 'bad key': 1 });
    assert.deepEqual(brand, { text: 'גלריה', position: 'bottom-left', opacity: 0.5 });
});

test('המצב הציבורי של בקשה: בלי מזהי תמונות, ותוקף לסרטון מוכן', () => {
    const job = publicVideoJob('vj_' + 'a'.repeat(24), { status: 'done', title: 'אירוע', imageIds: ['1', '2'], createdAt: 1, updatedAt: 5, finishedAt: 10, size: 99, progress: 1 });
    assert.equal(job.itemCount, 2);
    assert.equal(job.expiresAt, 10 + VIDEO_JOB_KEEP_MS);
    assert.equal(job.imageIds, undefined);
    assert.equal(publicVideoJob('x', { status: 'failed', error: 'שגיאה' }).error, 'שגיאה');
});

test('תהליך הסרטונים מוגבל לתמונות מאושרות ולתור הסרטונים', () => {
    const id = 'vj_' + 'b'.repeat(24);
    assert.ok(videoRendererAllowedPath('POST', '/video/queue/next'));
    assert.ok(videoRendererAllowedPath('GET', '/data/images/img_1'));
    assert.ok(videoRendererAllowedPath('PUT', `/video/jobs/${id}/upload/part`));
    assert.ok(videoRendererAllowedPath('POST', `/video/jobs/${id}/finish`));
    assert.ok(!videoRendererAllowedPath('GET', '/data/pendingImages/img_1'));
    assert.ok(!videoRendererAllowedPath('GET', '/data/userProfiles/u1'));
    assert.ok(!videoRendererAllowedPath('POST', '/maintenance/backup'));
    assert.ok(!videoRendererAllowedPath('GET', `/video/jobs/${id}/file`));
    assert.ok(videoRendererAllowedPath('PUT', `/video/jobs/${id}/upload/text`));
    // תהליך הרקע הרגיל אינו נוגע בתור הסרטונים.
    assert.ok(!backgroundAllowedPath('POST', '/video/queue/next'));
});

test('ffmpeg: פריימים מ-stdin, MP4 עם faststart, ומוזיקה בלולאה עם עמעום רק כשנשלחה', () => {
    const plain = ffmpegArgs({ output: 'out.mp4', duration: 10 });
    assert.ok(plain.includes('libx264') && plain.includes('+faststart'));
    assert.match(plain.join(' '), /-f image2pipe -framerate 30 -c:v mjpeg -i pipe:0/);
    assert.ok(!plain.includes('-stream_loop'));
    const withMusic = ffmpegArgs({ music: 'm', output: 'out.mp4', duration: 10 }).join(' ');
    assert.match(withMusic, /-stream_loop -1 -i m/);
    assert.match(withMusic, /afade=t=out:st=7\.80:d=2\.2/);
    assert.match(withMusic, /-t 10\.000/);
});

test('ffmpeg: הכתיבה ממתינה כשהצינור מלא, ו-finish מחכה לסיום', async () => {
    const { EventEmitter } = await import('node:events');
    const written = [];
    const stdin = new EventEmitter();
    let full = true;
    stdin.write = chunk => { written.push(chunk); const ok = !full; full = false; return ok; };
    stdin.end = () => setTimeout(() => child.emit('exit', 0), 0);
    const child = Object.assign(new EventEmitter(), { stdin, exitCode: null, kill() {} });
    const encoder = startEncoder(['x'], () => child);
    let drained = false;
    const first = encoder.write(Buffer.from('a')).then(() => { drained = true; });
    await new Promise(resolve => setTimeout(resolve, 5));
    assert.equal(drained, false);
    stdin.emit('drain');
    await first;
    await encoder.write(Buffer.from('b'));
    await encoder.finish();
    assert.deepEqual(written.map(String), ['a', 'b']);
});

test('קישור הורדה חתום: עובד בלי כותרת Authorization, ונדחה כשזויף', async () => {
    const { handleVideoRequest } = await import('./worker/video.js');
    const id = 'vj_' + 'c'.repeat(24);
    const row = { data_json: JSON.stringify({ status: 'done', title: 'שמחת תורה' }), owner_uid: 'u1' };
    const env = {
        SESSION_SIGNING_SECRET: 'test-secret-'.repeat(4),
        GALLERY_DB: { prepare: () => ({ bind: () => ({ first: async () => row }) }) },
        GALLERY_BUCKET: { get: async () => ({ size: 3, body: 'abc' }) }
    };
    const { signSessionPayload } = await import('./worker/auth.js');
    const expires = Date.now() + 60000;
    const good = new URL(`https://api.test/video/jobs/${id}/file?e=${expires}&s=${await signSessionPayload(env, `video-download:${id}:${expires}`)}`);
    const response = await handleVideoRequest(new Request(good), env, good);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('Content-Disposition'), /attachment;.*filename\*=UTF-8''%D7%A9/);
    const bad = new URL(`https://api.test/video/jobs/${id}/file?e=${expires}&s=forged`);
    await assert.rejects(() => handleVideoRequest(new Request(bad), env, bad), /פג/);
});

test('הורדה כטקסט: חלקים מוכנים מהענן עוברים כמו שהם, וסרטון ישן מומר ב-512KB — שניהם מרכיבים בדיוק את הקובץ', async () => {
    const { handleVideoRequest, VIDEO_PART_BYTES, VIDEO_FALLBACK_PART_BYTES } = await import('./worker/video.js');
    const { videoTextParts } = await import('./scripts/video-render.mjs');
    const { backgroundActors } = await import('./worker/background.js');
    const id = 'vj_' + 'd'.repeat(24);
    const file = new Uint8Array(VIDEO_PART_BYTES + 1000).map((_, index) => index % 251);
    const prepared = videoTextParts(file);
    assert.equal(prepared.length, 2);
    const run = async job => {
        const env = {
            SESSION_SIGNING_SECRET: 'test-secret-'.repeat(4),
            GALLERY_DB: { prepare: () => ({ bind: () => ({ first: async () => ({ data_json: JSON.stringify(job), owner_uid: 'u1' }) }) }) },
            GALLERY_BUCKET: {
                head: async () => ({ size: file.length, etag: 'abc' }),
                get: async (key, options) => {
                    const text = /\/text\/(\d+)\.json$/.exec(key);
                    if (text) return prepared[Number(text[1])] ? { body: new Blob([prepared[Number(text[1])]]).stream() } : null;
                    assert.ok(!job.textParts, 'עם חלקים מוכנים לא קוראים את ה-MP4');
                    const { range } = options;
                    return { arrayBuffer: async () => file.slice(range.offset, range.offset + range.length).buffer };
                }
            }
        };
        const call = async path => {
            const url = new URL(`https://api.test${path}`);
            const request = new Request(url);
            backgroundActors.set(request, { uid: 'u1' });
            return (await handleVideoRequest(request, env, url)).json();
        };
        const manifest = await call(`/video/jobs/${id}/manifest`);
        const chunks = [];
        for (let index = 0; index < manifest.parts; index++) chunks.push(Buffer.from((await call(`/video/jobs/${id}/part/${index}`)).data, 'base64'));
        assert.deepEqual(new Uint8Array(Buffer.concat(chunks)), file);
        return { manifest, first: chunks[0].length };
    };
    const ready = await run({ status: 'done', title: 'אירוע', textParts: 2 });
    assert.deepEqual([ready.manifest.bytes, ready.manifest.parts, ready.manifest.partBytes, ready.first], [file.length, 2, VIDEO_PART_BYTES, VIDEO_PART_BYTES]);
    const old = await run({ status: 'done', title: 'אירוע' });
    assert.deepEqual([old.manifest.parts, old.manifest.partBytes, old.first], [9, VIDEO_FALLBACK_PART_BYTES, VIDEO_FALLBACK_PART_BYTES]);
});

test('סרטון ישן בלי חלקי טקסט: התור מחזיר אותו לענן, הענן מוריד את ה-MP4, מעלה חלקים ומסמן — ומשם ההורדה מחלקים מוכנים', async () => {
    const { handleVideoRequest, VIDEO_PART_BYTES } = await import('./worker/video.js');
    const { videoTextParts } = await import('./scripts/video-render.mjs');
    const { backgroundActors } = await import('./worker/background.js');
    const id = 'vj_' + 'e'.repeat(24);
    const file = new Uint8Array(VIDEO_PART_BYTES + 77).map((_, index) => index % 253);
    const now = Date.now();
    const store = { [id]: { status: 'done', title: 'אירוע', size: file.length, finishedAt: now, createdAt: now } };
    const objects = new Map([[`private/video-jobs/${id}/video.mp4`, file]]);
    const env = {
        SESSION_SIGNING_SECRET: 'test-secret-'.repeat(4),
        GALLERY_DB: {
            prepare: sql => ({
                bind: (...args) => ({
                    all: async () => ({ results: Object.entries(store).map(([document_id, job]) => ({ document_id, data_json: JSON.stringify(job), owner_uid: 'u1' })) }),
                    first: async () => (store[args[1]] ? { data_json: JSON.stringify(store[args[1]]), owner_uid: 'u1' } : null),
                    run: async () => { if (/^INSERT/.test(sql)) store[args[1]] = JSON.parse(args[2]); return { meta: { changes: 1 } }; }
                })
            })
        },
        GALLERY_BUCKET: {
            head: async key => (objects.has(key) ? { size: objects.get(key).length, etag: 'e1' } : null),
            get: async key => (objects.has(key) ? { size: objects.get(key).length, body: new Blob([objects.get(key)]).stream() } : null),
            put: async (key, value) => { objects.set(key, new Uint8Array(await new Response(value).arrayBuffer())); }
        }
    };
    const call = async (path, init = {}, actor = { uid: 'renderer' }) => {
        const url = new URL(`https://api.test${path}`);
        const request = new Request(url, init);
        backgroundActors.set(request, actor);
        return handleVideoRequest(request, env, url);
    };
    const claim = await (await call('/video/queue/next', { method: 'POST' })).json();
    assert.deepEqual(claim.textJob, { id, size: file.length });
    assert.equal(store[id].textAttempts, 1);
    const source = new Uint8Array(await (await call(`/video/jobs/${id}/source`)).arrayBuffer());
    assert.deepEqual(source, file);
    const parts = videoTextParts(source);
    for (let index = 0; index < parts.length; index++) {
        const response = await call(`/video/jobs/${id}/upload/text?part=${index}`, { method: 'PUT', headers: { 'Content-Type': 'application/json', 'Content-Length': String(parts[index].length) }, body: parts[index] });
        assert.equal(response.status, 200);
    }
    await assert.rejects(() => call(`/video/jobs/${id}/text-done`, { method: 'POST', body: JSON.stringify({ textParts: 5 }) }), /תואם/);
    assert.equal((await call(`/video/jobs/${id}/text-done`, { method: 'POST', body: JSON.stringify({ textParts: parts.length }) })).status, 200);
    assert.equal(store[id].textParts, 2);
    const manifest = await (await call(`/video/jobs/${id}/manifest`, {}, { uid: 'u1' })).json();
    assert.deepEqual([manifest.parts, manifest.partBytes], [2, VIDEO_PART_BYTES]);
    // אחרי שהוכנו — אין עוד עבודה, ואי אפשר להעלות שוב חלקים לסרטון מוכן.
    assert.equal((await (await call('/video/queue/next', { method: 'POST' })).json()).textJob, undefined);
    await assert.rejects(() => call(`/video/jobs/${id}/upload/text?part=0`, { method: 'PUT', body: parts[0] }), /בעיבוד/);
    await assert.rejects(() => call(`/video/jobs/${id}/source`), /ממתין/);
    assert.ok(videoRendererAllowedPath('GET', `/video/jobs/${id}/source`));
    assert.ok(videoRendererAllowedPath('POST', `/video/jobs/${id}/text-done`));
    assert.ok(!backgroundAllowedPath('GET', `/video/jobs/${id}/source`));
});
