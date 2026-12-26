import test from 'node:test';
import assert from 'node:assert/strict';
import { runBackgroundJobs, noteRetry, canRetry } from './background-jobs.mjs';
const API = 'https://simchas-gallery-api.0534169095.workers.dev';
const originalFetch = globalThis.fetch;
test.afterEach(() => { globalThis.fetch = originalFetch; });
test('background title job persists work without opening a browser; paused jobs remain paused', async () => {
    const enabled = { titles: true, faces: false, variants: false, dates: false, drive: false };
    const posts = [];
    const image = { id: 'photo1', url: API+'/media/approved/photo1.jpg', r2Key: 'approved/photo1.jpg', mediaType: 'image' };
    globalThis.fetch = async (url, options) => {
        assert.equal(options.headers.Authorization, 'Bearer scoped-test-token');
        const path = new URL(url).pathname;
        if (path === '/background/config') return Response.json({ config: { enabled, driveFolders: [], intervalMinutes:15 } });
        if (path === '/background/status' && !options.method) return Response.json({ state: {} });
        if (path === '/data/images') return Response.json({ documents: Array.from({length:5},(_,i)=>({id:'photo'+i,data:{...image,id:'photo'+i}})) });
        if (path === '/data/pendingImages') return Response.json({ documents: [] });
        if (path === '/ai-search/index/pending') return Response.json({ pending: [] });
        if (path === '/ai-search/index') return Response.json({ success: true });
        if (path === '/face/index/pending') return Response.json({ pending: [] });
        if (path === '/ai-title') { image.aiTitleVersion=1; return Response.json({title:'תמונה בעברית'}); }
        if (path === '/background/status') { posts.push(JSON.parse(options.body)); return Response.json({success:true}); }
        throw new Error('Unexpected endpoint '+path);
    };
    await runBackgroundJobs({apiOrigin:API,authenticate:async()=> 'scoped-test-token',launchBrowser:()=>{throw new Error('user browser must not be needed');},report:()=>{}});
    assert.equal(image.aiTitleVersion,1);
    assert.equal(posts.at(-1).phase,'idle');
    assert.ok(posts.length <= 3,'checkpoints must be throttled instead of writing for every item');
    assert.equal(posts.at(-1).jobs.titles.processed,5);
    assert.equal(posts.at(-1).jobs.variants.processed,0);
});
test('background title job also sends titled images that still lack a caption, but never a hand-edited caption or a video', async () => {
    const enabled = { titles: true, faces: false, variants: false, dates: false, drive: false };
    const media = API + '/media/approved/';
    const images = [
        { id: 'untitled', url: media + 'untitled.jpg', r2Key: 'approved/untitled.jpg', mediaType: 'image' },
        { id: 'uncaptioned', url: media + 'uncaptioned.jpg', r2Key: 'approved/uncaptioned.jpg', mediaType: 'image', aiTitleVersion: 1 },
        { id: 'described', url: media + 'described.jpg', r2Key: 'approved/described.jpg', mediaType: 'image', aiTitleVersion: 1, aiCaptionVersion: 1, captionSource: 'ai', caption: 'בחורים רוקדים' },
        { id: 'manual', url: media + 'manual.jpg', r2Key: 'approved/manual.jpg', mediaType: 'image', aiTitleVersion: 1, captionSource: 'manual', caption: 'כיתוב שהמנהל כתב' },
        { id: 'video', url: media + 'video.mp4', r2Key: 'approved/video.mp4', mediaType: 'video' }
    ];
    const described = [];
    globalThis.fetch = async (url, options) => {
        const path = new URL(url).pathname;
        if (path === '/background/config') return Response.json({ config: { enabled, driveFolders: [], intervalMinutes:15 } });
        if (path === '/background/status' && !options.method) return Response.json({ state: {} });
        if (path === '/data/images') return Response.json({ documents: images.map(data => ({ id: data.id, data })) });
        if (path === '/data/pendingImages') return Response.json({ documents: [] });
        if (path === '/ai-search/index/pending') return Response.json({ pending: [] });
        if (path === '/ai-search/index') return Response.json({ success: true });
        if (path === '/face/index/pending') return Response.json({ pending: [] });
        if (path === '/ai-title') { described.push(JSON.parse(options.body).imageId); return Response.json({ title: 'תמונה בעברית' }); }
        if (path === '/background/status') return Response.json({ success: true });
        throw new Error('Unexpected endpoint '+path);
    };
    await runBackgroundJobs({apiOrigin:API,authenticate:async()=> 'scoped-test-token',launchBrowser:()=>{throw new Error('user browser must not be needed');},report:()=>{}});
    assert.deepEqual(described.sort(), ['uncaptioned', 'untitled']);
});
test('retry continuation backs off repeatedly and eventually becomes eligible', () => {
    let retry=noteRetry([], 'titles','photo1',1000);
    assert.equal(canRetry(retry,'titles','photo1',2000),false);
    assert.equal(canRetry(retry,'faces','photo1',2000),true);
    retry=noteRetry(retry,'titles','photo1',2000);
    assert.equal(retry[0].attempts,2);
    assert.equal(retry[0].after,1802000);
    assert.equal(canRetry(retry,'titles','photo1',1802000),true);
});

test('Drive restores a missing original even when modifiedTime did not change, preserving its title', async () => {
    const enabled = { titles: false, faces: false, variants: false, dates: false, drive: true };
    const id = 'driveimage_file123';
    const image = { id, title: 'שם שערך המנהל', originalTitle: 'original.jpg', url: API+'/media/approved/missing.jpg', r2Key: 'approved/missing.jpg', mediaType: 'image', driveFileId:'file123', driveModifiedTime:'2026-10-10T00:00:00Z', folderId:'drivefolder_root1234567' };
    let uploaded=false,saved;
    globalThis.fetch = async (url, options={}) => {
        const parsed = new URL(url); const path=parsed.pathname;
        if(parsed.hostname==='www.googleapis.com') {
            if(parsed.searchParams.has('alt'))return new Response(new Blob(['image-original'],{type:'image/jpeg'}));
            return Response.json({files:[{id:'file123',name:'original.jpg',mimeType:'image/jpeg',modifiedTime:image.driveModifiedTime,size:14}]});
        }
        if(path==='/background/config')return Response.json({config:{enabled,driveFolders:[{id:'root1234567',label:'Drive'}],intervalMinutes:15}});
        if(path==='/background/status'&&!options.method)return Response.json({state:{retry:[{job:'variants',id,attempts:1,after:0}]}});
        if(path==='/background/status')return Response.json({success:true});
        if(path==='/background/drive-token')return Response.json({connected:true,accessToken:'private-drive-token'});
        if(path==='/data/images')return Response.json({documents:[{id,data:image}]});
        if(path==='/data/pendingImages'||path==='/data/folders')return Response.json({documents:[]});
        if(path.startsWith('/data/folders/'))return Response.json({success:true});
        if(path===`/media/probe/${id}`)return Response.json({code:'media_not_found'},{status:404});
        if(path==='/upload'){uploaded=true;return Response.json({url:API+'/media/approved/restored.jpg',key:'approved/restored.jpg'});}
        if(path===`/data/images/${id}`){saved=JSON.parse(options.body).data;return Response.json({success:true});}
        if(path==='/ai-search/index/pending')return Response.json({pending:[]});
        if(path==='/ai-search/index')return Response.json({success:true});
        if(path==='/face/index/pending')return Response.json({pending:[]});
        throw new Error('Unexpected endpoint '+path);
    };
    await runBackgroundJobs({apiOrigin:API,authenticate:async()=> 'scoped-test-token',report:()=>{}});
    assert.equal(uploaded,true);assert.equal(saved.r2Key,'approved/restored.jpg');assert.equal(saved.title,'שם שערך המנהל');
});

test('background indexes existing descriptions once and resumes without another vision call', async () => {
    const enabled = {titles:true,faces:false,variants:false,dates:false,drive:false};
    const image = { id:'indexed1', url:API+'/media/approved/indexed1.jpg', r2Key:'approved/indexed1.jpg', mediaType:'image', aiTitleVersion:1, aiCaptionVersion:1, caption:'לימוד בחברותא' };
    let indexed = false, indexCalls = 0, visionCalls = 0;
    globalThis.fetch = async (url, options) => {
        const path = new URL(url).pathname;
        if (path === '/background/config') return Response.json({config:{enabled,driveFolders:[]}});
        if (path === '/background/status' && !options.method) return Response.json({state:{}});
        if (path === '/background/status') return Response.json({success:true});
        if (path === '/data/images') return Response.json({documents:[{id:image.id,data:image}]});
        if (path === '/data/pendingImages') return Response.json({documents:[]});
        if (path === '/ai-search/index/pending') return Response.json({pending:indexed?[]:[image.id]});
        if (path === '/ai-search/index') {indexCalls++; indexed=true; return Response.json({success:true});}
        if (path === '/ai-title') {visionCalls++; throw new Error('Must reuse the saved caption');}
        if (path === '/face/index/pending') return Response.json({pending:[]});
        throw new Error('Unexpected endpoint '+path);
    };
    for (let n=0;n<2;n++) await runBackgroundJobs({apiOrigin:API,authenticate:async()=> 'scoped-test-token',launchBrowser:()=>{throw new Error('No browser required');},report:()=>{}});
    assert.equal(indexCalls,1);
    assert.equal(visionCalls,0);
});

test('authenticate retries a session request that times out and never fails the run on a slow AI check', async () => {
    const { authenticate } = await import('./background-jobs.mjs');
    const saved = { url: process.env.ACTIONS_ID_TOKEN_REQUEST_URL, token: process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN, event: process.env.GITHUB_EVENT_NAME };
    process.env.ACTIONS_ID_TOKEN_REQUEST_URL = 'https://oidc.test/token';
    process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN = 'req';
    process.env.GITHUB_EVENT_NAME = 'workflow_dispatch';
    let sessionCalls = 0, aiCalls = 0;
    const timeout = () => Object.assign(new Error('The operation was aborted due to timeout'), { name: 'TimeoutError' });
    globalThis.fetch = async url => {
        const u = new URL(url);
        if (u.host === 'oidc.test') return Response.json({ value: 'oidc' });
        if (u.pathname === '/background/session') { sessionCalls++; if (sessionCalls === 1) throw timeout(); return Response.json({ token: 'bg1.ok' }); }
        if (u.pathname === '/background/ai-check') { aiCalls++; throw timeout(); }
        throw new Error('Unexpected '+url);
    };
    const logs = [];
    try {
        assert.equal(await authenticate(API, { sleep: async () => {}, report: line => logs.push(JSON.parse(line)) }), 'bg1.ok');
        assert.equal(sessionCalls, 2);
        assert.equal(aiCalls, 1);
        assert.deepEqual(logs, [{ aiCheck: { available: false, providerCode: 'timeout', status: 0 } }]);
        // התחזוקה אינה חוזרת על בדיקת ה-AI.
        assert.equal(await authenticate(API, { aiCheck: false, sleep: async () => {}, report: () => {} }), 'bg1.ok');
        assert.equal(aiCalls, 1);
        // שרת שאינו עונה כלל עדיין מכשיל בהודעה ברורה.
        globalThis.fetch = async url => { if (new URL(url).host === 'oidc.test') return Response.json({ value: 'oidc' }); throw timeout(); };
        await assert.rejects(authenticate(API, { attempts: 3, sleep: async () => {}, report: () => {} }), /Background endpoint unavailable \(The operation was aborted due to timeout\)/);
    } finally {
        for (const [k, v] of [['ACTIONS_ID_TOKEN_REQUEST_URL', saved.url], ['ACTIONS_ID_TOKEN_REQUEST_TOKEN', saved.token], ['GITHUB_EVENT_NAME', saved.event]]) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
    }
});
