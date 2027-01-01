// app.js — התשתית המשותפת לשני הדפים: מצב, עזרים, מודלים, התראות
// והשכבה שמדברת עם הענן. גם דף הגלריה וגם דף הניהול נשענים עליה.
//
// מודול הניהול אינו מיובא כאן. הוא נטען רק מ-admin-app.js שבדף הניהול,
// ולכן מבקר בגלריה אינו מוריד אותו — זו הסיבה לקיומו של admin.html.

// קישור הזמנה לאירוע (#invite/<אסימון>) נקרא ונמחק מהכתובת לפני כל דבר
// אחר — לפני שמודול אחר מספיק לקרוא את ה-hash (ראו invite-link.js).
import { hasPendingInvite, redeemPendingInvite, takeInviteFolder } from './invite-link.js';
import { initSession } from './session-auth.js';
import { initGallery } from './gallery.js';
// טעינת התמונות לפי תיקייה. נרשם על window ומופעל רק בדף הגלריה, אחרי
// אישור הצפייה; בדף הניהול הוא נטען אך אינו מופעל.
import './gallery-feed.js';
import { initSessionUI } from './session-ui.js';
import './popup-announcement.js';
import { installErrorMonitor } from './error-monitor.js';
import { resolveApiBaseUrl, resolveApiEnvironment } from './api-environment.js';
import { installSiteUpdateWatcher } from './auto-update.js';
import { readCaptureDateFromBlob, captureFields, hasCaptureDate } from './capture-date.js';
// הטעינה הראשונה: חיבור מראש ל-Worker (first-load.js).
import { preconnectHints } from './first-load.js';
// חיפושים אחרונים ושמורים: התפריט שמתחת לשדה החיפוש של הגלריה.
import { initSearchHistory } from './search-history-ui.js';
// גודל הכרטיסים ופריסת הרשת (רשת / פסיפס): נרמול והעדפה שמורה לכל צופה.
import {
    GALLERY_DENSITY_KEY, GALLERY_LAYOUT_KEY, normalizeGalleryDensity, normalizeGalleryLayout,
    readGalleryPreference, writeGalleryPreference
} from './gallery-layout.js';
// קיצורי המקלדת וזיכרון הגלילה בדף הגלריה; הסף של "חזרה למעלה" מגיע מהחלק הטהור.
import { initGalleryNavigation } from './gallery-navigation-ui.js';
import { backToTopVisible } from './gallery-navigation.js';
// ציר הזמן העברי שליד הרשת: קפיצה לחודש וסימון החודש שבראש המסך.
import { initGalleryTimeline } from './gallery-timeline-ui.js';
// מוני השימוש (ביקור, צפיות, הורדות) למסך "סטטיסטיקות": מצטברים בדפדפן
// ונשלחים בדיווח אחד, ולא בקשה לכל צפייה.
import { installUsageBeacon } from './usage-beacon.js';
// חלונית "סינון" של סרגל הכלים והשבבים של המסננים הפעילים.
import { initGalleryFilterPanel } from './gallery-filter-panel.js';
import { initHakafaUi } from './hakafa-ui.js';
import { motionIsCalm } from './motion.js';

// שני הדפים חולקים את הקובץ הזה, ולכן הוא חייב לדעת היכן הוא רץ:
// <html data-page="admin"> בדף הניהול, וכל השאר נחשב לדף הגלריה.
// drive-sync.js משתמש בזה כדי לא להאזין לאוספי הניהול בדף הגלריה.
const PAGE_MODE = document.documentElement.dataset.page === 'admin' ? 'admin' : 'gallery';
window.PAGE_MODE = PAGE_MODE;
window.CLOUD_BACKGROUND_JOBS = true;

// גרסת האתר, כפי שהיא מצורפת לכל דיווח שגיאה. אין לקוד גישה ל-git, ולכן
// הערך חייב להיות זהה ל-CACHE_VERSION שב-sw.js ולעלות יחד איתו בכל פריסה;
// error-monitor.test.mjs נועל את ההתאמה בין השניים.
const SITE_VERSION = 'v99';
window.SITE_VERSION = SITE_VERSION;

// מודולים שנקודות הכניסה שלהם נמצאות כולן מאחורי פעולה מפורשת של המשתמש
// יורדים רק כשצריך אותם. עד אז יושבת כאן מעטפת בשם כל פונקציה: המטפלים
// שב-HTML קוראים לה, היא מושכת את המודול, והמודול דורס אותה בפונקציה
// האמיתית. כך אורח שרק מסתכל בגלריה אינו מוריד אותם כלל.
function defineLazyModule(load, names) {
    let promise = null;
    const ensure = () => (promise ||= load());
    for (const name of names) {
        const placeholder = (...args) => {
            ensure()
                .then(() => {
                    // בלי הבדיקה הזו, מודול שלא הגדיר את הפונקציה היה גורם
                    // למעטפת לקרוא לעצמה שוב ושוב.
                    if (window[name] === placeholder) throw new Error(`lazy module did not define ${name}`);
                    window[name](...args);
                })
                .catch(error => {
                    console.error('Lazy module failed to load:', error);
                    window.reportClientError?.(error, 'lazy-module');
                    window.showNotification?.('טעינת הרכיב נכשלה. נסה שוב.', false);
                });
        };
        window[name] = placeholder;
    }
    return ensure;
}

const ensureFaceSearchModule = defineLazyModule(() => import('./face-search.js'), [
    'openFaceSearchModal', 'openFaceCamera', 'closeFaceCamera', 'flipFaceCamera',
    'captureFacePhoto', 'executeFaceSearch', 'handleFaceSearchFileSelect'
]);
const ensureFaceIndexModule = defineLazyModule(() => import('./face-index.js'), [
    'startFaceIndexing', 'stopFaceIndexing', 'resetFaceIndex'
]);
// ריצת ההשלמה של התצוגות המקדימות היא כלי ניהול, ונטענת רק ממסך "תצוגות מקדימות".
const ensureMediaVariantsModule = defineLazyModule(() => import('./media-variants-admin.js'), [
    'startMediaVariantsJob', 'stopMediaVariantsJob', 'startPlaceholdersJob', 'stopPlaceholdersJob'
]);
// ריצת ההשלמה של תאריכי הצילום — כלי ניהול, נטען רק ממסך "תאריכי צילום".
const ensureCaptureDatesModule = defineLazyModule(() => import('./capture-dates-admin.js'), [
    'startCaptureDatesJob', 'stopCaptureDatesJob'
]);
// אנשים בגלריה ו"התמונות שלי" — נטען רק בלחיצה על אחד הכפתורים, או בכתובת
// #people / #person/<id> (ראו routePeopleHash להלן).
const ensurePeopleModule = defineLazyModule(() => import('./people.js'), [
    'openPeopleDirectory', 'filterPeopleDirectory', 'handlePeopleRoute', 'closePeopleAlbum',
    'openFindMe', 'findMeFromProfile', 'findMeFromSelfie', 'findMeWithSaved', 'forgetFindMe'
]);
// "ההעלאות שלי" (my-uploads.js) — נטען בלחיצה על הכפתור, או אחרי כניסה של
// צופה מאושר, לבדיקה אם העלאות שלו אושרו מאז הביקור הקודם.
const ensureMyUploadsModule = defineLazyModule(() => import('./my-uploads.js'), ['openMyUploads', 'filterMyUploads']);
// תיוג ידני של אדם בתצוגה המלאה (manual-tags.js) — כלי מנהלים בלבד, נטען רק
// בלחיצה על "תיוג אדם", ולכן אינו נשמר מראש ב-Service Worker.
defineLazyModule(() => import('./manual-tags.js'), ['openManualTagger']);
// אלבום להדפסה (print-album-ui.js) — נטען רק בלחיצה על "אלבום להדפסה" בעמוד
// האירוע או על "אלבום PDF" בסרגל הבחירה המרובה.
defineLazyModule(() => import('./print-album-ui.js'), ['openFolderPrintAlbum', 'openSelectionPrintAlbum']);
// לוח הפקודות (command-palette.js) — נטען ב-Ctrl+K הראשון או בלחיצה על "חיפוש מהיר".
defineLazyModule(() => import('./command-palette.js'), ['openCommandPalette']);
// יוצר הסרטונים מתמונות האלבום (video-maker-ui.js) — נטען רק בלחיצה על "צור סרטון".
// "הסרטונים שלי" בפרופיל משתמש באותו מודול: הסרטונים שנוצרו בענן מחכים שם.
defineLazyModule(() => import('./video-maker-ui.js'), ['openFolderVideoMaker', 'openSelectionVideoMaker', 'openMyVideos', 'refreshMyVideosBadge']);
window.ensurePeopleModule = ensurePeopleModule;
window.ensureMyUploadsModule = ensureMyUploadsModule;

// אחרי כל טעינה של הפרופיל (session-auth.js): הזמנה שממתינה למימוש נשלחת
// עכשיו, צופה שאושר מהזמנה מגיע לתיקיית האירוע, וצופה מאושר שומע אם העלאות
// שלו אושרו מאז הביקור הקודם. בדף הניהול אין לאלה מקום.
window.afterProfileReady = function(profile) {
    if (PAGE_MODE !== 'gallery') return;
    if (hasPendingInvite()) redeemPendingInvite();
    if (profile?.status !== 'approved') return;
    const inviteFolderId = takeInviteFolder();
    if (inviteFolderId) window.setTimeout(() => window.setActiveFolder?.(inviteFolderId), 300);
    if (window.state?.userRole === 'viewer') {
        window.setTimeout(() => {
            ensureMyUploadsModule()
                .then(() => window.checkUploadApprovals?.())
                .catch(error => console.warn('My uploads module failed to load:', error));
        }, 2500);
    }
};
window.ensureCaptureDatesModule = ensureCaptureDatesModule;
window.ensureFaceSearchModule = ensureFaceSearchModule;
window.ensureFaceIndexModule = ensureFaceIndexModule;
window.ensureMediaVariantsModule = ensureMediaVariantsModule;

// chat.js אינו נטען בפתיחת האתר אלא בייבוא דינמי. מבקר שאינו מחובר לעולם
// אינו מוריד אותו, ולמי שכן מחובר הוא יורד אחרי הציור הראשון במקום לעכב
// אותו. ensureChatModule היא השער היחיד, והמודול נטען פעם אחת בלבד.
const ensureChatModule = defineLazyModule(() => import('./chat.js'), ['openUserConversation']);
window.ensureChatModule = ensureChatModule;

// מרכז ההודעות הניהולי הוא מודול נפרד, ונרשם רק בדף הניהול. בדף הגלריה
// השמות האלה נשארים לא מוגדרים בכוונה: כך כפתור של מנהל־על מנווט לדף
// הניהול במקום למשוך לכאן קוד שאין לו מרקאפ.
if (PAGE_MODE === 'admin') {
    const ensureChatAdminModule = defineLazyModule(() => import('./chat-admin.js'), [
        'openAdminMessagesCenter', 'openAdminConversation', 'openAdminMessagesForUser'
    ]);
    window.ensureChatAdminModule = ensureChatAdminModule;
}

// תג ההודעות שלא נקראו מוצג בפאנל הפרופיל בלי שנפתח שום חלון, ולכן משתמש
// מחובר חייב את chat.js גם אם לא נגע בצ׳אט. הפונקציה הזו מושכת את המודול
// ואז מצייר; לאורח שאינו מחובר אין מה להציג והמודול אינו נטען כלל.
window.refreshChatUI = function() {
    if (!window.state?.currentUser) return;
    ensureChatModule()
        .then(() => {
            window.renderFloatingInbox?.();
            window.renderAdminMessageReplies?.();
        })
        .catch(error => console.warn('Chat module failed to load:', error));
};


// lucide.createIcons() סורק את כל ה-DOM בכל קריאה — יקר מאד לגלריה גדולה.
// קריאות מרובות באותו frame מתמזגות לאחת, וכשיש container ידוע הסריקה
// מוגבלת אליו בלבד — קריאה ללא container גורמת לסריקת כל ה-DOM.
let _iconRefreshPending = false;
let _iconRefreshNodes = new Set();
// קריאה בלי container מבקשת סריקה מלאה, וזו אינה הולכת לאיבוד כשבאותו frame
// נוספו גם containers. כל עוד lucide לא ירדה (היא נטענת async, ראו index.html)
// אין מה לצייר: הבקשות מתאחדות לסריקה מלאה אחת כשהספרייה מגיעה.
let _iconRefreshAll = false;
function scheduleIconRefresh(node) {
    if (node instanceof Element) _iconRefreshNodes.add(node);
    else _iconRefreshAll = true;
    if (_iconRefreshPending) return;
    _iconRefreshPending = true;
    requestAnimationFrame(() => {
        _iconRefreshPending = false;
        if (typeof lucide === 'undefined' || !lucide.createIcons) {
            _iconRefreshNodes = new Set();
            _iconRefreshAll = true;
            return;
        }
        const nodes = _iconRefreshNodes;
        const all = _iconRefreshAll;
        _iconRefreshNodes = new Set();
        _iconRefreshAll = false;
        if (all) {
            lucide.createIcons();
        } else {
            for (const n of nodes) lucide.createIcons({ node: n });
        }
    });
}
window.scheduleIconRefresh = scheduleIconRefresh;
// lucide שהגיעה אחרי הציור הראשון: סריקה מלאה אחת מציירת את כל מה שחיכה לה.
// אם היא הגיעה עוד לפני שהקוד הזה רץ, הסריקה של DOMContentLoaded מכסה אותה.
document.getElementById('lucideScript')?.addEventListener('load', () => scheduleIconRefresh());

// פונקציה לניקוי טקסט ומניעת הזרקות קוד (XSS)
function escapeHtml(text) {
    if (text === null || text === undefined) return '';
    const div = document.createElement('div');
    div.textContent = String(text);
    return div.innerHTML
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

// ערכים שמגיעים מהענן עוברים סינון לפני שילובם בתבניות HTML.
function safeRecordId(value) {
    return String(value ?? '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 120);
}

function safeIconName(value) {
    const icon = String(value ?? '').toLowerCase();
    return /^[a-z0-9-]{1,40}$/.test(icon) ? icon : 'folder';
}

function safeImageUrl(value) {
    const url = String(value ?? '').trim();
    // קישורי thumbnail של Drive מבצעים כמה הפניות. קישור ישיר וקבוע
    // ל-googleusercontent מתאים יותר להצגה באתר ולמערכות בדיקת תמונות.
    try {
        const parsedUrl = new URL(url);
        if (parsedUrl.hostname === 'drive.google.com') {
            const queryId = parsedUrl.searchParams.get('id');
            const pathId = parsedUrl.pathname.match(/\/file\/d\/([a-zA-Z0-9_-]+)/)?.[1];
            const driveFileId = queryId || pathId;
            if (driveFileId && /^[a-zA-Z0-9_-]{10,}$/.test(driveFileId)) {
                return `https://lh3.googleusercontent.com/d/${encodeURIComponent(driveFileId)}=w1600`;
            }
        }
    } catch (error) {}
    if (/^https:\/\//i.test(url) || /^blob:/i.test(url) || /^data:image\/(?:png|jpe?g|webp|gif);base64,/i.test(url)) {
        return url;
    }
    return '';
}

function isVideoRecord(record) {
    return record?.mediaType === 'video'
        || /^video\/(?:mp4|webm)$/i.test(String(record?.mimeType || ''))
        || /\.(?:mp4|webm)(?:[?#].*)?$/i.test(String(record?.url || record?.title || ''));
}

// פונקציית שגיאה מובנית המציגה תמונה חלופית אסתטית במידה והקישור נשבר
// כניסה ראשונה: ה-Service Worker עוד לא שולט בדף, ולכן התמונות ירדו בדרך
// הרגילה ולא כטקסט מעורבל (ראו "תמונות כטקסט מעורבל" ב-sw.js), ונטפרי עלול
// לחסום אותן. תמונה שנכשלה כך מקדימה את רישום ה-Service Worker (בלי לחכות
// לשקט בדף), והטיפול הרגיל בשגיאה ממשיך מיד. כשה-Service Worker מתחיל לשלוט,
// כל תמונה בדף שלא נטענה מבקשת את עצמה שוב, והפעם דרכו.
// כך גם אחרי רענון "קשה" (Ctrl+F5), שבו הדפדפן טוען את הדף בלי ה-Service Worker
// אף שהוא כבר מותקן: הדף מבקש ממנו לקחת שליטה מיד. תמונה שכבר הוחלפה בממלא
// מקום אינה יכולה לבקש את עצמה שוב, ולכן אז הדף נטען מחדש פעם אחת.
let mediaWorkerWatch = false;
const MEDIA_WORKER_RELOAD_KEY = 'simchas_media_worker_reload';
function reloadBrokenImagesWhenMediaWorkerControls() {
    const container = navigator.serviceWorker;
    if (mediaWorkerWatch || !container || container.controller) return;
    mediaWorkerWatch = true;
    container.addEventListener('controllerchange', () => {
        if (document.querySelector('.image-fallback')) {
            let reloaded = false;
            try {
                reloaded = window.sessionStorage.getItem(MEDIA_WORKER_RELOAD_KEY) === '1';
                if (!reloaded) window.sessionStorage.setItem(MEDIA_WORKER_RELOAD_KEY, '1');
            } catch {
                reloaded = true; // בלי אחסון אין דרך לדעת שכבר נטען מחדש: לא מסתכנים בלולאה
            }
            if (!reloaded) {
                window.location.reload();
                return;
            }
        }
        document.querySelectorAll('img').forEach(image => {
            if (!image.complete || image.naturalWidth) return;
            if (image.parentElement?.tagName === 'PICTURE') {
                image.parentElement.querySelectorAll('source[srcset]').forEach(source => source.setAttribute('srcset', source.getAttribute('srcset')));
            }
            const srcset = image.getAttribute('srcset');
            if (srcset) image.setAttribute('srcset', srcset);
            const src = image.getAttribute('src');
            if (src) image.setAttribute('src', src);
        });
    }, { once: true });
    container.register('./sw.js')
        .then(() => container.ready)
        .then(registration => registration.active?.postMessage('claim-clients'))
        .catch(() => {});
}

// רענון "קשה": ה-Service Worker כבר מותקן אבל אינו שולט בדף. לוקחים שליטה מיד,
// לפני שהתמונות הראשונות נחסמות, ולא רק אחרי שאחת מהן נכשלת.
if (typeof navigator !== 'undefined' && navigator.serviceWorker && !navigator.serviceWorker.controller) {
    navigator.serviceWorker.getRegistration?.().then(registration => {
        if (registration?.active) reloadBrokenImagesWhenMediaWorkerControls();
    }).catch(() => {});
} else {
    // הדף בשליטה: הניסיון הבא לרענון חד־פעמי מותר שוב.
    try { window.sessionStorage?.removeItem(MEDIA_WORKER_RELOAD_KEY); } catch { /* אחסון חסום */ }
}

function handleImageError(imgElement) {
    reloadBrokenImagesWhenMediaWorkerControls();
    // תצוגה מקדימה שלא נטענה (למשל קובץ שנמחק) נופלת קודם אל המקור,
    // ורק אם גם הוא נכשל — אל ממלא המקום.
    const fallbackSrc = imgElement.dataset?.fallbackSrc;
    if (fallbackSrc && imgElement.src !== fallbackSrc) {
        delete imgElement.dataset.fallbackSrc;
        imgElement.removeAttribute('sizes');
        // srcset מפורש של המקור ב-1x ולא הסרה בלבד: Chromium שומר אחרת את
        // צפיפות הפיקסלים של התצוגה הקודמת, והמקור היה מוצג בממדים שגויים.
        imgElement.srcset = `${fallbackSrc} 1x`;
        // מקור AVIF שב-<picture> גובר על src, ולכן גם ממנו מוותרים.
        if (imgElement.parentElement?.tagName === 'PICTURE') {
            imgElement.parentElement.querySelectorAll('source').forEach(source => source.removeAttribute('srcset'));
        }
        imgElement.src = fallbackSrc;
        return;
    }
    imgElement.onerror = null;
    const fallback = document.createElement('div');
    fallback.className = `${imgElement.className} image-fallback`;
    fallback.setAttribute('role', 'img');
    fallback.setAttribute('aria-label', 'התמונה אינה זמינה');
    fallback.innerHTML = '<i data-lucide="image-off" aria-hidden="true"></i><span>התמונה אינה זמינה</span>';

    // בתצוגה המלאה שומרים את אלמנט התמונה כדי שמעבר לתמונה הבאה ימשיך לעבוד.
    if (imgElement.id === 'lightboxImage') {
        document.getElementById('lightboxImageFallback')?.remove();
        fallback.id = 'lightboxImageFallback';
        imgElement.hidden = true;
        imgElement.insertAdjacentElement('afterend', fallback);
    } else {
        imgElement.replaceWith(fallback);
    }
    scheduleIconRefresh();
}

// פונקציית גיבוב מאובטחת SHA-256 לניהול סיסמאות מוגן
async function sha256(message) {
    if (!message) return '';
    const msgBuffer = new TextEncoder().encode(message);
    const hashBuffer = await crypto.subtle.digest('SHA-256', msgBuffer);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
}

// תיקיות בסיס מוצגות גם כאשר שירות הענן חסום או עדיין נטען.
window.DEFAULT_GALLERY_FOLDERS = [
    { id: 'all', name: 'כל התמונות', icon: 'grid', isDefault: true },
    { id: '1', name: 'אירועים ופעילויות', icon: 'calendar', isDefault: true },
    { id: '2', name: 'טיולים וסיורים', icon: 'compass', isDefault: true },
    { id: '3', name: 'הווי ומפגשים', icon: 'users', isDefault: true },
    { id: '4', name: 'כללי', icon: 'home', isDefault: true }
];

// --- 1. Global State ---
window.state = {
    folders: window.DEFAULT_GALLERY_FOLDERS.map(folder => ({ ...folder })), images: [], pendingImages: [], pendingUsers: [], allUsers: [], deletionRequests: [], trashItems: [], activityLogs: [], favorites: new Set(), followedFolders: new Set(), activeFolderId: 'all', searchQuery: '', gallerySort: 'newest', hebrewYearFilter: '', hebrewMonthFilter: '', sceneTagFilter: '', mediaTypeFilter: '', orientationFilter: '', dateRangeFrom: '', dateRangeTo: '', videoLengthFilter: '',
    currentLightboxIndex: -1, tempSearchResults: null,
    bulkSelectionMode: false, selectedMediaIds: new Set(), activeEventFolderId: '',
    isLocked: true, isAdminLoggedIn: false, isSuperAdmin: false, isGoogleUser: false, isInitialSuperAdminAccount: false, currentUser: null,
    userProfile: null, userRole: 'guest', userApprovalStatus: 'signed_out'
};

// מערכת מטמון (Cache) מקומית בזיכרון לשמירת תיאורי הפנים (descriptors) לחיפוש מהיר
window.descriptorCache = {};

// --- 1.5. UI & Drawer Modal Basic Functions ---

// --- Floating Profile Widget & Notification Hub Toggles & Actions ---
function setFloatingProfileOpen(shouldOpen, event) {
    event?.preventDefault?.();
    event?.stopPropagation?.();
    const panel = document.getElementById('floatingProfilePanel');
    if (!panel) return;
    const button = document.getElementById('floatingProfileButton');
    panel.classList.toggle('active', Boolean(shouldOpen));
    button?.setAttribute('aria-expanded', shouldOpen ? 'true' : 'false');
    if (shouldOpen) {
        scheduleIconRefresh();
    }
}

// לחיצה על תמונת המשתמש תמיד פותחת. כך אירוע כפול בטלפון או לחיצה מהירה
// אינם מפעילים toggle פעמיים וגורמים לפאנל להיפתח ולהיסגר מיד.
window.openFloatingProfile = function(event) {
    setFloatingProfileOpen(true, event);
    // המונה של "הסרטונים שלי" מתעדכן כשהפרופיל נפתח (טוען את המודול רק לצופה מאושר).
    if (window.state?.isGoogleUser && window.state?.userApprovalStatus === 'approved') {
        Promise.resolve(window.refreshMyVideosBadge?.()).catch(() => {});
        Promise.resolve(window.refreshDriveUploadInbox?.()).catch(() => {});
    }
};

window.closeFloatingProfile = function(event) {
    setFloatingProfileOpen(false, event);
};

// סגירה ב-Escape, בלחיצה מחוץ לפאנל או כשנפתח חלון: הפאנל צף מעל החלונות,
// ולכן פאנל שנשאר פתוח היה מכסה אותם. פוקוס שהיה בתוכו חוזר לכפתור הפרופיל.
window.dismissFloatingProfile = function() {
    const panel = document.getElementById('floatingProfilePanel');
    if (!panel?.classList.contains('active')) return;
    if (panel.contains(document.activeElement)) document.getElementById('floatingProfileButton')?.focus({ preventScroll: true });
    setFloatingProfileOpen(false);
};
document.addEventListener('pointerdown', event => {
    if (!event.target.closest?.('#floatingProfilePanel, #floatingProfileButton')) window.dismissFloatingProfile();
});

// נשמר לתאימות עם קריאות ישנות, אך כפתור הפרופיל עצמו משתמש בפתיחה מפורשת.
window.toggleFloatingProfile = function(event) {
    const panel = document.getElementById('floatingProfilePanel');
    setFloatingProfileOpen(!panel?.classList.contains('active'), event);
};

// מרכז ההודעות הוא חלק מלוח הניהול, ולכן גם אליו עוברים בניווט. הסימן
// #messages אומר לדף הניהול לפתוח אותו מיד עם הטעינה.
window.openAdminMessagesPage = function() {
    if (!window.state.isSuperAdmin) {
        window.showNotification('מרכז ההודעות זמין למנהל־על בלבד.', false);
        return;
    }
    window.closeFloatingProfile?.();
    window.location.assign('./admin.html#messages');
};

// לוח הניהול הוא דף נפרד. מהאתר עוברים אליו בניווט רגיל, וכך אין צורך
// לטעון שום קוד ניהול עד שמנהל באמת מבקש אותו.
window.openManagementFromProfile = function() {
    if (!window.state.isAdminLoggedIn) {
        window.showNotification('הכניסה ללוח הניהול זמינה למנהלים בלבד.', false);
        return;
    }
    window.closeFloatingProfile();
    window.location.assign('./admin.html');
};

function openModal(id) {
    const m = document.getElementById(id);
    if (!m) return;
    window.dismissFloatingProfile();
    // פתיחה חוזרת של חלון שכבר פתוח (עמוד האירוע מצויר מחדש אחרי מעקב או
    // עריכה) אינה מחליפה את מי שפתח אותו בכפתור שבתוך החלון — אחרת הסגירה
    // הייתה מחזירה את הפוקוס לכפתור נסתר במקום לכרטיס שבגלריה.
    if (m.classList.contains('hidden')) m._previousActiveElement = document.activeElement;
    m.classList.remove('hidden');
    m.setAttribute('aria-hidden', 'false');
    const firstControl = m.querySelector('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])');
    if (firstControl) requestAnimationFrame(() => firstControl.focus({ preventScroll: true }));
    // חלון ההעלאה: מתג "הקובץ המקורי" למנהלים, ותזכורת להעלאות שלא הושלמו.
    if (id === 'userUploadModal') window.prepareUploadModal?.();
}


window.openModal = openModal;

// שדרוג: סגירת המצלמה בעת סגירת המודאל למניעת דליפת משאבי זיכרון של המצלמה
function closeModal(id) {
    const m = document.getElementById(id);
    if (m) {
        m.classList.add('hidden');
        m.setAttribute('aria-hidden', 'true');
        if (m._previousActiveElement && typeof m._previousActiveElement.focus === 'function') {
            m._previousActiveElement.focus({ preventScroll: true });
        }
    }
    if (id === 'conversationModal') {
        window.clearConversationAttachment?.();
        window.toggleConversationEmojiPicker?.(false);
        window.toggleConversationStickerPicker?.(false);
        const status = document.getElementById('conversationUploadStatus');
        if (status) status.textContent = 'תמונות וקבצים עד 25MB';
    }
    if (id === 'faceCameraModal') {
        if (typeof window.stopFaceCamera === 'function') window.stopFaceCamera();
    }
    if (id === 'userUploadModal') {
        window.resetUploadPauseState?.();
    }
    // סגירת חלון האלבום (ביטול, X או Escape) עוצרת את הטעינה שעוד רצה.
    if (id === 'printAlbumModal') window.abortPrintAlbum?.();
    // סגירת יוצר הסרטונים עוצרת תצוגה מקדימה או הקלטה שרצות.
    if (id === 'videoMakerModal') window.stopVideoMaker?.();
    if (id === 'lightboxModal') {
        // עוצר מצגת פעילה ומאפס זום גם כשהתצוגה נסגרת ב-Escape הכללי.
        window.onLightboxClosed?.();
    }
}
window.closeModal = closeModal;

function toggleAdminDrawer() {
    const drawer = document.getElementById('adminDrawer');
    const overlay = document.getElementById('drawerOverlay');
    const trigger = document.querySelector('.settings-trigger');
    if (!drawer || !overlay) return;
    const isOpen = drawer.classList.contains('translate-x-0');
    if (isOpen) {
        drawer.classList.remove('translate-x-0');
        drawer.classList.add('-translate-x-full');
        overlay.classList.add('hidden');
        drawer.setAttribute('inert', '');
        overlay.setAttribute('aria-hidden', 'true');
        if (trigger) {
            trigger.setAttribute('aria-expanded', 'false');
            trigger.focus({ preventScroll: true });
        }
    } else {
        drawer.classList.remove('-translate-x-full');
        drawer.classList.add('translate-x-0');
        overlay.classList.remove('hidden');
        drawer.removeAttribute('inert');
        overlay.setAttribute('aria-hidden', 'false');
        if (trigger) trigger.setAttribute('aria-expanded', 'true');
        if (window.updateAdminUI) window.updateAdminUI();
        const closeButton = drawer.querySelector('button');
        if (closeButton) requestAnimationFrame(() => closeButton.focus({ preventScroll: true }));
    }
    scheduleIconRefresh();
}
window.toggleAdminDrawer = toggleAdminDrawer;

function toggleAccordion(id) {
    const content = document.getElementById(id);
    if (!content) return;
    const isAct = content.classList.contains('active');
    document.querySelectorAll('.accordion-content').forEach(c => c.classList.remove('active'));
    document.querySelectorAll('[id$="Arrow"]').forEach(a => {
        a.setAttribute('data-lucide', 'chevron-down');
        a.style.transform = 'rotate(0deg)';
    });
    if (!isAct) {
        content.classList.add('active');
        const arrow = document.getElementById(id + 'Arrow');
        if (arrow) {
            arrow.setAttribute('data-lucide', 'chevron-up');
            arrow.style.transform = 'rotate(180deg)';
        }
    }
    scheduleIconRefresh();
}
window.toggleAccordion = toggleAccordion;

// מציג פופ-אפ הודעות יוקרתי ומעוצב

// מציג פופ-אפ הודעות יוקרתי ומעוצב כולל פירוט משמעות המשימה והשפעתה על הקהילה
let notificationTimer = null;
function showNotification(msg, isSuccess = true, tone = null) {
    const alertEl = document.getElementById('customAlert');
    const iconEl = document.getElementById('customAlertIcon');
    const msgEl = document.getElementById('customAlertMessage');
    if (!alertEl || !iconEl || !msgEl) return;

    // מיפוי הודעות נפוצות להעשרת תוכן ההסבר והמשמעות הקהילתית של הפעולה (Impact)
    let enrichedMessage = msg;
    let impactDesc = "";

    if (msg.includes('התחברת בהצלחה')) {
        impactDesc = "חיבור בטוח ומאובטח המאפשר צפייה ושמירה על פרטיות זיכרונות הישיבה.";
    } else if (msg.includes('הועלו') && msg.includes('תמונות')) {
        impactDesc = "התמונות הועברו לענן בבטחה ומשמרות את הווי הישיבה והשמחה לדורות הבאים.";
    } else if (msg.includes('נשלחו לאישור')) {
        impactDesc = "החומרים בבדיקה אצל מנהל כדי לוודא שכל תמונה המוצגת עומדת בסטנדרט של הישיבה.";
    } else if (msg.includes('נוצרה בענן')) {
        impactDesc = "תיקייה חדשה מארגנת כעת את הארכיון ומאפשרת למשתמשים למצוא אירועים בקלות.";
    } else if (msg.includes('עודכן בהצלחה')) {
        impactDesc = "התמונות סווגו מחדש ויופיעו תחת הקטגוריה המעודכנת בזמן אמת.";
    } else if (msg.includes('סנכרון Drive הושלם')) {
        impactDesc = "התמונות בענן ובישיבה סונכרנו באופן מלא! הארכיון כעת שלם ומעודכן לחלוטין.";
    } else if (msg.includes('בקשת המחיקה')) {
        impactDesc = "הפריטים הוסרו כדי להבטיח את איכות ודיוק התוכן המוצג לציבור.";
    } else if (msg.includes('דרגת המשתמש עודכנה')) {
        impactDesc = "הרשאות המשתמש הותאמו לפעילותו השוטפת לשמירה על סדר וארגון בגלריה.";
    } else if (msg.includes('ההודעה האישית נשלחה')) {
        impactDesc = "המשתמש קיבל התראה אישית ישירות לתיבת ההודעות שלו בפרופיל.";
    } else if (msg.includes('מפעיל את אפליקציית הדוא"ל')) {
        impactDesc = "יוזם קשר ישיר עם חבר הקהילה לבירור וקידום הבקשה.";
    } else if (msg.includes('הפרטים נשמרו בהצלחה')) {
        impactDesc = "פרטי הזיהוי שלך נשלחו למנהל ומקדמים את פתיחת הגלריה האישית עבורך!";
    } else if (msg.includes('אין לך הרשאה')) {
        impactDesc = "פעולה זו מוגנת ומיועדת למורשי ניהול בלבד כדי לשמור על הארכיון הקדוש.";
    }

    if (impactDesc) {
        msgEl.innerHTML = `<span class="toast-copy">
            <span class="toast-title">${escapeHtml(msg)}</span>
            <span class="toast-impact">${escapeHtml(impactDesc)}</span>
        </span>`;
    } else {
        msgEl.textContent = msg;
    }

    // הגוון והמצב נקבעים במחלקות ובמאפיין data-tone; כל הצבעים מגיעים
    // מאסימוני styles.css ולכן נכונים גם במצב "לילה" וגם במצב "קלף".
    const resolvedTone = tone === 'warning' ? 'warning' : (isSuccess ? 'success' : 'danger');
    const iconName = { warning: 'triangle-alert', success: 'check-circle', danger: 'alert-circle' }[resolvedTone];
    iconEl.innerHTML = `<i data-lucide="${iconName}" class="w-5 h-5"></i>`;
    alertEl.dataset.tone = resolvedTone;
    // הפעלה מחדש של אנימציית הכניסה גם כשהודעה מחליפה הודעה שעוד מוצגת.
    alertEl.classList.remove('is-visible');
    void alertEl.offsetWidth;
    alertEl.classList.add('is-visible');
    scheduleIconRefresh();

    if (notificationTimer) clearTimeout(notificationTimer);
    notificationTimer = setTimeout(() => {
        alertEl.classList.remove('is-visible');
    }, 5500);
}
window.showNotification = showNotification;
    

// פורמט תאריכים מותאם לישראל
function formatDate(dateStr) {
    if (!dateStr) return '';
    try {
        const d = new Date(dateStr);
        if (Number.isNaN(d.getTime())) return '';
        return d.toLocaleDateString('he-IL', { year: 'numeric', month: '2-digit', day: '2-digit' });
    } catch (e) {
        return dateStr;
    }
}
window.formatDate = formatDate;

// וידוא הרשאות מנהל לביצוע פעולות רגישות
// בדיקות הרשאה שקטות, לשימוש בפונקציות שמציירות מונים והתראות ניהול.
// אסור להשתמש שם ב-checkAdminPermission: היא מציגה טוסט שגיאה, ומשתמש
// רגיל היה מוצף בהודעות "אין לך הרשאה" בכל ציור של הגלריה.
function canViewAdminData() {
    return Boolean(window.state?.isAdminLoggedIn);
}
function canViewSuperAdminData() {
    return Boolean(window.state?.isSuperAdmin);
}
window.canViewAdminData = canViewAdminData;
window.canViewSuperAdminData = canViewSuperAdminData;

// מנקה מונה או רשימה של הניהול. בלי זה, משתמש שהתנתק או שהורד בדרגה היה
// נשאר עם הערכים האחרונים שנכתבו ל-DOM.
function clearAdminOutput(id, emptyValue = '') {
    const element = document.getElementById(id);
    if (!element) return null;
    element.textContent = emptyValue;
    return element;
}
window.clearAdminOutput = clearAdminOutput;

function checkAdminPermission() {
    if (!window.state.isAdminLoggedIn) {
        showNotification("אין לך הרשאה לבצע פעולה זו. התחבר כמנהל תחילה.", false);
        return false;
    }
    return true;
}
window.checkAdminPermission = checkAdminPermission;

function checkSuperAdminPermission() {
    if (!window.state.isSuperAdmin) {
        showNotification("הפעולה זמינה רק למנהל־על בדרגה 4.", false);
        return false;
    }
    return true;
}
window.checkSuperAdminPermission = checkSuperAdminPermission;

let pendingConfirmAction = null;
let confirmActionRunning = false;
// מספר החלון הנוכחי: פעולה שהסתיימה סוגרת רק את החלון שלה, ולא חלון אישור
// חדש שנפתח בינתיים.
let confirmDialogId = 0;

function resetConfirmButtons() {
    const approveBtn = document.getElementById('confirmApproveBtn');
    const cancelBtn = document.getElementById('confirmCancelBtn');
    if (approveBtn) approveBtn.disabled = false;
    if (cancelBtn) cancelBtn.disabled = false;
    confirmActionRunning = false;
}

function cancelConfirmAction() {
    if (confirmActionRunning) return;
    pendingConfirmAction = null;
    resetConfirmButtons();
    closeModal('confirmModal');
}
window.cancelConfirmAction = cancelConfirmAction;

async function approveConfirmAction() {
    if (confirmActionRunning || typeof pendingConfirmAction !== 'function') return;
    const action = pendingConfirmAction;
    const dialogId = confirmDialogId;
    pendingConfirmAction = null;
    confirmActionRunning = true;

    const approveBtn = document.getElementById('confirmApproveBtn');
    const cancelBtn = document.getElementById('confirmCancelBtn');
    if (approveBtn) approveBtn.disabled = true;
    if (cancelBtn) cancelBtn.disabled = true;

    try {
        await action();
        if (dialogId === confirmDialogId) closeModal('confirmModal');
    } catch (error) {
        console.error('Confirmed action failed:', error);
        showNotification('הפעולה נכשלה. נסה שוב.', false);
    } finally {
        if (dialogId === confirmDialogId) resetConfirmButtons();
    }
}
window.approveConfirmAction = approveConfirmAction;

function showConfirm(title, message, onApprove) {
    const modal = document.getElementById('confirmModal');
    if (!modal) return;

    const titleEl = document.getElementById('confirmTitle');
    const msgEl = document.getElementById('confirmMessage');
    if (titleEl) titleEl.innerText = title;
    if (msgEl) msgEl.innerText = message;
    confirmDialogId += 1;
    pendingConfirmAction = typeof onApprove === 'function' ? onApprove : null;
    resetConfirmButtons();
    openModal('confirmModal');
    scheduleIconRefresh();
}
window.showConfirm = showConfirm;

// פונקציית כיווץ והמרת תמונות על גבי ה-Canvas לפני העלאה לענן
function compressAndConvertImage(file, maxW = 800, maxH = 800, quality = 0.7) {
    return new Promise((resolve) => {
        const reader = new FileReader();
        reader.onload = (e) => {
            const img = new Image();
            img.onload = () => {
                try {
                    let w = img.width;
                    let h = img.height;
                    if (!w || !h) { resolve(null); return; }
                    if (w > h) {
                        if (w > maxW) { h = Math.round(h * maxW / w); w = maxW; }
                    } else if (h > maxH) {
                        w = Math.round(w * maxH / h); h = maxH;
                    }
                    const canvas = document.createElement('canvas');
                    canvas.width = w;
                    canvas.height = h;
                    const ctx = canvas.getContext('2d');
                    if (!ctx) { resolve(null); return; }
                    ctx.drawImage(img, 0, 0, w, h);
                    resolve(canvas.toDataURL('image/jpeg', quality));
                } catch (error) {
                    console.error('Image processing failed:', error);
                    resolve(null);
                }
            };
            img.onerror = () => resolve(null);
            img.src = e.target.result;
        };
        reader.onerror = () => resolve(null);
        reader.readAsDataURL(file);
    });
}
window.compressAndConvertImage = compressAndConvertImage;

// --- 2. Cloud DB & Google Drive Actions ---
function dataUrlToBlob(dataUrl) {
    const parts = String(dataUrl || '').split(',');
    if (parts.length !== 2) throw new Error('נתוני התמונה אינם תקינים.');
    const mimeMatch = parts[0].match(/^data:([^;]+);base64$/i);
    if (!mimeMatch) throw new Error('סוג התמונה אינו נתמך.');
    const binary = atob(parts[1]);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return new Blob([bytes], { type: mimeMatch[1] || 'image/jpeg' });
}

// --- אחסון תמונות ב-Cloudflare R2 דרך ה-Worker ---
// הכתובת נקבעת ב-api-environment.js, מאותו מקום שממנו cloudflare-client.js
// לוקח אותה: הייצור כברירת מחדל, וה-Worker של סביבת הניסוי ב-*.pages.dev.
const API_ENVIRONMENT = resolveApiEnvironment();
const R2_WORKER_BASE_URL = resolveApiBaseUrl();
// הסימון על html מציג את רצועת "סביבת ניסוי" שבכותרת (ראה styles.css).
document.documentElement.dataset.apiEnvironment = API_ENVIRONMENT;

// חיבור מראש ל-Worker. של הייצור כתוב כבר ב-index.html, כדי שייפתח עוד לפני
// שהקוד הזה ירד; כאן מתווסף רק מה שחסר — סביבת הניסוי, או ‎?api= שבחר
// Worker אחר. כך התמונות הראשונות, שיוצאות אחרי הנתונים, מוצאות חיבור פתוח.
function addPreconnectHints(apiBaseUrl) {
    const existing = [...document.querySelectorAll('link[rel="preconnect"]')]
        .map(link => ({ href: link.href, crossOrigin: link.crossOrigin }));
    for (const hint of preconnectHints(apiBaseUrl, existing)) {
        const link = document.createElement('link');
        link.rel = 'preconnect';
        link.href = hint.href;
        if (hint.crossOrigin) link.crossOrigin = hint.crossOrigin;
        document.head.appendChild(link);
    }
}
addPreconnectHints(R2_WORKER_BASE_URL);

// ניטור השגיאות מותקן כאן, לפני אתחול ההתחברות והגלריה, כדי שגם תקלה
// בטעינה הראשונה תירשם. משתמש מחובר מזוהה בשרת לפי האסימון; מי שאינו
// מחובר מדווח בעילום שם. ראו error-monitor.js.
installErrorMonitor({
    endpoint: `${R2_WORKER_BASE_URL}/telemetry/errors`,
    version: SITE_VERSION,
    getToken: async () => (window.state?.currentUser ? window.getFirebaseIdToken?.() : null)
});

function uploadCancelledError() {
    const error = new Error('ההעלאה בוטלה.');
    error.name = 'AbortError';
    error.code = 'upload_cancelled';
    return error;
}

function storageError(status, payload) {
    // הקוד והסטטוס נשמרים על אובייקט השגיאה כדי שקוראים יוכלו להבחין בין
    // עומס זמני, חוסר הרשאה ונתיב שאינו קיים ב-Worker הפרוס.
    const error = new Error(payload?.message || payload?.error || `שגיאת שרת האחסון (${status}).`);
    error.status = status;
    error.code = payload?.code || 'request_failed';
    return error;
}

// options.signal — ביטול מבחוץ (כפתור "בטל" בתור ההעלאה); options.timeoutMs —
// הזמן המרבי לבקשה. ביטול מבחוץ נזרק כ-AbortError, וזמן קצוב — כשגיאת רשת
// שאפשר לנסות שוב.
async function r2Request(path, options = {}) {
    const { signal: outerSignal, timeoutMs = 45000, ...fetchOptions } = options;
    if (outerSignal?.aborted) throw uploadCancelledError();
    const token = await window.getFirebaseIdToken();
    const headers = new Headers(fetchOptions.headers || {});
    headers.set('Authorization', `Bearer ${token}`);
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
    const onOuterAbort = () => controller.abort();
    outerSignal?.addEventListener('abort', onOuterAbort, { once: true });
    let response;
    let payload = null;
    // הזמן הקצוב חל גם על קריאת התשובה: תשובה שנתקעה באמצע (סינון, רשת) לא
    // משאירה את הבקשה ממתינה לנצח.
    try {
        try {
            response = await fetch(`${R2_WORKER_BASE_URL}${path}`, { ...fetchOptions, headers, signal: controller.signal });
        } catch (error) {
            if (outerSignal?.aborted) throw uploadCancelledError();
            if (error?.name === 'AbortError') throw new Error('ההעלאה ארכה יותר מדי. בדוק את החיבור ונסה שוב.');
            throw new Error('לא ניתן להתחבר לשרת האחסון. נסה שוב בעוד רגע.');
        }
        try { payload = await response.json(); } catch (error) {
            if (outerSignal?.aborted) throw uploadCancelledError();
            if (controller.signal.aborted) throw new Error('ההעלאה ארכה יותר מדי. בדוק את החיבור ונסה שוב.');
        }
    } finally {
        clearTimeout(timeoutId);
        outerSignal?.removeEventListener('abort', onOuterAbort);
    }
    if (!response.ok) throw storageError(response.status, payload);
    return payload;
}

// קריאת JSON גדול (חלקי סרטון) בזרימה: onBytes מדווח כמה הגיע, ואם לא מגיע
// כלום stallMs — הבקשה נעצרת ונזרקת שגיאה שאפשר לנסות שוב (במקום להיתקע).
// חלקי סרטון מיוצר הסרטונים עוברים בגשר של Supabase (gallery-media), כמו
// התמונות ב-sw.js, כי נטפרי חוסם את workers.dev. Worker אחר (‎?api=) — ישירות.
const GALLERY_MEDIA_BRIDGE = 'https://ydcfafijktzasrkkxyux.supabase.co/functions/v1/gallery-media';
const BRIDGED_API_HOST = /^simchas-gallery-api(-staging)?\.0534169095\.workers\.dev$/i;
const BRIDGED_VIDEO_PART = /^\/video\/jobs\/[A-Za-z0-9_-]{1,80}\/part\/\d{1,5}(?:\?a=\d{1,3})?$/;
function bridgedApiUrl(path) {
    let host = '';
    try { host = new URL(R2_WORKER_BASE_URL).hostname; } catch { return ''; }
    const match = host.match(BRIDGED_API_HOST);
    if (!match || !BRIDGED_VIDEO_PART.test(path)) return '';
    const url = new URL(GALLERY_MEDIA_BRIDGE + path);
    if (match[1]) url.searchParams.set('env', 'staging');
    return url.toString();
}

async function r2FetchJson(path, { signal, stallMs = 20000, maxMs = 180000, onBytes } = {}) {
    if (signal?.aborted) throw uploadCancelledError();
    const token = await window.getFirebaseIdToken();
    const controller = new AbortController();
    const abort = () => controller.abort();
    signal?.addEventListener('abort', abort, { once: true });
    let stallTimer = null;
    const arm = () => { clearTimeout(stallTimer); stallTimer = setTimeout(abort, stallMs); };
    const maxTimer = setTimeout(abort, maxMs);
    arm();
    try {
        const response = await fetch(bridgedApiUrl(path) || `${R2_WORKER_BASE_URL}${path}`, { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store', signal: controller.signal });
        arm();
        if (!response.ok) {
            let payload = null;
            try { payload = await response.json(); } catch (error) {}
            throw storageError(response.status, payload);
        }
        const reader = response.body?.getReader?.();
        if (!reader) return await response.json();
        const decoder = new TextDecoder();
        let text = '';
        for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            arm();
            text += decoder.decode(value, { stream: true });
            onBytes?.(value.byteLength);
        }
        text += decoder.decode();
        return JSON.parse(text);
    } catch (error) {
        if (signal?.aborted) throw uploadCancelledError();
        if (controller.signal.aborted) throw Object.assign(new Error('הטעינה נעצרה. מנסה שוב…'), { code: 'stalled' });
        throw error;
    } finally {
        clearTimeout(stallTimer);
        clearTimeout(maxTimer);
        signal?.removeEventListener('abort', abort);
    }
}

// אותו חוזה כמו r2Request, אבל עם דיווח התקדמות של השליחה (XMLHttpRequest —
// fetch אינו מדווח על התקדמות העלאה). משמש את תור ההעלאה לסרגל של כל קובץ.
async function r2Send(path, { method = 'POST', body, headers = {}, signal, onProgress, timeoutMs = 120000 } = {}) {
    if (typeof onProgress !== 'function' || typeof XMLHttpRequest !== 'function') {
        return r2Request(path, { method, body, headers, signal, timeoutMs });
    }
    if (signal?.aborted) throw uploadCancelledError();
    const token = await window.getFirebaseIdToken();
    return new Promise((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        const onAbort = () => xhr.abort();
        const cleanup = () => signal?.removeEventListener('abort', onAbort);
        xhr.open(method, `${R2_WORKER_BASE_URL}${path}`);
        xhr.timeout = timeoutMs;
        xhr.setRequestHeader('Authorization', `Bearer ${token}`);
        for (const [name, value] of Object.entries(headers)) xhr.setRequestHeader(name, value);
        xhr.upload.onprogress = event => {
            if (event.lengthComputable && event.total > 0) onProgress(event.loaded / event.total);
        };
        xhr.onload = () => {
            cleanup();
            let payload = null;
            try { payload = JSON.parse(xhr.responseText); } catch (error) {}
            if (xhr.status >= 200 && xhr.status < 300) {
                onProgress(1);
                resolve(payload);
            } else {
                reject(storageError(xhr.status, payload));
            }
        };
        xhr.onerror = () => { cleanup(); reject(new Error('לא ניתן להתחבר לשרת האחסון. נסה שוב בעוד רגע.')); };
        xhr.ontimeout = () => { cleanup(); reject(new Error('ההעלאה ארכה יותר מדי. בדוק את החיבור ונסה שוב.')); };
        xhr.onabort = () => { cleanup(); reject(uploadCancelledError()); };
        signal?.addEventListener('abort', onAbort, { once: true });
        xhr.send(body);
    });
}

function formatBytes(bytes) {
    const value = Number(bytes) || 0;
    if (value < 1024) return `${value} B`;
    if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
    if (value < 1024 * 1024 * 1024) return `${(value / (1024 * 1024)).toFixed(1)} MB`;
    return `${(value / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

window.recordMediaView = async function(mediaId) {
    const id = safeRecordId(mediaId);
    if (!id || !window.db || !window.state.currentUser || sessionStorage.getItem(`viewed_${id}`)) return;
    sessionStorage.setItem(`viewed_${id}`, '1');
    // אותו כלל של "פעם אחת לפריט בביקור" גם במונה היומי; הוא נשלח מצטבר.
    window.countUsage?.('views');
    try {
        const { doc, setDoc, increment } = window.firestoreModules;
        await setDoc(doc(window.db, 'artifacts', window.appId, 'public', 'data', 'mediaStats', id), {
            id,
            views: increment(1),
            lastViewedAt: Date.now()
        }, { merge: true });
    } catch (error) {
        sessionStorage.removeItem(`viewed_${id}`);
        console.warn('View counter update failed:', error);
    }
};

// התצוגות המקדימות (thumb/medium לתמונה, poster/thumb לסרטון) נוצרות בדפדפן
// ונשלחות באותו טופס עם המקור. כישלון ביצירה — מודול שלא נטען, קובץ שאי
// אפשר לפענח, זיכרון — לעולם אינו עוצר את ההעלאה: הקובץ עולה בלעדיהן,
// וריצת "תצוגות מקדימות" בלוח הניהול משלימה אותן אחר כך.
async function appendMediaVariantsToForm(form, mediaBlob) {
    try {
        const { generateMediaVariants, appendVariantParts } = await import('./media-variants-generate.js');
        appendVariantParts(form, await generateMediaVariants(mediaBlob));
    } catch (error) {
        console.warn('יצירת תצוגות מקדימות נכשלה; הקובץ יועלה בלעדיהן:', error);
    }
}

// קובץ גדול מחלק אחד (8MiB) עולה בחלקים דרך upload-resumable.js, וקטן ממנו —
// בבקשה אחת כמו קודם. הערך זהה ל-RESUMABLE_THRESHOLD שבמודול.
const RESUMABLE_UPLOAD_THRESHOLD = 8 * 1024 * 1024;
const MAX_SINGLE_VIDEO_BYTES = 100 * 1024 * 1024;
const MAX_RESUMABLE_VIDEO_BYTES = 1024 * 1024 * 1024;

// ממשק הרשת של ההעלאה בחלקים, מעל נתיבי /upload/multipart/* שב-Worker.
function resumableUploadApi() {
    const jsonPost = (path, payload, signal) => r2Request(path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal
    });
    return {
        create: (meta, { signal } = {}) => jsonPost('/upload/multipart/create', meta, signal),
        status: (uploadId, { signal } = {}) => r2Request(`/upload/multipart/status?uploadId=${encodeURIComponent(uploadId)}`, { signal }),
        uploadPart: (uploadId, partNumber, blob, { signal, onProgress } = {}) => r2Send(
            `/upload/multipart/part?uploadId=${encodeURIComponent(uploadId)}&partNumber=${partNumber}`,
            { method: 'PUT', body: blob, headers: { 'Content-Type': 'application/octet-stream' }, signal, onProgress, timeoutMs: 180000 }
        ),
        complete: (uploadId, appendExtras, { signal } = {}) => {
            const form = new FormData();
            form.append('uploadId', uploadId);
            if (typeof appendExtras === 'function') appendExtras(form);
            return r2Request('/upload/multipart/complete', { method: 'POST', body: form, signal, timeoutMs: 120000 });
        },
        abort: uploadId => jsonPost('/upload/multipart/abort', { uploadId })
    };
}

// מפתח ההמשך של העלאה: טביעת הקובץ שתור ההעלאה חישב, או — לקוראים אחרים
// (סנכרון Drive) — מזהה המדיה, שמאפשר המשך בניסיון חוזר באותה כניסה.
function resumeKeyFor(imgId, options) {
    return options.resumeKey || `${window.state.currentUser?.uid || 'anon'}:id:${safeRecordId(imgId)}`;
}

async function uploadMediaInParts(mediaBlob, imgId, cleanTitle, options) {
    const { uploadResumable } = await import('./upload-resumable.js');
    return uploadResumable({
        blob: mediaBlob,
        fingerprint: resumeKeyFor(imgId, options),
        meta: {
            imageId: safeRecordId(imgId),
            title: cleanTitle,
            fileName: options.fileName || cleanTitle,
            mimeType: mediaBlob.type,
            capturedAt: options.capturedAt || '',
            scope: window.state.currentUser?.uid || ''
        },
        api: resumableUploadApi(),
        signal: options.signal,
        onProgress: fraction => options.onProgress?.(fraction),
        // התצוגות המקדימות נוצרות רק לקראת ההשלמה, כדי שלא יחושבו שוב בכל המשך.
        completeExtras: options.variants === false ? null : async () => {
            const form = new FormData();
            await appendMediaVariantsToForm(form, mediaBlob);
            return target => { for (const [name, value] of form.entries()) target.append(name, value); };
        }
    });
}

// ביטול מפורש מתור ההעלאה: מבטל את ההעלאה בחלקים ב-Worker ושוכח אותה.
window.abortResumableUpload = async function(resumeKey) {
    if (!resumeKey) return false;
    const { abortResumableUpload } = await import('./upload-resumable.js');
    return abortResumableUpload(resumeKey, { api: resumableUploadApi() });
};

window.uploadMediaToR2 = async function(mediaBlob, imgId, title = 'קובץ מדיה', options = {}) {
    if (!(mediaBlob instanceof Blob)) throw new Error('קובץ המדיה אינו תקין.');
    const isVideo = String(mediaBlob.type || '').startsWith('video/');
    const inParts = options.resumable !== false && mediaBlob.size > RESUMABLE_UPLOAD_THRESHOLD;
    if (isVideo && mediaBlob.size > (inParts ? MAX_RESUMABLE_VIDEO_BYTES : MAX_SINGLE_VIDEO_BYTES)) {
        throw new Error(inParts ? 'גודל הסרטון חייב להיות עד 1GB.' : 'גודל הסרטון חייב להיות עד 100MB.');
    }
    const cleanTitle = String(title || 'קובץ מדיה').replace(/[\\/:*?"<>|]+/g, '-').trim().slice(0, 100) || 'קובץ מדיה';
    let result;
    if (inParts) {
        result = await uploadMediaInParts(mediaBlob, imgId, cleanTitle, options);
    } else {
        const form = new FormData();
        const extension = mediaBlob.type === 'video/webm' ? 'webm' : (isVideo ? 'mp4' : (mediaBlob.type === 'image/webp' ? 'webp' : 'jpg'));
        form.append('file', mediaBlob, `${safeRecordId(imgId) || 'media'}.${extension}`);
        form.append('imageId', safeRecordId(imgId));
        form.append('title', cleanTitle);
        if (options.capturedAt) form.append('capturedAt', String(options.capturedAt));
        if (options.variants !== false) await appendMediaVariantsToForm(form, mediaBlob);
        if (options.signal?.aborted) throw uploadCancelledError();
        result = await r2Send('/upload', {
            method: 'POST',
            body: form,
            signal: options.signal,
            onProgress: options.onProgress,
            timeoutMs: isVideo ? 180000 : 45000
        });
    }
    if (!result?.url || !result?.key) throw new Error('שרת האחסון לא החזיר כתובת לקובץ.');
    const storedMedia = {
        url: result.url,
        r2Key: result.key,
        r2OwnerUid: window.state.currentUser?.uid || '',
        r2Stored: true,
        mediaType: result.mediaType || (isVideo ? 'video' : 'image'),
        mimeType: result.mimeType || mediaBlob.type || ''
    };
    // הרשומה נכתבת אחרי ההעלאה, ולכן התצוגות שה-Worker שמר מועתקות מהתשובה אליה.
    if (result.variants && typeof result.variants === 'object') {
        storedMedia.variants = result.variants;
        storedMedia.variantsVersion = Number(result.variantsVersion) || 1;
    }
    // הרקע המטושטש חוזר מה-Worker אחרי בדיקה; ה-Worker בודק אותו שוב בשמירת הרשומה.
    if (typeof result.placeholder === 'string' && result.placeholder) storedMedia.placeholder = result.placeholder;
    // Cloudflare Stream (רשות): כשה-Worker שלח את הסרטון ל-Stream, הרשומה
    // נושאת את כתובות הניגון ב-HLS. בלי Stream השדה פשוט אינו קיים.
    const stream = streamFromResult(result);
    if (stream) storedMedia.stream = stream;
    return storedMedia;
};

function streamFromResult(result) {
    const stream = result?.stream;
    if (!stream || typeof stream !== 'object' || !stream.uid) return null;
    return { uid: String(stream.uid), hls: String(stream.hls || ''), iframe: String(stream.iframe || '') };
}

window.uploadImageToR2 = async function(base64Data, imgId, title = 'תמונה', options = {}) {
    return window.uploadMediaToR2(dataUrlToBlob(base64Data), imgId, title, options);
};

// תאריך הצילום נקרא מהקובץ המקורי לפני ההעלאה (EXIF / mvhd) — רק הבתים
// הנחוצים, לא הקובץ כולו. כישלון לעולם אינו עוצר העלאה: הרשומה פשוט
// ממוינת לפי זמן ההעלאה, וריצת ההשלמה בלוח הניהול יכולה לנסות שוב.
async function readUploadCaptureFields(file) {
    try {
        const capture = await readCaptureDateFromBlob(file);
        return capture ? captureFields(capture) : { takenAtSource: 'none' };
    } catch (error) {
        console.warn('קריאת תאריך הצילום נכשלה; הפריט ימוין לפי זמן ההעלאה:', error);
        return {};
    }
}
window.readUploadCaptureFields = readUploadCaptureFields;

// uploadOptions: { signal, onProgress, resumeKey } מתור ההעלאה — ביטול,
// התקדמות, והמפתח שלפיו העלאה בחלקים ממשיכה מהמקום שנעצרה.
async function prepareMediaRecordForCloud(record, mediaId, uploadOptions = {}) {
    const { sourceFile, thumbnailDataUrl, _isDuplicate, _resumeKey, _resumeFrom, duplicateLookup, duplicateOf, ...cleanRecord } = record;
    let preparedRecord = cleanRecord;
    const mediaOptions = {
        signal: uploadOptions.signal,
        onProgress: uploadOptions.onProgress,
        resumeKey: uploadOptions.resumeKey || _resumeKey || '',
        capturedAt: cleanRecord.capturedAt || '',
        fileName: sourceFile?.name || ''
    };
    // קובץ מקורי שעוד לא נקרא ממנו תאריך (או שיש לו רק את התאריך של Drive,
    // שאין בו אזור זמן): הקובץ עצמו מדויק יותר.
    if (sourceFile instanceof Blob && (!hasCaptureDate(cleanRecord) || cleanRecord.takenAtSource === 'drive') && cleanRecord.takenAtSource !== 'none') {
        const fromFile = await readUploadCaptureFields(sourceFile);
        if (fromFile.takenAt || !hasCaptureDate(cleanRecord)) Object.assign(cleanRecord, fromFile);
    }
    if (sourceFile instanceof Blob) {
        const storedMedia = await window.uploadMediaToR2(sourceFile, mediaId, cleanRecord.title, mediaOptions);
        preparedRecord = { ...cleanRecord, ...storedMedia };
    } else if (cleanRecord.url && cleanRecord.url.startsWith('data:')) {
        const storedImage = await window.uploadImageToR2(cleanRecord.url, mediaId, cleanRecord.title, mediaOptions);
        preparedRecord = { ...cleanRecord, ...storedImage };
    }
    if (thumbnailDataUrl) {
        // התמונה המקדימה הישנה של סרטון היא קובץ משני; אין טעם בתצוגות לתצוגה.
        const storedThumbnail = await window.uploadImageToR2(thumbnailDataUrl, `${mediaId}_thumb`, `${cleanRecord.title || 'סרטון'}-תמונה-מקדימה`, { variants: false, signal: uploadOptions.signal });
        preparedRecord.thumbnailUrl = storedThumbnail.url;
        preparedRecord.thumbnailR2Key = storedThumbnail.r2Key;
    }
    return preparedRecord;
}

window.deleteImageFromR2 = async function(imageRecord) {
    const keys = [imageRecord?.r2Key, imageRecord?.thumbnailR2Key].map(key => String(key || '').trim()).filter(Boolean);
    for (const key of keys) {
        try {
            const encodedKey = key.split('/').map(encodeURIComponent).join('/');
            await r2Request(`/media/${encodedKey}`, { method: 'DELETE' });
        } catch (error) {
            console.warn('לא ניתן היה למחוק את הקובץ מ-R2:', error);
        }
    }
};

window.approveImageInR2 = async function(imageRecord) {
    const key = String(imageRecord?.r2Key || '').trim();
    if (!key.startsWith('pending/')) return imageRecord;
    const result = await r2Request('/approve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key })
    });
    if (!result?.url || !result?.key) throw new Error('שרת האחסון לא השלים את אישור התמונה.');
    const approvedRecord = { ...imageRecord, url: result.url, r2Key: result.key, status: 'active' };
    // סרטון שאושר נשלח ל-Stream ברגע האישור (כשהוא מוגדר ב-Worker).
    const stream = streamFromResult(result);
    if (stream) approvedRecord.stream = stream;
    const thumbnailKey = String(imageRecord?.thumbnailR2Key || '');
    if (thumbnailKey.startsWith('pending/')) {
        const thumbnailResult = await r2Request('/approve', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ key: thumbnailKey })
        });
        if (thumbnailResult?.url && thumbnailResult?.key) {
            approvedRecord.thumbnailUrl = thumbnailResult.url;
            approvedRecord.thumbnailR2Key = thumbnailResult.key;
        }
    }
    return approvedRecord;
};

window.saveFolderToCloud = async function(folderData) {
    if (!window.db) throw new Error('החיבור לענן עדיין לא מוכן. נסה שוב בעוד רגע.');
    const folderId = safeRecordId(folderData?.id);
    if (!folderId) throw new Error('מזהה התיקייה אינו תקין.');
    const { doc, setDoc } = window.firestoreModules;
    const folderRecord = { ...folderData, id: folderId };
    await setDoc(doc(window.db, 'artifacts', window.appId, 'public', 'data', 'folders', folderId), folderRecord);
    // Update local state immediately so the folder appears without waiting for the next poll
    const existingFolderIndex = (window.state.folders || []).findIndex(f => safeRecordId(f.id) === folderId);
    if (existingFolderIndex >= 0) {
        window.state.folders = window.state.folders.map((f, i) => i === existingFolderIndex ? folderRecord : f);
    } else {
        window.state.folders = [...(window.state.folders || []), folderRecord];
    }
    window.renderFolders();
    window.populateFolderSelects?.();
};
window.deleteFolderCloud = async function(id) {
    if (!window.db) throw new Error('החיבור לענן עדיין לא מוכן. נסה שוב בעוד רגע.');
    if (!window.state.isSuperAdmin) throw new Error('מחיקת תיקייה דורשת אישור מנהל־על.');
    const folderId = safeRecordId(id);
    if (!folderId) throw new Error('מזהה התיקייה אינו תקין.');
    const { doc, deleteDoc } = window.firestoreModules;
    await deleteDoc(doc(window.db, 'artifacts', window.appId, 'public', 'data', 'folders', folderId));
};

// שגיאת העלאה עם הסטטוס והקוד המקוריים: תור ההעלאה מבחין לפיהם בין כשל
// זמני (ניסיון חוזר) לבין כשל קבוע (סוג קובץ, גודל, הרשאה).
function uploadFailure(error) {
    const failure = new Error(error?.message || 'העלאת הקובץ לאחסון נכשלה.');
    if (error?.status) failure.status = error.status;
    if (error?.code) failure.code = error.code;
    return failure;
}

window.saveImageToCloud = async function(imgData, uploadOptions = {}) {
    if (!window.db) throw new Error('החיבור לענן עדיין לא מוכן. נסה שוב בעוד רגע.');
    const canUploadDirectly = window.state.isAdminLoggedIn || (
        window.state.userApprovalStatus === 'approved' && window.state.userRole === 'uploader'
    );
    if (!canUploadDirectly) throw new Error('אין לחשבון הרשאת העלאה ישירה.');

    const imageId = safeRecordId(imgData?.id);
    if (!imageId) throw new Error('מזהה התמונה אינו תקין.');
    let imageRecord;
    try {
        imageRecord = await prepareMediaRecordForCloud({ ...imgData, id: imageId }, imageId, uploadOptions);
    } catch(e) {
        if (e?.name === 'AbortError') throw e;
        console.error('R2 upload failed:', e);
        throw uploadFailure(e);
    }

    const { doc, setDoc } = window.firestoreModules;
    await setDoc(doc(window.db, 'artifacts', window.appId, 'public', 'data', 'images', imageId), imageRecord);
    // Upsert into local state immediately so changes appear without waiting for the next poll
    const existingImageIndex = (window.state.images || []).findIndex(img => safeRecordId(img.id) === imageId);
    if (existingImageIndex >= 0) {
        window.state.images = window.state.images.map((img, i) => i === existingImageIndex ? imageRecord : img);
    } else {
        window.state.images = [imageRecord, ...(window.state.images || [])];
        window.state.images.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    }
    // גם המטמון לפי תיקייה של דף הגלריה מתעדכן, כדי שהעמוד הבא לא יחזיר
    // את הרשומה הישנה.
    window.noteGalleryImageUpserted?.(imageRecord);
    window.renderImages();
    window.renderFolders();
    // הפקת טביעות הפנים לתמונה חדשה רצה ברקע. היא לעולם אינה מעכבת את
    // ההעלאה ואינה מכשילה אותה — כישלון רק משאיר את התמונה לאינדוקס הבא.
    try {
        window.queueFaceIndexForImage?.(imageRecord);
    } catch (error) {
        console.warn('הוספת התמונה לתור אינדוקס הפנים נכשלה:', error);
    }
};

// מחיקת רשומת הגלריה; הקובץ נמחק גם מ-R2.
window.deleteImageCloud = async function(id) {
    if (!window.db) throw new Error('החיבור לענן עדיין לא מוכן. נסה שוב בעוד רגע.');
    if (!window.state.isSuperAdmin) throw new Error('מחיקת תמונה דורשת אישור מנהל־על.');
    const imageId = safeRecordId(id);
    if (!imageId) throw new Error('מזהה התמונה אינו תקין.');
    try {
        const img = window.state.images.find(i => safeRecordId(i.id) === imageId);
        if (img) await window.deleteImageFromR2(img);
    } catch (e) {
        console.warn('R2 deletion failed or skipped during cloud delete:', e);
    }
    const { doc, deleteDoc } = window.firestoreModules;
    await deleteDoc(doc(window.db, 'artifacts', window.appId, 'public', 'data', 'images', imageId));
};

window.savePendingImageCloud = async function(imgData, uploadOptions = {}) {
    if (!window.db) throw new Error('החיבור לענן עדיין לא מוכן. נסה שוב בעוד רגע.');
    if (window.state.userApprovalStatus !== 'approved' || window.state.userRole !== 'viewer') {
        throw new Error('העלאה לאישור זמינה רק למשתמש מאושר בדרגה 1.');
    }
    const imageId = safeRecordId(imgData?.id);
    if (!imageId) throw new Error('מזהה התמונה אינו תקין.');
    let imageRecord = {
        ...imgData,
        id: imageId,
        status: 'pending',
        uploadedBy: window.state.currentUser?.uid || '',
        uploadedByName: window.state.currentUser?.displayName || '',
        uploadedByEmail: window.state.currentUser?.email || ''
    };

    try {
        imageRecord = await prepareMediaRecordForCloud(imageRecord, imageId, uploadOptions);
    } catch(e) {
        if (e?.name === 'AbortError') throw e;
        console.error('R2 upload failed:', e);
        throw uploadFailure(e);
    }

    const { doc, setDoc } = window.firestoreModules;
    await setDoc(doc(window.db, 'artifacts', window.appId, 'public', 'data', 'pendingImages', imageId), imageRecord);
    // Update local state immediately so the pending item appears without waiting for the next poll
    if (!(window.state.pendingImages || []).some(img => safeRecordId(img.id) === imageId)) {
        window.state.pendingImages = [imageRecord, ...(window.state.pendingImages || [])];
    }
    window.renderPendingImages?.();
    window.updatePendingBadge?.();
};

// מחיקת בקשה ממתינה; הקובץ נמחק גם מ-R2.
window.deletePendingImageCloud = async function(id) {
    if (!window.db) throw new Error('החיבור לענן עדיין לא מוכן. נסה שוב בעוד רגע.');
    if (!window.state.isSuperAdmin) throw new Error('מחיקת תמונה ממתינה דורשת אישור מנהל־על.');
    const imageId = safeRecordId(id);
    if (!imageId) throw new Error('מזהה התמונה אינו תקין.');
    try {
        const img = window.state.pendingImages.find(i => safeRecordId(i.id) === imageId);
        if (img) await window.deleteImageFromR2(img);
    } catch (e) {
        console.warn('R2 deletion failed or skipped during pending delete:', e);
    }
    const { doc, deleteDoc } = window.firestoreModules;
    await deleteDoc(doc(window.db, 'artifacts', window.appId, 'public', 'data', 'pendingImages', imageId));
};

window.logActivity = async function(action, targetType, targetId, targetName, details = '') {
    if (!window.db || !window.state.currentUser?.uid) return;
    try {
        const { doc, setDoc } = window.firestoreModules;
        const logId = `log_${Date.now()}_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
        await setDoc(doc(window.db, 'artifacts', window.appId, 'public', 'data', 'activityLogs', logId), {
            id: logId,
            action: String(action || 'activity').slice(0, 60),
            targetType: String(targetType || '').slice(0, 40),
            targetId: safeRecordId(targetId),
            targetName: String(targetName || '').slice(0, 160),
            details: String(details || '').slice(0, 400),
            actorUid: window.state.currentUser.uid,
            actorName: window.state.currentUser.displayName || window.state.currentUser.email || 'משתמש',
            actorRole: window.state.userRole || 'viewer',
            createdAt: Date.now()
        });
    } catch (error) {
        console.warn('Activity log write failed:', error);
    }
};

const trashCollectionByType = {
    image: 'images',
    pendingImage: 'pendingImages',
    folder: 'folders',
    user: 'userProfiles'
};

function withoutMediaVariants(record) {
    if (!record || typeof record !== 'object') return record;
    const { variants, variantsVersion, ...rest } = record;
    return rest;
}

window.moveRecordToTrash = async function(type, record, options = {}) {
    if (!checkSuperAdminPermission()) return;
    const collectionName = trashCollectionByType[type];
    const originalId = safeRecordId(type === 'user' ? record?.uid : record?.id);
    if (!collectionName || !originalId || !record) throw new Error('הפריט למחיקה אינו תקין.');

    const { doc, setDoc, deleteDoc } = window.firestoreModules;
    const trashId = safeRecordId(options.trashId) || `trash_${Date.now()}_${crypto.randomUUID().replace(/-/g, '').slice(0, 10)}`;
    const trashRecord = {
        id: trashId,
        originalType: type,
        originalId,
        originalCollection: collectionName,
        targetName: String(options.targetName || record.title || record.name || record.displayName || record.email || 'פריט').slice(0, 160),
        record,
        relatedImageIds: Array.isArray(options.relatedImageIds) ? options.relatedImageIds.map(safeRecordId).filter(Boolean) : [],
        relatedTrashIds: Array.isArray(options.relatedTrashIds) ? options.relatedTrashIds.map(safeRecordId).filter(Boolean) : [],
        parentTrashGroupId: safeRecordId(options.parentTrashGroupId),
        deletedAt: Date.now(),
        deletedBy: window.state.currentUser?.uid || '',
        deletedByName: window.state.currentUser?.displayName || window.state.currentUser?.email || 'מנהל־על'
    };

    await setDoc(doc(window.db, 'artifacts', window.appId, 'public', 'data', 'trashItems', trashId), trashRecord);
    await deleteDoc(doc(window.db, 'artifacts', window.appId, 'public', 'data', collectionName, originalId));
    window.state.trashItems = [trashRecord, ...(window.state.trashItems || [])];
    // Update local state immediately so the UI reflects the deletion without waiting for the next snapshot
    if (type === 'image') {
        window.state.images = (window.state.images || []).filter(item => safeRecordId(item.id) !== originalId);
        window.noteGalleryImageRemoved?.(originalId);
        window.renderImages();
        window.renderFolders();
    } else if (type === 'pendingImage') {
        window.state.pendingImages = (window.state.pendingImages || []).filter(item => safeRecordId(item.id) !== originalId);
        window.renderPendingImages?.();
        window.updatePendingBadge?.();
    } else if (type === 'folder') {
        window.state.folders = (window.state.folders || []).filter(item => safeRecordId(item.id) !== originalId);
        if (window.state.activeFolderId === originalId) window.state.activeFolderId = 'all';
        window.renderFolders();
        window.renderImages();
    }
    window.renderTrashItems?.();
    await window.logActivity('moved_to_trash', type, originalId, trashRecord.targetName);
    return trashRecord;
};

window.moveImageToTrash = async function(id) {
    const image = (window.state.images || []).find(item => safeRecordId(item.id) === safeRecordId(id));
    if (!image) throw new Error('התמונה לא נמצאה.');
    await window.moveRecordToTrash('image', image);
};

window.movePendingImageToTrash = async function(id) {
    const image = (window.state.pendingImages || []).find(item => safeRecordId(item.id) === safeRecordId(id));
    if (!image) throw new Error('התמונה הממתינה לא נמצאה.');
    await window.moveRecordToTrash('pendingImage', image);
};

window.moveFolderToTrash = async function(id) {
    const folderId = safeRecordId(id);
    const folder = (window.state.folders || []).find(item => safeRecordId(item.id) === folderId);
    if (!folder) throw new Error('התיקייה לא נמצאה.');
    // אין מחיקה מדורגת של תת־תיקיות. הבדיקה כאן, לפני שהתמונות עוברות לסל —
    // ה-Worker היה דוחה רק את מחיקת התיקייה עצמה, אחרי שהתמונות כבר הועברו.
    const childCount = (window.state.folders || []).filter(item => safeRecordId(item.parentId) === folderId).length;
    if (childCount) throw new Error(`אי אפשר למחוק תיקייה שיש בה תת־תיקיות (${childCount}). העבר או מחק קודם את תת־התיקיות.`);
    // כל התמונות של התיקייה נמשכות מהשרת: בדף הגלריה הזיכרון מחזיק רק את
    // התיקייה הפעילה, ותיקייה שנמחקת חייבת לקחת איתה את כל הפריטים שלה.
    // הסינון חוזר גם כאן, למקרה של Worker ישן שעדיין מתעלם מהסינון בשרת.
    const { doc, setDoc, collection, query, where, getDocs } = window.firestoreModules;
    let relatedImages;
    try {
        const snapshot = await getDocs(query(collection(window.db, 'artifacts', window.appId, 'public', 'data', 'images'), where('folderId', '==', folderId)));
        relatedImages = snapshot.docs.map(item => item.data()).filter(image => safeRecordId(image.folderId) === folderId);
    } catch (error) {
        console.warn('Folder images lookup failed, falling back to the loaded list:', error);
        relatedImages = (window.state.images || []).filter(image => safeRecordId(image.folderId) === folderId);
    }
    await setDoc(doc(window.db, 'artifacts', window.appId, 'public', 'data', 'systemMeta', 'gallery'), {
        foldersInitialized: true,
        updatedAt: Date.now()
    }, { merge: true });
    const folderTrashId = `trash_folder_${Date.now()}_${crypto.randomUUID().replace(/-/g, '').slice(0, 8)}`;
    const relatedTrashItems = [];
    for (const image of relatedImages) {
        const trashItem = await window.moveRecordToTrash('image', image, { parentTrashGroupId: folderTrashId });
        if (trashItem) relatedTrashItems.push(trashItem);
    }
    await window.moveRecordToTrash('folder', folder, {
        trashId: folderTrashId,
        relatedImageIds: relatedImages.map(image => image.id),
        relatedTrashIds: relatedTrashItems.map(item => item.id)
    });
    if (window.state.activeFolderId === folderId) window.state.activeFolderId = 'all';
};

window.moveUserToTrash = async function(uid) {
    const profile = (window.state.allUsers || []).find(user => safeRecordId(user.uid) === safeRecordId(uid));
    if (!profile) throw new Error('המשתמש לא נמצא.');
    await window.moveRecordToTrash('user', profile);
};

window.restoreTrashItem = async function(trashId, confirmed = false) {
    if (!checkSuperAdminPermission()) return;
    const item = (window.state.trashItems || []).find(entry => safeRecordId(entry.id) === safeRecordId(trashId));
    if (!item) return;
    if (!confirmed) {
        showConfirm('שחזור פריט', `לשחזר את "${item.targetName || 'הפריט'}" למקום המקורי?`, () => window.restoreTrashItem(trashId, true));
        return;
    }
    const collectionName = trashCollectionByType[item.originalType];
    if (!collectionName || !item.record) throw new Error('נתוני השחזור אינם תקינים.');
    const { doc, setDoc, deleteDoc } = window.firestoreModules;
    // קובצי התצוגות המקדימות נמחקו יחד עם הרשומה (כמו טביעות הפנים), ולכן
    // הרשומה חוזרת בלעדיהם ונאספת שוב בריצת "תצוגות מקדימות" הבאה.
    let restoredRecord = ['image', 'pendingImage'].includes(item.originalType) ? withoutMediaVariants(item.record) : item.record;
    // תת־תיקייה שההורה שלה כבר אינו קיים חוזרת כתיקייה עליונה (ה-Worker אינו
    // מקבל הורה שאינו קיים).
    if (item.originalType === 'folder' && restoredRecord?.parentId
        && !(window.state.folders || []).some(folder => safeRecordId(folder.id) === safeRecordId(restoredRecord.parentId))) {
        restoredRecord = { ...restoredRecord, parentId: null };
    }
    await setDoc(doc(window.db, 'artifacts', window.appId, 'public', 'data', collectionName, safeRecordId(item.originalId)), restoredRecord);
    if (item.originalType === 'folder' && Array.isArray(item.relatedTrashIds)) {
        for (const childTrashId of item.relatedTrashIds) {
            const child = (window.state.trashItems || []).find(entry => safeRecordId(entry.id) === safeRecordId(childTrashId));
            if (!child?.record) continue;
            await setDoc(
                doc(window.db, 'artifacts', window.appId, 'public', 'data', 'images', safeRecordId(child.originalId)),
                withoutMediaVariants({ ...child.record, folderId: item.originalId })
            );
            await deleteDoc(doc(window.db, 'artifacts', window.appId, 'public', 'data', 'trashItems', safeRecordId(child.id)));
        }
    }
    await deleteDoc(doc(window.db, 'artifacts', window.appId, 'public', 'data', 'trashItems', safeRecordId(item.id)));
    window.state.trashItems = (window.state.trashItems || []).filter(entry => entry.id !== item.id);
    // Update local state immediately so restored items appear without waiting for the next snapshot
    if (item.originalType === 'image' && item.record) {
        if (!(window.state.images || []).some(img => safeRecordId(img.id) === safeRecordId(item.originalId))) {
            window.state.images = [restoredRecord, ...(window.state.images || [])];
            window.state.images.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
        }
        window.noteGalleryImageUpserted?.(item.record);
        window.renderImages();
        window.renderFolders();
    } else if (item.originalType === 'folder' && item.record) {
        if (!(window.state.folders || []).some(f => safeRecordId(f.id) === safeRecordId(item.originalId))) {
            window.state.folders = [...(window.state.folders || []), restoredRecord];
        }
        // Restore related images
        if (Array.isArray(item.relatedTrashIds)) {
            for (const childTrashId of item.relatedTrashIds) {
                const child = (window.state.trashItems || []).find(entry => safeRecordId(entry.id) === safeRecordId(childTrashId));
                if (child?.record && !(window.state.images || []).some(img => safeRecordId(img.id) === safeRecordId(child.originalId))) {
                    window.state.images = [withoutMediaVariants({ ...child.record, folderId: item.originalId }), ...(window.state.images || [])];
                }
                if (child?.record) window.noteGalleryImageUpserted?.({ ...child.record, folderId: item.originalId });
            }
            window.state.images.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
            window.state.trashItems = (window.state.trashItems || []).filter(entry => !item.relatedTrashIds.includes(entry.id));
        }
        window.renderFolders();
        window.renderImages();
    }
    window.renderTrashItems?.();
    await window.logActivity('restored', item.originalType, item.originalId, item.targetName);
    window.showNotification('הפריט שוחזר בהצלחה.');
};

window.purgeTrashItem = async function(trashId, confirmed = false) {
    if (!checkSuperAdminPermission()) return;
    const item = (window.state.trashItems || []).find(entry => safeRecordId(entry.id) === safeRecordId(trashId));
    if (!item) return;
    if (!confirmed) {
        showConfirm('מחיקה סופית', `למחוק לצמיתות את "${item.targetName || 'הפריט'}"? לאחר מכן לא יהיה אפשר לשחזר.`, () => window.purgeTrashItem(trashId, true));
        return;
    }
    try {
        if (['image', 'pendingImage'].includes(item.originalType) && item.record?.r2Key) {
            await window.deleteImageFromR2(item.record);
        }
        const { doc, deleteDoc } = window.firestoreModules;
        const purgedChildIds = new Set();
        if (item.originalType === 'folder' && Array.isArray(item.relatedTrashIds)) {
            for (const childTrashId of item.relatedTrashIds) {
                const child = (window.state.trashItems || []).find(entry => safeRecordId(entry.id) === safeRecordId(childTrashId));
                if (child?.record?.r2Key) await window.deleteImageFromR2(child.record);
                await deleteDoc(doc(window.db, 'artifacts', window.appId, 'public', 'data', 'trashItems', safeRecordId(childTrashId)));
                purgedChildIds.add(safeRecordId(childTrashId));
            }
        }
        await deleteDoc(doc(window.db, 'artifacts', window.appId, 'public', 'data', 'trashItems', safeRecordId(item.id)));
        window.state.trashItems = (window.state.trashItems || []).filter(entry =>
            entry.id !== item.id && !purgedChildIds.has(safeRecordId(entry.id))
        );
        window.renderTrashItems?.();
        await window.logActivity('purged', item.originalType, item.originalId, item.targetName);
        window.showNotification('הפריט נמחק לצמיתות.');
    } catch (error) {
        console.error('purgeTrashItem failed:', error);
        window.showNotification('מחיקה לצמיתות נכשלה.', false);
    }
};


function updateThemeToggleUI(theme) {
    const isLight = theme === 'light';
    const button = document.getElementById('themeToggleButton');
    const icon = document.getElementById('themeToggleIcon');
    const text = document.getElementById('themeToggleText');
    if (button) {
        button.setAttribute('aria-label', isLight ? 'מעבר למצב כהה' : 'מעבר למצב בהיר');
        button.setAttribute('aria-pressed', String(isLight));
    }
    if (icon) icon.setAttribute('data-lucide', isLight ? 'moon' : 'sun');
    if (text) text.textContent = isLight ? 'כהה' : 'בהיר';
    scheduleIconRefresh();
}

window.setSiteTheme = function(theme, persist = true) {
    const nextTheme = theme === 'light' ? 'light' : 'dark';
    document.documentElement.dataset.theme = nextTheme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', nextTheme === 'light' ? '#F5F6FB' : '#150A18');
    if (persist) {
        try {
            localStorage.setItem('simchat-color-theme', nextTheme);
        } catch (error) {
            console.warn('Theme preference could not be saved:', error);
        }
    }
    updateThemeToggleUI(nextTheme);
};

// המצב החדש נפרש כעיגול מהכפתור (View Transitions). בלי תמיכה בדפדפן, או
// כשהתנועה עצורה, ההחלפה מיידית.
window.toggleSiteTheme = function() {
    const root = document.documentElement;
    const next = root.dataset.theme === 'light' ? 'dark' : 'light';
    if (typeof document.startViewTransition !== 'function' || motionIsCalm() || document.hidden) {
        window.setSiteTheme(next);
        return;
    }
    const box = document.getElementById('themeToggleButton')?.getBoundingClientRect();
    const x = box?.width ? box.left + box.width / 2 : window.innerWidth / 2;
    const y = box?.width ? box.top + box.height / 2 : 0;
    const reach = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
    root.dataset.themeReveal = '';
    const transition = document.startViewTransition(() => window.setSiteTheme(next));
    transition.ready.then(() => root.animate(
        { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${reach}px at ${x}px ${y}px)`] },
        { duration: 720, easing: 'cubic-bezier(.65,0,.2,1)', pseudoElement: '::view-transition-new(root)' }
    )).catch(() => { /* המעבר דולג: המצב כבר התחלף */ });
    transition.finished.finally(() => { delete root.dataset.themeReveal; });
};


// =================== END POPUP ANNOUNCEMENT ===================

// =================== חוויית הארכיון: תנועה, תאורה ומונים ===================
// כל מה שכאן הוא קישוט שאינו נוגע בנתונים: אם רכיב חסר בדף, הפונקציה
// יוצאת בשקט. כל אפקט תנועה מכבד את בקשת המשתמש לפחות תנועה.

// מונה שעולה בהדרגה אל הערך החדש. הפורמט מגיע מהקורא (למשל toLocaleString)
// כדי שהמונה יציג בדיוק את מה שהיה מוצג בלעדיו.
window.animateCounter = function(element, value, format = String) {
    if (!element) return;
    const target = Number(value) || 0;
    const previous = Number(element.dataset.counterValue);
    const start = Number.isFinite(previous) ? previous : 0;
    element.dataset.counterValue = String(target);
    if (motionIsCalm() || start === target || typeof requestAnimationFrame !== 'function') {
        element.textContent = format(target);
        return;
    }
    const duration = 900;
    const startedAt = performance.now();
    const step = now => {
        const progress = Math.min(1, (now - startedAt) / duration);
        const eased = 1 - Math.pow(1 - progress, 3);
        element.textContent = format(Math.round(start + (target - start) * eased));
        if (progress < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
};

// גודל הכרטיסים ברשת הגלריה: קטן / בינוני / גדול (בקוד compact / comfortable /
// large, כמו כשהמתג נקרא "צפיפות", כדי שבחירה שכבר נשמרה תישאר). נשמר בדפדפן.
window.setGalleryDensity = function(density, persist = true) {
    const next = normalizeGalleryDensity(density);
    const grid = document.getElementById('photosGrid');
    if (grid) grid.dataset.density = next;
    document.querySelectorAll('.density-toggle [data-density]').forEach(button => {
        button.setAttribute('aria-pressed', String(button.dataset.density === next));
    });
    if (persist) {
        writeGalleryPreference(GALLERY_DENSITY_KEY, next);
        // כרטיס גדול בטלפון צריך תצוגה חדה יותר (gridCardSource ב-gallery.js).
        window.renderImages?.();
    }
};

// פריסת הרשת: "רשת" (משבצות אחידות, התמונה נחתכת) או "פסיפס" (כל תמונה ביחס
// שלה, בלי חיתוך). הפריסה היא CSS בלבד על אותם כרטיסים ובאותו סדר, ולכן אין
// כאן רינדור מחדש: הגלילה, המנות, הבחירה המרובה והמיקוד נשארים כפי שהם.
window.setGalleryLayout = function(layout, persist = true) {
    const next = normalizeGalleryLayout(layout);
    const grid = document.getElementById('photosGrid');
    if (grid) grid.dataset.layout = next;
    document.querySelectorAll('.layout-toggle [data-layout]').forEach(button => {
        button.setAttribute('aria-pressed', String(button.dataset.layout === next));
    });
    if (persist) writeGalleryPreference(GALLERY_LAYOUT_KEY, next);
};

window.scrollToPageTop = function() {
    window.scrollTo({ top: 0, behavior: motionIsCalm() ? 'auto' : 'smooth' });
    // הכפתור נעלם בראש הדף, ופוקוס שנשאר עליו היה הולך לאיבוד. מי שהגיע
    // אליו במקלדת ממשיך מכותרת האתר, כמו בטעינת הדף.
    const button = document.getElementById('backToTop');
    if (button && document.activeElement === button) {
        const heading = document.querySelector('.brand-title');
        if (heading) {
            heading.tabIndex = -1;
            heading.focus({ preventScroll: true });
        }
    }
};

function initArchiveExperience() {
    // גודל הכרטיסים והפריסה שהצופה בחר בביקור קודם.
    window.setGalleryDensity(readGalleryPreference(GALLERY_DENSITY_KEY, normalizeGalleryDensity), false);
    window.setGalleryLayout(readGalleryPreference(GALLERY_LAYOUT_KEY, normalizeGalleryLayout), false);

    // פס התקדמות הגלילה וכפתור החזרה למעלה — מאזין אחד, מסונכרן לפריים.
    const root = document.documentElement;
    const backToTop = document.getElementById('backToTop');
    let scrollTicking = false;
    const paintScroll = () => {
        scrollTicking = false;
        const max = Math.max(1, root.scrollHeight - window.innerHeight);
        const ratio = Math.min(1, Math.max(0, window.scrollY / max));
        root.style.setProperty('--scroll', ratio.toFixed(4));
        // הכותרת הצפה מתעבה ומקבלת צל כשיש תוכן שגולל מתחתיה (ראו styles.css).
        root.toggleAttribute('data-scrolled', window.scrollY > 12);
        // באמצע הדפדוף: הודעת העדכונים מפנה את המסך לתמונות (ראו styles.css).
        root.toggleAttribute('data-browsing', window.scrollY > window.innerHeight * .6);
        // אחרי כשני מסכים של גלילה (gallery-navigation.js).
        backToTop?.classList.toggle('is-visible', backToTopVisible(window.scrollY, window.innerHeight));
    };
    window.addEventListener('scroll', () => {
        if (scrollTicking) return;
        scrollTicking = true;
        requestAnimationFrame(paintScroll);
    }, { passive: true });
    paintScroll();

    // "/" מקפיץ לחיפוש הגלריה — כמו בלוח הניהול — כל עוד לא כותבים בשדה אחר.
    const searchInput = document.getElementById('searchInput');
    if (searchInput) {
        document.addEventListener('keydown', event => {
            if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey) return;
            const active = document.activeElement;
            if (active && (active.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName))) return;
            // המגירה הסגורה (#adminDrawer) נשארת בדף כ-inert ולא כ-hidden, ואינה חוסמת.
            if (document.querySelector('[role="dialog"]:not(.hidden):not([inert])[aria-modal="true"]')) return;
            event.preventDefault();
            searchInput.focus();
            searchInput.select();
        });
    }

    // ספוט־לייט שעוקב אחרי הסמן על כרטיסי הגלריה והמחוונים. רק לעכבר,
    // ורק כשלא התבקשה פחות תנועה.
    if (motionIsCalm() || !window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
    let spotlightTicking = false;
    let lastPointer = null;
    document.addEventListener('pointermove', event => {
        if (event.pointerType && event.pointerType !== 'mouse') return;
        lastPointer = event;
        if (spotlightTicking) return;
        spotlightTicking = true;
        requestAnimationFrame(() => {
            spotlightTicking = false;
            const target = lastPointer?.target;
            const card = target instanceof Element ? target.closest('.gallery-card, .admin-stat') : null;
            if (!card) return;
            const rect = card.getBoundingClientRect();
            card.style.setProperty('--mx', `${Math.round(lastPointer.clientX - rect.left)}px`);
            card.style.setProperty('--my', `${Math.round(lastPointer.clientY - rect.top)}px`);
        });
    }, { passive: true });
}



// המודולים תוקשרו זה לזה דרך window, ולכן העזרים המשותפים נחשפים כאן
// לפני שפונקציות האתחול של שאר המודולים רצות.
window.escapeHtml = escapeHtml;
window.safeRecordId = safeRecordId;
window.safeIconName = safeIconName;
window.safeImageUrl = safeImageUrl;
window.isVideoRecord = isVideoRecord;
window.handleImageError = handleImageError;
window.sha256 = sha256;
window.dataUrlToBlob = dataUrlToBlob;
window.formatBytes = formatBytes;
window.r2Request = r2Request;
window.r2FetchJson = r2FetchJson;
window.R2_WORKER_BASE_URL = R2_WORKER_BASE_URL;
window.API_ENVIRONMENT = API_ENVIRONMENT;

// נתיבי האנשים בדף הגלריה: #people פותח את רשימת האנשים, ו-#person/<id> את
// האלבום של אדם. people.js נטען רק כשהכתובת באמת אחת מאלה, או כשאלבום כבר
// מוצג וחוזרים ממנו בכפתור "חזור" של הדפדפן. session-auth.js קורא לכאן שוב
// אחרי שהגלריה נפתחה למשתמש מאושר, כדי שקישור ישיר יעבוד גם בכניסה.
const PEOPLE_ROUTE_PATTERN = /^#(?:people|person\/[A-Za-z0-9_-]{1,64})$/;
let peopleRouteSeen = false;
function routePeopleHash() {
    if (PAGE_MODE !== 'gallery') return;
    const hash = window.location.hash;
    const isPeopleRoute = PEOPLE_ROUTE_PATTERN.test(hash);
    // זיכרון הגלילה נרשם לפני שהאלבום מחליף את הרשת (gallery-navigation-ui.js).
    window.noteGalleryRoute?.(isPeopleRoute);
    if (!isPeopleRoute && !peopleRouteSeen) return;
    peopleRouteSeen = true;
    window.handlePeopleRoute(hash);
}
window.routePeopleHash = routePeopleHash;
window.addEventListener('hashchange', routePeopleHash);

// קישור ישיר לפריט אחד (#media/<id>, מכפתור "שתף" שבתצוגה המלאה). כמו נתיבי
// האנשים: נבדק בכל שינוי של ה-hash, ו-session-auth.js קורא לכאן שוב אחרי
// שהגלריה נפתחה למשתמש מאושר, כדי שקישור שהגיע לפני הכניסה ייפתח אחריה.
// gallery.js מטפל גם ב-hash אחר: חזרה מקישור שנפתח סוגרת את התצוגה המלאה.
function routeMediaHash() {
    if (PAGE_MODE !== 'gallery') return;
    window.openMediaFromLink?.(window.location.hash);
}
window.routeMediaHash = routeMediaHash;
window.addEventListener('hashchange', routeMediaHash);

// אתחול מפורש ובסדר קבוע: השכבה המשותפת כבר מוכנה, ועכשיו מתחילה
// שכבת ההתחברות. סנכרון Drive עצמו נטען רק בדף הניהול.
initSession();

document.addEventListener('DOMContentLoaded', () => {
    try {
        window.setSiteTheme(document.documentElement.dataset.theme, false);
        initArchiveExperience();
        scheduleIconRefresh();
        initSessionUI();
        // לפני הגלריה, כדי שגם הציור הראשון שלה יגיע לציר.
        initGalleryTimeline();
        initGalleryFilterPanel();
        initGallery();
        initSearchHistory();
        initGalleryNavigation();
        // רק בדף הגלריה: המעגל, מדף האירועים, הסרגל הצף ולוח הפקודות.
        if (PAGE_MODE === 'gallery') initHakafaUi();
        installUsageBeacon();
        // רישום ה-Service Worker, ומעליו מעקב העדכונים: גרסה חדשה של האתר
        // מרעננת את הדף מיד, בלי שהמשתמש יצטרך לרענן בעצמו (ראו auto-update.js).
        // הרישום נדחה עד אחרי אירוע load (התמונות שמעל קו הגלילה כבר ירדו) ועוד
        // רגע של שקט: התקנת ה-SW מורידה את כל המעטפת, ובמדידה
        // (scripts/measure-first-load.mjs) ההורדה הזו התחרתה על הפס עם נתוני
        // הגלריה והתמונות הראשונות ועיכבה אותם ביותר משתי שניות.
        const serviceWorkerRegistration = 'serviceWorker' in navigator
            ? whenPageSettled().then(() => navigator.serviceWorker.register('./sw.js')).catch(error => {
                console.warn('Service worker registration failed:', error);
                return null;
            })
            : Promise.resolve(null);
        serviceWorkerRegistration
            .then(registration => registration && navigator.serviceWorker.ready)
            .then(registration => registration?.active?.postMessage('cache-shell'))
            .catch(() => { /* בלי מעטפת שמורה האתר עובד כרגיל, רק לא במצב לא מקוון */ });
        installSiteUpdateWatcher({ registration: serviceWorkerRegistration });
    } catch (error) {
        console.error('UI initialization error:', error);
        window.reportClientError?.(error, 'init');
    }
});

// מתקיים אחרי שהדף סיים לטעון (load) והדפדפן פנוי, ולכל המאוחר כמה שניות
// אחר כך — כדי שעבודת רקע (רישום ה-Service Worker) לא תתחרה בטעינה הראשונה.
function whenPageSettled({ idleTimeoutMs = 2000, maxWaitMs = 12000 } = {}) {
    return new Promise(resolve => {
        let done = false;
        const finish = () => { if (!done) { done = true; resolve(); } };
        const afterLoad = () => {
            if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(finish, { timeout: idleTimeoutMs });
            else setTimeout(finish, 300);
        };
        if (document.readyState === 'complete') afterLoad();
        else window.addEventListener('load', afterLoad, { once: true });
        setTimeout(finish, maxWaitMs);
    });
}
