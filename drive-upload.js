// Upload a user-selected file to their own Drive, with per-file OAuth consent.
const CLIENT_ID = '601586229891-giorl13mdpu7kfbeb6h2aj6qjpkphmmo.apps.googleusercontent.com';
const SCOPE = 'https://www.googleapis.com/auth/drive.file';
export const DRIVE_UPLOAD_ICON = '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="#0F9D58" d="M8 3 0 17l4 7 8-14z"/><path fill="#F4B400" d="M8 3h8l8 14h-8z"/><path fill="#4285F4" d="M8 17h16l-4 7H4z"/></svg>';
export const DRIVE_UPLOAD_BUTTON_STYLE = 'display:inline-flex;align-items:center;justify-content:center;width:30px;height:30px;padding:4px;flex:0 0 auto;';
function authorize() {
    return new Promise((resolve, reject) => {
        const oauth = window.google?.accounts?.oauth2;
        if (!oauth) return reject(new Error('Google עדיין לא נטען. נסה שוב.'));
        const client = oauth.initTokenClient({
            client_id: CLIENT_ID, scope: SCOPE,
            callback: response => response.access_token ? resolve(response.access_token) : reject(new Error('לא התקבלה הרשאת העלאה לדרייב.')),
            error_callback: () => reject(new Error('חלון ההתחברות לדרייב נסגר או נחסם.'))
        });
        client.requestAccessToken({ prompt: '' });
    });
}
export async function uploadToDrive(button, getFile) {
    if (!button || button.disabled) return;
    const originalMarkup = button.innerHTML;
    const originalTitle = button.title;
    const originalAria = button.getAttribute('aria-label');
    const status = text => { button.title = text; button.setAttribute('aria-label', text); button.setAttribute('aria-busy', 'true'); };
    button.disabled = true;
    try {
        status('מתחבר לדרייב…');
        const token = await authorize();
        status('מכין קובץ…');
        const { blob, name } = await getFile();
        if (!(blob instanceof Blob) || !blob.size) throw new Error('הקובץ ריק או לא זמין.');
        const type = blob.type || 'application/octet-stream';
        const init = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,name', {
            method: 'POST',
            headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', 'X-Upload-Content-Type': type, 'X-Upload-Content-Length': String(blob.size) },
            body: JSON.stringify({ name, mimeType: type })
        });
        if (!init.ok) throw new Error('פתיחת העלאה נכשלה (' + init.status + ').');
        const url = init.headers.get('Location');
        if (!url) throw new Error('לא התקבלה כתובת העלאה מגוגל.');
        status('מעלה לדרייב…');
        const result = await fetch(url, { method: 'PUT', headers: { 'Content-Type': type }, body: blob });
        if (!result.ok) throw new Error('העלאה לדרייב נכשלה (' + result.status + ').');
        const file = await result.json();
        if (!file.id) throw new Error('לא התקבל אישור שמירה מדרייב.');
        window.showNotification?.('הקובץ נשמר בהצלחה בדרייב.', true);
    } catch (error) {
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
