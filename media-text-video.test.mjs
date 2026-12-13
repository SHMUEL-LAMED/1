import test from 'node:test';
import assert from 'node:assert/strict';
import { bridgeBaseUrl, partBytes, moovFirst } from './media-text-video.js';

test('bridgeBaseUrl maps worker media to the Supabase bridge', () => {
    assert.equal(bridgeBaseUrl('https://simchas-gallery-api.0534169095.workers.dev/media/approved/a.mp4'),
        'https://ydcfafijktzasrkkxyux.supabase.co/functions/v1/gallery-media/media/approved/a.mp4?b64=1');
    assert.match(bridgeBaseUrl('https://simchas-gallery-api-staging.0534169095.workers.dev/media/approved/a.mp4'), /env=staging/);
    assert.equal(bridgeBaseUrl('https://example.com/media/a.mp4'), '');
});

test('partBytes unmasks XOR at the right offset', () => {
    const start = 5, plain = [1, 2, 3];
    const masked = plain.map((b, i) => b ^ (((start + i) * 13 + 91) & 255));
    const data = Buffer.from(masked).toString('base64');
    assert.deepEqual([...partBytes({ data, x: 1, start })], plain);
});

test('moovFirst detects faststart mp4', () => {
    const box = (type, size) => { const b = new Uint8Array(size); new DataView(b.buffer).setUint32(0, size); b.set([...type].map(c => c.charCodeAt(0)), 4); return b; };
    const join = (...a) => { const out = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let o = 0; for (const x of a) { out.set(x, o); o += x.length; } return out; };
    assert.equal(moovFirst(join(box('ftyp', 16), box('moov', 8))), true);
    assert.equal(moovFirst(join(box('ftyp', 16), box('mdat', 8))), false);
});
