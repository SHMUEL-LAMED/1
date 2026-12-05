import test from 'node:test';
import assert from 'node:assert/strict';
import { saveDriveUploadReceipt } from './worker/drive.js';

test('completed Drive uploads store distinct private receipts with file links', async () => {
    const rows = new Map();
    const env = { GALLERY_BUCKET: { put: async (key, value) => rows.set(key, JSON.parse(value)) } };
    const first = await saveDriveUploadReceipt(env, 'user1', {id:'file_1', name:'first.mp4', size:123});
    await saveDriveUploadReceipt(env, 'user1', {id:'file_2', name:'second.jpg', size:456});
    await saveDriveUploadReceipt(env, 'user2', {id:'file_3', name:'third.jpg', size:789});
    assert.equal(first.url, 'https://drive.google.com/open?id=file_1');
    assert.equal(first.size, 123);
    assert.equal([...rows.keys()].filter(key=>key.startsWith('private/drive-oauth/upload-receipts/user1/')).length, 2);
    assert.equal([...rows.keys()].filter(key=>key.startsWith('private/drive-oauth/upload-receipts/user2/')).length, 1);
    await assert.rejects(saveDriveUploadReceipt(env, 'user1', {id:'../bad'}), /Invalid Drive file ID/);
});
