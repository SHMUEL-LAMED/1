// Uploads use a per-user, server-side offline Google Drive authorization.
export const DRIVE_UPLOAD_ICON = '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="#0F9D58" d="M8 3 0 17l4 7 8-14z"/><path fill="#F4B400" d="M8 3h8l8 14h-8z"/><path fill="#4285F4" d="M8 17h16l-4 7H4z"/></svg><span class="drive-button-label">שמירה בדרייב</span>';
export const DRIVE_UPLOAD_BUTTON_STYLE = 'display:inline-flex;align-items:center;justify-content:center;max-width:100%;flex:0 0 auto;';
export async function uploadToDrive(button, getFile) {
    if (!button || button.disabled) return;
    const originalMarkup = button.innerHTML;
    const originalTitle = button.title;
    const originalAria = button.getAttribute('aria-label');
    const status = text => { button.title = text; button.setAttribute('aria-label', text); button.setAttribute('aria-busy', 'true'); };
    const label = button.querySelector?.('.drive-button-label');
    if (label) label.textContent = 'מעלה…';
    let saved = false;
    button.disabled = true;
    try {
        status('מעלה את הקובץ המקורי מהשרת…');
        const source = await getFile();
        const path = source.jobId
            ? '/video/jobs/' + encodeURIComponent(source.jobId) + '/drive'
            : '/drive/media/' + encodeURIComponent(source.imageId);
        const file = await window.r2Request(path, {
            method: 'POST', timeoutMs: 600000, headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({})
        });
        if (!file?.id) throw new Error('לא התקבל אישור שמירה מדרייב.');
        saved = true;
        window.showNotification?.(file.notificationSaved === false ? 'הקובץ נשמר בדרייב, אך שמירת ההתראה נכשלה.' : 'הקובץ נשמר בהצלחה בדרייב. הקישור נמצא בפרופיל.', true);
        if (typeof document !== 'undefined' && document.getElementById('floatingProfilePanel')?.classList.contains('active')) window.refreshDriveUploadInbox?.();
    } catch (error) {
        if (error.code === 'drive_upload_connect_required') {
            try {
                const result = await window.r2Request('/drive/upload/oauth/start', { method: 'POST' });
                if (!result.authorizationUrl) throw new Error('לא התקבלה כתובת החיבור לדרייב.');
                window.location.assign(result.authorizationUrl);
                return;
            } catch (connectError) {
                window.showNotification?.(connectError.message || 'חיבור לדרייב נכשל.', false);
                return;
            }
        }
        window.showNotification?.(error.message || 'ההעלאה לדרייב נכשלה.', false);
    } finally {
        button.disabled = false;
        button.innerHTML = originalMarkup;
        button.title = originalTitle;
        if (originalAria === null) button.removeAttribute('aria-label'); else button.setAttribute('aria-label', originalAria);
        button.removeAttribute('aria-busy');
        if (saved && label) {
            const savedLabel = button.querySelector('.drive-button-label');
            savedLabel.textContent = 'נשמר בדרייב ✓';
            button.setAttribute('aria-label', 'נשמר בדרייב. העלה שוב');
            button.title = 'נשמר בדרייב. העלה שוב';
        }
    }
}
export function driveUploadButton(getFile) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'btn-secondary-dark btn-sm';
    button.innerHTML = DRIVE_UPLOAD_ICON;
    button.style.cssText = DRIVE_UPLOAD_BUTTON_STYLE;
    button.title = 'העלה לדרייב';
    button.setAttribute('aria-label', button.title);
    button.onclick = () => uploadToDrive(button, getFile);
    return button;
}

if (typeof window !== 'undefined' && typeof document !== 'undefined' && window.location?.search) {
    const connectionResult = new URLSearchParams(window.location.search).get('driveUpload');
    if (connectionResult && typeof window.addEventListener === 'function') {
        window.addEventListener('load', () => {
            if (connectionResult === 'connected') {
                window.showNotification?.('הדרייב מחובר בקביעות. לחץ שוב על העלאה כדי לשמור את הקובץ.', true);
            } else {
                window.showNotification?.('חיבור הדרייב לא הושלם. אפשר לנסות שוב.', false);
            }
            const url = new URL(window.location.href);
            url.searchParams.delete('driveUpload');
            window.history.replaceState(null, '', url);
        }, { once: true });
    }
}

let inboxRequest = 0;
export async function refreshDriveUploadInbox(cursor = '') {
    const panel = document.getElementById('driveUploadInbox');
    if (!panel) return;
    const uid = window.state?.currentUser?.uid;
    const sequence = ++inboxRequest;
    if (!uid || window.state?.userApprovalStatus !== 'approved') { panel.replaceChildren(); panel.hidden = true; return; }
    if (!cursor) { panel.replaceChildren(); panel.hidden = true; }
    try {
        const data = await window.r2Request('/drive/upload/receipts' + (cursor ? '?cursor=' + encodeURIComponent(cursor) : ''));
        if (sequence !== inboxRequest || window.state?.currentUser?.uid !== uid) return;
        panel.querySelector('[data-drive-more]')?.remove();
        for (const receipt of data.receipts || []) {
            if (!/^[a-zA-Z0-9_-]{1,200}$/.test(String(receipt.id))) continue;
            const card = document.createElement('div');
            card.className = 'well';
            const title = document.createElement('strong');
            title.textContent = 'הועלה לדרייב: ' + String(receipt.name || 'קובץ');
            const time = document.createElement('p');
            time.className = 'field-hint';
            time.textContent = new Date(receipt.createdAt).toLocaleString('he-IL');
            const link = document.createElement('a');
            link.className = 'btn btn-secondary';
            link.href = 'https://drive.google.com/open?id=' + encodeURIComponent(receipt.id);
            link.target = '_blank';
            link.rel = 'noopener noreferrer';
            link.textContent = 'פתיחת הקובץ בדרייב';
            card.append(title, time, link);
            panel.append(card);
        }
        if (data.cursor) {
            const more = document.createElement('button');
            more.type = 'button';
            more.className = 'btn btn-secondary';
            more.dataset.driveMore = '1';
            more.textContent = 'התראות קודמות';
            more.onclick = () => refreshDriveUploadInbox(data.cursor);
            panel.append(more);
        }
        panel.hidden = !panel.childElementCount;
    } catch (error) {
        // The existing personal inbox must remain functional if this endpoint is unavailable.
        if (sequence === inboxRequest && !cursor) panel.hidden = true;
    }
}
if (typeof window !== 'undefined') window.refreshDriveUploadInbox = refreshDriveUploadInbox;
