import test from 'node:test';
import assert from 'node:assert/strict';
import { File } from 'node:buffer';

const limit = 20 * 1024 * 1024;
function harness(file) {
    const elements = {
        popupImageInput: { files: [file], value: file.name },
        popupSaveStatus: {},
        popupSaveButton: { disabled: false }
    };
    const calls = { compress: 0, upload: [], saved: [], messages: [] };
    globalThis.document = {
        getElementById: id => elements[id] || null,
        querySelector: () => null
    };
    globalThis.window = {
        state: { isSuperAdmin: true },
        showNotification: (...args) => calls.messages.push(args),
        compressAndConvertImage: async () => { calls.compress++; return 'converted'; },
        dataUrlToBlob: () => new Blob(['converted'], { type: 'image/webp' }),
        uploadMediaToR2: async (...args) => {
            calls.upload.push(args);
            return { url: 'https://example.test/popup.gif', r2Key: 'popup-key' };
        },
        firestoreModules: { doc: () => 'popup-doc', setDoc: async (...args) => calls.saved.push(args) }
    };
    return { elements, calls };
}

async function save(file) {
    const { calls } = harness(file);
    await import('./popup-admin.js?case=' + ++counter);
    // Timers are enough to exercise setup, without a real timeout or delayed modal.
    const real = globalThis.setTimeout;
    globalThis.setTimeout = () => 0;
    try {
        window.renderPopupAnnouncementAdmin = () => {};
        await window.savePopupAnnouncement();
    } finally {
        globalThis.setTimeout = real;
    }
    return calls;
}

let counter = 0;
const sample = Buffer.from('R0lGODlhAQABAIAAAP///wAAACH5BAAAAAAALAAAAAABAAEAAAICRAEAIfkEAAAAAAAsAAAAAAEAAQAAAgJMAQA7','base64');
test('animated GIF reaches storage byte for byte, without variants or canvas compression', async () => {
    const file = new File([sample], 'announcement.gif', {type:'image/gif'});
    const calls = await save(file);
    assert.equal(calls.compress, 0);
    assert.equal(calls.upload.length, 1);
    assert.equal(calls.upload[0][0], file);
    assert.deepEqual(Buffer.from(await calls.upload[0][0].arrayBuffer()), sample);
    assert.deepEqual(calls.upload[0][3], {variants:false});
    assert.equal(calls.saved[0][1].imageUrl, 'https://example.test/popup.gif');
});
test('GIF picked without a MIME type is sent as image/gif with unchanged bytes', async () => {
    const calls = await save(new File([sample], 'announcement.GIF'));
    assert.equal(calls.compress, 0);
    assert.equal(calls.upload[0][0].type, 'image/gif');
    assert.deepEqual(Buffer.from(await calls.upload[0][0].arrayBuffer()), sample);
});
test('an invalid or oversized GIF is rejected before any upload', async () => {
    for (const file of [
        new File(['wrong header'], 'bad.gif', {type:'image/gif'}),
        new File([sample, new Uint8Array(limit)], 'big.gif', {type:'image/gif'})
    ]) {
        const calls = await save(file);
        assert.equal(calls.upload.length, 0);
        assert.equal(calls.saved.length, 0);
        assert.equal(calls.messages[0][1], false);
    }
});
test('a static PNG still uses the existing compression workflow', async () => {
    const calls = await save(new File(['placeholder'], 'photo.png', {type:'image/png'}));
    assert.equal(calls.compress, 1);
    assert.equal(calls.upload[0][0].type, 'image/webp');
});
