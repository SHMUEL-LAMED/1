// Upload a user-selected file to their own Drive, with per-file OAuth consent.
const CLIENT_ID = '601586229891-giorl13mdpu7kfbeb6h2aj6qjpkphmmo.apps.googleusercontent.com';
const SCOPE = 'https://www.googleapis.com/auth/drive.file';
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
    const label = button.textContent;
    button.disabled = true;
    try {
        button.textContent = 'מתחבר לדרייב…';
        const token = await authorize();
        button.textContent = 'מכין קובץ…';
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
        button.textContent = 'מעלה לדרייב…';
        const result = await fetch(url, { method: 'PUT', headers: { 'Content-Type': type }, body: blob });
        if (!result.ok) throw new Error('העלאה לדרייב נכשלה (' + result.status + ').');
        const file = await result.json();
        if (!file.id) throw new Error('לא התקבל אישור שמירה מדרייב.');
        window.showNotification?.('הקובץ נשמר בהצלחה בדרייב.', true);
    } catch (error) {
        window.showNotification?.(error.message || 'ההעלאה לדרייב נכשלה.', false);
    } finally {
        button.disabled = false;
        button.textContent = label;
    }
}
export function driveUploadButton(getFile) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'btn-secondary-dark btn-sm';
    button.textContent = 'העלה לדרייב';
    button.onclick = () => uploadToDrive(button, getFile);
    return button;
}
