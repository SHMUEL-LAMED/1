import test from 'node:test';
import assert from 'node:assert/strict';
import { finishDriveOAuth } from './worker/drive.js';
import { uploadToDrive } from './drive-upload.js';

test('upload OAuth callback stores a separate refresh token with drive.file scope', async () => {
  const key = 'private/drive-oauth/states/teststate.json';
  const saved = new Map([[key, { uid: 'user1', email: 'user@example.com', upload: true, expiresAt: Date.now() + 60000 }]]);
  const env = { GOOGLE_DRIVE_CLIENT_ID: 'id', GOOGLE_DRIVE_CLIENT_SECRET: 'secret', GOOGLE_DRIVE_SITE_URL: 'https://example.com/', GALLERY_BUCKET: {
    get: async key => saved.has(key) ? {text: async () => JSON.stringify(saved.get(key))} : null,
    put: async (key, value) => saved.set(key, JSON.parse(value)),
    delete: async key => saved.delete(key)
  }};
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async () => Response.json({access_token:'access', refresh_token:'refresh', scope:'https://www.googleapis.com/auth/drive.file', expires_in:3600});
    const request = new Request('https://example.com/drive/oauth/callback?state=teststate&code=code');
    const response = await finishDriveOAuth(request, env, new URL(request.url));
    assert.match(response.headers.get('Location'), /driveUpload=connected/);
    assert.equal(saved.get('private/drive-oauth/upload-credentials/user1.json').refreshToken, 'refresh');
    assert.equal(saved.has('private/drive-oauth/credentials/user1.json'), false);
    assert.equal(saved.has(key), false);
  } finally { globalThis.fetch = originalFetch; }
});

test('upload sends only the item ID and never opens OAuth when connected', async () => {
  const calls = [];
  const button = { disabled:false, innerHTML:'icon', title:'Drive', getAttribute:()=>null, setAttribute:()=>{}, removeAttribute:()=>{} };
  globalThis.window = {r2Request: async (path, options) => { calls.push({path, options}); return {id:'file1'}; }, showNotification:()=>{}};
  try {
    await uploadToDrive(button, () => ({imageId:'item1'}));
    await uploadToDrive(button, () => ({jobId:'job1'}));
    assert.deepEqual(calls.map(c => c.path), ['/drive/media/item1','/video/jobs/job1/drive']);
    assert.deepEqual(calls.map(c => JSON.parse(c.options.body)), [{},{}]);
    assert.equal(button.disabled,false);
  } finally { delete globalThis.window; }
});
