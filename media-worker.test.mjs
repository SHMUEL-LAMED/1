// הגלריה לא מבקשת תמונות לפני שה-Service Worker שולט בדף (media-worker.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createMediaWorkerGate, MEDIA_WORKER_RELOAD_KEY } from './media-worker.js';

function setup({ controller = null, active = null, registered = Boolean(active), onRegister, onClaim, saved = {} } = {}) {
    const container = new EventTarget();
    const calls = { registers: 0, reloads: 0 };
    const take = () => { container.controller = {}; container.dispatchEvent(new Event('controllerchange')); };
    const registration = { active: active && { postMessage: () => onClaim?.(take) } };
    Object.assign(container, {
        controller,
        getRegistration: async () => (registered ? registration : undefined),
        register: async () => { calls.registers += 1; return onRegister ? onRegister(take, registration) : registration; }
    });
    const storage = { getItem: key => saved[key] ?? null, setItem: (key, value) => { saved[key] = value; } };
    const gate = createMediaWorkerGate({ container, storage, reload: () => { calls.reloads += 1; }, installWaitMs: 40, claimWaitMs: 20 });
    return { gate, calls, saved };
}
const settled = (promise, ms = 90) => Promise.race([promise.then(() => true), new Promise(resolve => setTimeout(resolve, ms, false))]);

test('דף שכבר בשליטה ממשיך מיד', async () => {
    const { gate, calls } = setup({ controller: {} });
    assert.equal(await gate(), true);
    assert.equal(calls.registers, 0);
});

test('כניסה ראשונה: מתקין ומחכה לשליטה, בלי רענון', async () => {
    let controlled = false;
    const { gate, calls } = setup({ onRegister: (take, registration) => { setTimeout(() => { controlled = true; take(); }, 15); return registration; } });
    assert.equal(await gate(), true);
    assert.equal(controlled, true);
    assert.deepEqual(calls, { registers: 1, reloads: 0 });
});

test('רענון קשה: בקשת השליטה הצליחה, בלי רענון נוסף', async () => {
    const { gate, calls } = setup({ active: {}, onClaim: take => setTimeout(take, 5) });
    assert.equal(await gate(), true);
    assert.equal(calls.reloads, 0);
});

test('רענון קשה בלי שליטה: רענון אחד, והגלריה לא ממשיכה בינתיים', async () => {
    const { gate, calls, saved } = setup({ active: {} });
    assert.equal(await settled(gate()), false);
    assert.equal(calls.reloads, 1);
    assert.equal(saved[MEDIA_WORKER_RELOAD_KEY], '1');
});

test('אחרי רענון אחד אין לולאה: הגלריה עולה', async () => {
    const { gate, calls } = setup({ active: {}, saved: { [MEDIA_WORKER_RELOAD_KEY]: '1' } });
    assert.equal(await gate(), false);
    assert.equal(calls.reloads, 0);
});

test('בלי תמיכה או כשההתקנה נכשלת הגלריה אינה נתקעת', async () => {
    assert.equal(await createMediaWorkerGate({ container: undefined })(), true);
    assert.equal(await setup({ onRegister: () => { throw new Error('blocked'); } }).gate(), false);
    assert.equal(await setup({ onRegister: () => undefined }).gate(), false);
});

test('session-auth מחכה לשליטה לפני שהוא מפעיל את הגלריה', () => {
    const source = fs.readFileSync(new URL('./session-auth.js', import.meta.url), 'utf8');
    assert.match(source, /await whenMediaWorkerControls\(\);[\s\S]{0,200}setupFirestoreListeners\(user\);/);
});
