// Uploads use a per-user, server-side offline Google Drive authorization.
export const DRIVE_UPLOAD_ICON = '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="#0F9D58" d="M8 3 0 17l4 7 8-14z"/><path fill="#F4B400" d="M8 3h8l8 14h-8z"/><path fill="#4285F4" d="M8 17h16l-4 7H4z"/></svg>';
export const DRIVE_UPLOAD_BUTTON_STYLE = 'display:inline-flex;align-items:center;justify-content:center;width:30px;height:30px;padding:4px;flex:0 0 auto;';
export async function uploadToDrive(button, getFile) {
    if (!button || button.disabled) return;
    const originalMarkup = button.innerHTML;
    const originalTitle = button.title;
    const originalAria = button.getAttribute('aria-label');
    const status = text => { button.title = text; button.setAttribute('aria-label', text); button.setAttribute('aria-busy', 'true'); };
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
        window.showNotification?.('הקובץ נשמר בהצלחה בדרייב.', true);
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
