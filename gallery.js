import { foldHebrew } from './search-suggest.js';
import { uploadToDrive, driveUploadButton, DRIVE_UPLOAD_ICON, DRIVE_UPLOAD_BUTTON_STYLE } from './drive-upload.js';
// gallery.js — הצגת הגלריה, מדיה, ניווט ותיקיות
// נוצר מפיצול index.html למודולים נפרדים; הלוגיקה זהה למקור.

// בחירת המקור להצגה: תצוגה מקדימה כשקיימת, ואם לא — המקור כפי שהיה.
import { LARGE_CARD_IMAGE_SIZES, pickCardSource, pickLightboxSource, pickPosterSource, pickBackdropSource, mediaOrientation, MEDIA_ORIENTATIONS, placeholderCssUrl } from './media-variants.js';
// "אקראי" במיון ו"תמונה אקראית": סדר שנשאר יציב לאורך הביקור (gallery-random.js).
import { createStableShuffle, pickRandomItem } from './gallery-random.js';
// תצוגה מקדימה של סרטון בריחוף או במיקוד על הכרטיס (מושתקת, כמה שניות).
import { installVideoHoverPreview } from './video-hover-preview.js';
// פריסת "פסיפס": היחס של כל כרטיס, מהרשומה או מהתמונה שנטענה.
import { mediaAspectRatio, aspectRatioFrom, ratioNeedsUpdate, readGalleryPreference, writeGalleryPreference } from './gallery-layout.js';
// "חדש מאז הביקור הקודם" (לכל משתמש), והתמונות האחרונות של תיקייה בריחוף.
import {
    beginVisit, touchVisit, isNewSince, newSinceSummary, pickFolderPreviewFrames,
    newUpdatesBannerState, readUpdatesSeen, markUpdatesSeen as storeUpdatesSeen, NEW_UPDATES_DEFAULT_TEXT
} from './new-since.js';
import { installFolderHoverPreview } from './folder-preview.js';
// תאריך הצילום (takenAt) והתאריך העברי שלו: מיון, תצוגה וסינון.
import { compareCaptureDesc, compareCaptureAsc, captureDateKey, hasCaptureDate } from './capture-date.js';
import { formatHebrewDate, formatHebrewMonthYear, formatHebrewYear, hebrewDateFromDateKey, hebrewMonthName, HEBREW_MONTH_ORDER } from './hebrew-date.js';
import { timelineMonthKey } from './gallery-timeline.js';
// "טווח תאריכים": מחודש ושנה עבריים עד חודש ושנה עבריים (hebrew-date-range.js).
import {
    normalizeDateRange, parseRangeBound, dateRangeBounds, dateKeyInRange, monthsForYear, describeDateRange
} from './hebrew-date-range.js';
// אורך הסרטון: מהרשומה, ובלעדיה מבדיקה מוגבלת של המטא-דאטה (video-length.js).
import {
    normalizeVideoLength, recordDuration, videoLengthBucket, createDurationProbe, parseDurationCache,
    serializeDurationCache, DURATION_CACHE_KEY, DURATION_PROBE_TIMEOUT_MS
} from './video-length.js';
// מחוות התצוגה המלאה (זום, החלקה) והמצגת — כל אחד במודול משלו.
import { initLightboxGestures, resetLightboxZoom } from './lightbox-gestures.js';
import {
    initLightboxSlideshow, isSlideshowActive, startSlideshow, stopSlideshow,
    slideshowNoteNavigation, handleSlideshowKey, isSlideshowEligible
} from './lightbox-slideshow.js';
// "מסך גדול": המצגת הזו במסך מלא לאולם, עם פריטים חדשים שנכנסים לסבב.
import { initBigScreen, startBigScreen, noteBigScreenSlide } from './big-screen.js';
import { insertAfterIndex, removeFromRotation } from './big-screen-model.js';
// כיתובים ותגיות סצנה: חיפוש, שבבי סינון, תיאור בתצוגה המלאה ועריכה למנהל.
import { descriptionSearchText, recordHasSceneTag, isSceneTagId, sceneTagLabel } from './scene-tags.js';
// הטקסט החלופי של התמונה: הכיתוב, אחרת השם, אחרת "תמונה שצולמה ב…" (media-alt.js).
import { mediaAltText } from './media-alt.js';
import {
    renderSceneFilterChips, installSceneFilterChips, renderLightboxDescription,
    installLightboxDescription, openDescriptionEditor
} from './media-description.js';
// קישור ישיר לפריט (#media/<id>) וכפתור "שתף" שבתצוגה המלאה.
import {
    parseMediaRoute, mediaHash, mediaShareUrl, mediaShareData, canUseNativeShare,
    isShareCancel, hashToRestore, findRecordById, withRecord
} from './media-link.js';
// הטעינה הראשונה: אילו תמונות יורדות מיד ובעדיפות גבוהה (first-load.js).
import { aboveFoldCardCount, heroTileLoading, MAX_EAGER_CARDS, WARM_AHEAD_CARDS, WARM_AHEAD_PARALLEL, warmAheadAllowed, firstCardFromViewport, instantPreviewSource } from './first-load.js';
import {
    fillHeroTiles, heroMosaicLimit, HERO_NEXT_STORAGE_KEY, HERO_PREPARE_DELAY_MS, HERO_SWAP_INTERVAL_MS,
    mergeHeroPool, nextHeroSwap, parsePreparedHeroIds, pickRandomHeroItems
} from './hero-mosaic.js';
import { morphClose, morphOpen, renderFilmstrip } from './lightbox-filmstrip.js';
import { motionIsCalm } from './motion.js';
// זיהוי הכפילויות לפני העלאה (ראו resolveDuplicateMedia).
import { duplicateLookupHashes, markDuplicates, duplicateLabel } from './users-model.js';
// תיקיות מקוננות ותמונת שער: העץ, הכרטיסים, פירורי הלחם ותת־התיקיות (gallery-folders.js).
import {
    currentFolderTree, folderBadgeCount, folderHasNew, folderCoverHtml, folderCoverRecord, coverSource,
    requestMissingCovers, noteCoverRecord, subfolderChipsHtml, renderFolderContext, folderOptionsHtml,
    folderIsShown, activePhotographerRoot
} from './gallery-folders.js';
// "סדר ידני": מדורגים קודם, ואחריהם לפי תאריך הצילום (manual-order.js).
import { sortByManualRank } from './manual-order.js';
// סיבוב וחיתוך לא הורסים: מה מציגים לתמונה ערוכה (media-edit.js).
import { editDisplay, recordEdit, shouldDownloadEdited } from './media-edit.js';

let currentFilteredImages = [];

// --- 5. New Updates Banner ---
// "חדש מאז הביקור הקודם" נבדק מול העמוד החדש ביותר של הארכיון
// (state.latestImages, שאילתת limit קטנה), לא מול הרשימה כולה — היא אינה
// נטענת עוד בדף הגלריה.
//
// נקודת הייחוס היא הביקור הקודם של המשתמש המחובר (new-since.js): היא נקבעת
// פעם אחת לכל משתמש בטעינת הדף ואינה זזה עד הטעינה הבאה, ולכן תגי "חדש" על
// הכרטיסים ועל התיקיות אינם נעלמים באמצע הביקור. בביקור הראשון אין נקודה,
// והבאנר חוזר להתנהגות הקודמת ("עדכונים מהשבוע האחרון").
//
// הבאנר אישי — הספירה בו היא של המשתמש המחובר, ו"סגור" נשמר לכל משתמש
// לעצמו (readUpdatesSeen ב-new-since.js) — ולכן הוא מוסתר ומתאפס בכל
// התנתקות, החלפת חשבון או אובדן אישור (resetNewUpdatesState).
const visitBaselines = new Map();

function newSinceBaseline() {
    const uid = window.state.currentUser?.uid;
    if (!uid) return 0;
    if (!visitBaselines.has(uid)) visitBaselines.set(uid, beginVisit({ userId: uid }));
    return visitBaselines.get(uid);
}

// הדף נסתר או נסגר: הביקור הבא יימדד מהרגע הזה ולא מתחילת הביקור.
function noteVisitSeen() {
    const uid = window.state.currentUser?.uid;
    if (uid && visitBaselines.has(uid)) touchVisit({ userId: uid });
}

// כל מה שכבר נטען בביקור, בלי לפנות לרשת: החדשות ביותר בארכיון, התיקייה
// הפעילה וכל תיקייה שנטענה (gallery-feed.js).
function loadedGalleryLists() {
    return [window.state.latestImages || [], window.state.images || [], window.getAllLoadedImages?.() || []];
}

// לפני שנטען דבר (משתמש שעוד לא אושר, או הגלריה עוד בטעינה) הביקור אינו
// מתחיל, כדי שנקודת הייחוס תיקבע רק כשיש באמת מה לראות.
function galleryNewSinceSummary() {
    const lists = loadedGalleryLists();
    const since = lists.some(list => list.length) ? newSinceBaseline() : 0;
    return newSinceSummary(since ? lists : [], since, { latest: window.state.latestImages, latestHasMore: window.state.latestImagesHasMore });
}

// "סגור" ו"צפה עכשיו" נשמרים במפתח של המשתמש המחובר; בלי משתמש — במפתח
// הגלובלי הישן.
function markUpdatesSeen() {
    storeUpdatesSeen({ userId: window.state.currentUser?.uid });
}

function setNewUpdatesBanner({ visible, text }) {
    const banner = document.getElementById('newUpdatesBanner');
    const label = document.getElementById('newUpdatesBannerText');
    if (label) label.textContent = text;
    if (banner) banner.classList.toggle('hidden', !visible);
}

window.checkNewUpdates = function() {
    const source = window.state.latestImages?.length ? window.state.latestImages : window.state.images;
    if (!document.getElementById('newUpdatesBanner')) return;
    // אין מה להציג (הגלריה ננעלה או עוד לא נטענה): הבאנר נסגר ולא נשאר מהקודם.
    if (!source || source.length === 0) {
        setNewUpdatesBanner({ visible: false, text: NEW_UPDATES_DEFAULT_TEXT });
        return;
    }
    const since = newSinceBaseline();
    setNewUpdatesBanner(newUpdatesBannerState({
        since,
        summary: since ? galleryNewSinceSummary() : null,
        newest: source.reduce((max, img) => Math.max(max, img.createdAt || 0), 0),
        lastSeen: readUpdatesSeen({ userId: window.state.currentUser?.uid })
    }));
}

// התנתקות, החלפת חשבון או אובדן אישור (clearPrivateGalleryViews ב-session-auth.js):
// הבאנר והספירה שבו שייכים למשתמש הקודם, ולכן נסגרים וחוזרים לטקסט ברירת
// המחדל. גם נקודות הייחוס שבזיכרון נמחקות — אחרי שהביקור של כל משתמש נרשם
// כנגמר עכשיו — כדי שהמשתמש הבא יתחיל מהרשומה שלו באחסון. מי שחוזר תוך
// הביקור מקבל ממנה את אותה נקודה, כמו ברענון.
function resetNewUpdatesState() {
    newUpdatesGeneration += 1;
    for (const uid of visitBaselines.keys()) touchVisit({ userId: uid });
    visitBaselines.clear();
    setNewUpdatesBanner({ visible: false, text: NEW_UPDATES_DEFAULT_TEXT });
}

// כמה מהתמונות החדשות ביותר נמשכות ל"עדכונים אחרונים".
const RECENT_UPDATES_LIMIT = 200;
// מתקדם בכל לחיצה על "צפה עכשיו" ובכל איפוס (התנתקות, החלפת חשבון, אובדן
// אישור — resetNewUpdatesState), כמו mediaLinkGeneration של הקישורים הישירים:
// תשובה שחוזרת אחרי שהחשבון התחלף אינה ממלאת את tempSearchResults, אחרת
// הרשימה של המשתמש הקודם הייתה מוצגת למי שבא אחריו.
let newUpdatesGeneration = 0;
async function showNewUpdates() {
    const generation = ++newUpdatesGeneration;
    const uid = window.state.currentUser?.uid || '';
    markUpdatesSeen();
    const banner = document.getElementById('newUpdatesBanner');
    if(banner) banner.classList.add('hidden');
    // עם ביקור קודם — מה שנוסף מאז; אחרת — השבוע האחרון.
    const since = newSinceBaseline();
    const weekAgo = Date.now() - (7 * 24 * 60 * 60 * 1000);
    // התמונות מהשבוע האחרון מגיעות משאילתה ממוינת מהחדש לישן עם limit,
    // ולא מהרשימה המלאה. אם השאילתה נכשלת נשארים עם מה שכבר בזיכרון.
    let recent = window.state.latestImages?.length ? window.state.latestImages : window.state.images;
    try {
        const { collection, query, orderBy, limit, getDocsPage } = window.firestoreModules || {};
        if (window.db && typeof getDocsPage === 'function') {
            const page = await getDocsPage(
                query(collection(window.db, 'artifacts', window.appId, 'public', 'data', 'images'), orderBy('createdAt', 'desc'), limit(RECENT_UPDATES_LIMIT)),
                { pageSize: RECENT_UPDATES_LIMIT }
            );
            recent = page.docs.map(item => item.data());
        }
    } catch (error) {
        console.warn('Recent updates query failed:', error);
    }
    // גם המזהה נבדק, ולא רק המונה: החלפת חשבון שלא עברה דרך האיפוס אינה
    // מקבלת את הרשימה. לחיצה חדשה בינתיים — רק התשובה האחרונה מוצגת.
    if (generation !== newUpdatesGeneration || (window.state.currentUser?.uid || '') !== uid || !canViewGallery()) return;
    window.state.tempSearchResults = since
        ? recent.filter(img => isNewSince(img, since))
        : recent.filter(img => (img.createdAt || 0) >= weekAgo);

    const searchBanner = document.getElementById('tempSearchBanner');
    if(searchBanner) {
        searchBanner.className = "bg-gradient-to-r from-amber-500/10 to-transparent border border-white/10 rounded-2xl p-4 flex justify-between items-center shadow-md animate-fade-in transition-all backdrop-blur-xl";
        searchBanner.innerHTML = '';

        const leftDiv = document.createElement('div');
        leftDiv.className = "flex items-center gap-3";
        leftDiv.innerHTML = `<div class="bg-amber-500/10 border border-amber-500/20 p-2.5 rounded-xl text-amber-400"><i data-lucide="bell" class="w-5 h-5"></i></div>`;

        const textDiv = document.createElement('div');
        const title = document.createElement('h4');
        title.className = "font-bold text-white text-sm";
        title.textContent = "עדכונים אחרונים";
        const desc = document.createElement('p');
        desc.className = "text-xs text-amber-400";
        desc.textContent = since ? "מה שנוסף מאז הביקור הקודם שלך" : "תמונות מהשבוע האחרון";
        textDiv.appendChild(title);
        textDiv.appendChild(desc);
        leftDiv.appendChild(textDiv);

        const returnBtn = document.createElement('button');
        returnBtn.type = "button";
        returnBtn.onclick = clearTempSearchFilter;
        returnBtn.className = "text-xs font-bold btn-secondary-dark px-4 py-2 rounded-xl shadow-sm hover:shadow transition-all";
        returnBtn.textContent = "חזור לגלריה";

        searchBanner.appendChild(leftDiv);
        searchBanner.appendChild(returnBtn);
        searchBanner.classList.remove('hidden');
    }
    window.scheduleIconRefresh();
    window.renderImages();
}

function dismissNewUpdates() {
    markUpdatesSeen();
    const banner = document.getElementById('newUpdatesBanner');
    if(banner) banner.classList.add('hidden');
}

function clearTempSearchFilter() {
    window.state.tempSearchResults = null;
    const searchBanner = document.getElementById('tempSearchBanner');
    if(searchBanner) searchBanner.classList.add('hidden');
    window.renderImages();
}

const FAVORITES_LIMIT = 1000;

// השמירה כותבת את הרשימה כולה, ולכן אסור לשמור לפני שהרשימה הקיימת נקראה
// מהשרת: אחרת מועדף אחד חדש היה מוחק את כל הקודמים. אם הטעינה הראשונה
// נכשלה, הרשימה נקראת כאן; כישלון נוסף נזרק והשמירה אינה מתבצעת.
async function ensureFavoritesLoaded() {
    const uid = window.state.currentUser?.uid;
    if (!uid || window.state.favoritesLoadedFor === uid) return;
    const { doc, getDoc } = window.firestoreModules;
    const snapshot = await getDoc(doc(window.db, 'artifacts', window.appId, 'public', 'data', 'userFavorites', uid));
    // בזמן ההמתנה ההאזנה עצמה הספיקה לטעון, או שהמשתמש התחלף.
    if (window.state.currentUser?.uid !== uid) throw new Error('המשתמש התחלף בזמן טעינת המועדפים.');
    if (window.state.favoritesLoadedFor === uid) return;
    const ids = snapshot.exists() && Array.isArray(snapshot.data()?.mediaIds) ? snapshot.data().mediaIds : [];
    window.state.favorites = new Set(ids.map(safeRecordId).filter(Boolean));
    window.state.favoritesLoadedFor = uid;
}

async function saveFavorites() {
    if (!window.db || !window.state.currentUser?.uid) return;
    const { doc, setDoc } = window.firestoreModules;
    const favoriteIds = Array.from(window.state.favorites).map(safeRecordId).filter(Boolean);
    await setDoc(doc(window.db, 'artifacts', window.appId, 'public', 'data', 'userFavorites', window.state.currentUser.uid), {
        mediaIds: favoriteIds,
        updatedAt: Date.now()
    }, { merge: true });
}

window.toggleFavorite = async function(event, mediaId) {
    event?.preventDefault();
    event?.stopPropagation();
    if (!window.state.isGoogleUser || window.state.userApprovalStatus !== 'approved') {
        window.showNotification('מועדפים זמינים למשתמשים מאושרים בלבד.', false);
        return;
    }
    const id = window.safeRecordId(mediaId);
    if (!id) return;
    try {
        await ensureFavoritesLoaded();
    } catch (error) {
        console.warn('Favorites load failed:', error);
        window.showNotification('המועדפים שלך לא נטענו, ולכן השינוי לא נשמר. נסה שוב בעוד רגע.', false);
        return;
    }
    const wasFavorite = window.state.favorites.has(id);
    if (!wasFavorite && window.state.favorites.size >= FAVORITES_LIMIT) {
        window.showNotification(`אפשר לשמור עד ${FAVORITES_LIMIT} מועדפים. הסר מועדף קיים כדי להוסיף חדש.`, false);
        return;
    }
    if (wasFavorite) window.state.favorites.delete(id);
    else window.state.favorites.add(id);
    window.renderFolders();
    window.renderImages();
    syncLightboxFavorite();
    try {
        await saveFavorites();
    } catch (error) {
        if (wasFavorite) window.state.favorites.add(id);
        else window.state.favorites.delete(id);
        window.renderFolders();
        window.renderImages();
        syncLightboxFavorite();
        window.showNotification('שמירת המועדף נכשלה. בדוק את חיבור Cloudflare.', false);
    }
};

function updateBulkSelectionBar() {
    const bar = document.getElementById('bulkSelectionBar');
    const count = document.getElementById('bulkSelectedCount');
    if (count) count.textContent = String(window.state.selectedMediaIds.size);
    if (bar) {
        bar.classList.toggle('hidden', !window.state.bulkSelectionMode);
        bar.classList.toggle('flex', window.state.bulkSelectionMode);
    }
}

window.toggleBulkSelectionMode = function(forceState) {
    if (!window.state.isAdminLoggedIn) return;
    window.state.bulkSelectionMode = typeof forceState === 'boolean' ? forceState : !window.state.bulkSelectionMode;
    if (!window.state.bulkSelectionMode) window.state.selectedMediaIds.clear();
    updateBulkSelectionBar();
    window.renderImages();
};

window.toggleMediaSelection = function(event, mediaId) {
    event?.preventDefault();
    event?.stopPropagation();
    const id = window.safeRecordId(mediaId);
    if (!window.state.bulkSelectionMode || !id) return;
    if (window.state.selectedMediaIds.has(id)) window.state.selectedMediaIds.delete(id);
    else window.state.selectedMediaIds.add(id);
    updateBulkSelectionBar();
    window.renderImages();
};

window.toggleSelectAllVisibleMedia = function() {
    if (!window.state.bulkSelectionMode) return;
    const visibleIds = getFilteredSortedImages().map(item => window.safeRecordId(item.id)).filter(Boolean);
    const allSelected = visibleIds.length > 0 && visibleIds.every(id => window.state.selectedMediaIds.has(id));
    visibleIds.forEach(id => allSelected ? window.state.selectedMediaIds.delete(id) : window.state.selectedMediaIds.add(id));
    updateBulkSelectionBar();
    window.renderImages();
};

window.openBulkMoveDialog = function() {
    if (!window.state.isAdminLoggedIn || window.state.selectedMediaIds.size === 0) {
        window.showNotification('לא נבחרו פריטים להעברה.', false);
        return;
    }
    const select = document.getElementById('moveFolderSelect');
    const submit = document.getElementById('moveFolderSubmitBtn');
    if (!select || !submit) return;
    select.replaceChildren();
    window.state.folders.filter(folder => folder.id !== 'all').forEach(folder => {
        const option = document.createElement('option');
        option.value = window.safeRecordId(folder.id);
        option.textContent = folder.name;
        select.appendChild(option);
    });
    submit.onclick = () => {
        const targetFolderId = window.safeRecordId(select.value);
        const selected = window.state.images.filter(item => window.state.selectedMediaIds.has(window.safeRecordId(item.id)));
        window.showConfirm('העברת פריטים', `להעביר ${selected.length} פריטים לתיקייה שנבחרה?`, async () => {
            let movedCount = 0;
            let failedCount = 0;
            for (const item of selected) {
                try {
                    await window.saveImageToCloud({ ...item, folderId: targetFolderId });
                    movedCount++;
                } catch (err) {
                    failedCount++;
                    console.warn('Bulk move failed for item:', window.safeRecordId(item.id), err);
                }
            }
            window.closeModal('moveFolderModal');
            window.state.selectedMediaIds.clear();
            updateBulkSelectionBar();
            window.renderImages();
            window.showNotification(
                failedCount
                    ? `${movedCount} פריטים הועברו; ${failedCount} נכשלו.`
                    : `${movedCount} פריטים הועברו בהצלחה.`,
                !failedCount
            );
        });
    };
    window.openModal('moveFolderModal');
};

window.deleteSelectedMedia = function() {
    if (!window.state.isAdminLoggedIn || window.state.selectedMediaIds.size === 0) {
        window.showNotification('לא נבחרו פריטים למחיקה.', false);
        return;
    }
    const selected = window.state.images.filter(item => window.state.selectedMediaIds.has(window.safeRecordId(item.id)));
    const title = window.state.isSuperAdmin ? 'העברת פריטים לסל' : 'שליחת בקשות מחיקה';
    const message = window.state.isSuperAdmin
        ? `להעביר ${selected.length} פריטים לסל המחזור?`
        : `לשלוח למנהל־העל ${selected.length} בקשות מחיקה?`;
    window.showConfirm(title, message, async () => {
        for (const item of selected) {
            if (window.state.isSuperAdmin) await window.moveImageToTrash(item.id);
            else await window.requestContentDeletion('image', item.id, item.title || 'קובץ מדיה');
        }
        window.state.selectedMediaIds.clear();
        updateBulkSelectionBar();
        window.renderImages();
        window.showNotification(window.state.isSuperAdmin ? 'הפריטים הועברו לסל.' : 'בקשות המחיקה נשלחו.');
    });
};

function safeDownloadFileName(name, fallback = 'תמונה') {
    const sanitized = String(name || fallback).replace(/[\\/:*?"<>|\r\n]+/g, '-').trim();
    return sanitized || fallback;
}

// סיומת לפי סוג הקובץ שהורד, כדי שהקובץ ייפתח במחשב בתוכנה הנכונה. שם
// שכבר מסתיים בסיומת מוכרת נשאר כפי שהוא.
const DOWNLOAD_EXTENSIONS = {
    'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif',
    'image/avif': 'avif', 'image/heic': 'heic', 'video/mp4': 'mp4', 'video/webm': 'webm', 'video/quicktime': 'mov'
};
function withDownloadExtension(name, mimeType) {
    const extension = DOWNLOAD_EXTENSIONS[String(mimeType || '').split(';')[0].trim().toLowerCase()];
    if (!extension || /\.(?:jpe?g|png|webp|gif|avif|heic|mp4|webm|mov)$/i.test(name)) return name;
    return `${name}.${extension}`;
}

async function fetchGalleryMediaBlob(item) {
    const url = window.safeImageUrl(item?.url);
    if (!url) throw new Error('כתובת הקובץ אינה תקינה.');

    const headers = new Headers();
    if (url.startsWith(window.R2_WORKER_BASE_URL || '')) {
        try {
            const token = await window.getFirebaseIdToken();
            if (token) headers.set('Authorization', `Bearer ${token}`);
        } catch (error) {
            // תמונות מאושרות הן ציבוריות; אם אין אסימון עדיין מנסים להוריד אותן.
        }
    }

    const response = await fetch(url, { headers });
    if (!response.ok) throw new Error(`הורדת הקובץ נכשלה (${response.status}).`);
    return response.blob();
}

function saveBlobAs(blob, fileName) {
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = fileName;
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    window.setTimeout(() => {
        link.remove();
        URL.revokeObjectURL(objectUrl);
    }, 100);
}

function galleryDownloadName(item, blob, fallbackName = 'תמונה') {
    return withDownloadExtension(safeDownloadFileName(item?.title, fallbackName), blob.type || item?.mimeType);
}

// לפני השמירה הקובץ עובר את download-privacy-ui.js: המיקום (GPS) יוצא מ-JPEG,
// וסימן המים מצויר כשהוא מופעל. המודול נטען רק בהורדה הראשונה; אם הטעינה
// עצמה נכשלה (למשל אין רשת אחרי עדכון גרסה), ההורדה אינה ממשיכה עם הקובץ
// המקורי — המיקום שבו הוא בדיוק מה שאסור שיֵצא.
let downloadPrivacyModulePromise = null;
async function prepareGalleryDownload(blob, item) {
    downloadPrivacyModulePromise ||= import('./download-privacy-ui.js').catch(error => {
        downloadPrivacyModulePromise = null;
        throw error;
    });
    const { prepareDownloadBlob } = await downloadPrivacyModulePromise;
    return prepareDownloadBlob(blob, item);
}

// תמונה שסובבה או נחתכה יורדת ערוכה כברירת מחדל (JPEG מקודד מחדש באיכות גבוהה,
// media-edit-canvas.js); "הורדת המקור" שבתצוגה המלאה מורידה את הקובץ כפי שהועלה.
// בשני המקרים הקובץ עובר אחר כך את הסרת המיקום וסימן המים (prepareGalleryDownload).
// עריכה שלא הצליחה להיווצר (תמונה ענקית מדי ל-Canvas בטלפון) נופלת למקור.
async function editedDownloadBlob(blob, item, { original = false } = {}) {
    if (!shouldDownloadEdited(item, blob?.type || item?.mimeType, { original })) return blob;
    try {
        const { renderEditedBlob } = await loadMediaEditCanvas();
        return await renderEditedBlob(blob, item.edit, { type: 'image/jpeg', quality: 0.95, maxSide: 8192 });
    } catch (error) {
        console.warn('Edited download failed, using the original:', error);
        window.showNotification?.('לא ניתן היה להכין את הגרסה הערוכה; יורד הקובץ המקורי.', false);
        return blob;
    }
}

async function downloadGalleryMedia(item, fallbackName = 'תמונה', options = {}) {
    const blob = await prepareGalleryDownload(await editedDownloadBlob(await fetchGalleryMediaBlob(item), item, options), item);
    saveBlobAs(blob, galleryDownloadName(item, blob, fallbackName));
}

function driveGalleryFile(item) {
    return { imageId: item.id };
}
window.uploadGalleryToDrive = function(button, id) {
    const item = window.state.images.find(item => window.safeRecordId(item.id) === id);
    if (!item) return window.showNotification('הקובץ לא נמצא.', false);
    return uploadToDrive(button, () => driveGalleryFile(item));
};

window.downloadGalleryMedia = async function(item, options = {}) {
    try {
        await downloadGalleryMedia(item, 'תמונה', options);
        window.countUsage?.('downloads');
        window.showNotification('הקובץ הורד למחשב.');
    } catch (error) {
        console.error('Gallery media download failed:', error);
        window.showNotification(error.message || 'הורדת הקובץ נכשלה.', false);
    }
};

// כמה פריטים יורדים במקביל לקובץ ה־ZIP: מספיק כדי שיהיה מהיר, ומעט מספיק
// כדי לא להעמיס על חיבור סלולרי.
const ZIP_DOWNLOAD_CONCURRENCY = 3;

// הורדת הנבחרים: פריט יחיד יורד כפי שהוא, וכמה פריטים נארזים לקובץ ZIP אחד
// (במקום עשרות הורדות נפרדות שהדפדפן, ובעיקר הטלפון, חוסם). הכפתור מציג
// את ההתקדמות ואינו לחיץ עד הסיום.
window.downloadSelectedMedia = async function(button) {
    const selected = window.state.images.filter(item => window.state.selectedMediaIds.has(window.safeRecordId(item.id)));
    if (!selected.length) {
        window.showNotification('לא נבחרו פריטים להורדה.', false);
        return;
    }
    if (selected.length === 1) {
        await window.downloadGalleryMedia(selected[0]);
        return;
    }
    if (button?.disabled) return;

    const originalLabel = button?.innerHTML;
    const setProgress = done => {
        if (button) button.textContent = `מכין ZIP… ${done}/${selected.length}`;
    };
    if (button) button.disabled = true;
    setProgress(0);

    try {
        const { buildZipParts, uniqueZipName } = await import('./zip-writer.js');
        const files = new Array(selected.length);
        let next = 0;
        let done = 0;
        const worker = async () => {
            while (next < selected.length) {
                const index = next++;
                const item = selected[index];
                try {
                    const blob = await prepareGalleryDownload(await editedDownloadBlob(await fetchGalleryMediaBlob(item), item), item);
                    files[index] = { item, blob, data: new Uint8Array(await blob.arrayBuffer()) };
                } catch (error) {
                    console.error('Bulk media download failed:', error);
                }
                setProgress(++done);
            }
        };
        await Promise.all(Array.from({ length: Math.min(ZIP_DOWNLOAD_CONCURRENCY, selected.length) }, worker));

        const used = new Set();
        const entries = files.filter(Boolean).map((file, index) => ({
            name: uniqueZipName(galleryDownloadName(file.item, file.blob, `media-${index + 1}`), used),
            data: file.data,
            date: file.item.takenAt ? new Date(file.item.takenAt) : undefined
        }));
        if (!entries.length) {
            window.showNotification('הורדת הפריטים נכשלה.', false);
            return;
        }

        const folderIds = new Set(selected.map(item => window.safeRecordId(item.folderId)));
        const folder = folderIds.size === 1
            ? window.state.folders.find(item => window.safeRecordId(item.id) === [...folderIds][0])
            : null;
        const zipName = `${safeDownloadFileName(folder?.name, 'גלריה')}.zip`;
        saveBlobAs(new Blob(buildZipParts(entries), { type: 'application/zip' }), zipName);
        window.countUsage?.('zipDownloads');
        window.countUsage?.('zipItems', entries.length);

        window.showNotification(
            entries.length === selected.length
                ? `${entries.length} פריטים הורדו בקובץ ZIP אחד.`
                : `הורדו ${entries.length} מתוך ${selected.length} פריטים בקובץ ZIP.`,
            true
        );
    } catch (error) {
        console.error('Bulk ZIP download failed:', error);
        window.showNotification(error.message || 'יצירת קובץ ה־ZIP נכשלה.', false);
    } finally {
        if (button) {
            button.disabled = false;
            button.innerHTML = originalLabel;
        }
    }
};

window.openEventPage = function(event, folderId) {
    event?.preventDefault();
    event?.stopPropagation();
    const id = window.safeRecordId(folderId);
    const folder = window.state.folders.find(item => window.safeRecordId(item.id) === id);
    if (!folder || id === 'all') return;
    // בדף הגלריה הזיכרון מחזיק רק את התיקייה הפעילה: הפריטים מגיעים מהמטמון
    // לפי תיקייה, והמספר הכולל מהמונים שבשרת. תיקייה שטרם נטענה נמשכת ברקע
    // והעמוד מצויר שוב כשהיא מגיעה.
    const media = window.getLoadedFolderImages
        ? window.getLoadedFolderImages(id)
        : window.state.images.filter(item => window.safeRecordId(item.folderId) === id);
    if (!media.length && typeof window.prefetchFolderImages === 'function' && (Number(window.state.folderCounts?.[id]) || 0) > 0) {
        window.prefetchFolderImages(id).then(items => {
            const modal = document.getElementById('eventPageModal');
            if (items.length && window.state.activeEventFolderId === id && modal && !modal.classList.contains('hidden')) {
                window.openEventPage(null, id);
            }
        }).catch(error => console.warn('Event folder prefetch failed:', error));
    }
    const coverRecord = media.find(item => !window.isVideoRecord(item));
    const cover = document.getElementById('eventPageCover');
    if (cover) {
        // תמונת השער שמנהל בחר, בתצוגה הבינונית; בלעדיה (או כשנמחקה) — כמו היום:
        // השער הישן של התיקייה או התמונה הראשונה שנטענה.
        const chosenCover = coverSource(folderCoverRecord(folder), { large: true });
        const fallbackRecord = coverRecord && recordEdit(coverRecord) ? null : coverRecord;
        const coverUrl = chosenCover || window.safeImageUrl(folder.coverUrl || fallbackRecord?.url);
        cover.src = coverUrl || cover.src;
        cover.classList.toggle('hidden', !coverUrl);
    }
    renderEventCoverPicker(folder, media);
    window.state.activeEventFolderId = id;
    document.getElementById('eventPageTitle').textContent = folder.name || 'אירוע';
    document.getElementById('eventPageDate').textContent = eventHeaderDate(folder, media);
    document.getElementById('eventPageDescription').textContent = folder.description || 'לא נוסף עדיין תיאור לאירוע.';
    const videoCount = media.filter(window.isVideoRecord).length;
    const totalCount = Math.max(media.length, Number(window.state.folderCounts?.[id]) || 0);
    const fullyLoaded = window.isFolderFullyLoaded ? window.isFolderFullyLoaded(id) : true;
    document.getElementById('eventPageStats').textContent = fullyLoaded && totalCount === media.length
        ? `${media.length} פריטים · ${videoCount} סרטונים · ${media.length - videoCount} תמונות`
        : `${totalCount} פריטים`;
    const openButton = document.getElementById('eventOpenGalleryBtn');
    if (openButton) openButton.onclick = () => {
        setActiveFolder(id);
        // ראש הרשת הוא היעד גם כשזו התיקייה שכבר פעילה: זיכרון הגלילה
        // (gallery-navigation-ui.js) לא יחזיר אחרי הסגירה למקום הישן.
        window.forgetGalleryScrollMemory?.('event');
        window.closeModal('eventPageModal');
        document.getElementById('photosGrid')?.scrollIntoView({ behavior: 'auto', block: 'start' });
    };
    // תיקייה שטרם נטענה מתחילה ריקה (loadFolderImages), ואז המצגת הייתה
    // נכשלת ב"אין פריטים": ממתינים לעמוד הראשון. מסך מלא אחרי ההמתנה עלול
    // להיחסם בדפדפן, והתצוגה המלאה מכסה את החלון בכל מקרה.
    const showFolderThen = start => async () => {
        const loading = setActiveFolder(id);
        window.closeModal('eventPageModal');
        if (window.state.imagesLoading) await loading;
        if (window.safeRecordId(window.state.activeFolderId) === id) start();
    };
    // אלבום להדפסה של התיקייה כולה (print-album-ui.js); עמוד האירוע נשאר פתוח מתחתיו.
    const printButton = document.getElementById('eventPrintAlbumBtn');
    if (printButton) printButton.onclick = () => window.openFolderPrintAlbum(id);
    // סרטון מתמונות האירוע (video-maker-ui.js); גם הוא נפתח מעל עמוד האירוע.
    const videoButton = document.getElementById('eventVideoMakerBtn');
    if (videoButton) videoButton.onclick = () => window.openFolderVideoMaker(id);
    const slideshowButton = document.getElementById('eventStartSlideshowBtn');
    if (slideshowButton) slideshowButton.onclick = showFolderThen(() => window.startGallerySlideshow());
    const bigScreenButton = document.getElementById('eventBigScreenBtn');
    if (bigScreenButton) bigScreenButton.onclick = showFolderThen(() => window.startBigScreen());
    const followButton = document.getElementById('eventFollowButton');
    if (followButton) {
        const isFollowing = window.state.followedFolders.has(id);
        followButton.innerHTML = `<i data-lucide="${isFollowing ? 'bell-off' : 'bell-plus'}" class="w-4 h-4"></i> ${isFollowing ? 'הפסק לעקוב' : 'עקוב וקבל עדכונים'}`;
        followButton.onclick = () => window.toggleFollowEvent(id);
    }
    document.getElementById('eventEditFolderId').value = id;
    document.getElementById('eventEditName').value = folder.name || '';
    document.getElementById('eventEditDate').value = folder.eventDate || '';
    document.getElementById('eventEditDescription').value = folder.description || '';
    toggleEventEdit(false);
    window.openModal('eventPageModal');
    window.scheduleIconRefresh();
};

// בחירת תמונת השער בטופס העריכה של עמוד האירוע (למנהל): "אוטומטי" או אחת
// מהתמונות שכבר נטענו מהתיקייה. כל תמונה היא כפתור רדיו עם שם, כך שהבחירה
// נגישה במקלדת ובקורא מסך.
const EVENT_COVER_CHOICES = 24;
function renderEventCoverPicker(folder, media) {
    const list = document.getElementById('eventEditCoverList');
    if (!list) return;
    // הטופס פתוח למנהל בלבד; לצופה אין טעם לבנות את התמונות.
    if (!window.state.isAdminLoggedIn) { list.replaceChildren(); return; }
    const current = window.safeRecordId(folder?.coverImageId);
    const images = media.filter(item => !window.isVideoRecord(item) && window.safeRecordId(item.id)).slice(0, EVENT_COVER_CHOICES);
    const currentRecord = folderCoverRecord(folder);
    if (currentRecord && !images.some(item => window.safeRecordId(item.id) === current)) images.unshift(currentRecord);
    const option = (value, label, thumb) => `<label class="event-cover-choice">
            <input type="radio" name="eventEditCover" value="${value}" ${value === current ? 'checked' : ''}>
            ${thumb ? `<img src="${window.escapeHtml(thumb)}" alt="" loading="lazy" decoding="async">` : '<span class="event-cover-auto" aria-hidden="true"><i data-lucide="wand-sparkles" class="w-4 h-4"></i></span>'}
            <span class="sr-only">${label}</span>
        </label>`;
    list.innerHTML = [
        option('', 'אוטומטי: התמונה הראשונה בתיקייה', ''),
        ...images.map(item => option(window.safeRecordId(item.id), window.escapeHtml(mediaAltText(item)), coverSource(item)))
    ].join('');
    window.scheduleIconRefresh?.(list);
}

window.toggleFollowEvent = async function(folderId) {
    const id = window.safeRecordId(folderId);
    if (!id || !window.state.currentUser?.uid) return;
    const followed = new Set(window.state.followedFolders);
    if (followed.has(id)) followed.delete(id);
    else followed.add(id);
    try {
        const { doc, setDoc } = window.firestoreModules;
        await setDoc(doc(window.db, 'artifacts', window.appId, 'public', 'data', 'userPreferences', window.state.currentUser.uid), {
            followedFolderIds: [...followed],
            updatedAt: Date.now()
        }, { merge: true });
        window.state.followedFolders = followed;
        window.openEventPage(null, id);
        window.showNotification(followed.has(id) ? 'המעקב הופעל. תקבל התראה על פריטים חדשים.' : 'המעקב אחר התיקייה הופסק.', true);
    } catch (error) {
        window.showNotification(error.message || 'עדכון המעקב נכשל.', false);
    }
};

window.toggleEventEdit = function(show) {
    const form = document.getElementById('eventEditForm');
    if (form) form.classList.toggle('hidden', !show);
};

window.saveEventDetails = async function(event) {
    event?.preventDefault();
    if (!window.checkAdminPermission()) return;
    const id = window.safeRecordId(document.getElementById('eventEditFolderId')?.value);
    const folder = window.state.folders.find(item => window.safeRecordId(item.id) === id);
    if (!folder) return;
    const updated = {
        ...folder,
        name: String(document.getElementById('eventEditName')?.value || '').trim().slice(0, 80),
        eventDate: document.getElementById('eventEditDate')?.value || '',
        description: String(document.getElementById('eventEditDescription')?.value || '').trim().slice(0, 600)
    };
    // תמונת השער: רק כשהטופס מציג את הבחירה; "אוטומטי" מוחק את השדה (null).
    const coverChoice = document.querySelector('input[name="eventEditCover"]:checked');
    if (coverChoice) updated.coverImageId = window.safeRecordId(coverChoice.value) || null;
    try {
        await window.saveFolderToCloud(updated);
        toggleEventEdit(false);
        window.openEventPage(null, id);
        window.showNotification('פרטי האירוע נשמרו.');
    } catch (error) {
        console.error('saveEventDetails failed:', error);
        window.showNotification(error.message || 'שמירת פרטי האירוע נכשלה.', false);
    }
};

// --- 6. Main UI Renders ---
function setActiveFolder(folderId) {
    const safeFolderId = window.safeRecordId(folderId);
    if (safeFolderId !== 'favorites' && !window.state.folders.some(folder => window.safeRecordId(folder.id) === safeFolderId)) return;
    window.state.tempSearchResults = null;
    const searchBanner = document.getElementById('tempSearchBanner');
    if(searchBanner) searchBanner.classList.add('hidden');
    window.state.activeFolderId = safeFolderId;
    applyFolderDefaultSort(safeFolderId);
    window.renderFolders(); window.renderImages();
    window.noteGallerySearchChange?.();
    // התיקייה שנבחרה נטענת לבדה: מהמטמון של הביקור, או העמוד הראשון מהענן.
    const loading = window.loadFolderImages?.(safeFolderId);
    // בסדר ידני כל התיקייה נטענת: הדירוגים פזורים בכל העמודים.
    if (window.state.gallerySort === 'manual') {
        Promise.resolve(loading).then(() => {
            if (window.safeRecordId(window.state.activeFolderId) === safeFolderId) loadAllForManualSort();
        }).catch(() => {});
    }
    return loading;
}

window.openFavoritesFromProfile = function() {
    if (!window.state.isGoogleUser || window.state.userApprovalStatus !== 'approved') {
        window.showNotification('המועדפים זמינים למשתמשים מאושרים בלבד.', false);
        return;
    }
    setActiveFolder('favorites');
    const panel = document.getElementById('floatingProfilePanel');
    if (panel) panel.classList.remove('active');
};

function handleSearch(val) {
    window.state.searchQuery = val;
    window.renderImages();
    // חיפוש בתיקייה שטרם נטענה כולה מושך את שאר העמודים ברקע, כדי שהתוצאות
    // יכסו גם פריטים ישנים.
    if (val && window.state.imagesHasMore) {
        window.loadAllImagesForSearch?.()?.catch(error => console.warn('Search autoload failed:', error));
    }
}

const GALLERY_SORTS = ['newest', 'oldest', 'name', 'random', 'manual'];

// "סדר ידני" קיים רק בתוך תיקייה אמיתית: שם הדירוגים (order) של התמונות
// נקבעו. בכל הארכיון, במועדפים או בתוצאות חיפוש זמני הוא חוזר ל"החדש ביותר".
function manualSortAvailable() {
    return window.state.tempSearchResults === null && currentFolderTree().has(window.state.activeFolderId);
}

function activeGallerySort() {
    const sort = window.state.gallerySort;
    return sort === 'manual' && !manualSortAvailable() ? 'newest' : sort;
}

function syncManualSortOption() {
    const available = manualSortAvailable();
    const option = document.querySelector('#gallerySortSelect option[value="manual"]');
    if (option) {
        option.hidden = !available;
        option.disabled = !available;
    }
    // כפתור מצב הסידור: למנהל, ורק בתוך תיקייה. יציאה מהתיקייה מסיימת את המצב.
    const arrangeButton = document.getElementById('galleryArrangeButton');
    const canArrange = available && Boolean(window.state.isAdminLoggedIn) && !galleryEditBlocked();
    arrangeButton?.classList.toggle('hidden', !canArrange);
    if (!canArrange && window.state.arrangeMode) window.cancelGalleryArrangeMode?.();
}
window.syncManualSortOption = syncManualSortOption;

// מצב "סדר ידני" נטען רק כשמנהל לוחץ על הכפתור (manual-order-ui.js).
let manualOrderUiPromise = null;
function loadManualOrderUi() {
    manualOrderUiPromise ||= import('./manual-order-ui.js').catch(error => {
        manualOrderUiPromise = null;
        throw error;
    });
    return manualOrderUiPromise;
}
window.toggleGalleryArrangeMode = function() {
    if (!window.checkAdminPermission()) return;
    loadManualOrderUi()
        .then(module => module.toggleArrangeMode())
        .catch(error => {
            console.error('Manual order module failed to load:', error);
            window.showNotification('מצב הסידור לא נטען. בדוק את החיבור ונסה שוב.', false);
        });
};

// תיקייה שמנהל הגדיר לה סדר ידני כברירת מחדל נפתחת בו — כל עוד הצופה לא
// בחר מיון בעצמו. ביציאה ממנה חוזרים למיון שהיה.
let gallerySortChosen = false;
function applyFolderDefaultSort(folderId) {
    const folder = currentFolderTree().get(folderId);
    // מחוץ לתיקייה אמיתית אין סדר ידני, גם אם הצופה בחר בו קודם.
    if (!folder && window.state.gallerySort === 'manual') {
        window.state.gallerySort = 'newest';
        syncRandomSortControls();
        return;
    }
    if (gallerySortChosen) return;
    const wantsManual = folder?.manualOrder === true;
    if (wantsManual && window.state.gallerySort !== 'manual') {
        window.state.gallerySort = 'manual';
        syncRandomSortControls();
    } else if (!wantsManual && window.state.gallerySort === 'manual') {
        window.state.gallerySort = 'newest';
        syncRandomSortControls();
    }
}

function loadAllForManualSort() {
    if (activeGallerySort() !== 'manual' || !window.state.imagesHasMore) return;
    window.loadAllImagesForSearch?.()?.catch(error => console.warn('Manual order autoload failed:', error));
}
// הסדר האקראי נקבע פעם אחת לביקור: חזרה ל"אקראי" אחרי מיון אחר, עמוד נוסף
// בגלילה או ציור מחדש אינם מערבבים מחדש — רק "ערבב מחדש".
const randomGalleryOrder = createStableShuffle({ keyOf: item => window.safeRecordId(item?.id) });

// כפתור "ערבב מחדש" מוצג רק כשהמיון אקראי (בחירה חוזרת באותה אפשרות של
// ה-select אינה מפעילה onchange, ולכן הערבוב מחדש צריך כפתור משלו).
function syncRandomSortControls() {
    const random = window.state.gallerySort === 'random';
    const select = document.getElementById('gallerySortSelect');
    if (select && select.value !== window.state.gallerySort) select.value = window.state.gallerySort;
    // הסמל שליד בורר המיון מתחלף לפי המיון (לוח "תצוגה" ב-index.html).
    const sortField = select?.closest('.view-field-sort');
    if (sortField) sortField.dataset.sort = select.value || 'newest';
    document.getElementById('galleryReshuffleButton')?.classList.toggle('hidden', !random);
}

window.setGallerySort = function(sort) {
    window.state.gallerySort = GALLERY_SORTS.includes(sort) ? sort : 'newest';
    gallerySortChosen = true;
    syncRandomSortControls();
    window.renderImages();
    loadAllForManualSort();
};

window.reshuffleGallery = function() {
    randomGalleryOrder.reshuffle();
    window.state.gallerySort = 'random';
    syncRandomSortControls();
    window.renderImages();
    window.showNotification('הגלריה עורבבה מחדש.', true);
};

// הזרע הנוכחי של הסדר האקראי, לזיכרון הגלילה (gallery-navigation-ui.js):
// מקום שנשמר לפני "ערבב מחדש" אינו משוחזר בסדר החדש, כמו ב-currentViewSignature.
window.galleryRandomSeed = function() {
    return randomGalleryOrder.seed;
};

// ההיקף של הדירוג האקראי: התיקייה הפעילה, או תוצאות החיפוש הזמני.
function randomOrderScope() {
    return window.state.tempSearchResults !== null ? 'temp' : (window.safeRecordId(window.state.activeFolderId) || 'all');
}

// "תמונה אקראית": פריט מתוך מה שמוצג עכשיו (התיקייה, החיפוש וכל הסינונים),
// ולא אותו פריט פעמיים ברצף. פריטים שעוד לא נטענו מהענן אינם בהגרלה.
let lastRandomItemId = '';
window.openRandomGalleryItem = function() {
    const pick = pickRandomItem(getFilteredSortedImages(), {
        excludeKey: lastRandomItemId,
        keyOf: item => window.safeRecordId(item?.id)
    });
    if (!pick) {
        window.showNotification('אין פריטים להצגה בסינון הנוכחי.', false);
        return;
    }
    lastRandomItemId = window.safeRecordId(pick.id);
    openLightbox(lastRandomItemId);
};

// --- התאריך העברי: תצוגה וסינון ---
// התאריך שמוצג לפריט הוא יום הצילום (takenDate / takenAt), ובלעדיו יום
// ההעלאה. אין תיקון שקיעה: תמונה שצולמה בערב אחרי השקיעה מקבלת את התאריך
// העברי של היום הלועזי שבו צולמה.
function formatDateKey(dateKey) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateKey || ''));
    return match ? `${match[3]}.${match[2]}.${match[1]}` : '';
}

function mediaDateInfo(img) {
    const dateKey = captureDateKey(img);
    const hebrew = hebrewDateFromDateKey(dateKey);
    return { dateKey, hebrew, hebrewText: formatHebrewDate(hebrew), gregorian: formatDateKey(dateKey), captured: hasCaptureDate(img) };
}

function activeHebrewFilters() {
    const year = Number(window.state.hebrewYearFilter) || 0;
    const month = HEBREW_MONTH_ORDER.includes(window.state.hebrewMonthFilter) ? window.state.hebrewMonthFilter : '';
    return { year, month };
}

window.hasActiveDateFilter = function() {
    const { year, month } = activeHebrewFilters();
    const range = activeDateRange();
    return Boolean(year || month || range.from || range.to);
};

function matchesHebrewFilters(img, filters) {
    if (!filters.year && !filters.month) return true;
    const hebrew = hebrewDateFromDateKey(captureDateKey(img));
    if (!hebrew) return false;
    return (!filters.year || hebrew.year === filters.year) && (!filters.month || hebrew.monthKey === filters.month);
}

function scopedGalleryImages() {
    let filtered = window.state.tempSearchResults !== null ? [...window.state.tempSearchResults] : [...window.state.images];
    if (window.state.tempSearchResults === null && window.state.activeFolderId === 'favorites') {
        filtered = filtered.filter(img => window.state.favorites.has(window.safeRecordId(img.id)));
    } else if (window.state.tempSearchResults === null && window.state.activeFolderId !== 'all') {
        filtered = filtered.filter(img => img.folderId === window.state.activeFolderId);
    }
    return filtered;
}

// הרשת ריקה: למה, ומה אפשר לעשות. תיקייה ריקה אינה "ארכיון ריק".
function emptyGalleryMessage() {
    const state = window.state;
    if (state.imagesError) return ['הפריטים לא נטענו', 'אפשר לבדוק את החיבור לרשת ולרענן את הדף.'];
    if (state.tempSearchResults != null || String(state.searchQuery || '').trim()) return ['לא נמצאו פריטים', 'אפשר לנסות מילה אחרת או לנקות את החיפוש.'];
    if (window.hasActiveGalleryFilters()) return ['אין פריטים שמתאימים לסינון', 'אפשר לשנות את הסינון או לנקות אותו.'];
    if (state.activeFolderId === 'favorites') return ['עדיין אין מועדפים', 'לחיצה על הלב שעל תמונה שומרת אותה כאן.'];
    if (state.activeFolderId === 'all') return ['הארכיון ריק כרגע', 'תמונות וסרטונים יופיעו כאן אחרי שיועלו.'];
    const nested = (state.folders || []).some(folder => folder.parentId && folder.parentId === state.activeFolderId);
    return nested
        ? ['אין פריטים בתיקייה עצמה', 'אפשר להיכנס לתת־התיקיות שלה.']
        : ['התיקייה ריקה', 'עדיין לא הועלו אליה תמונות או סרטונים.'];
}

function describeEmptyGallery() {
    const [title, text] = emptyGalleryMessage();
    const titleElement = document.getElementById('emptyStateTitle');
    const textElement = document.getElementById('emptyStateText');
    if (titleElement) titleElement.textContent = title;
    if (textElement) textElement.textContent = text;
}

// שנה וחודש עבריים: האפשרויות נגזרות מהפריטים שבתיקייה הפעילה (מה שנטען),
// והבחירה הנוכחית נשארת ברשימה גם כשאין לה פריטים, כדי שהבחירה לא "תקפוץ".
// סינון פעיל בתיקייה שטרם נטענה כולה מושך את שאר העמודים ברקע (כמו חיפוש).
function renderHebrewDateFilters(scoped) {
    const yearSelect = document.getElementById('galleryHebrewYearFilter');
    const monthSelect = document.getElementById('galleryHebrewMonthFilter');
    if (!yearSelect || !monthSelect) return;
    const filters = activeHebrewFilters();
    const years = new Set();
    const months = new Set();
    for (const img of scoped) {
        const hebrew = hebrewDateFromDateKey(captureDateKey(img));
        if (!hebrew) continue;
        years.add(hebrew.year);
        if (!filters.year || hebrew.year === filters.year) months.add(hebrew.monthKey);
    }
    if (filters.year) years.add(filters.year);
    if (filters.month) months.add(filters.month);
    const yearOptions = [...years].sort((a, b) => b - a)
        .map(year => ({ value: String(year), label: formatHebrewYear(year) }));
    const monthOptions = HEBREW_MONTH_ORDER.filter(key => months.has(key))
        .map(key => ({ value: key, label: hebrewMonthName(key) }));
    const fill = (select, allLabel, options, selected) => {
        const signature = options.map(option => option.value).join('|');
        if (select.dataset.optionsKey !== signature) {
            select.dataset.optionsKey = signature;
            select.innerHTML = [`<option value="">${allLabel}</option>`]
                .concat(options.map(option => `<option value="${window.escapeHtml(option.value)}">${window.escapeHtml(option.label)}</option>`))
                .join('');
        }
        select.value = selected;
    };
    fill(yearSelect, 'כל השנים', yearOptions, filters.year ? String(filters.year) : '');
    fill(monthSelect, 'כל החודשים', monthOptions, filters.month);
}

function autoloadForDateFilter() {
    if (window.hasActiveGalleryFilters() && window.state.imagesHasMore) {
        window.loadAllImagesForSearch?.()?.catch(error => console.warn('Date filter autoload failed:', error));
    }
}

window.setGalleryHebrewYear = function(value) {
    const year = Number(value) || 0;
    window.state.hebrewYearFilter = year >= 5000 && year < 7000 ? String(year) : '';
    window.renderImages();
    autoloadForDateFilter();
    window.noteGallerySearchChange?.();
};

window.setGalleryHebrewMonth = function(value) {
    window.state.hebrewMonthFilter = HEBREW_MONTH_ORDER.includes(value) ? value : '';
    window.renderImages();
    autoloadForDateFilter();
    window.noteGallerySearchChange?.();
};

// --- טווח תאריכים: מחודש ושנה עבריים עד חודש ושנה עבריים ---
// מצטרף לשנה ולחודש שלמעלה (וגם לכל שאר הסינונים) — כולם חייבים להתקיים. כל
// גבול נשמר ב-state כמחרוזת קנונית ("5786" / "5786-adar2"), כמו בחיפוש השמור;
// הגבולות נבחרים בחלונית קטנה שנפתחת מהכפתור #galleryDateRangeToggle.
function activeDateRange() {
    return normalizeDateRange({ from: window.state.dateRangeFrom, to: window.state.dateRangeTo });
}

// ממלא את ארבעת הבוררים ואת הכפתור. השנים — כמו בבורר השנה: מהפריטים
// שבתיקייה, ועוד השנים שנבחרו (כדי שהבחירה לא "תקפוץ"); החודשים — לפי השנה
// שנבחרה (אדר א׳ ואדר ב׳ רק בשנה מעוברת), ובלי שנה הבורר מושבת.
function renderDateRangeControl(scoped) {
    const range = activeDateRange();
    const from = parseRangeBound(range.from, 'from');
    const to = parseRangeBound(range.to, 'to');
    const years = new Set();
    for (const img of scoped) {
        const hebrew = hebrewDateFromDateKey(captureDateKey(img));
        if (hebrew) years.add(hebrew.year);
    }
    if (from) years.add(from.year);
    if (to) years.add(to.year);
    const yearOptions = [...years].sort((a, b) => b - a).map(year => ({ value: String(year), label: formatHebrewYear(year) }));
    const fill = (select, firstLabel, options, selected) => {
        if (!select) return;
        const signature = `${firstLabel}|${options.map(option => option.value).join('|')}`;
        if (select.dataset.optionsKey !== signature) {
            select.dataset.optionsKey = signature;
            select.innerHTML = [`<option value="">${window.escapeHtml(firstLabel)}</option>`]
                .concat(options.map(option => `<option value="${window.escapeHtml(option.value)}">${window.escapeHtml(option.label)}</option>`))
                .join('');
        }
        select.value = selected;
    };
    const monthOptions = bound => monthsForYear(bound?.year).map(key => ({ value: key, label: hebrewMonthName(key) }));
    const edges = [['From', from, 'מתחילת השנה'], ['To', to, 'עד סוף השנה']];
    for (const [edge, bound, wholeYearLabel] of edges) {
        fill(document.getElementById(`galleryDateRange${edge}Year`), 'בלי גבול', yearOptions, bound ? String(bound.year) : '');
        const monthSelect = document.getElementById(`galleryDateRange${edge}Month`);
        fill(monthSelect, wholeYearLabel, monthOptions(bound), bound?.month || '');
        if (monthSelect) monthSelect.disabled = !bound;
    }
    const active = Boolean(range.from || range.to);
    const toggle = document.getElementById('galleryDateRangeToggle');
    const label = document.getElementById('galleryDateRangeLabel');
    const text = active ? describeDateRange(range) : 'טווח תאריכים';
    if (toggle) toggle.dataset.active = active ? 'true' : 'false';
    if (label && label.textContent !== text) label.textContent = text;
    const clear = document.getElementById('galleryDateRangeClear');
    if (clear) clear.disabled = !active;
    // הכיתוב שבכפתור משנה את רוחבו, ואיתו את מקומו בסרגל.
    placeOpenDateRangePanel();
}

// הגבול מתוך שני הבוררים שלו: שנה (חובה) וחודש (רשות — בלעדיו, השנה כולה).
function dateRangeBoundFromSelects(edge) {
    const year = document.getElementById(`galleryDateRange${edge}Year`)?.value || '';
    const month = document.getElementById(`galleryDateRange${edge}Month`)?.value || '';
    if (!year) return '';
    // חודש שנבחר בשנה אחרת (אדר ב׳ ואז שנה פשוטה) מתורגם ב-normalizeDateRange.
    return month ? `${year}-${month}` : year;
}

window.setGalleryDateRange = function(from = dateRangeBoundFromSelects('From'), to = dateRangeBoundFromSelects('To')) {
    const range = normalizeDateRange({ from, to });
    window.state.dateRangeFrom = range.from;
    window.state.dateRangeTo = range.to;
    renderDateRangeControl(scopedGalleryImages());
    window.renderImages();
    autoloadForDateFilter();
    window.noteGallerySearchChange?.();
};

window.clearGalleryDateRange = function() {
    window.setGalleryDateRange('', '');
    document.getElementById('galleryDateRangeFromYear')?.focus();
};

// מעל רוחב טלפון החלונית צפה מתחת לכפתור ונפרשת ממנו שמאלה. הכפתור יכול
// לשבת בכל מקום בסרגל (הסרגל נשבר לשורות לפי הרוחב), ולכן כשהיא חורגת מהמסך
// היא מוזזת פנימה — אחרת חלק ממנה נחתך ונוצרת גלילה אופקית בכל הדף.
const DATE_RANGE_PANEL_MARGIN = 16;
function placeDateRangePanel(panel) {
    panel.style.left = '';
    panel.style.right = '';
    if (panel.hidden || window.matchMedia?.('(max-width: 767px)').matches) return;
    const host = panel.offsetParent;
    if (!host || typeof panel.getBoundingClientRect !== 'function') return;
    const rect = panel.getBoundingClientRect();
    const viewport = document.documentElement.clientWidth || window.innerWidth;
    let shift = 0;
    if (rect.left < DATE_RANGE_PANEL_MARGIN) shift = DATE_RANGE_PANEL_MARGIN - rect.left;
    else if (rect.right > viewport - DATE_RANGE_PANEL_MARGIN) shift = viewport - DATE_RANGE_PANEL_MARGIN - rect.right;
    if (!shift) return;
    panel.style.right = 'auto';
    panel.style.left = `${Math.round(rect.left + shift - host.getBoundingClientRect().left)}px`;
}

// החלונית: נפתחת ונסגרת בכפתור, נסגרת ב-Escape (והפוקוס חוזר לכפתור) ובלחיצה
// מחוצה לה. הבוררים עצמם הם select רגילים, ולכן נגישים במקלדת ובקורא מסך.
function setDateRangePanelOpen(open, { focus = false } = {}) {
    const panel = document.getElementById('galleryDateRangePanel');
    const toggle = document.getElementById('galleryDateRangeToggle');
    if (!panel || !toggle) return;
    panel.hidden = !open;
    toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    // בטלפון החלונית נפתחת בתוך הזרימה, בשורה מלאה משלה (styles.css).
    toggle.closest('.date-range')?.classList.toggle('is-open', open);
    placeDateRangePanel(panel);
    if (open) {
        renderDateRangeControl(scopedGalleryImages());
        if (focus) document.getElementById('galleryDateRangeFromYear')?.focus();
    } else if (focus) {
        toggle.focus();
    }
}

window.toggleGalleryDateRange = function() {
    const panel = document.getElementById('galleryDateRangePanel');
    const open = Boolean(panel?.hidden);
    setDateRangePanelOpen(open, { focus: open });
};

window.closeGalleryDateRange = function() {
    setDateRangePanelOpen(false, { focus: true });
};

// Escape בתוך החלונית סוגר רק אותה — לא מודאל ולא את תפריט החיפוש.
document.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    const panel = document.getElementById('galleryDateRangePanel');
    if (!panel || panel.hidden || !panel.closest('.date-range')?.contains(document.activeElement)) return;
    event.preventDefault();
    event.stopPropagation();
    setDateRangePanelOpen(false, { focus: true });
}, true);

document.addEventListener('pointerdown', event => {
    const panel = document.getElementById('galleryDateRangePanel');
    if (!panel || panel.hidden) return;
    if (event.target instanceof Node && panel.closest('.date-range')?.contains(event.target)) return;
    setDateRangePanelOpen(false);
});

// שינוי רוחב (סיבוב הטלפון, חלון שהוקטן) מזיז את הכפתור — החלונית נמדדת
// מחדש. המאזין נרשם ב-initGallery, ובסוף כל ציור של הגלריה היא נמדדת שוב
// (ציר הזמן שהופיע או נעלם, ראו _doRenderImages).
function placeOpenDateRangePanel() {
    const panel = document.getElementById('galleryDateRangePanel');
    if (panel && !panel.hidden) placeDateRangePanel(panel);
}

// --- סינון לפי סוג המדיה ---
const MEDIA_TYPE_FILTERS = ['image', 'video'];

function activeMediaTypeFilter() {
    return MEDIA_TYPE_FILTERS.includes(window.state.mediaTypeFilter) ? window.state.mediaTypeFilter : '';
}

function syncMediaTypeSelect() {
    const select = document.getElementById('galleryMediaTypeFilter');
    if (select) select.value = activeMediaTypeFilter();
}

// סינון כלשהו פעיל (תאריך עברי או טווח תאריכים, סוג הרגע, סוג מדיה, אורך
// סרטון או כיוון): בתיקייה שלא נטענה כולה הוא מושך את שאר העמודים ברקע, כמו
// חיפוש.
window.hasActiveGalleryFilters = function() {
    return Boolean(window.state.photographerRoot) || window.hasActiveDateFilter() || Boolean(activeSceneTag()) || Boolean(activeMediaTypeFilter())
        || Boolean(activeVideoLengthFilter()) || Boolean(activeOrientationFilter());
};

// הצלם נבחר משני מקומות, בשני כפתורים בכל אחד: ליד המיון (#photographerButtons)
// ומעל רשימת התיקיות (#folderPhotographerButtons). הבחירה אחת, ומסננת גם את
// התמונות וגם את התיקיות. לחיצה על הצלם הנבחר מבטלת את הסינון.
function syncPhotographerSelects() {
    const root = activePhotographerRoot();
    document.querySelectorAll('[data-photographer]').forEach(button => {
        button.setAttribute('aria-pressed', String(button.dataset.photographer === root));
    });
    document.querySelectorAll('.photographer-toggle').forEach(group => {
        group.toggleAttribute('data-active', Boolean(root));
    });
}

window.setPhotographerFilter = function(root) {
    window.state.photographerRoot = String(root || '');
    syncPhotographerSelects();
    window.renderFolders();
    window.renderImages();
    autoloadForDateFilter();
};

window.togglePhotographerFilter = function(root) {
    const next = String(root || '');
    window.setPhotographerFilter(next && next === activePhotographerRoot() ? '' : next);
};

window.setGalleryMediaType = function(value) {
    window.state.mediaTypeFilter = MEDIA_TYPE_FILTERS.includes(value) ? value : '';
    // אורך הסרטון שייך ל"סרטונים בלבד": מעבר לסוג אחר מבטל אותו.
    if (window.state.mediaTypeFilter !== 'video') window.state.videoLengthFilter = '';
    syncMediaTypeSelect();
    syncVideoLengthSelect();
    window.renderImages();
    autoloadForDateFilter();
    window.noteGallerySearchChange?.();
};

// --- סינון סרטונים לפי אורך: קצרים, בינוניים, ארוכים ---
// הבורר מוצג רק ב"סרטונים בלבד". האורך מהרשומה (duration, נרשם בהעלאה מהאתר);
// לסרטון בלעדיו — מבדיקה מוגבלת של המטא-דאטה, רק כשהסינון פעיל (video-length.js).
// סרטון שהאורך שלו טרם נודע אינו נכלל, ו-#galleryVideoLengthNote אומר כמה יש.
function activeVideoLengthFilter() {
    return activeMediaTypeFilter() === 'video' ? normalizeVideoLength(window.state.videoLengthFilter) : '';
}

function syncVideoLengthSelect() {
    const select = document.getElementById('galleryVideoLengthFilter');
    if (!select) return;
    select.hidden = activeMediaTypeFilter() !== 'video';
    select.value = activeVideoLengthFilter();
}

window.setGalleryVideoLength = function(value) {
    window.state.videoLengthFilter = normalizeVideoLength(value);
    syncVideoLengthSelect();
    window.renderImages();
    autoloadForDateFilter();
    window.noteGallerySearchChange?.();
};

// הבדיקה בדפדפן: <video preload="metadata"> מוריד רק את הכותרת של הקובץ (גם
// כש-moov בסופו — בבקשת טווח), ונזרק מיד. השניות מעוגלות כמו בהעלאה.
function probeVideoDuration(url) {
    return new Promise(resolve => {
        const video = document.createElement('video');
        let settled = false;
        let timer = 0;
        const finish = seconds => {
            if (settled) return;
            settled = true;
            window.clearTimeout(timer);
            video.onloadedmetadata = null;
            video.onerror = null;
            video.removeAttribute('src');
            try { video.load(); } catch { /* אין מה לשחרר */ }
            resolve(seconds);
        };
        timer = window.setTimeout(() => finish(0), DURATION_PROBE_TIMEOUT_MS);
        video.muted = true;
        video.preload = 'metadata';
        video.onloadedmetadata = () => {
            const duration = Number(video.duration);
            finish(Number.isFinite(duration) && duration > 0 ? Math.max(1, Math.round(duration)) : 0);
        };
        video.onerror = () => finish(0);
        video.src = url;
    });
}

// התור נוצר רק בשימוש הראשון בסינון, ואיתו נקרא המטמון מהביקורים הקודמים.
let videoDurationProbe = null;
function durationProbe() {
    if (!videoDurationProbe) {
        const known = readGalleryPreference(DURATION_CACHE_KEY, parseDurationCache);
        videoDurationProbe = createDurationProbe({
            probe: probeVideoDuration,
            known,
            onSettle: (id, seconds) => {
                if (seconds) writeGalleryPreference(DURATION_CACHE_KEY, serializeDurationCache(known));
                window.renderImages();
            }
        });
    }
    return videoDurationProbe;
}

function videoDuration(img) {
    return recordDuration(img, durationProbe().known);
}

// הסרטונים שהוצאו מהתצוגה האחרונה רק משום שהאורך שלהם אינו ידוע. נכתב
// ב-getFilteredSortedImages ונקרא בציור (כמו orientationUnknownCount).
let videoLengthUnknown = [];

// מבקש בדיקה לסרטונים שהאורך שלהם חסר, ואומר מתחת לסרגל כמה עוד נבדקים וכמה
// לא נמצא להם אורך — כדי שלא ייראה כאילו הם נעלמו.
function renderVideoLengthNote() {
    const note = document.getElementById('galleryVideoLengthNote');
    if (!note) return;
    let text = '';
    if (activeVideoLengthFilter() && videoLengthUnknown.length) {
        const probe = durationProbe();
        probe.request(videoLengthUnknown.map(img => ({ id: window.safeRecordId(img.id), url: window.safeImageUrl(img.url) })));
        const checking = videoLengthUnknown.filter(img => probe.status(window.safeRecordId(img.id)) === 'pending').length;
        const missing = videoLengthUnknown.length - checking;
        if (checking) {
            text = checking === 1 ? 'בודק את האורך של סרטון אחד…' : `בודק את האורך של ${checking} סרטונים…`;
        } else if (missing) {
            text = missing === 1 ? 'סרטון אחד שהאורך שלו אינו ידוע אינו נכלל בסינון לפי אורך.'
                : `${missing} סרטונים שהאורך שלהם אינו ידוע אינם נכללים בסינון לפי אורך.`;
        }
    }
    note.hidden = !text;
    if (note.textContent !== text) note.textContent = text;
}

// --- סינון לפי כיוון: לאורך, לרוחב או ריבועית ---
// הכיוון נגזר מהמידות שברשומה (media-variants.js, mediaOrientation). פריט בלי
// מידות אינו נכלל כשהסינון פעיל, ומתחת לסרגל נכתב כמה פריטים כאלה יש, כדי
// שלא ייראה כאילו הם נעלמו.
function activeOrientationFilter() {
    return MEDIA_ORIENTATIONS.includes(window.state.orientationFilter) ? window.state.orientationFilter : '';
}

function syncOrientationSelect() {
    const select = document.getElementById('galleryOrientationFilter');
    if (select) select.value = activeOrientationFilter();
}

window.setGalleryOrientation = function(value) {
    window.state.orientationFilter = MEDIA_ORIENTATIONS.includes(value) ? value : '';
    syncOrientationSelect();
    window.renderImages();
    autoloadForDateFilter();
    window.noteGallerySearchChange?.();
};

// כמה פריטים הוצאו מהתצוגה האחרונה רק משום שהכיוון שלהם אינו ידוע. נכתב
// ב-getFilteredSortedImages ונקרא בציור, כדי לא לסנן את הרשימה פעמיים.
let orientationUnknownCount = 0;

function renderOrientationNote() {
    const note = document.getElementById('galleryOrientationNote');
    if (!note) return;
    const count = activeOrientationFilter() ? orientationUnknownCount : 0;
    const text = !count ? ''
        : count === 1 ? 'פריט אחד בלי מידות שמורות אינו נכלל בסינון לפי כיוון.'
            : `${count} פריטים בלי מידות שמורות אינם נכללים בסינון לפי כיוון.`;
    note.hidden = !count;
    if (note.textContent !== text) note.textContent = text;
}

// --- חיפושים אחרונים ושמורים (search-history-ui.js) ---
// החיפוש הנוכחי: הטקסט והסינון הפעיל. שבב "סוג הרגע" הפעיל (תגית סצנה אחת,
// ראו setGallerySceneTag) נשמר ברשימת התגיות של החיפוש, לפי המזהה שלו.
window.getGallerySearchSnapshot = function() {
    const state = window.state;
    const sceneTag = activeSceneTag();
    return {
        query: String(state.searchQuery || ''),
        filters: {
            folderId: window.safeRecordId(state.activeFolderId) || 'all',
            hebrewYear: Number(state.hebrewYearFilter) || 0,
            hebrewMonth: state.hebrewMonthFilter || '',
            dateFrom: activeDateRange().from,
            dateTo: activeDateRange().to,
            mediaType: activeMediaTypeFilter(),
            videoLength: activeVideoLengthFilter(),
            orientation: activeOrientationFilter(),
            tags: sceneTag ? [sceneTag] : []
        }
    };
};

// מאפס את טקסט החיפוש ואת הסינון (שנה, חודש, טווח תאריכים, סוג הרגע, סוג
// המדיה, אורך הסרטון וכיוון). נקרא בהתנתקות ובהחלפת חשבון (search-history-ui.js), כדי שמי שבא אחרי המשתמש
// הקודם באותה לשונית לא יירש את החיפוש שלו.
window.clearGallerySearch = function() {
    const state = window.state;
    state.searchQuery = '';
    state.hebrewYearFilter = '';
    state.hebrewMonthFilter = '';
    state.dateRangeFrom = '';
    state.dateRangeTo = '';
    state.sceneTagFilter = '';
    state.mediaTypeFilter = '';
    state.videoLengthFilter = '';
    state.orientationFilter = '';
    syncMediaTypeSelect();
    syncVideoLengthSelect();
    syncOrientationSelect();
    const input = document.getElementById('searchInput');
    if (input) input.value = '';
    window.renderImages();
};

// מאפס את כל המסננים (שנה, חודש, טווח תאריכים, סוג הרגע, סוג המדיה, אורך
// הסרטון וכיוון) ומשאיר את טקסט החיפוש. "נקה הכל" בחלונית הסינון ובשורת
// המסננים הפעילים (gallery-filter-panel.js).
window.clearGalleryFilters = function() {
    const state = window.state;
    state.photographerRoot = '';
    syncPhotographerSelects();
    window.renderFolders();
    state.hebrewYearFilter = '';
    state.hebrewMonthFilter = '';
    state.dateRangeFrom = '';
    state.dateRangeTo = '';
    state.sceneTagFilter = '';
    state.mediaTypeFilter = '';
    state.videoLengthFilter = '';
    state.orientationFilter = '';
    syncMediaTypeSelect();
    syncVideoLengthSelect();
    syncOrientationSelect();
    window.renderImages();
    window.noteGallerySearchChange?.();
};

// מחזיר חיפוש שמור: הטקסט וכל הסינונים, ומריץ אותו. תיקייה שכבר אינה קיימת
// מוחלפת ב"כל התמונות" ({ folderMissing: true }).
window.applyGallerySearch = async function(search = {}) {
    const state = window.state;
    const filters = search && typeof search.filters === 'object' && search.filters ? search.filters : {};
    let folderId = window.safeRecordId(filters.folderId) || 'all';
    let folderMissing = false;
    if (folderId !== 'favorites' && !state.folders.some(folder => window.safeRecordId(folder.id) === folderId)) {
        folderMissing = folderId !== 'all';
        folderId = 'all';
    }
    const year = Number(filters.hebrewYear) || 0;
    state.hebrewYearFilter = year >= 5000 && year < 7000 ? String(year) : '';
    state.hebrewMonthFilter = HEBREW_MONTH_ORDER.includes(filters.hebrewMonth) ? filters.hebrewMonth : '';
    const range = normalizeDateRange({ from: filters.dateFrom, to: filters.dateTo });
    state.dateRangeFrom = range.from;
    state.dateRangeTo = range.to;
    state.mediaTypeFilter = MEDIA_TYPE_FILTERS.includes(filters.mediaType) ? filters.mediaType : '';
    state.videoLengthFilter = state.mediaTypeFilter === 'video' ? normalizeVideoLength(filters.videoLength) : '';
    state.orientationFilter = MEDIA_ORIENTATIONS.includes(filters.orientation) ? filters.orientation : '';
    syncMediaTypeSelect();
    syncVideoLengthSelect();
    syncOrientationSelect();
    // הגלריה מסננת לפי תגית סצנה אחת; תגית שאינה בטקסונומיה אינה מסננת.
    state.sceneTagFilter = (Array.isArray(filters.tags) ? filters.tags : []).find(isSceneTagId) || '';
    const query = String(search?.query || '');
    state.searchQuery = query;
    const input = document.getElementById('searchInput');
    if (input) input.value = query;
    state.tempSearchResults = null;
    document.getElementById('tempSearchBanner')?.classList.add('hidden');
    if (window.safeRecordId(state.activeFolderId) !== folderId) {
        await setActiveFolder(folderId);
    } else {
        window.renderFolders();
        window.renderImages();
    }
    if ((query || window.hasActiveGalleryFilters()) && state.imagesHasMore) {
        window.loadAllImagesForSearch?.()?.catch(error => console.warn('Saved search autoload failed:', error));
    }
    return { folderMissing };
};

// --- סינון לפי סוג הרגע (תגיות הסצנה) ---
// תגית אחת בכל פעם; לחיצה על התגית הפעילה, או על "כל הרגעים", מבטלת את הסינון.
// כמו בוררי התאריך, סינון פעיל בתיקייה שטרם נטענה כולה מושך את שאר העמודים.
function activeSceneTag() {
    return isSceneTagId(window.state.sceneTagFilter) ? window.state.sceneTagFilter : '';
}

window.hasActiveSceneFilter = function() {
    return Boolean(activeSceneTag());
};

window.setGallerySceneTag = function(value) {
    const next = isSceneTagId(value) && value !== activeSceneTag() ? value : '';
    window.state.sceneTagFilter = next;
    window.renderImages();
    if (next && window.state.imagesHasMore) {
        window.loadAllImagesForSearch?.()?.catch(error => console.warn('Scene filter autoload failed:', error));
    }
    window.noteGallerySearchChange?.();
};

// ההכרזה לקוראי מסך נכתבת רק כשהסינון השתנה, לא בכל ציור.
let announcedSceneTag = null;
function announceSceneFilter(count) {
    const status = document.getElementById('gallerySceneFilterStatus');
    const active = activeSceneTag();
    if (!status || announcedSceneTag === active) return;
    const first = announcedSceneTag === null;
    announcedSceneTag = active;
    if (first && !active) return;
    status.textContent = active ? `מוצגים ${count} פריטים מסוג ${sceneTagLabel(active)}` : 'מוצגים כל הרגעים';
}

function getFilteredSortedImages() {
    const scoped = scopedGalleryImages();
    let filtered = scoped;
    const root = window.state.photographerRoot;
    if (root) {
        const folders = new Set((window.state.folders || []).filter(folder => folder.driveRootFolderId === root).map(folder => folder.id));
        folders.add('drivefolder_' + root);
        filtered = filtered.filter(image => image.driveRootFolderId === root || (!image.driveRootFolderId && folders.has(image.folderId)));
    }
    const hebrewFilters = activeHebrewFilters();
    if (hebrewFilters.year || hebrewFilters.month) {
        filtered = filtered.filter(img => matchesHebrewFilters(img, hebrewFilters));
    }
    // הטווח נבדק על אותו יום שהכרטיס מציג (יום הצילום, ובלעדיו יום ההעלאה).
    const rangeBounds = dateRangeBounds(activeDateRange());
    if (rangeBounds.fromKey || rangeBounds.toKey) {
        filtered = filtered.filter(img => dateKeyInRange(captureDateKey(img), rangeBounds));
    }
    const mediaType = activeMediaTypeFilter();
    if (mediaType) {
        filtered = filtered.filter(img => (mediaType === 'video') === Boolean(window.isVideoRecord(img)));
    }
    const sceneTag = activeSceneTag();
    if (sceneTag) filtered = filtered.filter(img => recordHasSceneTag(img, sceneTag));
    if (window.state.searchQuery) {
        const q = window.state.searchQuery.toLowerCase();
        filtered = filtered.filter(img => {
            const folderName = window.state.folders.find(folder => folder.id === img.folderId)?.name || '';
            // הכיתוב והתגיות נשמרו ברשומה בזמן ההעלאה, ולכן החיפוש בהם מיידי
            // ואינו פונה ל־AI.
            return [
                img.title,
                img.date,
                mediaDateInfo(img).hebrewText,
                folderName,
                img.uploadedByName,
                img.originalFolderName,
                descriptionSearchText(img)
            ].some(value => String(value || '').toLowerCase().includes(q));
        });
    }
    // אורך הסרטון והכיוון אחרונים, ובמעבר אחד: המונים של "אורך לא ידוע"
    // ו"בלי מידות" סופרים רק פריטים שהיו מוצגים לולא הסינון שלהם — כלומר
    // שעוברים את כל השאר, כולל זה של השני. סרטון לרוחב שהכיוון מסתיר אינו
    // נכנס ל-videoLengthUnknown, ולכן גם אינו נבדק ברשת (renderVideoLengthNote).
    // פריט ששניהם חסרים לו אינו נספר באף אחד: גם אורך שיימצא לא יציג אותו.
    const videoLength = activeVideoLengthFilter();
    const orientation = activeOrientationFilter();
    videoLengthUnknown = [];
    orientationUnknownCount = 0;
    if (videoLength || orientation) {
        filtered = filtered.filter(img => {
            if (videoLength && !window.isVideoRecord(img)) return false;
            const bucket = videoLength ? videoLengthBucket(videoDuration(img)) : '';
            const lengthMatches = !videoLength || bucket === videoLength;
            const shape = orientation ? mediaOrientation(img) : '';
            const orientationMatches = !orientation || shape === orientation;
            if (videoLength && !bucket && orientationMatches) videoLengthUnknown.push(img);
            if (orientation && !shape && lengthMatches) orientationUnknownCount += 1;
            return lengthMatches && orientationMatches;
        });
    }
    return sortGalleryItems(filtered, scoped);
}

// המיון לפי תאריך הוא לפי רגע הצילום (takenAt), ובשוויון — או כשאין —
// לפי זמן ההעלאה. משמש גם את רשימת הדפדוף של קישור ישיר לפריט. במיון
// האקראי scope הוא כל הפריטים שלפני הסינון (ראו למטה).
function sortGalleryItems(items, scope = items) {
    const sort = activeGallerySort();
    if (sort === 'manual') {
        // מצב הסידור של המנהל (manual-order-ui.js) מחזיק סדר עבודה שטרם נשמר.
        const arranged = window.galleryArrangeOrder?.(items);
        if (arranged) return arranged;
        // מדורגים לפי order, ואחריהם הלא מדורגים מהישן לחדש.
        return sortByManualRank(items, compareCaptureAsc);
    }
    if (sort === 'oldest') {
        items.sort(compareCaptureAsc);
    } else if (sort === 'name') {
        items.sort((a, b) => String(a.title || '').localeCompare(String(b.title || ''), 'he'));
    } else if (sort === 'random') {
        // כל התיקייה מדורגת לפני הסינון, כדי שביטול סינון לא ידחוף את מה
        // שהיה מסונן אל סוף הסדר.
        const orderScope = randomOrderScope();
        randomGalleryOrder.include(scope, orderScope);
        return randomGalleryOrder.order(items, orderScope);
    } else {
        items.sort(compareCaptureDesc);
    }
    return items;
}

// „עודכן” ברצועת הכניסה נועד לומר שהארכיון חי, ולכן ימים אחרונים מוצגים
// במילים ורק אחר כך בתאריך.
function formatArchiveUpdate(timestamp) {
    if (!Number.isFinite(timestamp) || timestamp <= 0) return '—';
    const startOfDay = value => new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime();
    const updated = new Date(timestamp);
    const dayDifference = Math.round((startOfDay(new Date()) - startOfDay(updated)) / 86400000);
    if (dayDifference <= 0) return 'היום';
    if (dayDifference === 1) return 'אתמול';
    if (dayDifference < 7) return `לפני ${dayDifference} ימים`;
    return updated.toLocaleDateString('he-IL', { day: 'numeric', month: 'short' });
}

// נתוני רצועת הכניסה: מה יש בארכיון ומתי התעדכן לאחרונה.
function renderArchiveEntryFacts(eventCount, mediaCount) {
    const eventCountEl = document.getElementById('heroEventCount');
    const mediaCountEl = document.getElementById('heroMediaCount');
    const updatedEl = document.getElementById('heroUpdatedAt');
    const formatCount = value => Number(value).toLocaleString('he-IL');
    // המונים עולים בהדרגה אל הערך; בלי המודול המשותף הם פשוט נכתבים.
    if (eventCountEl) {
        if (window.animateCounter) window.animateCounter(eventCountEl, eventCount, formatCount);
        else eventCountEl.textContent = formatCount(eventCount);
    }
    if (mediaCountEl) {
        if (window.animateCounter) window.animateCounter(mediaCountEl, mediaCount, formatCount);
        else mediaCountEl.textContent = formatCount(mediaCount);
    }
    if (updatedEl) {
        const latest = latestImagesSource().reduce(
            (newest, item) => Math.max(newest, Number(item?.createdAt) || 0),
            0
        );
        updatedEl.textContent = formatArchiveUpdate(latest);
    }
}

// החדשות ביותר בכל הארכיון מגיעות משאילתת limit קטנה (state.latestImages);
// בלעדיה — ממה שטעון, כמו בדף הניהול.
function latestImagesSource() {
    return window.state.latestImages?.length ? window.state.latestImages : (window.state.images || []);
}

// מעגל התמונות שבראש הדף: תמונות אקראיות מכל מה שנטען בביקור (מספרן לפי
// רוחב המסך, heroMosaicLimit), ואריח אחד מתחלף מדי כמה שניות בתמונה אקראית אחרת (hero-mosaic.js).
// האריחים שכבר מוצגים נשמרים בין רינדורים, כדי שהפסיפס לא יהבהב.
function heroMosaicPool() {
    return mergeHeroPool([
        window.state.latestImages || [],
        window.state.images || [],
        window.getAllLoadedImages?.() || [],
    ]);
}

const heroLimit = () => heroMosaicLimit({ width: window.innerWidth, saveData: Boolean(navigator?.connection?.saveData) });

function heroTileUrl(item) {
    return pickCardSource(item, window.safeImageUrl).url || '';
}

const heroTileUsable = item => Boolean(window.safeRecordId(item?.id) && heroTileUrl(item));

function heroTileImageHtml(item, index) {
    const { loading, fetchPriority } = heroTileLoading(index);
    return `<img src="${window.escapeHtml(heroTileUrl(item))}" alt="" loading="${loading}" fetchpriority="${fetchPriority}" decoding="async" onerror="this.parentElement.remove()">`;
}

function currentHeroIds(mosaic) {
    return Array.from(mosaic.children || []).map(tile => tile.dataset?.heroId).filter(Boolean);
}

function renderHeroMosaic() {
    const mosaic = document.getElementById('heroMosaic');
    if (!mosaic) return;
    const shown = currentHeroIds(mosaic);
    const tiles = fillHeroTiles(shown.length ? shown : preparedHeroIds(), heroMosaicPool(), { limit: heroLimit(), usable: heroTileUsable });
    const key = tiles.map(item => window.safeRecordId(item.id)).join('|');
    if (mosaic.dataset.mosaicKey !== key) {
        mosaic.dataset.mosaicKey = key;
        // המעגל תמיד בראש הדף, ולכן התמונות אינן עצלות; הראשונה עומדת בחזית
        // בכניסה ויורדת בעדיפות גבוהה (first-load.js).
        mosaic.innerHTML = tiles.map((item, index) =>
            `<span style="--tile-index:${index}" data-hero-id="${window.escapeHtml(window.safeRecordId(item.id))}">${heroTileImageHtml(item, index)}</span>`
        ).join('');
        // התמונות מתחלקות במעגל לפי המספר שלהן (hakafot.css).
        mosaic.style?.setProperty?.('--tile-count', String(tiles.length));
    }
    startHeroMosaicRotation();
    if (tiles.length) scheduleNextHeroMosaic();
}

function preparedHeroIds() {
    try {
        return parsePreparedHeroIds(localStorage.getItem(HERO_NEXT_STORAGE_KEY));
    } catch {
        return [];
    }
}

// מכין ברקע את הפסיפס של הכניסה הבאה (hero-mosaic.js), פעם אחת בכל טעינה של
// הדף ורק אחרי שהתמונות שעל המסך ירדו. בחיסכון בנתונים לא יורד דבר מראש.
let heroPrepareScheduled = false;
function scheduleNextHeroMosaic() {
    if (heroPrepareScheduled || navigator?.connection?.saveData) return;
    heroPrepareScheduled = true;
    const run = () => {
        const mosaic = document.getElementById('heroMosaic');
        if (!mosaic) return;
        const picked = pickRandomHeroItems(heroMosaicPool(), heroLimit(), {
            exclude: new Set(currentHeroIds(mosaic)), usable: heroTileUsable
        });
        Promise.all(picked.map(item => new Promise(resolve => {
            const image = new Image();
            image.fetchPriority = 'low';
            image.onload = () => resolve(window.safeRecordId(item.id));
            image.onerror = () => resolve('');
            image.src = heroTileUrl(item);
        }))).then(ids => {
            const ready = ids.filter(Boolean);
            if (ready.length) localStorage.setItem(HERO_NEXT_STORAGE_KEY, JSON.stringify(ready));
        }).catch(() => { /* אחסון חסום: הכניסה הבאה בוחרת באקראי */ });
    };
    const wait = () => setTimeout(run, HERO_PREPARE_DELAY_MS)?.unref?.();
    if (document.readyState === 'complete') wait();
    else window.addEventListener?.('load', wait, { once: true });
}

let heroRotationTimer = null;
let heroLastSwapSlot = -1;
let heroSwapBusy = false;

const prefersReducedMotion = () => motionIsCalm();

// לחיצה על תמונה במעגל פותחת אותה, והדפדוף הוא בין התמונות שבמעגל.
window.openHeroTile = function(id) {
    const mosaic = document.getElementById('heroMosaic');
    const pool = new Map(heroMosaicPool().map(item => [window.safeRecordId(item.id), item]));
    const items = mosaic ? currentHeroIds(mosaic).map(heroId => pool.get(heroId)).filter(Boolean) : [];
    if (items.length) openLightbox(id, items);
};

function swapHeroTile() {
    const mosaic = document.getElementById('heroMosaic');
    if (!mosaic || heroSwapBusy || document.hidden) return;
    const ids = currentHeroIds(mosaic);
    const swap = nextHeroSwap(ids, heroMosaicPool(), { lastSlot: heroLastSwapSlot, usable: heroTileUsable });
    if (!swap) return;
    const url = heroTileUrl(swap.item);
    const id = window.safeRecordId(swap.item.id);
    heroSwapBusy = true;
    // התמונה החדשה נטענת ברקע, ורק כשהיא מוכנה היא נכנסת בדעיכה מעל הישנה —
    // כך לעולם לא נראה אריח ריק באמצע ההחלפה.
    const preload = new Image();
    preload.decoding = 'async';
    preload.onload = () => {
        heroSwapBusy = false;
        const tile = mosaic.children?.[swap.slot];
        if (!tile || tile.dataset.heroId !== ids[swap.slot]) return;
        const next = document.createElement('img');
        next.src = url;
        next.alt = '';
        next.decoding = 'async';
        next.className = 'hero-tile-incoming';
        const previous = [...tile.querySelectorAll('img')];
        const finish = () => previous.forEach(img => img.remove());
        if (prefersReducedMotion()) {
            next.className = '';
            tile.append(next);
            finish();
        } else {
            next.addEventListener('animationend', () => { next.className = ''; finish(); }, { once: true });
            tile.append(next);
        }
        tile.dataset.heroId = id;
        heroLastSwapSlot = swap.slot;
        mosaic.dataset.mosaicKey = currentHeroIds(mosaic).join('|');
    };
    preload.onerror = () => { heroSwapBusy = false; };
    preload.src = url;
}

function startHeroMosaicRotation() {
    if (heroRotationTimer !== null) return;
    heroRotationTimer = window.setInterval(swapHeroTile, HERO_SWAP_INTERVAL_MS);
    // ב-Node (בבדיקות) הטיימר לא יחזיק את התהליך בחיים.
    heroRotationTimer?.unref?.();
}

const scrollToElement = target => target?.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' });

// „לכל האירועים” מוביל ישירות לבחירת האירוע — הצעד הראשון באתר.
window.enterArchive = function() {
    scrollToElement(document.querySelector('.collections-deck') || document.getElementById('photosGrid'));
};

// אל התמונות עצמן: אחרי בחירה בלוח הפקודות או ב"מה חדש".
window.scrollToGallery = function() {
    scrollToElement(document.getElementById('galleryStage'));
};

// „מה חדש”: כל הארכיון, מהחדש לישן, בלי מסננים שנשארו מהחיפוש הקודם.
window.showLatestMedia = function() {
    window.clearGalleryFilters();
    setActiveFolder('all');
    window.setGallerySort('newest');
    window.scrollToGallery();
};

// התאריך שבכותרת האירוע: תאריך האירוע שהוזן, בעברית ובלועזית; בלעדיו —
// טווח ימי הצילום של הפריטים שנטענו; ובלי שניהם — כותרת הארכיון.
function eventHeaderDate(folder, media) {
    const eventKey = /^\d{4}-\d{2}-\d{2}$/.test(String(folder?.eventDate || '')) ? folder.eventDate : '';
    if (eventKey) {
        const hebrew = formatHebrewDate(hebrewDateFromDateKey(eventKey));
        return hebrew ? `${hebrew} · ${formatDateKey(eventKey)}` : formatDateKey(eventKey);
    }
    if (folder?.eventDate) return window.formatDate(folder.eventDate) || String(folder.eventDate);
    const keys = (media || []).filter(hasCaptureDate).map(captureDateKey).filter(Boolean).sort();
    if (keys.length) {
        const first = formatHebrewDate(hebrewDateFromDateKey(keys[0]));
        const last = formatHebrewDate(hebrewDateFromDateKey(keys[keys.length - 1]));
        return first === last ? `צולם ב${first}` : `צולם בין ${first} ל${last}`;
    }
    return 'ארכיון שמחת התורה';
}

// השורה שמתחת לשם התיקייה בכרטיס האירוע: תאריך האירוע בעברית כשהוזן.
function folderEventDateLabel(folder) {
    const key = String(folder?.eventDate || '');
    const hebrew = /^\d{4}-\d{2}-\d{2}$/.test(key) ? formatHebrewDate(hebrewDateFromDateKey(key)) : '';
    return hebrew || key;
}

// --- התצוגה המקדימה של תיקייה (folder-preview.js) ---
// התמונות מגיעות קודם ממה שכבר נטען בביקור. רק לתיקייה שעוד לא נטען ממנה
// דבר מתבקש העמוד הראשון שלה — אותו עמוד שלחיצה עליה הייתה מביאה, והוא
// נשמר במטמון של gallery-feed.js, כך שהלחיצה אחר כך אינה פונה שוב לרשת.
const folderPreviewLoads = new Map();

function folderPreviewFrames(folderId) {
    const lists = [window.state.latestImages || [], window.getLoadedFolderImages?.(folderId) || []];
    return pickFolderPreviewFrames(lists, folderId, { sanitize: window.safeImageUrl });
}

function loadFolderPreviewFrames(folderId) {
    const id = window.safeRecordId(folderId);
    // "כל הארכיון" והתיקייה הפעילה כבר בזיכרון; תיקייה ריקה — אין מה לבקש.
    if (!id || id === 'all' || id === window.safeRecordId(window.state.activeFolderId)) return [];
    const counts = window.state.folderCounts;
    if (counts && !(Number(counts[id]) > 0)) return [];
    if (typeof window.prefetchFolderImages !== 'function') return [];
    if (!folderPreviewLoads.has(id)) {
        const request = Promise.resolve(window.prefetchFolderImages(id))
            .then(items => pickFolderPreviewFrames([items], id, { sanitize: window.safeImageUrl }))
            .finally(() => folderPreviewLoads.delete(id));
        folderPreviewLoads.set(id, request);
    }
    return folderPreviewLoads.get(id);
}

function filterArchiveEvents() {
    const input = document.getElementById('eventFinder');
    const results = document.getElementById('eventMatches');
    const list = document.getElementById('folderList');
    if (!input || !results || !list) return;
    const words = foldHebrew(input.value).split(/\s+/).filter(Boolean);
    results.hidden = !words.length;
    list.hidden = Boolean(words.length);
    results.replaceChildren();
    if (!words.length) return;
    const tree = currentFolderTree();
    for (const [id, folder] of tree.byId) {
        const names = tree.ancestorsOf(id).map(parent => tree.get(parent).name);
        const path = [...names, folder.name].join(' › ');
        const foldedPath = foldHebrew(path);
        if (!words.every(word => foldedPath.includes(word))) continue;
        if (!folderIsShown(id)) continue;
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = path;
        button.onclick = () => {
            input.value = '';
            filterArchiveEvents();
            setActiveFolder(id);
            document.getElementById('searchInput')?.focus();
        };
        results.append(button);
    }
    if (!results.childElementCount) results.textContent = 'לא נמצאו תיקיות מתאימות';
}

document.getElementById('eventFinder')?.addEventListener('input', filterArchiveEvents);
const focusButton = document.getElementById('archiveFocus');
focusButton?.addEventListener('click', () => {
    const active = document.body.classList.toggle('archive-wide');
    focusButton.setAttribute('aria-pressed', String(active));
    focusButton.querySelector('span').textContent = active ? 'חזרה לאירועים' : 'רק תמונות';
    focusButton.scrollIntoView({ block: 'nearest' });
});

window._doRenderFolders = function() {
    if (typeof window.updateAdminOverview === 'function') window.updateAdminOverview();
    const folderList = document.getElementById('folderList'); if (!folderList) return;
    const isEditBlocked = window.state.isLocked && !window.state.isAdminLoggedIn;
    const folderParts = [];
    const favoriteCount = window.state.favorites.size;
    const profileFavoritesCount = document.getElementById('profileFavoritesCount');
    if (profileFavoritesCount) profileFavoritesCount.textContent = String(favoriteCount);

    // ברשימה רק התיקיות העליונות (ו"כל הארכיון"); תת־תיקיות מוצגות כשבבים
    // בכרטיס של ההורה ומעל הרשת כשההורה פתוח (gallery-folders.js). רשומה בלי
    // parentId — כל רשומה ישנה — עליונה, ולכן בלי תיקיות מקוננות הרשימה כמו היום.
    const tree = currentFolderTree();
    const allFolder = (window.state.folders || []).find(folder => window.safeRecordId(folder.id) === 'all');
    // כשנבחר צלם — רק התיקיות שלו, ותיקייה ריקה אינה מוצגת (gallery-folders.js,
    // folderIsShown).
    const folders = [...(allFolder ? [allFolder] : []), ...tree.roots.filter(folderIsShown).map(id => tree.get(id))];

    // מונה התיקיות בכותרת: כל התיקיות, גם המקוננות.
    const eventCount = tree.byId.size;
    // המונים מגיעים מהשרת בשאילתה אחת (GET /data/images/counts?by=folderId);
    // בלעדיהם — ממה שטעון בזיכרון, כמו בדף הניהול.
    const folderCounts = window.state.folderCounts;
    const mediaCount = folderCounts ? (Number(window.state.imagesTotal) || 0) : window.state.images.length;
    const folderTotalCount = document.getElementById('folderTotalCount');
    const folderMediaCount = document.getElementById('folderMediaCount');
    if (folderTotalCount) folderTotalCount.textContent = String(eventCount);
    if (folderMediaCount) folderMediaCount.textContent = String(mediaCount);
    renderArchiveEntryFacts(eventCount, mediaCount);
    renderHeroMosaic();
    const newSince = galleryNewSinceSummary();

    folders.forEach(folder => {
        const folderId = window.safeRecordId(folder.id);
        if (!folderId) return;
        const isActive = window.state.activeFolderId === folder.id;
        const canDeleteFolder = folderId !== 'all' && !isEditBlocked && (
            window.state.isSuperAdmin || (!folder.isDefault && !['1', '2', '3', '4'].includes(folderId))
        );
        const delBtn = canDeleteFolder ? `<button type="button" onclick="handleDeleteFolder(event, '${folderId}')" class="folder-card-action folder-card-delete" aria-label="מחיקת התיקייה ${window.escapeHtml(folder.name)}" title="מחיקת תיקייה"><i data-lucide="trash-2" class="w-4 h-4"></i></button>` : '';
        const eventBtn = folderId !== 'all' ? `<button type="button" onclick="openEventPage(event, '${folderId}')" data-event-folder="${folderId}" class="folder-card-action" aria-label="פתיחת עמוד האירוע ${window.escapeHtml(folder.name)}" title="עמוד האירוע"><i data-lucide="arrow-up-left" class="w-4 h-4"></i></button>` : '';
        // תיקייה עם תת־תיקיות: הפריטים שלה ועוד של כל הצאצאים, מהמונים שכבר
        // הגיעו מהשרת לכל תיקייה — בלי שאילתה נוספת.
        const count = folderId === 'all' && !activePhotographerRoot()
            ? (folderCounts ? mediaCount : window.state.images.length)
            : folderBadgeCount(folderId, folderCounts);
        // ברשימה רק תיקיות עליונות (שורשי העץ), ולכן בלי הזחה לפי העומק ב-Drive:
        // ההזחה צמצמה את מקום השם עד שנשבר אות־אות.

        const folderLabel = folderId === 'all' ? 'כל הארכיון' : window.escapeHtml(folder.name);
        const folderMeta = folderId === 'all'
            ? 'כל התמונות והסרטונים'
            : (folder.eventDate ? window.escapeHtml(folderEventDateLabel(folder)) : '');
        const folderIcon = folderId === 'all' ? 'layout-grid' : window.safeIconName(folder.icon);
        // תמונת השער שמנהל בחר, מעל הסמל; בלעדיה (או כשנמחקה) — הסמל כמו היום.
        const coverHtml = folderId === 'all' ? '' : folderCoverHtml(folder);
        // בלי תמונת שער: תמונה מהאירוע שכבר נטענה בביקור, באותה תצוגה קטנה
        // של הכרטיסים. אין כזו — הכרטיס נשאר עם אריג החוטים והסמל.
        const autoCover = folderId === 'all' || coverHtml ? '' : folderPreviewFrames(folderId)[0]?.url || '';
        const autoHtml = autoCover ? `<img class="collection-card-auto" src="${window.escapeHtml(autoCover)}" alt="" loading="lazy" decoding="async" onerror="this.remove()">` : '';
        const childrenHtml = folderId === 'all' ? '' : subfolderChipsHtml(folderId);
        // "חדש": בתיקייה יש פריט שנוסף מאז הביקור הקודם; "כל הארכיון" — בכל תיקייה שהיא.
        const isNewFolder = folderId === 'all' ? newSince.count > 0 : folderHasNew(folderId, newSince.folderIds);
        const newBadge = isNewFolder ? '<span class="new-since-badge" title="נוספו פריטים מאז הביקור הקודם שלך">חדש</span>' : '';
        folderParts.push(`
            <article class="folder-row collection-card group ${isActive ? 'is-active' : ''}" data-folder-id="${folderId}">
                <button type="button" onclick="setActiveFolder('${folderId}')" class="folder-button collection-card-main" ${isActive ? 'aria-current="page"' : ''}>
                    <span class="collection-card-icon${coverHtml ? ' has-cover' : ''}" aria-hidden="true"><i data-lucide="${folderIcon}" class="w-5 h-5"></i>${coverHtml}${autoHtml}</span>
                    <span class="collection-card-content">
                        <strong class="collection-card-title">${folderLabel}</strong>
                        ${folderMeta ? `<span class="collection-card-meta">${folderMeta}</span>` : ''}
                    </span>
                    <span class="folder-count collection-card-count"><strong>${count}</strong><small>פריטים</small></span>
                    ${newBadge}
                </button>
                ${childrenHtml}
                <div class="collection-card-actions">${eventBtn}${delBtn}</div>
                <span class="collection-card-active-label" aria-hidden="true"><i data-lucide="check" class="w-3 h-3"></i> נבחר</span>
            </article>`);
    });
    // צלם שנבחר ואין לו אף תיקייה עם פריטים: הודעה במקום רשימה ריקה.
    if (activePhotographerRoot() && !folderParts.some(part => !part.includes('data-folder-id="all"'))) {
        folderParts.push('<p class="folder-photographer-empty" role="status">אין תיקיות של הצלם שנבחר.</p>');
    }
    folderList.innerHTML = folderParts.join('');
    filterArchiveEvents();
    window.scheduleIconRefresh(folderList);
    renderFolderContext();
    syncManualSortOption();
    // שערים שהתמונה שלהם עוד לא נטענה בביקור — בקשה אחת לכולם.
    requestMissingCovers(() => window.renderFolders());
    // התצוגה המקדימה של התיקייה שתחת העכבר עוברת לכרטיס החדש שלה.
    folderList.__folderHoverPreview?.refresh();
}

// הגלריה מרונדרת במנות. המנה הראשונה נבנית מיד, וכל מנה נוספת מצטרפת רק
// כשהזקיף שבסוף הרשת מתקרב למסך. הרשימה המסוננת והממוינת נשמרת במלואה —
// ממנה ניזונה גם התצוגה המלאה — ורק הכרטיסים עצמם נבנים בעצלות. בספרייה
// של אלפי פריטים בניית כל הרשת בבת אחת, ומנוע האייקונים שרץ עליה אחר כך,
// הייתה העבודה היקרה ביותר בדף.
const GALLERY_FIRST_BATCH = 48;
const GALLERY_PAGE_SIZE = 48;
// הזקיף מבקש את המנה הבאה הרבה לפני שהמשתמש מגיע אליו, כדי שהגלילה תהיה רציפה.
const GALLERY_SENTINEL_RANGE = 900;
const GALLERY_SENTINEL_MARGIN = `${GALLERY_SENTINEL_RANGE}px 0px`;
let galleryPageItems = [];
let galleryRenderedCards = [];
let galleryViewSignature = null;
let galleryPageObserver = null;
let galleryCloudRequest = null;
let galleryCloudStalledAt = -1;
// מעבר לתצוגה אחרת מסומן כאן, והגלילה לראש הרשת מתבצעת בציור הראשון שיש
// בו כרטיסים — תיקייה שנטענת מהענן מוצגת קודם ריקה („טוען…”).
let galleryRevealPending = false;
// על אילו נתונים חושבה galleryPageItems. הציור מושהה ב-50ms אחרי כל שינוי,
// ובינתיים הזקיף עלול לחשוב שהכול כבר מוצג ולבקש עמוד מהענן לשווא.
let galleryPageSource = null;
// ציור שהתבקש (renderImages) וטרם רץ.
let galleryRenderPending = false;

// מה מגדיר „תצוגה”: תיקייה, חיפוש, מיון וסינון זמני. כל עוד אלה לא השתנו,
// רינדור מחדש הוא עדכון נתונים — תמונה חדשה, לב שנלחץ, חזרה ללשונית — ואז
// מספר הכרטיסים שכבר הוצגו נשמר, כדי שהדף לא יתקצר מתחת לגלילה של המשתמש.
// שינוי של אחד מהם מחזיר את הרשת למנה הראשונה.
// "ערבב מחדש" מחליף את הזרע, ולכן גם הוא תצוגה חדשה.
function currentViewSignature() {
    return [window.state.activeFolderId, window.state.searchQuery, window.state.gallerySort, window.state.tempSearchResults, activePhotographerRoot(),
        window.state.hebrewYearFilter || '', window.state.hebrewMonthFilter || '', activeSceneTag(), window.state.mediaTypeFilter || '',
        activeOrientationFilter(), activeDateRange().from, activeDateRange().to, activeVideoLengthFilter(),
        window.state.gallerySort === 'random' ? randomGalleryOrder.seed : 0];
}

function sameViewSignature(first, second) {
    return Array.isArray(first) && Array.isArray(second)
        && first.length === second.length
        && first.every((value, index) => value === second[index]);
}

function galleryEditBlocked() {
    return window.state.isLocked && !window.state.isAdminLoggedIn;
}

window._doRenderImages = function() {
    if (typeof window.updateAdminOverview === 'function') window.updateAdminOverview();
    const grid = document.getElementById('photosGrid'); const emptyState = document.getElementById('emptyState');
    if (!grid || !emptyState) return;
    const signature = currentViewSignature();
    const sameView = sameViewSignature(signature, galleryViewSignature);
    const hadView = galleryViewSignature !== null;
    // העוגן נרשם לפני כל שינוי בדף — גם הפסיפס שמעל הרשת נבנה מחדש כשמגיעה
    // תמונה חדשה, ותמונותיו העצלות מקטינות אותו עד שהן נטענות.
    const anchor = sameView ? captureGalleryScrollAnchor() : null;
    renderHeroMosaic();
    galleryViewSignature = signature;
    if (!sameView) galleryCloudStalledAt = -1;
    if (!sameView && hadView) galleryRevealPending = true;
    // פריט בלי מזהה אינו מקבל כרטיס, ולכן אינו נספר — כך המספור ומיקום
    // הכרטיס ברשת נשארים חופפים.
    galleryPageItems = getFilteredSortedImages().filter(item => window.safeRecordId(item.id));
    const scoped = scopedGalleryImages();
    renderHebrewDateFilters(scoped);
    renderDateRangeControl(scoped);
    syncVideoLengthSelect();
    renderSceneFilterChips(document.getElementById('gallerySceneFilter'), scoped, activeSceneTag());
    announceSceneFilter(galleryPageItems.length);
    // ציר הזמן העברי (gallery-timeline-ui.js) נבנה מאותה רשימה בדיוק.
    window.updateGalleryTimeline?.(galleryPageItems);
    renderOrientationNote();
    renderVideoLengthNote();
    // המונה שעל "סינון" ושבבי המסננים הפעילים (gallery-filter-panel.js).
    window.syncGalleryFilterPanel?.(galleryPageItems.length);
    // renderDateRangeControl מיקם את החלונית הפתוחה לפני שציר הזמן הופיע או
    // נעלם (במסך רחב הוא עמודה שלישית — הגלריה משנה את רוחבה, הסרגל נשבר
    // אחרת והכפתור זז) ולפני שבורר האורך נוסף לסרגל. מיקום לפי הפריסה הקודמת
    // היה משאיר אותה חורגת מהקצה השמאלי, עם גלילה אופקית — ולכן היא נמדדת
    // שוב כאן, כשהפריסה כבר סופית.
    placeOpenDateRangePanel();
    galleryPageSource = { images: window.state.images, length: window.state.images?.length || 0 };
    galleryRenderPending = false;

    const imageCounter = document.getElementById('imageCounter');
    if (imageCounter) { imageCounter.classList.remove('hidden'); imageCounter.textContent = galleryCounterLabel(galleryPageItems.length); }

    if (galleryPageItems.length === 0) {
        grid.innerHTML = ''; galleryRenderedCards = [];
        grid.classList.add('hidden');
        // בזמן טעינת תיקייה אין עדיין מה להציג — וגם לא "אין פריטים".
        const loading = Boolean(window.state.imagesLoading);
        describeEmptyGallery();
        emptyState.classList.toggle('hidden', loading); emptyState.classList.toggle('flex', !loading);
        updateGalleryLoadMore();
        window.noteGalleryRendered?.();
        return;
    }
    grid.classList.remove('hidden'); emptyState.classList.add('hidden'); emptyState.classList.remove('flex');
    // בלי IntersectionObserver אין מי שיבקש את המנה הבאה, ולכן נבנה הכול.
    const keep = typeof IntersectionObserver !== 'function'
        ? Infinity
        : (sameView ? Math.max(GALLERY_FIRST_BATCH, galleryRenderedCards.length) : GALLERY_FIRST_BATCH);
    const headRebuilt = syncGalleryCards(grid, galleryPageItems.slice(0, Math.min(keep, galleryPageItems.length)));
    if (headRebuilt) prioritizeAboveFoldCards();
    if (galleryRevealPending) {
        galleryRevealPending = false;
        revealGalleryStart(grid);
    } else if (sameView) {
        restoreGalleryScrollAnchor(anchor);
    }
    updateGalleryLoadMore();
    // זיכרון הגלילה (gallery-navigation-ui.js): חזרה מאלבום של אדם למקום בגלריה.
    window.noteGalleryRendered?.();
};

// השורה הראשונה של הרשת, כשהיא בתוך המסך, יורדת מיד ובעדיפות גבוהה; כל
// השאר נשארים עצלים. הכרטיסים נבנים עם loading="lazy" (המרקאפ שמושווה אינו
// תלוי במיקום), והתמונות שבשורה מתעדכנות כאן לפני שהדפדפן התחיל להוריד
// אותן. רץ רק כשנבנה כרטיס חדש בראש הרשת — הקריאה של המיקומים מחייבת layout,
// ורינדור שלא נגע בראש הרשת אינו צריך אותה.
function prioritizeAboveFoldCards() {
    const cards = galleryRenderedCards.slice(0, MAX_EAGER_CARDS).map(card => card.node).filter(node => node?.isConnected);
    if (!cards.length || typeof cards[0].getBoundingClientRect !== 'function') return;
    const count = aboveFoldCardCount(cards.map(node => node.getBoundingClientRect()), window.innerHeight);
    for (const node of cards.slice(0, count)) {
        const image = node.querySelector('img.gallery-card-img');
        if (!image) continue;
        image.loading = 'eager';
        image.fetchPriority = 'high';
    }
}

// הכיתוב שליד סרגל הכלים: כמה מוצג, וכמה יש בתיקייה כשלא הכול נטען עדיין.
function galleryCounterLabel(shownCount) {
    const state = window.state;
    if (state.imagesLoading && shownCount === 0) return 'טוען…';
    if (state.tempSearchResults !== null || !state.imagesHasMore) return `${shownCount} פריטים`;
    if (state.searchQuery || window.hasActiveGalleryFilters?.()) return `${shownCount} פריטים · מחפש גם בפריטים ישנים…`;
    const total = galleryFolderTotal();
    return total > shownCount ? `${shownCount} מתוך ${total} פריטים` : `${shownCount} פריטים`;
}

// כמה פריטים יש בתיקייה הפעילה לפי המונים שבשרת; בלעדיהם — מה שטעון.
function galleryFolderTotal() {
    const state = window.state;
    const folderId = window.safeRecordId(state.activeFolderId);
    if (folderId === 'favorites') return state.favorites.size;
    if (!state.folderCounts) return state.images.length;
    return folderId === 'all' ? (Number(state.imagesTotal) || 0) : (Number(state.folderCounts[folderId]) || 0);
}

// מעבר לתצוגה אחרת (תיקייה, חיפוש, מיון) כשהמשתמש גלל עמוק לתוך הרשת: הרשת
// מתחילה מחדש במנה הראשונה, ולכן גוללים לראשה. אחרת המשתמש נשאר מתחת לסוף
// המנה, הזקיף נראה מיד, ומנה אחר מנה נבנות בלי שראה את תחילת התצוגה.
function revealGalleryStart(grid) {
    if (typeof grid.getBoundingClientRect !== 'function' || typeof grid.scrollIntoView !== 'function') return;
    if (grid.getBoundingClientRect().top < 0) grid.scrollIntoView({ block: 'start', behavior: 'instant' });
}

// עוגן הגלילה של הדפדפן אינו מספיק ברשת: תמונה חדשה בראש הרשימה מזיזה כל
// כרטיס תא אחד קדימה, וכרטיס שבסוף שורה יורד לשורה הבאה. לכן לפני רינדור
// מחדש באותה תצוגה נרשם הכרטיס הראשון שנראה בראש המסך, ואחריו הגלילה
// מתוקנת בדיוק בהפרש שבו הוא זז. בראש הדף אין תיקון — שם רוצים לראות את
// התמונה החדשה.
function captureGalleryScrollAnchor() {
    if (!(window.scrollY > 0) || typeof window.scrollBy !== 'function') return null;
    for (const card of galleryRenderedCards) {
        const node = card.node;
        if (!node?.isConnected || typeof node.getBoundingClientRect !== 'function') continue;
        const top = node.getBoundingClientRect().top;
        if (top >= 0) return { node, top };
    }
    return null;
}

function restoreGalleryScrollAnchor(anchor) {
    if (!anchor || !anchor.node.isConnected) return;
    const delta = anchor.node.getBoundingClientRect().top - anchor.top;
    if (Math.abs(delta) >= 1) window.scrollBy({ top: delta, left: 0, behavior: 'instant' });
}

// מיישם את רשימת הפריטים על הרשת לפי מזהה, בשינויים מינימליים: פריט שכבר
// מוצג ושהמרקאפ שלו לא השתנה שומר את אותו אלמנט ב-DOM — רק מספרו ומיקומו
// מתעדכנים — ולכן התמונה שבו אינה נטענת מחדש, אנימציית הכניסה אינה רצה שוב,
// ועוגן הגלילה של הדפדפן נשמר גם כשתמונה חדשה נכנסת בראש הרשימה. כרטיס
// שהשתנה (לב, בחירה) נבנה מחדש במקומו, פריט חדש מקבל כרטיס במקום הנכון,
// ומה שאינו ברשימה עוד מוסר. רענון שלא שינה דבר אינו נוגע בדף כלל.
function syncGalleryCards(grid, items) {
    const isEditBlocked = galleryEditBlocked();
    const previous = new Map(galleryRenderedCards.map(card => [card.id, card]));
    const next = [];
    // האם נבנה כרטיס חדש בראש הרשת — שם אולי צריך להעלות עדיפות (ראו
    // prioritizeAboveFoldCards). כרטיס שנשמר כפי שהיה כבר קיבל את שלו.
    let headRebuilt = false;
    items.forEach((img, index) => {
        const id = window.safeRecordId(img.id);
        const html = buildGalleryCard(img, isEditBlocked);
        const known = previous.get(id);
        previous.delete(id);
        let node = known && known.html === html && known.node.isConnected ? known.node : null;
        if (!node) {
            // היחס שנמדד מהתמונה (handleCardImageLoad) אינו במרקאפ, ולכן עובר
            // לכרטיס החדש. בלעדיו לב או בחירה היו מחזירים את הכרטיס ל-4:3 עד
            // שהתמונה נטענת שוב, ושורת הפסיפס הייתה קופצת. תמונה שהתחלפה מתקנת
            // אותו שוב כשהיא נטענת.
            const measuredRatio = known?.node.style.getPropertyValue('--media-ratio') || '';
            known?.node.remove();
            node = insertGalleryCard(grid, html, grid.children[index] || null);
            if (measuredRatio) node.style.setProperty('--media-ratio', measuredRatio.trim());
            window.scheduleIconRefresh(node);
            if (index < MAX_EAGER_CARDS) headRebuilt = true;
        } else if (grid.children[index] !== node) {
            grid.insertBefore(node, grid.children[index] || null);
        }
        placeGalleryCard(node, index);
        next.push({ id, html, node });
    });
    for (const stale of previous.values()) stale.node.remove();
    while (grid.children.length > items.length) grid.lastElementChild.remove();
    galleryRenderedCards = next;
    return headRebuilt;
}

// מוסיפה מנה שלמה בסוף הרשת בפעולת DOM אחת, ומרעננת אייקונים רק על מה שנוסף.
function appendGalleryCards(grid, items, startIndex) {
    const isEditBlocked = galleryEditBlocked();
    const cards = items.map(img => ({ id: window.safeRecordId(img.id), html: buildGalleryCard(img, isEditBlocked), node: null }));
    const firstNewCard = grid.children.length;
    grid.insertAdjacentHTML('beforeend', cards.map(card => card.html).join(''));
    cards.forEach((card, offset) => {
        card.node = grid.children[firstNewCard + offset];
        placeGalleryCard(card.node, startIndex + offset);
        window.scheduleIconRefresh(card.node);
    });
    galleryRenderedCards = galleryRenderedCards.concat(cards);
}

function insertGalleryCard(grid, html, before) {
    if (before) {
        before.insertAdjacentHTML('beforebegin', html);
        return before.previousElementSibling;
    }
    grid.insertAdjacentHTML('beforeend', html);
    return grid.lastElementChild;
}

// המספר ומיקום הכרטיס ברשת אינם חלק מהמרקאפ שמושווה: הם נכתבים על האלמנט
// עצמו, ולכן תמונה חדשה בראש הרשימה מזיזה את שאר הכרטיסים בלי לבנותם מחדש.
// ההשהיה של אנימציית הכניסה נמדדת מתחילת המנה, כדי שכל מנה תעלה בהדרגה משלה.
function placeGalleryCard(node, index) {
    node.style.setProperty('--card-index', String(Math.min(index % GALLERY_PAGE_SIZE, 12)));
    const number = node.querySelector('.gallery-number');
    if (number) number.textContent = String(index + 1).padStart(2, '0');
    placeDateGroupLabel(node, index);
}

// קיבוץ לפי חודש הצילום: במיון לפי תאריך, הכרטיס הראשון של כל חודש עברי
// מקבל תווית "תשרי תשפ״ז". התווית תלויה בשכן, ולכן — כמו המספר — היא נכתבת
// על האלמנט ואינה חלק מהמרקאפ שמושווה.
// המפתח זהה לזה של ציר הזמן העברי (gallery-timeline.js), כדי שהתווית והחודש
// המסומן בציר יסכימו תמיד.
function dateGroupKey(item) {
    return timelineMonthKey(item ? hebrewDateFromDateKey(captureDateKey(item)) : null);
}

function placeDateGroupLabel(node, index) {
    const label = node.querySelector('.gallery-date-group');
    if (!label) return;
    const item = galleryPageItems[index];
    const byDate = ['newest', 'oldest'].includes(activeGallerySort());
    const key = dateGroupKey(item);
    const starts = Boolean(byDate && key && (index === 0 || dateGroupKey(galleryPageItems[index - 1]) !== key));
    label.hidden = !starts;
    label.textContent = starts ? formatHebrewMonthYear(hebrewDateFromDateKey(captureDateKey(item))) : '';
}

// תמונה שסובבה או נחתכה (media-edit.js): כשהתצוגות כבר נוצרו מהעריכה הן מוצגות
// כרגיל, אבל בלי נפילה אל המקור — הוא אינו ערוך. כשטרם נוצרו (היצירה נכשלה או
// עדיין רצה), מציגים את המקור ומציירים עליו את העריכה בדפדפן (editPending).
function editAwareSource(record, source) {
    if (window.isVideoRecord(record)) return source;
    const display = editDisplay(record);
    if (!display.edit) return source;
    if (display.baked) return { ...source, fallbackUrl: '' };
    return { url: source.original, srcset: '', avifSrcset: '', sizes: '', original: source.original, fallbackUrl: '', editPending: display.edit };
}

let mediaEditCanvasPromise = null;
function loadMediaEditCanvas() {
    mediaEditCanvasPromise ||= import('./media-edit-canvas.js').catch(error => {
        mediaEditCanvasPromise = null;
        throw error;
    });
    return mediaEditCanvasPromise;
}

// המקור של כרטיס ברשת, לפי גודל הכרטיסים שהמשתמש בחר.
function gridCardSource(item) {
    const source = editAwareSource(item, pickCardSource(item, window.safeImageUrl));
    if (!source.sizes || document.getElementById('photosGrid')?.dataset?.density !== 'large') return source;
    return { ...source, sizes: LARGE_CARD_IMAGE_SIZES };
}

// בונה כרטיס אחד, בלי מספרו ומיקומו (אלה נכתבים ב-placeGalleryCard). הוצא
// מהלולאה כדי שגם המנה הראשונה וגם כל מנה נוספת ייבנו מאותו קוד בדיוק.
function buildGalleryCard(img, isEditBlocked) {
    const imageId = window.safeRecordId(img.id);
    if (!imageId) return '';
    const folder = window.state.folders.find(f => f.id === img.folderId);
    const imageUrl = window.safeImageUrl(img.url);
    const isVideo = window.isVideoRecord(img);
    const isFavorite = window.state.favorites.has(imageId);
    const isSelected = window.state.selectedMediaIds.has(imageId);
    const title = window.escapeHtml(img.title || (isVideo ? 'סרטון ללא שם' : 'תמונה ללא שם'));
    // ה-aria-label של כפתור התמונה גובר על ה-alt שבתוכו, ולכן קורא מסך שומע
    // רק אותו: גם בו הכיתוב, אחרת השם, אחרת התאריך העברי (media-alt.js) —
    // בלי זה הכיתוב שב-alt לא היה מוקרא ברשת בכלל.
    const altText = window.escapeHtml(mediaAltText(img));
    // הכרטיס מציג את התצוגה הקטנה (thumb) כשקיימת; סרטון מקבל אותה כפוסטר
    // במקום ריבוע שחור. אם התצוגה לא נטענת — נופלים אל המקור.
    const videoPoster = pickPosterSource(img, window.safeImageUrl, { small: true });
    const cardSource = gridCardSource(img);
    const durationLabel = formatMediaDuration(img.duration);
    // נוסף מאז הביקור הקודם. נקודת הייחוס קבועה לאורך הביקור, ולכן התג חלק
    // מהמרקאפ שמושווה בלי לגרום לבנייה מחדש של כרטיסים.
    const isNew = isNewSince(img, newSinceBaseline());
    // באלבום של אדם וב"התמונות שלי": פריט שבו האדם תויג ידנית (ולא זוהה בפנים).
    const manualAlbum = window.state.manualTagAlbum;
    const isManualTag = Boolean(manualAlbum && manualAlbum.results === window.state.tempSearchResults && manualAlbum.ids.has(imageId));
    // בתג הסרטון המילה והמשך בנפרד: בכרטיס צר ה-CSS משאיר רק את המשך (האייקון
    // כבר אומר "סרטון"), כדי שהתג לא ייכנס מתחת ללב.
    const mediaHtml = isVideo
        ? `<video src="${window.escapeHtml(imageUrl)}" ${videoPoster ? `poster="${window.escapeHtml(videoPoster)}"` : ''} muted playsinline preload="none" class="w-full h-full object-cover gallery-card-img bg-black"></video>
           <span class="gallery-play"><span><i data-lucide="play" class="w-6 h-6 fill-current"></i></span></span>
           <span class="gallery-badge"><i data-lucide="video" class="w-3 h-3"></i><span class="gallery-badge-label">סרטון${durationLabel ? ' ·' : ''}</span>${durationLabel ? `<span class="gallery-badge-duration">${durationLabel}</span>` : ''}</span>`
        : buildCardPicture(cardSource, altText);
    // היחס נכתב תמיד, גם ברשת הרגילה (שם אינו משפיע), כדי שמעבר לפסיפס יהיה CSS
    // בלבד ולא רינדור מחדש. בלי מידות ברשומה — הוא מגיע מהתמונה כשהיא נטענת.
    const mediaRatio = mediaAspectRatio(img);
    // הרקע המטושטש (placeholder) יושב מתחת לתמונה עד שהיא נטענת, ונעלם כשהכרטיס
    // מסומן is-loaded. רק לתמונה: כרטיס של סרטון מסומן טעון מראש. הערך עבר
    // בדיקה של data URL נקי (media-variants.js), ובכל זאת נכתב דרך escapeHtml.
    // תמונה ערוכה שעדיין מוצגת מהמקור (editPending) אינה מקבלת אותו: הרקע תיאר
    // את התמונה לפני הסיבוב/החיתוך, ותצוגות ערוכות מוחקות אותו בשרת.
    const placeholderUrl = isVideo || cardSource.editPending ? '' : placeholderCssUrl(img);
    const placeholderClass = placeholderUrl ? ' has-placeholder' : '';
    const placeholderStyle = placeholderUrl ? ` style="--media-placeholder:${window.escapeHtml(placeholderUrl)}"` : '';
    const arranging = window.state.arrangeMode === true;
    // מצב "סדר ידני" של המנהל (manual-order-ui.js): גרירה, וכפתורי הזזה לנגישות
    // ולמקלדת. הכפתורים בתוך המרקאפ, ולכן כניסה ויציאה מהמצב בונות את הכרטיסים מחדש.
    const arrangeHtml = arranging ? `<div class="arrange-controls" role="group" aria-label="מיקום ${title} בסדר הידני">
                <button type="button" class="arrange-move" data-arrange-move="-1" data-media-id="${imageId}" aria-label="הזזת ${title} מקום אחד קודם"><i data-lucide="arrow-right" class="w-4 h-4"></i><span>קודם</span></button>
                <button type="button" class="arrange-move" data-arrange-move="1" data-media-id="${imageId}" aria-label="הזזת ${title} מקום אחד אחר כך"><span>אחר כך</span><i data-lucide="arrow-left" class="w-4 h-4"></i></button>
            </div>` : '';
    const actionHtml = !isEditBlocked ? `<div class="gallery-actions mt-4 pt-3 border-t border-slate-200 flex items-center justify-between opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity"><button type="button" onclick="changeImageFolder('${imageId}')" class="text-xs font-semibold px-2.5 py-1.5 rounded-lg flex items-center gap-1"><i data-lucide="folder-sync" class="w-3.5 h-3.5"></i>העבר</button><button type="button" onclick="handleDeleteImage('${imageId}')" class="p-1.5 text-slate-400 hover:text-red-500 hover:bg-red-500/10 rounded-lg" aria-label="מחיקת ${title}"><i data-lucide="trash-2" class="w-4 h-4"></i></button></div>` : '';
    return `<article class="overflow-hidden flex flex-col group relative fade-up gallery-card ${isSelected ? 'ring-2 ring-cyan-400 ring-offset-2 ring-offset-slate-950' : ''}${arranging ? ' is-arranging' : ''}" data-media-id="${imageId}"${arranging ? ' draggable="true"' : ''} style="--card-index:0${mediaRatio ? `;--media-ratio:${mediaRatio}` : ''}">
            <button type="button" class="gallery-media${isVideo ? ' is-loaded' : ''}${placeholderClass}"${placeholderStyle} onclick="${window.state.bulkSelectionMode ? `toggleMediaSelection(event, '${imageId}')` : `openLightbox('${imageId}')`}" aria-label="${window.state.bulkSelectionMode ? 'בחירת' : 'פתיחת'} ${altText}${isNew ? ' (חדש)' : ''}${isManualTag ? ' (תיוג ידני)' : ''}">
                ${mediaHtml}
                ${isNew ? '<span class="gallery-new-badge" aria-hidden="true">חדש</span>' : ''}
                ${isManualTag ? '<span class="gallery-manual-badge" aria-hidden="true"><i data-lucide="tag" class="w-3 h-3"></i> תיוג ידני</span>' : ''}
                <span class="gallery-number">01</span>
                <span class="gallery-view"><i data-lucide="maximize-2" class="w-3.5 h-3.5"></i> תצוגה מלאה</span>
            </button>
            ${window.state.bulkSelectionMode ? `<button type="button" onclick="toggleMediaSelection(event, '${imageId}')" class="absolute top-3 left-3 z-30 w-9 h-9 rounded-full flex items-center justify-center border ${isSelected ? 'bg-cyan-400 text-slate-950 border-cyan-300' : 'bg-black/70 text-white border-white/30'}" aria-label="${isSelected ? 'ביטול בחירה' : 'בחירת הפריט'}"><i data-lucide="${isSelected ? 'circle-check-big' : 'circle'}" class="w-5 h-5"></i></button>` : ''}
            <button type="button" onclick="toggleFavorite(event, '${imageId}')" class="gallery-fav${window.state.bulkSelectionMode ? ' is-stacked' : ''}${isFavorite ? ' is-favorite' : ''}" aria-label="${isFavorite ? 'הסרה מהמועדפים' : 'הוספה למועדפים'}"><i data-lucide="heart" class="w-4 h-4 ${isFavorite ? 'fill-current' : ''}"></i></button>
            <button type="button" class="btn-secondary-dark btn-sm" style="${DRIVE_UPLOAD_BUTTON_STYLE}" title="העלה לדרייב" aria-label="העלה לדרייב" onclick="uploadGalleryToDrive(this, '${imageId}')">${DRIVE_UPLOAD_ICON}</button>
            <div class="gallery-caption p-4 flex-1 flex flex-col justify-between relative z-10">
                <span class="gallery-date-group" hidden></span>
                ${arrangeHtml}
                <div><h3 class="gallery-title font-bold truncate mb-1">${title}</h3><div class="gallery-meta flex items-center gap-2 text-[11px]"><span class="gallery-folder-tag px-2 py-0.5 font-medium">${window.escapeHtml(folder ? folder.name : 'כללי')}</span><span aria-hidden="true">•</span>${buildCardDate(img)}</div></div>${actionHtml}
            </div>
        </article>`;
}

// "צולם בי״ז בתשרי תשפ״ז (28.09.2026)" — או "הועלה ב…" כשתאריך הצילום אינו ידוע.
function lightboxDateLabel(img) {
    const info = mediaDateInfo(img);
    if (!info.dateKey) return '';
    const hebrew = info.hebrewText ? `${info.hebrewText} (${info.gregorian})` : info.gregorian;
    return `${info.captured ? 'צולם' : 'הועלה'} ב${hebrew}`;
}

// התאריך שבכרטיס: התאריך העברי, והלועזי בתיאור. יום הצילום כשידוע, ואחרת
// יום ההעלאה (מסומן כך בתיאור).
function buildCardDate(img) {
    const info = mediaDateInfo(img);
    if (!info.dateKey) return '';
    const title = `${info.captured ? 'צולם' : 'הועלה'} ב־${info.gregorian}`;
    return `<time class="gallery-hebrew-date" datetime="${window.escapeHtml(info.dateKey)}" title="${window.escapeHtml(title)}" data-captured="${info.captured ? 'true' : 'false'}">${window.escapeHtml(info.hebrewText || info.gregorian)}</time>`;
}

// תמונת הכרטיס: <img> עם srcset של thumb ו-medium כשיש שתיהן, ועטופה
// ב-<picture> עם מקור AVIF כשנשמר כזה. דפדפן שאינו מפענח AVIF מדלג על
// ה-<source> ונשאר עם ה-WebP/JPEG; תצוגה שלא נטענת נופלת אל המקור.
// כשהתמונה נטענת — handleCardImageLoad (עצירת השלד והיחס של הכרטיס).
function buildCardPicture(source, altText) {
    const attr = (name, value) => (value ? ` ${name}="${window.escapeHtml(value)}"` : '');
    const editAttr = source.editPending ? attr('data-media-edit', JSON.stringify(source.editPending)) : '';
    const image = `<img src="${window.escapeHtml(source.url)}"${attr('srcset', source.srcset)}${attr('sizes', source.sizes)}${attr('data-fallback-src', source.fallbackUrl)}${editAttr} loading="lazy" decoding="async" alt="${altText}" class="w-full h-full object-cover gallery-card-img" onload="window.handleCardImageLoad(this)" onerror="window.handleImageError(this)">`;
    if (!source.avifSrcset) return image;
    return `<picture class="media-picture"><source type="image/avif" srcset="${window.escapeHtml(source.avifSrcset)}"${attr('sizes', source.sizes)}>${image}</picture>`;
}

// התמונה שבכרטיס נטענה: הברק של השלד נעצר (is-loaded נקבע על .gallery-media
// ולא על ההורה הישיר, שעשוי להיות <picture>), והיחס שלה נכתב על הכרטיס כשהרשומה
// לא ידעה אותו או טעתה בו — לפיו הפסיפס מסדר את השורה. הכתיבה היא על האלמנט
// ולא במרקאפ שמושווה, ולכן רינדור מחדש אינו בונה את הכרטיס שוב בגללה.
window.handleCardImageLoad = function(image) {
    // תמונה ערוכה שהתצוגות שלה עוד לא נוצרו מחדש: המקור נטען, ועכשיו מציירים
    // עליו את הסיבוב והחיתוך (media-edit-canvas.js).
    if (image.dataset.mediaEdit && !image.dataset.mediaEditApplied) {
        let edit = null;
        try { edit = JSON.parse(image.dataset.mediaEdit); } catch { edit = null; }
        if (edit) loadMediaEditCanvas().then(module => module.applyEditToImage(image, image.currentSrc || image.src, edit, { maxSide: 960 })).catch(() => {});
    }
    image.closest('.gallery-media')?.classList.add('is-loaded');
    scheduleGalleryWarmup();
    const card = image.closest('.gallery-card');
    if (!card) return;
    const measured = aspectRatioFrom(image.naturalWidth, image.naturalHeight);
    if (ratioNeedsUpdate(card.style.getPropertyValue('--media-ratio'), measured)) {
        card.style.setProperty('--media-ratio', String(measured));
    }
};

// --- הורדה מראש של התמונות הבאות (first-load.js, "תמונות שמתחת למסך") ---
const galleryWarming = new Set();
const galleryWarmedUrls = new Set();
let galleryWarmTimer = null;
let galleryWarmScrollBound = false;

function scheduleGalleryWarmup() {
    if (galleryWarmTimer || typeof IntersectionObserver !== 'function') return;
    if (!galleryWarmScrollBound) {
        galleryWarmScrollBound = true;
        window.addEventListener?.('scroll', scheduleGalleryWarmup, { passive: true });
        bindLightboxWarmup();
    }
    galleryWarmTimer = setTimeout(() => {
        galleryWarmTimer = null;
        warmUpcomingGalleryImages();
    }, 120);
    galleryWarmTimer?.unref?.();
}

function trackGalleryWarming(image) {
    galleryWarming.add(image);
    // מקום שהתפנה מתמלא מיד, בלי ההשהיה שמיועדת לגלילה.
    const done = () => { galleryWarming.delete(image); warmUpcomingGalleryImages(); };
    image.addEventListener('load', done, { once: true });
    image.addEventListener('error', done, { once: true });
}

function warmUpcomingGalleryImages() {
    // התמונה שנפתחה בגדול קודמת לכל מה שמתחת לה; כשהיא מגיעה ממשיכים.
    if (isLightboxOpen() && document.getElementById('lightboxImage')?.complete === false) return;
    if (document.hidden || document.readyState !== 'complete' || !warmAheadAllowed(navigator?.connection)) return;
    // כרטיס שהוסר מהרשת (מעבר תיקייה) אינו תופס מקום בתור.
    for (const image of galleryWarming) if (image.galleryWarmCard && !image.isConnected) galleryWarming.delete(image);
    const cards = galleryRenderedCards;
    if (!cards.length || typeof cards[0].node?.getBoundingClientRect !== 'function') return;
    const first = firstCardFromViewport(cards.length, index => cards[index].node.getBoundingClientRect().bottom);
    const limit = first + WARM_AHEAD_CARDS;
    for (let index = first; index < Math.min(limit, cards.length); index += 1) {
        const image = cards[index].node.querySelector('img.gallery-card-img');
        if (!image || image.complete && image.naturalWidth || galleryWarming.has(image)) continue;
        // תמונה שעל המסך עוד יורדת: קודם היא, והסיום שלה קורא לכאן שוב.
        if (image.getBoundingClientRect().top < window.innerHeight) return;
        if (galleryWarming.size >= WARM_AHEAD_PARALLEL) return;
        if (image.loading !== 'lazy') continue;
        image.galleryWarmCard = true;
        trackGalleryWarming(image);
        image.fetchPriority = 'low';
        image.loading = 'eager';
    }
    // המנה הבאה, שהכרטיסים שלה עוד לא נבנו: התמונה נכנסת למטמון של הדפדפן.
    for (const item of galleryPageItems.slice(cards.length, Math.max(cards.length, limit))) {
        if (galleryWarming.size >= WARM_AHEAD_PARALLEL) return;
        const source = gridCardSource(item);
        // בלי תצוגה מוקטנת היה יורד המקור המלא; הוא נשאר לטעינה הרגילה.
        if (!source.isVariant || source.editPending || galleryWarmedUrls.has(source.url)) continue;
        galleryWarmedUrls.add(source.url);
        const loader = createLightboxLoader(source, 'low');
        trackGalleryWarming(loader);
    }
}

// עכבר שנח על כרטיס, או אצבע שנוגעת בו בלי לגלול, הם כמעט תמיד רגע לפני
// פתיחה בגדול: התמונה הגדולה מתחילה לרדת כבר אז.
const LIGHTBOX_INTENT_MS = 60;
function bindLightboxWarmup() {
    if (typeof document.addEventListener !== 'function') return;
    let timer = null;
    let current = null;
    const cancel = () => { clearTimeout(timer); current = null; };
    const intend = event => {
        const node = event.target?.closest?.('#photosGrid .gallery-card');
        if (node === current) return;
        cancel();
        if (!node || !warmAheadAllowed(navigator?.connection)) return;
        current = node;
        timer = setTimeout(() => {
            const id = galleryRenderedCards.find(card => card.node === node)?.id;
            const item = id && galleryPageItems.find(entry => window.safeRecordId(entry.id) === id);
            const source = item && !window.isVideoRecord(item) ? lightboxPreviewSource(item) : null;
            if (source?.srcset) startLightboxImageLoad(source);
        }, LIGHTBOX_INTENT_MS);
    };
    document.addEventListener('pointerover', event => { if (event.pointerType === 'mouse') intend(event); }, { passive: true });
    document.addEventListener('pointerdown', intend, { passive: true });
    document.addEventListener('pointercancel', cancel, { passive: true });
}

// התמונה שכבר ירדה לכרטיס של הפריט, או ריק.
function loadedCardImageUrl(item) {
    const id = window.safeRecordId(item?.id);
    const image = galleryRenderedCards.find(card => card.id === id)?.node?.querySelector?.('img.gallery-card-img');
    return image?.complete && image.naturalWidth > 0 ? image.currentSrc || '' : '';
}

// מוסיפה את המנה הבאה בלבד. כשכל מה שהורד כבר מוצג ובענן נותרו עוד תמונות,
// הן מתבקשות מהענף שמטפל בעימוד בשרת. manual=true מגיע מכפתור „הצג עוד”.
window.renderMoreImages = function(manual = false) {
    const grid = document.getElementById('photosGrid');
    if (!grid) return;
    if (manual === true) galleryCloudStalledAt = -1;
    const rendered = galleryRenderedCards.length;
    if (rendered >= galleryPageItems.length) {
        const images = window.state.images;
        const stale = galleryRenderPending || !galleryPageSource
            || galleryPageSource.images !== images || galleryPageSource.length !== (images?.length || 0);
        if (stale) {
            // הנתונים השתנו וטרם צוירו: קודם הציור, ורק אם גם אחריו הכול
            // מוצג — בקשה לענן.
            window._doRenderImages();
            if (galleryRenderedCards.length < galleryPageItems.length) return;
        }
        requestMoreImagesFromCloud();
        return;
    }
    const nextCount = Math.min(rendered + GALLERY_PAGE_SIZE, galleryPageItems.length);
    // הרשת כבר אינה תואמת את מה שצויר (ניקוי חיצוני): סנכרון מלא במקום הוספה.
    if (grid.children.length !== rendered) syncGalleryCards(grid, galleryPageItems.slice(0, nextCount));
    else appendGalleryCards(grid, galleryPageItems.slice(rendered, nextCount), rendered);
    updateGalleryLoadMore();
};

// הכרטיס של פריט מסוים, ואם הוא עוד לא נבנה — המנות עד אליו, מהפריטים
// שכבר בזיכרון בלבד (בלי בקשה לענן). כך זיכרון הגלילה (gallery-navigation-ui.js)
// חוזר לכרטיס שהיה עמוק ברשת גם אחרי שהרשת התחילה מחדש במנה הראשונה, וציור
// שעוד ממתין (לב שנלחץ ממש לפני הסגירה) מתבצע קודם, כדי שהכרטיס יהיה הסופי.
window.ensureGalleryCardRendered = function(mediaId) {
    const id = window.safeRecordId(mediaId);
    if (!id) return null;
    if (galleryRenderPending) window._doRenderImages();
    const index = galleryPageItems.findIndex(item => window.safeRecordId(item.id) === id);
    if (index < 0) return null;
    while (galleryRenderedCards.length <= index) {
        const before = galleryRenderedCards.length;
        window.renderMoreImages();
        if (galleryRenderedCards.length === before) break;
    }
    return galleryRenderedCards.find(card => card.id === id)?.node || null;
};

// --- המשך טעינה מהענן ---
// gallery-feed.js מחזיק ב-state.images רק את העמודים שכבר הורדו לתיקייה
// הפעילה, מסמן ב-state.imagesHasMore שבענן נותרו עוד, ומגדיר
// window.loadMoreImages שמביאה את העמוד הבא בסמן הדפדוף ומחזירה
// { added, done }. כשהזקיף מגיע לסוף מה שהורד, הגלריה מבקשת את העמוד הבא
// דרכה — כך הגלילה האינסופית והכפתור הידני עוברים באותו מסלול.
function canLoadMoreFromCloud() {
    const state = window.state;
    return state.imagesHasMore === true && typeof window.loadMoreImages === 'function'
        && state.tempSearchResults === null && !state.imagesLoading;
}

// מחזירה הבטחה ל-{ added, done }, או null כשאין מה לבקש.
function requestMoreImagesFromCloud() {
    if (galleryCloudRequest) return galleryCloudRequest;
    if (!canLoadMoreFromCloud()) return null;
    // בקשה שלא הוסיפה דבר אינה חוזרת על עצמה כל עוד לא השתנה כלום — אחרת
    // הזקיף שנשאר על המסך היה מציף את השרת בבקשות ריקות.
    if (galleryCloudStalledAt === (window.state.images || []).length) return null;
    let request;
    try {
        request = Promise.resolve(window.loadMoreImages());
    } catch (error) {
        request = Promise.reject(error);
    }
    galleryCloudRequest = request
        .then(result => {
            // התיקייה הוחלפה בזמן הבקשה: התשובה שייכת לתיקייה הקודמת.
            if (result?.stale) return { added: 0, done: false, stale: true };
            if (result?.done === true) window.state.imagesHasMore = false;
            return { added: Number(result?.added) || 0, done: result?.done === true };
        }, error => {
            console.warn('טעינת תמונות נוספות מהענן נכשלה:', error);
            return { added: 0, done: false, error };
        })
        .then(result => {
            galleryCloudRequest = null;
            if (result.added <= 0 && !result.stale) galleryCloudStalledAt = (window.state.images || []).length;
            // מה שנוסף ל-state.images נכנס לרשימה הממוינת: הרשת מתעדכנת במקום
            // (אותה תצוגה, אותו מספר כרטיסים) ואז מקבלת את המנה הבאה.
            window._doRenderImages();
            if (result.added > 0) window.renderMoreImages();
            return result;
        });
    updateGalleryLoadMore();
    return galleryCloudRequest;
}

function updateGalleryLoadMore() {
    const footer = document.getElementById('galleryLoadMore');
    if (!footer) return;
    const remaining = galleryPageItems.length - galleryRenderedCards.length;
    const loading = Boolean(galleryCloudRequest || window.state.imagesLoadingMore);
    const cloudHasMore = canLoadMoreFromCloud();
    const visible = remaining > 0 || loading || cloudHasMore;
    footer.classList.toggle('hidden', !visible);
    footer.classList.toggle('flex', visible);
    // מוני התיקיות מגיעים מהשרת בבקשה נפרדת, לעתים אחרי שהגלריה כבר צוירה;
    // לכן גם הכיתוב שליד סרגל הכלים מתעדכן כאן ולא רק בציור המלא.
    const imageCounter = document.getElementById('imageCounter');
    if (imageCounter && galleryViewSignature !== null) imageCounter.textContent = galleryCounterLabel(galleryPageItems.length);
    const counter = document.getElementById('galleryLoadMoreCount');
    if (counter) {
        counter.textContent = remaining > 0
            ? `מוצגים ${galleryRenderedCards.length} מתוך ${galleryPageItems.length} פריטים`
            : (cloudHasMore ? `נטענו ${galleryPageItems.length} מתוך ${galleryFolderTotal()} פריטים` : '');
    }
    // „טוען עוד...” מוצג רק בזמן שבקשה לענן פתוחה; עם סיומה אין מה להציג.
    const status = document.getElementById('galleryLoadingStatus');
    if (status) status.classList.toggle('hidden', !loading);
    // שני כפתורים ידניים, לגיבוי לזקיף (ובדפדפן בלי IntersectionObserver):
    // „הצג עוד” מצייר את המנה הבאה מהזיכרון, ו„טען פריטים ישנים יותר” —
    // כשכל מה שנטען כבר מוצג — מושך את העמוד הבא מהענן.
    const renderButton = document.getElementById('galleryRenderMoreBtn');
    if (renderButton) renderButton.classList.toggle('hidden', remaining <= 0);
    const fetchButton = document.getElementById('galleryFetchMoreBtn');
    if (fetchButton) {
        // בזמן הבקשה „טוען עוד...” מחליף אותו.
        fetchButton.classList.toggle('hidden', remaining > 0 || loading || !cloudHasMore);
    }
    if (visible) observeGallerySentinel();
}

// הזקיף נצפה מחדש אחרי כל מנה: observe מדווח על המצב הנוכחי, ולכן אם הוא
// עדיין בטווח (מסך גבוה, צפיפות גבוהה) המנה הבאה מגיעה בלי גלילה נוספת.
// בדפדפן בלי IntersectionObserver הרשת נבנתה כבר במלואה, ונשאר רק הכפתור
// הידני לבקשת תמונות נוספות מהענן.
// הדיווח של IntersectionObserver מגיע באיחור של פריים, ולעתים מתאר מצב
// שכבר אינו קיים — למשל רשת שהייתה ריקה רגע לפני שהמנה הראשונה צוירה, או
// שתי קריאות על אותו מצב. לכן לפני כל מנה המיקום נבדק שוב בפועל, כדי שטעינת
// הדף לא תבנה מנות נוספות (ולא תבקש עמודים מהענן) בלי שהמשתמש גלל.
function gallerySentinelInRange() {
    const sentinel = document.getElementById('gallerySentinel');
    if (!sentinel || typeof sentinel.getBoundingClientRect !== 'function') return true;
    if (typeof sentinel.getClientRects === 'function' && sentinel.getClientRects().length === 0) return false;
    const viewport = window.innerHeight || document.documentElement?.clientHeight || 0;
    return sentinel.getBoundingClientRect().top <= viewport + GALLERY_SENTINEL_RANGE;
}

function observeGallerySentinel() {
    const sentinel = document.getElementById('gallerySentinel');
    if (!sentinel || typeof IntersectionObserver !== 'function') return;
    if (!galleryPageObserver) {
        galleryPageObserver = new IntersectionObserver(entries => {
            if (entries.some(entry => entry.isIntersecting) && gallerySentinelInRange()) window.renderMoreImages();
        }, { rootMargin: GALLERY_SENTINEL_MARGIN });
    }
    galleryPageObserver.unobserve(sentinel);
    galleryPageObserver.observe(sentinel);
}

window.updateGalleryLoadMore = updateGalleryLoadMore;

// הכפתור "טען פריטים ישנים יותר": אותו מסלול שהזקיף עובר כשכל מה שנטען
// כבר מוצג — העמוד הבא מהענן (gallery-feed.js), ומיד אחריו המנה הבאה ממנו.
window.fetchOlderImages = async function() {
    galleryCloudStalledAt = -1;
    const result = await (requestMoreImagesFromCloud() || Promise.resolve({ added: 0, done: true }));
    if (result.done && !result.added) window.showNotification?.('אלה כל הפריטים בתיקייה.', true);
    return result;
};

window.populateFolderSelects = function() {
    ['pendingTargetFolder', 'moveFolderSelect', 'adminTargetFolderSelect', 'userTargetFolderSelect'].forEach(id => {
        const s = document.getElementById(id); if (!s) return;
        s.innerHTML = (id === 'pendingTargetFolder' || id === 'adminTargetFolderSelect' ? '<option value="auto" class="font-bold text-amber-400 bg-slate-950">יצירה וחלוקה אוטומטית לפי תיקיות משנה</option>' : '')
            + folderOptionsHtml();
    });
    // תיקיית האב של תיקייה חדשה (admin.html): ריק = תיקייה עליונה. תיקייה ברמה
    // השלישית אינה יכולה לקבל ילדים, ולכן אינה ברשימה.
    const parentSelect = document.getElementById('emptyFolderParent');
    if (parentSelect) {
        const selected = parentSelect.value;
        const tree = currentFolderTree();
        const tooDeep = [...tree.byId.keys()].filter(folderId => tree.depthOf(folderId) >= 3);
        parentSelect.innerHTML = '<option value="">ללא — תיקייה עליונה</option>' + folderOptionsHtml({ selectedId: selected, excludeIds: tooDeep });
    }
};

// Debounced render wrappers — collapse rapid successive calls into one DOM update
(function() {
    let _imgTimer, _folderTimer;
    window.renderImages = function() {
        galleryRenderPending = true;
        clearTimeout(_imgTimer);
        _imgTimer = setTimeout(window._doRenderImages, 50);
    };
    window.renderFolders = function() {
        clearTimeout(_folderTimer);
        _folderTimer = setTimeout(() => {
            window._doRenderFolders();
            window.refreshAdminFolderList?.();
        }, 50);
    };
})();

// --- 7. Uploads & Approvals ---
function isSupportedVideoFile(file) {
    return Boolean(file && (
        ['video/mp4', 'video/webm'].includes(String(file.type || '').toLowerCase())
        || /\.(?:mp4|webm)$/i.test(file.name)
    ));
}

function isSupportedMediaFile(file) {
    return Boolean(file && (
        file.type.startsWith('image/')
        || /\.(?:png|jpe?g|webp|gif)$/i.test(file.name)
        || isSupportedVideoFile(file)
    ));
}

// --- כפילויות לפני העלאה ---
// לכל קובץ מחושבת טביעת תוכן — SHA-256 של הקובץ כפי שנבחר, לפני ההקטנה
// (content-hash.js; קובץ גדול נקרא בחלקים) — והיא נשמרת ברשומה (contentHash).
// לפני שהתור מתחיל, השרת נשאל אם כבר יש פריט מאושר או ממתין עם אותה טביעה
// (POST /duplicates) — גם בתיקיות שלא נטענו. קובץ כפול מסומן בשורה
// שלו ("כבר קיים בגלריה") ומדולג כברירת מחדל; "העלה בכל זאת" בשורה מחזיר אותו.
// Worker ישן (404) אינו מכיר את הבדיקה: נבדקות אז רק כפילויות באותה בחירה.
const DUPLICATE_CHECK_BATCH = 100;

async function findServerDuplicates(records) {
    const hashes = duplicateLookupHashes(records, Number.MAX_SAFE_INTEGER);
    const results = [];
    for (let offset = 0; offset < hashes.length; offset += DUPLICATE_CHECK_BATCH) {
        try {
            const payload = await window.r2Request('/duplicates', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ hashes: hashes.slice(offset, offset + DUPLICATE_CHECK_BATCH) })
            });
            if (Array.isArray(payload?.results)) results.push(...payload.results);
        } catch (error) {
            if (error?.status !== 404) console.warn('Duplicate check failed:', error);
            break;
        }
    }
    return results;
}

function queueRow(containerId, index) {
    return document.querySelector(`#${containerId} [data-upload-index="${index}"]`);
}

// הבחירה לכל קובץ כפול נעשית בשורה שלו בתור; ההעלאה ממשיכה רק אחרי "המשך".
async function resolveDuplicateMedia(records, containerId) {
    const duplicates = markDuplicates(records, await findServerDuplicates(records));
    if (!duplicates.length) return records;
    const container = document.getElementById(containerId);
    if (!container) return records.filter(record => !record.duplicateOf);
    const uploadAnyway = new Set();
    for (const record of duplicates) {
        const label = duplicateLabel(record.duplicateOf);
        updateUploadQueueItem(containerId, record.uploadQueueIndex, 'duplicate', label);
        const row = queueRow(containerId, record.uploadQueueIndex);
        if (!row) continue;
        row.querySelector('.upload-queue-duplicate')?.remove();
        const choice = document.createElement('div');
        choice.className = 'upload-queue-duplicate';
        if (record.duplicateOf?.imageId && record.duplicateOf.state === 'approved') {
            const link = document.createElement('a');
            link.href = `./#media/${encodeURIComponent(record.duplicateOf.imageId)}`;
            link.target = '_blank';
            link.rel = 'noopener';
            link.textContent = 'הצג את הקיים';
            choice.append(link);
        }
        const toggle = document.createElement('button');
        toggle.type = 'button';
        toggle.className = 'upload-queue-duplicate-toggle';
        toggle.textContent = 'העלה בכל זאת';
        toggle.setAttribute('aria-pressed', 'false');
        toggle.setAttribute('aria-label', `העלה בכל זאת: ${record.title || 'קובץ'}`);
        toggle.addEventListener('click', () => {
            const on = !uploadAnyway.has(record.id);
            if (on) uploadAnyway.add(record.id); else uploadAnyway.delete(record.id);
            toggle.setAttribute('aria-pressed', String(on));
            updateUploadQueueItem(containerId, record.uploadQueueIndex, 'duplicate', on ? 'יועלה בכל זאת' : label);
        });
        choice.append(toggle);
        row.querySelector('.min-w-0')?.append(choice);
    }
    const bar = document.createElement('div');
    bar.className = 'upload-duplicate-bar';
    bar.setAttribute('role', 'group');
    bar.setAttribute('aria-labelledby', `${containerId}DuplicateText`);
    const message = document.createElement('p');
    message.id = `${containerId}DuplicateText`;
    message.setAttribute('role', 'status');
    message.textContent = duplicates.length === 1
        ? 'קובץ אחד כבר קיים. הוא ידולג, אלא אם תסמנו בשורה שלו "העלה בכל זאת".'
        : `${duplicates.length} קבצים כבר קיימים. הם ידולגו, אלא אם תסמנו בשורה של כל אחד "העלה בכל זאת".`;
    const actions = document.createElement('div');
    actions.className = 'upload-duplicate-actions';
    const proceed = document.createElement('button');
    proceed.type = 'button';
    proceed.className = 'btn-primary-gold';
    proceed.textContent = 'המשך בהעלאה';
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.className = 'btn-secondary-dark';
    cancel.textContent = 'ביטול';
    actions.append(proceed, cancel);
    bar.append(message, actions);
    container.prepend(bar);
    container.classList.remove('hidden');
    window.scheduleIconRefresh();
    proceed.focus({ preventScroll: true });
    const go = await new Promise(resolve => {
        proceed.addEventListener('click', () => resolve(true), { once: true });
        cancel.addEventListener('click', () => resolve(false), { once: true });
    });
    bar.remove();
    container.querySelectorAll('.upload-queue-duplicate').forEach(node => node.remove());
    if (!go) {
        for (const record of records) updateUploadQueueItem(containerId, record.uploadQueueIndex, 'cancelled', 'בוטל');
        return [];
    }
    for (const record of duplicates) {
        if (!uploadAnyway.has(record.id)) updateUploadQueueItem(containerId, record.uploadQueueIndex, 'cancelled', `דולג — ${duplicateLabel(record.duplicateOf)}`);
        else updateUploadQueueItem(containerId, record.uploadQueueIndex, 'ready', 'יועלה בכל זאת');
    }
    return records.filter(record => !record.duplicateOf || uploadAnyway.has(record.id));
}

function inspectVideoFile(file) {
    return new Promise(resolve => {
        const video = document.createElement('video');
        const objectUrl = URL.createObjectURL(file);
        let settled = false;
        const finish = result => {
            if (settled) return;
            settled = true;
            URL.revokeObjectURL(objectUrl);
            video.removeAttribute('src');
            video.load();
            resolve(result);
        };
        const timeout = window.setTimeout(() => finish({ duration: 0, thumbnailDataUrl: '' }), 15000);
        video.muted = true;
        video.playsInline = true;
        video.preload = 'metadata';
        video.onloadedmetadata = () => {
            const duration = Number.isFinite(video.duration) ? Math.round(video.duration) : 0;
            const captureAt = Math.min(Math.max(0.1, duration * 0.1), 2);
            video.onseeked = () => {
                window.clearTimeout(timeout);
                try {
                    const width = video.videoWidth || 640;
                    const height = video.videoHeight || 360;
                    const canvas = document.createElement('canvas');
                    const scale = Math.min(1, 800 / Math.max(width, height));
                    canvas.width = Math.max(1, Math.round(width * scale));
                    canvas.height = Math.max(1, Math.round(height * scale));
                    canvas.getContext('2d')?.drawImage(video, 0, 0, canvas.width, canvas.height);
                    finish({ duration, thumbnailDataUrl: canvas.toDataURL('image/jpeg', 0.76) });
                } catch (error) {
                    finish({ duration, thumbnailDataUrl: '' });
                }
            };
            try {
                video.currentTime = captureAt;
            } catch (error) {
                window.clearTimeout(timeout);
                finish({ duration, thumbnailDataUrl: '' });
            }
        };
        video.onerror = () => {
            window.clearTimeout(timeout);
            finish({ duration: 0, thumbnailDataUrl: '' });
        };
        video.src = objectUrl;
    });
}

function formatMediaDuration(seconds) {
    const total = Math.max(0, Math.round(Number(seconds) || 0));
    const minutes = Math.floor(total / 60);
    const remaining = String(total % 60).padStart(2, '0');
    return `${minutes}:${remaining}`;
}

// --- תור ההעלאה ---
// כל קובץ שנבחר מקבל שורה עם סרגל התקדמות, מצב וכפתור ביטול. אחרי ההכנה
// (טביעה, הקטנת תמונה ענקית, בדיקת כפילויות) הקבצים נכנסים לתור של
// upload-queue.js: שניים במקביל, וכשל זמני (רשת, עומס, שגיאת שרת) מנוסה שוב
// מאליו אחרי השהיה גדלה — 1, 2, 4 שניות. קובץ גדול עולה בחלקים
// (upload-resumable.js) וממשיך מהחלק האחרון גם אחרי ניתוק או רענון.
// המודולים נטענים עצלה, רק כשמישהו באמת מעלה.

// סרטון שעולה בחלקים יכול להגיע עד 1GB (ראו MAX_RESUMABLE_VIDEO_BYTES ב-Worker).
const MAX_VIDEO_UPLOAD_BYTES = 1024 * 1024 * 1024;
const UPLOAD_CONCURRENCY = 2;

let uploadModulesPromise = null;
function loadUploadModules() {
    uploadModulesPromise ||= Promise.all([
        import('./upload-queue.js'),
        import('./upload-resumable.js'),
        import('./upload-compress.js'),
        import('./content-hash.js')
    ]).then(([queue, resumable, compress, hashing]) => ({ queue, resumable, compress, hashing })).catch(error => {
        uploadModulesPromise = null;
        throw error;
    });
    return uploadModulesPromise;
}

// קבצים שהמשתמש ביטל, לפי מיכל התור ומספר השורה — גם לפני שהתור התחיל.
const cancelledUploadRows = new Set();
let activeUploadQueue = null;
let activeUploadContainer = '';
// מזהה פריט בתור → { containerId, index, resumeKey }.
const uploadQueueRows = new Map();

function uploadRowKey(containerId, index) {
    return `${containerId}:${index}`;
}

function formatFileSize(size) {
    return size >= 1024 * 1024 * 1024
        ? `${(size / (1024 * 1024 * 1024)).toFixed(2)}GB`
        : size >= 1024 * 1024
            ? `${(size / (1024 * 1024)).toFixed(1)}MB`
            : `${Math.max(1, Math.round(size / 1024))}KB`;
}

window.renderSelectedUploadQueue = function(inputIds, containerId) {
    const container = document.getElementById(containerId);
    if (!container) return;
    const files = (inputIds || []).flatMap(id => Array.from(document.getElementById(id)?.files || [])).filter(isSupportedMediaFile);
    container.replaceChildren();
    container.classList.toggle('hidden', files.length === 0);
    for (const key of [...cancelledUploadRows]) if (key.startsWith(`${containerId}:`)) cancelledUploadRows.delete(key);
    files.forEach((file, index) => {
        const displayName = file.webkitRelativePath || file.name;
        const row = document.createElement('div');
        row.dataset.uploadIndex = String(index);
        row.dataset.uploadState = 'queued';
        row.className = 'upload-queue-row flex items-center gap-2 rounded-lg border border-white/10 bg-white/5 px-2.5 py-2';
        const icon = document.createElement('span');
        icon.className = 'upload-queue-icon text-amber-400';
        icon.innerHTML = `<i data-lucide="${isSupportedVideoFile(file) ? 'video' : 'image'}" class="w-3.5 h-3.5"></i>`;
        const body = document.createElement('div');
        body.className = 'min-w-0 flex-1';
        const name = document.createElement('p');
        name.className = 'text-[11px] font-bold text-slate-200 truncate';
        name.textContent = displayName;
        const size = document.createElement('p');
        size.className = 'upload-queue-size text-[8px] text-slate-500';
        size.textContent = formatFileSize(file.size);
        // האחוז מוצג לעין בלבד: הקוראים שומעים את המצב (aria-live של התור)
        // ואת ערך סרגל ההתקדמות, בלי הכרזה על כל אחוז.
        const percent = document.createElement('span');
        percent.className = 'upload-queue-percent';
        percent.setAttribute('aria-hidden', 'true');
        size.appendChild(percent);
        const track = document.createElement('div');
        track.className = 'upload-queue-progress';
        track.setAttribute('role', 'progressbar');
        track.setAttribute('aria-valuemin', '0');
        track.setAttribute('aria-valuemax', '100');
        track.setAttribute('aria-valuenow', '0');
        track.setAttribute('aria-label', `התקדמות ההעלאה של ${displayName}`);
        const bar = document.createElement('span');
        bar.className = 'upload-queue-progress-bar';
        track.appendChild(bar);
        body.append(name, size, track);
        const status = document.createElement('span');
        status.className = 'upload-queue-status text-[11px] text-slate-400';
        status.textContent = 'ממתין';
        const cancel = document.createElement('button');
        cancel.type = 'button';
        cancel.className = 'upload-queue-cancel';
        cancel.setAttribute('aria-label', `ביטול ההעלאה של ${displayName}`);
        cancel.title = 'ביטול';
        cancel.innerHTML = '<i data-lucide="x" class="w-3.5 h-3.5"></i>';
        cancel.addEventListener('click', () => window.cancelUploadItem(containerId, index));
        row.append(icon, body, status, cancel);
        container.appendChild(row);
    });
    updateUploadSummary(null);
    window.scheduleIconRefresh();
    markResumableRows(files, containerId).catch(() => {});
};

// כבר בבחירה: קובץ שיש לו העלאה שנקטעה (למשל לפני רענון) מסומן "ימשיך",
// עם הסרגל במקום שבו נעצר — כך ברור שלא יתחיל מאפס.
async function markResumableRows(files, containerId) {
    if (!files.some(file => file.size > 8 * 1024 * 1024)) return;
    const { resumable } = await loadUploadModules();
    const scope = uploadScope();
    for (const [index, file] of files.entries()) {
        if (!resumable.shouldUseResumableUpload(file.size)) continue;
        const fingerprint = await resumable.fingerprintFile(file, scope);
        const candidates = isSupportedVideoFile(file) ? [fingerprint] : [`${fingerprint}:c`, `${fingerprint}:o`];
        for (const key of candidates) {
            const saved = await resumable.findSavedUpload(key);
            if (!saved) continue;
            const row = document.querySelector(`#${containerId} [data-upload-index="${index}"]`);
            if (row?.dataset.uploadState === 'queued') updateUploadQueueItem(containerId, index, 'queued', 'ימשיך מהנקודה שנעצר', resumableProgress(saved));
            break;
        }
    }
}

const UPLOAD_STATE_TEXT_CLASS = {
    duplicate: 'text-amber-300',
    success: 'text-emerald-300',
    error: 'text-red-300',
    active: 'text-cyan-300',
    waiting: 'text-amber-300',
    cancelled: 'text-slate-500'
};
const UPLOAD_STATE_ICON = {
    duplicate: 'copy',
    success: 'circle-check',
    error: 'circle-x',
    active: 'loader-circle',
    waiting: 'timer',
    cancelled: 'ban'
};

// progress: 0..1 לסרגל של השורה; בלי ערך — הסרגל נשאר כפי שהיה.
function updateUploadQueueItem(containerId, index, state, label, progress) {
    const row = document.querySelector(`#${containerId} [data-upload-index="${index}"]`);
    if (!row) return;
    const status = row.querySelector('.upload-queue-status');
    const icon = row.querySelector('.upload-queue-icon');
    const previousState = row.dataset.uploadState;
    row.dataset.uploadState = state;
    if (status) {
        if (status.textContent !== label) status.textContent = label;
        status.className = `upload-queue-status text-[11px] ${UPLOAD_STATE_TEXT_CLASS[state] || 'text-slate-400'}`;
    }
    const value = state === 'success' ? 1 : progress;
    if (typeof value === 'number' && Number.isFinite(value)) {
        const percent = Math.round(Math.max(0, Math.min(1, value)) * 100);
        const track = row.querySelector('.upload-queue-progress');
        if (track) {
            track.setAttribute('aria-valuenow', String(percent));
            track.style.setProperty('--upload-progress', `${percent}%`);
        }
        const percentLabel = row.querySelector('.upload-queue-percent');
        if (percentLabel) percentLabel.textContent = state === 'active' || (percent > 0 && percent < 100) ? ` · ${percent}%` : '';
    }
    const cancel = row.querySelector('.upload-queue-cancel');
    if (cancel) cancel.hidden = ['success', 'cancelled', 'error'].includes(state);
    // הסמל מתעדכן רק כשהמצב משתנה — לא בכל דיווח התקדמות.
    if (icon && previousState !== state) {
        icon.className = `upload-queue-icon ${UPLOAD_STATE_TEXT_CLASS[state] || 'text-amber-400'}`;
        icon.innerHTML = `<i data-lucide="${UPLOAD_STATE_ICON[state] || 'image'}" class="w-3.5 h-3.5 ${state === 'active' ? 'animate-spin' : ''}"></i>`;
        window.scheduleIconRefresh();
    }
}

// שורת הסיכום שמעל התור והסרגל הכולל. summary=null מאפס אותם.
function updateUploadSummary(summary, text = '') {
    const box = document.getElementById('userUploadSummary');
    const label = document.getElementById('userUploadSummaryText');
    const track = document.getElementById('userUploadOverall');
    if (!box) return;
    if (!summary) {
        box.classList.add('hidden');
        if (label) label.textContent = '';
        if (track) {
            track.setAttribute('aria-valuenow', '0');
            track.style.setProperty('--upload-progress', '0%');
        }
        return;
    }
    box.classList.remove('hidden');
    if (label && label.textContent !== text) label.textContent = text;
    if (track) {
        const percent = Math.round(Math.max(0, Math.min(1, summary.progress || 0)) * 100);
        track.setAttribute('aria-valuenow', String(percent));
        track.style.setProperty('--upload-progress', `${percent}%`);
    }
}

// ביטול קובץ אחד: לפני ההעלאה הוא פשוט מדולג; באמצע — הבקשה נקטעת, והעלאה
// בחלקים מבוטלת גם ב-Worker כדי שלא יישארו חלקים יתומים.
window.cancelUploadItem = function(containerId, index) {
    const key = uploadRowKey(containerId, index);
    cancelledUploadRows.add(key);
    let handled = false;
    for (const [itemId, row] of uploadQueueRows) {
        if (row.containerId !== containerId || row.index !== index) continue;
        handled = activeUploadQueue?.cancel(itemId) || handled;
        if (row.resumeKey) window.abortResumableUpload?.(row.resumeKey).catch?.(() => {});
    }
    if (!handled) updateUploadQueueItem(containerId, index, 'cancelled', 'בוטל');
};

let uploadPaused = false;

function waitWhileUploadPaused() {
    return new Promise(resolve => {
        const check = () => uploadPaused ? window.setTimeout(check, 250) : resolve();
        check();
    });
}

window.toggleUploadPause = function() {
    uploadPaused = !uploadPaused;
    const button = document.getElementById('userUploadPauseBtn');
    if (button) button.textContent = uploadPaused ? 'המשך העלאה' : 'השהה';
    const text = document.getElementById('userUploadProgressText');
    if (uploadPaused && text) text.textContent = 'תור ההעלאה מושהה. הקבצים שכבר בדרך יסתיימו בבטחה.';
};

function failedUploadCount() {
    return activeUploadQueue ? activeUploadQueue.summary().error : 0;
}

function updateUploadControlButtons(running = false) {
    const pause = document.getElementById('userUploadPauseBtn');
    const retry = document.getElementById('userUploadRetryBtn');
    if (pause) pause.classList.toggle('hidden', !running);
    if (retry) retry.classList.toggle('hidden', running || failedUploadCount() === 0);
}

const UPLOAD_STATE_LABELS = { queued: 'בתור', success: 'הושלם', cancelled: 'בוטל' };

function uploadItemLabel(item, mode) {
    if (item.state === 'active') {
        const verb = mode === 'pending' ? 'שולח' : 'מעלה';
        return `${verb}${item.attempts > 1 ? ` · ניסיון ${item.attempts}` : ''}`;
    }
    if (item.state === 'waiting') {
        const seconds = Math.max(1, Math.ceil((item.nextRetryAt - Date.now()) / 1000));
        return `ניסיון חוזר בעוד ${seconds} שנ׳`;
    }
    if (item.state === 'error') return 'נכשל — נסה שוב';
    return UPLOAD_STATE_LABELS[item.state] || 'ממתין';
}

// מריץ את התור על הרשומות שהוכנו. mode: 'direct' (גלריה) או 'pending' (לאישור).
async function runUploadQueue(records, { containerId, mode }) {
    const { queue: queueModule } = await loadUploadModules();
    const text = document.getElementById(containerId === 'adminUploadQueue' ? 'adminUploadProgressText' : 'userUploadProgressText');
    uploadQueueRows.clear();
    activeUploadContainer = containerId;
    activeUploadQueue = queueModule.createUploadQueue({
        concurrency: UPLOAD_CONCURRENCY,
        waitWhilePaused: waitWhileUploadPaused,
        run: async (record, { signal, onProgress }) => {
            const options = { signal, onProgress, resumeKey: record._resumeKey || '' };
            if (mode === 'pending') await window.savePendingImageCloud(record, options);
            else await window.saveImageToCloud(record, options);
            return true;
        },
        onChange: (item, summary) => {
            const row = uploadQueueRows.get(item.id);
            if (row) updateUploadQueueItem(row.containerId, row.index, item.state, uploadItemLabel(item, mode), item.progress);
            const summaryText = queueModule.formatUploadSummary(summary);
            updateUploadSummary(summary, summaryText);
            if (text && !uploadPaused) text.textContent = summaryText;
            if (item.state === 'error' && item.error) {
                console.warn('Single upload failed:', item.error);
                window.reportClientError?.(item.error, 'upload');
            }
        }
    });
    for (const record of records) {
        const { uploadQueueIndex, ...imageRecord } = record;
        const [item] = activeUploadQueue.add({
            id: imageRecord.id,
            payload: imageRecord,
            size: Number(imageRecord.sourceFile?.size) || Number(imageRecord.originalSize) || 0
        });
        uploadQueueRows.set(item.id, { containerId, index: uploadQueueIndex, resumeKey: imageRecord._resumeKey || '' });
        // קובץ שבוטל בזמן ההכנה אינו עולה.
        if (cancelledUploadRows.has(uploadRowKey(containerId, uploadQueueIndex))) activeUploadQueue.cancel(item.id);
    }
    return activeUploadQueue.start();
}

window.retryFailedUploads = async function() {
    if (!activeUploadQueue || failedUploadCount() === 0) return;
    uploadPaused = false;
    activeUploadQueue.retryFailed();
    updateUploadControlButtons(true);
    window.markSiteBusy?.('upload');
    const progress = document.getElementById('userUploadProgress');
    progress?.classList.remove('hidden');
    try {
        const summary = await activeUploadQueue.start();
        window.showNotification(summary.error ? `${summary.error} קבצים עדיין לא הועלו.` : 'כל הקבצים הועלו בהצלחה.', summary.error === 0);
    } finally {
        progress?.classList.add('hidden');
        updateUploadControlButtons(false);
        window.clearSiteBusy?.('upload');
    }
};

function canSendOriginalUploads() {
    return Boolean(window.state.isAdminLoggedIn || ['admin', 'super_admin'].includes(window.state.userRole));
}

function uploadScope() {
    return window.state.currentUser?.uid || '';
}

// בפתיחת חלון ההעלאה: מתג "שלח את המקור" מוצג למנהלים בלבד, ותזכורת
// להעלאות שנקטעו (אחרי רענון) — בחירה מחודשת של אותו קובץ ממשיכה אותן.
window.prepareUploadModal = async function() {
    const toggle = document.getElementById('userUploadOriginalToggle');
    const allowed = canSendOriginalUploads();
    if (toggle) toggle.classList.toggle('hidden', !allowed);
    const checkbox = document.getElementById('userUploadSendOriginal');
    if (checkbox && !allowed) checkbox.checked = false;
    const hint = document.getElementById('userUploadResumeHint');
    if (!hint) return;
    try {
        const { resumable } = await loadUploadModules();
        const saved = await resumable.listSavedUploads({ scope: uploadScope() });
        if (!saved.length) {
            hint.classList.add('hidden');
            hint.textContent = '';
            return;
        }
        const names = saved.slice(0, 3).map(item => item.name || 'קובץ').join(', ');
        hint.textContent = `${saved.length === 1 ? 'העלאה אחת לא הושלמה' : `${saved.length} העלאות לא הושלמו`}: ${names}${saved.length > 3 ? ' ועוד' : ''}. בחרו שוב את אותם קבצים, וההעלאה תמשיך מהמקום שבו נעצרה.`;
        hint.classList.remove('hidden');
    } catch (error) {
        hint.classList.add('hidden');
    }
};

async function processFilesWithFolders(files, targetFolderId = 'auto', isAdmin = false, options = {}) {
    const newImages = []; let processedCount = 0;
    const fallbackFolderId = window.safeRecordId(
        window.state.folders.find(folder => window.safeRecordId(folder.id) === '4')?.id
        || window.state.folders.find(folder => window.safeRecordId(folder.id) !== 'all')?.id
    );
    if (!fallbackFolderId) throw new Error('יש ליצור לפחות תיקיית יעד אחת לפני העלאת קבצים.');
    const progressEl = document.getElementById(isAdmin ? 'adminUploadProgressText' : 'userUploadProgressText');
    const queueId = isAdmin ? 'adminUploadQueue' : 'userUploadQueue';
    const { resumable, compress, hashing } = await loadUploadModules();
    const scope = uploadScope();
    // העלאה שמורה מריצה קודמת: אותו מזהה מדיה, כדי שה-Worker ימשיך את אותו קובץ.
    const resumeFor = async (blob, key) => {
        if (!resumable.shouldUseResumableUpload(blob.size)) return { resumeKey: '', saved: null };
        const resumeKey = key || await resumable.fingerprintFile(blob, scope);
        return { resumeKey, saved: await resumable.findSavedUpload(resumeKey) };
    };
    for (let i = 0; i < files.length; i++) {
        await waitWhileUploadPaused();
        const file = files[i]; let destFolderId = targetFolderId === 'auto' ? null : targetFolderId; let folderName = "כללי";
        if (cancelledUploadRows.has(uploadRowKey(queueId, i))) {
            processedCount++;
            continue;
        }
        updateUploadQueueItem(queueId, i, 'active', 'מעבד');
        // טביעת התוכן של הקובץ כפי שנבחר (לפני הקטנה): נשמרת ברשומה ונבדקת
        // מול השרת לפני ההעלאה. בקובץ גדול מוצגת ההתקדמות של החישוב.
        let contentHash = '';
        let duplicateLookup = [];
        // סרטון מעל 1GB ממילא אינו עולה — אין טעם לקרוא את כולו לחישוב הטביעה.
        if (!(isSupportedVideoFile(file) && file.size > MAX_VIDEO_UPLOAD_BYTES)) {
            try {
                const fingerprint = await hashing.fingerprintForUpload(file, {
                    onProgress: progress => updateUploadQueueItem(queueId, i, 'active', `מחשב טביעה · ${Math.round(progress * 100)}%`)
                });
                contentHash = fingerprint.contentHash;
                duplicateLookup = fingerprint.lookup;
            } catch (error) {
                console.warn('File fingerprint failed:', error);
            }
        }
        if (file.webkitRelativePath) {
            const parts = file.webkitRelativePath.split('/');
            if (parts.length > 1) {
                folderName = parts[parts.length - 2];
                if (isAdmin && targetFolderId === 'auto') {
                    let existingFolder = window.state.folders.find(f => f.name === folderName);
                    if (!existingFolder) {
                        existingFolder = { id: 'folder_' + crypto.randomUUID(), name: folderName, icon: 'folder', isDefault: false };
                        await window.saveFolderToCloud(existingFolder);
                    }
                    destFolderId = existingFolder.id;
                }
            }
        }
        const isVideo = isSupportedVideoFile(file);
        const readyLabel = saved => (saved ? 'ימשיך מהנקודה שנעצר' : 'מוכן');
        // תאריך הצילום נקרא מהקובץ המקורי: תמונה עוברת אחר כך הקטנה ב-Canvas,
        // שמוחקת את ה-EXIF, ולכן זה הרגע היחיד שבו הוא זמין.
        const captureFields = isVideo && file.size > MAX_VIDEO_UPLOAD_BYTES
            ? {}
            : (await window.readUploadCaptureFields?.(file)) || {};
        if (isVideo && file.size > MAX_VIDEO_UPLOAD_BYTES) {
            updateUploadQueueItem(queueId, i, 'error', 'מעל 1GB');
        } else if (isVideo) {
            const videoMimeType = file.type || (/\.webm$/i.test(file.name) ? 'video/webm' : 'video/mp4');
            const videoFile = file.type ? file : new File([file], file.name, { type: videoMimeType, lastModified: file.lastModified });
            // הטביעה מהקובץ כפי שנבחר, כדי שתתאים לסימון "ימשיך" שבבחירה.
            const { resumeKey, saved } = await resumeFor(videoFile, resumable.shouldUseResumableUpload(file.size)
                ? await resumable.fingerprintFile(file, scope)
                : '');
            const videoInfo = await inspectVideoFile(videoFile);
            newImages.push({
                uploadQueueIndex: i,
                id: saved?.imageId || `img_${crypto.randomUUID()}`,
                folderId: destFolderId || fallbackFolderId, title: file.name.replace(/\.[^.]+$/, ''), url: '',
                sourceFile: videoFile, mediaType: 'video', mimeType: videoMimeType,
                duration: videoInfo.duration,
                thumbnailDataUrl: videoInfo.thumbnailDataUrl,
                contentHash, duplicateLookup, originalSize: file.size,
                ...(resumeKey ? { _resumeKey: resumeKey } : {}),
                date: new Date().toISOString().split('T')[0], createdAt: Date.now(), originalFolderName: folderName,
                ...captureFields
            });
            updateUploadQueueItem(queueId, i, 'ready', readyLabel(saved), saved ? resumableProgress(saved) : 0);
        } else {
            // תמונה ענקית מוקטנת ל-3840 פיקסלים ומקודדת מחדש (upload-compress.js);
            // מנהל שבחר "שלח את המקור" מעלה את הקובץ כמות שהוא.
            const prepared = await compress.prepareImageForUpload(file, { sendOriginal: Boolean(options.sendOriginal) });
            const blob = prepared.blob;
            const mimeType = String(blob.type || file.type || 'image/jpeg').toLowerCase();
            const uploadFile = prepared.compressed
                ? new File([blob], `${file.name.replace(/\.[^.]+$/, '')}.${mimeType === 'image/webp' ? 'webp' : 'jpg'}`, { type: mimeType, lastModified: file.lastModified })
                : file;
            const { resumeKey, saved } = await resumeFor(uploadFile, resumable.shouldUseResumableUpload(uploadFile.size)
                ? `${await resumable.fingerprintFile(file, scope)}:${prepared.compressed ? 'c' : 'o'}`
                : '');
            newImages.push({
                uploadQueueIndex: i,
                id: saved?.imageId || `img_${crypto.randomUUID()}`,
                folderId: destFolderId || fallbackFolderId, title: file.name.replace(/\.[^.]+$/, ''), url: '',
                sourceFile: uploadFile, mediaType: 'image', mimeType,
                contentHash, duplicateLookup, originalSize: file.size,
                ...(prepared.compressed ? { uploadedSize: uploadFile.size } : {}),
                ...(prepared.width && prepared.height ? { width: prepared.width, height: prepared.height } : {}),
                ...(prepared.captureDate ? { capturedAt: prepared.captureDate } : {}),
                ...(resumeKey ? { _resumeKey: resumeKey } : {}),
                date: new Date().toISOString().split('T')[0], createdAt: Date.now(), originalFolderName: folderName,
                ...captureFields
            });
            const sizeLabel = document.querySelector(`#${queueId} [data-upload-index="${i}"] .upload-queue-size`);
            if (sizeLabel && prepared.compressed) sizeLabel.textContent = `${formatFileSize(file.size)} ← ${formatFileSize(uploadFile.size)}`;
            updateUploadQueueItem(queueId, i, 'ready', readyLabel(saved), saved ? resumableProgress(saved) : 0);
        }
        processedCount++;
        if (progressEl) progressEl.innerText = `מעבד: ${Math.round((processedCount / files.length) * 100)}%`;
    }
    return newImages;
}

// כמה מהקובץ כבר עלה לפי המצב השמור בדפדפן (לפני שה-Worker אישר את הפרטים).
function resumableProgress(saved) {
    const size = Number(saved?.size) || 0;
    const partSize = Number(saved?.partSize) || 0;
    if (!size || !partSize) return 0;
    const parts = Array.isArray(saved.completedParts) ? saved.completedParts.length : 0;
    return Math.min(1, (parts * partSize) / size);
}

// אחרי שהתור סיים: הודעה, יומן פעילות, ניקוי הבחירה.
async function reportUploadSummary(summary, { mode, canUploadDirectly, admin = false }) {
    const uploadedCount = summary.success;
    const failedCount = summary.error;
    const cancelledCount = summary.cancelled;
    if (!uploadedCount && !cancelledCount) throw new Error('העלאת הקבצים נכשלה. ניתן לנסות שוב.');
    if (uploadedCount) {
        await window.logActivity('uploaded_images', 'media', '', `${uploadedCount} קבצים`, admin
            ? (failedCount ? `${failedCount} נכשלו` : 'העלאה דרך לוח הניהול')
            : `${canUploadDirectly ? 'העלאה ישירה' : 'נשלחו לאישור'}${failedCount ? `; ${failedCount} נכשלו` : ''}`);
    }
    const tail = `${failedCount ? `; ${failedCount} נכשלו וניתן לנסות שוב` : ''}${cancelledCount ? `; ${cancelledCount} בוטלו` : ''}`;
    if (!uploadedCount) {
        window.showNotification(`לא הועלו קבצים${tail}.`, failedCount === 0);
        return;
    }
    window.showNotification(admin
        ? `הועלו ${uploadedCount} קבצים לגלריה${tail}.`
        : (mode === 'pending'
            ? `${uploadedCount} קבצים נשלחו לאישור מנהל${tail}.`
            : `${uploadedCount} קבצים הועלו בהצלחה לגלריה${tail}!`), failedCount === 0);
}

async function handleAddPhotoAdmin(event, confirmed = false) {
    event?.preventDefault(); if (!window.checkAdminPermission()) return;
    const filesInput = document.getElementById('adminMultiFiles'); const folderInput = document.getElementById('adminFolderUpload');
    const targetFolderId = document.getElementById('adminTargetFolderSelect').value;
    let allFiles = [];
    if (filesInput && filesInput.files.length > 0) allFiles = [...allFiles, ...Array.from(filesInput.files)];
    if (folderInput && folderInput.files.length > 0) allFiles = [...allFiles, ...Array.from(folderInput.files)];
    allFiles = allFiles.filter(isSupportedMediaFile);

    if (allFiles.length === 0) { window.showNotification('נא לבחור תמונות, סרטונים או תיקייה', false); return; }
    if (!confirmed) {
        window.showConfirm(
            'העלאת קבצים לגלריה',
            `להעלות ${allFiles.length} קבצים לגלריה? הקבצים יעובדו ויישמרו בענן.`,
            () => handleAddPhotoAdmin(null, true)
        );
        return;
    }

    const progressContainer = document.getElementById('adminUploadProgress');
    if(progressContainer) progressContainer.classList.remove('hidden');
    const pText = document.getElementById('adminUploadProgressText');
    window.markSiteBusy?.('upload');

    try {
        uploadPaused = false;
        if(pText) pText.innerText = 'מכין את הקבצים להעלאה...';
        const newImages = await processFilesWithFolders(allFiles, targetFolderId, true);
        if (newImages.length === 0) throw new Error('לא נמצאו קובצי מדיה תקינים.');
        const uploadRecords = await resolveDuplicateMedia(newImages, 'adminUploadQueue');
        if (uploadRecords.length === 0) {
            window.showNotification('ההעלאה בוטלה או שכל הקבצים הכפולים דולגו.', true);
            return;
        }
        const summary = await runUploadQueue(uploadRecords, { containerId: 'adminUploadQueue', mode: 'direct' });
        await reportUploadSummary(summary, { mode: 'direct', canUploadDirectly: true, admin: true });
        if (!summary.error) {
            if(filesInput) filesInput.value = '';
            if(folderInput) folderInput.value = '';
        }
    } catch (error) {
        console.error('Admin upload failed:', error);
        window.reportClientError?.(error, 'upload');
        window.showNotification(error.message || 'העלאת התמונות נכשלה. נסה שוב.', false);
    } finally {
        if(progressContainer) progressContainer.classList.add('hidden');
        window.clearSiteBusy?.('upload');
    }
}

async function submitUserUpload(confirmed = false) {
    const approved = window.state.userApprovalStatus === 'approved';
    const canUploadDirectly = approved && ['uploader', 'admin', 'super_admin'].includes(window.state.userRole);
    const canSubmitForApproval = approved && window.state.userRole === 'viewer';
    if (!canUploadDirectly && !canSubmitForApproval) {
        window.showNotification('אין לחשבון שלך הרשאת העלאת תמונות.', false);
        return;
    }
    const filesInput = document.getElementById('userMultiFiles'); const folderInput = document.getElementById('userFolderUpload');
    const targetFolderEl = document.getElementById('userTargetFolderSelect');
    const targetFolderId = targetFolderEl?.value || '4';
    if (!window.state.folders.some(folder => window.safeRecordId(folder.id) === window.safeRecordId(targetFolderId))) {
        window.showNotification('נא לבחור תיקיית יעד תקינה.', false);
        return;
    }
    let allFiles = [];
    if (filesInput && filesInput.files.length > 0) allFiles = [...allFiles, ...Array.from(filesInput.files)];
    if (folderInput && folderInput.files.length > 0) allFiles = [...allFiles, ...Array.from(folderInput.files)];
    allFiles = allFiles.filter(isSupportedMediaFile);

    if (allFiles.length === 0) { window.showNotification('נא לבחור תמונות או סרטונים', false); return; }
    if (!confirmed) {
        window.showConfirm(
            canUploadDirectly ? 'העלאת תמונות לגלריה' : 'שליחת תמונות לאישור',
            canUploadDirectly
                ? `להעלות ${allFiles.length} קבצים ישירות לגלריה?`
                : `לשלוח ${allFiles.length} קבצים לאישור מנהל?`,
            () => submitUserUpload(true)
        );
        return;
    }
    const btn = document.getElementById('userUploadSubmitBtn');
    if(btn) btn.disabled = true;
    // גרסה חדשה של האתר לא תרענן את הדף באמצע ההעלאה.
    window.markSiteBusy?.('upload');
    // חלון האישור נסגר מיד: התור — עם הסרגלים וכפתורי הביטול — הוא מה שצריך לראות.
    window.closeModal?.('confirmModal');

    const progressContainer = document.getElementById('userUploadProgress');
    if(progressContainer) progressContainer.classList.remove('hidden');
    const pText = document.getElementById('userUploadProgressText');
    const sendOriginal = canSendOriginalUploads() && Boolean(document.getElementById('userUploadSendOriginal')?.checked);
    const mode = canUploadDirectly ? 'direct' : 'pending';

    try {
        uploadPaused = false;
        activeUploadQueue = null;
        updateUploadControlButtons(true);
        if(pText) pText.innerText = 'מכין את הקבצים להעלאה...';
        const newImages = await processFilesWithFolders(allFiles, targetFolderId, false, { sendOriginal });
        if (newImages.length === 0) {
            if ([...cancelledUploadRows].some(key => key.startsWith('userUploadQueue:'))) {
                window.showNotification('כל הקבצים בוטלו.', true);
                return;
            }
            throw new Error('לא נמצאו קובצי מדיה תקינים.');
        }
        const uploadRecords = await resolveDuplicateMedia(newImages, 'userUploadQueue');
        if (uploadRecords.length === 0) {
            window.showNotification('ההעלאה בוטלה או שכל הקבצים הכפולים דולגו.', true);
            return;
        }
        const summary = await runUploadQueue(uploadRecords, { containerId: 'userUploadQueue', mode });
        await reportUploadSummary(summary, { mode, canUploadDirectly });
        if (!summary.error) {
            if(filesInput) filesInput.value = '';
            if(folderInput) folderInput.value = '';
        }
        if (!summary.error && summary.success) window.closeModal('userUploadModal');
    } catch (error) {
        console.error('User upload failed:', error);
        window.reportClientError?.(error, 'upload');
        window.showNotification(error.message || 'העלאת התמונות נכשלה. נסה שוב.', false);
    } finally {
        if(progressContainer) progressContainer.classList.add('hidden');
        if(btn) btn.disabled = false;
        updateUploadControlButtons(false);
        window.clearSiteBusy?.('upload');
    }
}

async function handleCreateEmptyFolder(event, confirmed = false) {
    event?.preventDefault(); if (!window.checkAdminPermission()) return;
    const nameEl = document.getElementById('emptyFolderName');
    const name = nameEl ? nameEl.value.trim() : '';
    const iconEl = document.querySelector('input[name="emptyFolderIcon"]:checked');
    const icon = iconEl ? iconEl.value : 'folder';
    if (!name) return;
    if (window.state.folders.some(folder => String(folder.name || '').trim().toLowerCase() === name.toLowerCase())) {
        window.showNotification('כבר קיימת תיקייה בשם הזה.', false);
        return;
    }
    if (!confirmed) {
        window.showConfirm(
            'יצירת תיקייה חדשה',
            `ליצור בגלריה תיקייה חדשה בשם "${name}"?`,
            () => handleCreateEmptyFolder(null, true)
        );
        return;
    }
    const newFolder = { id: 'folder_' + crypto.randomUUID(), name, icon, isDefault: false };
    // תת־תיקייה: ההורה שנבחר בטופס (ריק = תיקייה עליונה). ה-Worker בודק עומק ומעגל.
    const parentId = window.safeRecordId(document.getElementById('emptyFolderParent')?.value);
    if (parentId) newFolder.parentId = parentId;
    try {
        await window.saveFolderToCloud(newFolder);
        if(nameEl) nameEl.value = '';
        window.showNotification(`התיקייה "${name}" נוצרה בענן!`);
    } catch (error) {
        console.error('Folder creation failed:', error);
        window.showNotification(error.message || 'יצירת התיקייה נכשלה. נסה שוב.', false);
    }
}


function handleDeleteFolder(event, folderId) {
    event.stopPropagation(); if (!window.checkAdminPermission()) return;
    folderId = window.safeRecordId(folderId);
    if (folderId === 'all') {
        window.showNotification('תיקיית „הכול” היא תצוגה כללית ואינה תיקייה אמיתית למחיקה.', false);
        return;
    }
    const folder = window.state.folders.find(item => window.safeRecordId(item.id) === folderId);
    // אין מחיקה מדורגת: קודם מעבירים או מוחקים את תת־התיקיות (גם ה-Worker אוכף).
    const children = currentFolderTree().childrenOf(folderId);
    if (children.length) {
        window.showNotification(`אי אפשר למחוק תיקייה שיש בה תת־תיקיות (${children.length}). העבר או מחק קודם את תת־התיקיות.`, false);
        return;
    }
    if (!window.state.isSuperAdmin) {
        window.showConfirm('בקשת מחיקת תיקייה', 'לשלוח למנהל־העל בקשה למחיקת התיקייה?', async () => {
            try {
                await window.requestContentDeletion('folder', folderId, folder?.name || 'תיקייה');
                window.showNotification('בקשת המחיקה נשלחה למנהל־העל.');
            } catch (error) {
                window.showNotification(error.message || 'שליחת הבקשה נכשלה.', false);
            }
        });
        return;
    }
    const mediaCount = window.state.folderCounts
        ? (Number(window.state.folderCounts[folderId]) || 0)
        : window.state.images.filter(item => window.safeRecordId(item.folderId) === folderId).length;
    window.showConfirm('העברת תיקייה לסל', `להעביר את התיקייה ואת ${mediaCount} הפריטים שבתוכה לסל המחזור? יהיה אפשר לשחזר הכול יחד.`, async () => {
        try {
            await window.moveFolderToTrash(folderId);
            window.showNotification('התיקייה הועברה לסל המחזור.');
        } catch (error) {
            console.error('moveFolderToTrash failed:', error);
            window.showNotification('העברת התיקייה לסל נכשלה.', false);
        }
    });
}

function handleDeleteImage(id) {
    if (!window.checkAdminPermission()) return;
    id = window.safeRecordId(id);
    if (!id) return;
    const image = window.state.images.find(item => window.safeRecordId(item.id) === id);
    if (!window.state.isSuperAdmin) {
        window.showConfirm('בקשת מחיקת תמונה', 'לשלוח למנהל־העל בקשה למחיקת התמונה?', async () => {
            try {
                await window.requestContentDeletion('image', id, image?.title || 'תמונה');
                window.showNotification('בקשת המחיקה נשלחה למנהל־העל.');
            } catch (error) {
                window.showNotification(error.message || 'שליחת הבקשה נכשלה.', false);
            }
        });
        return;
    }
    window.showConfirm('העברת תמונה לסל', 'להעביר את התמונה לסל המחזור? ניתן יהיה לשחזר אותה.', async () => {
        try {
            await window.moveImageToTrash(id);
        } catch (error) {
            console.error('moveImageToTrash failed:', error);
            window.showNotification('העברת התמונה לסל נכשלה.', false);
        }
    });
}

function changeImageFolder(id) {
    if (!window.checkAdminPermission()) return;
    id = window.safeRecordId(id);
    const img = window.state.images.find(i => window.safeRecordId(i.id) === id); if (!img) return;
    const s = document.getElementById('moveFolderSelect');
    if(!s) return;
    // לפי העץ, עם הזחה לתת־תיקיות.
    s.innerHTML = folderOptionsHtml({ selectedId: img.folderId });
    const moveBtn = document.getElementById('moveFolderSubmitBtn');
    if(moveBtn) {
        moveBtn.onclick = () => {
            const targetFolderId = window.safeRecordId(s.value);
            if (!window.state.folders.some(folder => window.safeRecordId(folder.id) === targetFolderId)) return;
            const targetFolder = window.state.folders.find(folder => window.safeRecordId(folder.id) === targetFolderId);
            window.showConfirm(
                'העברת תמונה',
                `להעביר את התמונה "${img.title || 'תמונה'}" לתיקייה "${targetFolder?.name || 'התיקייה שנבחרה'}"?`,
                async () => {
                    try {
                        await window.saveImageToCloud({ ...img, folderId: targetFolderId });
                        window.closeModal('moveFolderModal');
                        window.showNotification("עודכן בהצלחה");
                    } catch (error) {
                        console.error('Move image failed:', error);
                        window.showNotification('העברת התמונה נכשלה.', false);
                        throw error;
                    }
                }
            );
        };
    }
    window.openModal('moveFolderModal');
}

// --- 8. Lightbox Display ---

// מחברים את המחוות ואת המצגת בפתיחה הראשונה של התצוגה המלאה.
let lightboxInteractionsReady = false;
function ensureLightboxInteractions() {
    if (lightboxInteractionsReady) return;
    lightboxInteractionsReady = true;
    const currentItem = () => currentFilteredImages[window.state.currentLightboxIndex];
    initLightboxGestures({
        navigate: step => navigateLightbox(step),
        close: () => window.closeLightbox(),
        atStart: () => window.state.currentLightboxIndex <= 0,
        atEnd: () => window.state.currentLightboxIndex >= currentFilteredImages.length - 1,
        // הזום מחליף לקובץ המקורי ברזולוציה מלאה, לא לתצוגה הבינונית.
        // תמונה ערוכה נשארת בזום על התצוגה הערוכה: המקור אינו ערוך.
        getOriginalUrl: () => {
            const item = currentItem();
            return item && !window.isVideoRecord(item) && !recordEdit(item) ? window.safeImageUrl(item.url) : '';
        },
        canZoom: () => !isSlideshowActive() && !window.isVideoRecord(currentItem()),
        canSwipe: () => true
    });
    initLightboxSlideshow({
        getItems: () => currentFilteredImages,
        getIndex: () => window.state.currentLightboxIndex,
        showIndex: index => showLightboxIndex(index),
        isVideo: item => window.isVideoRecord(item),
        notify: (text, ok) => window.showNotification(text, ok)
    });
}

// items: רשימת דפדוף מפורשת, לקישור ישיר לפריט שאינו בתצוגה הנוכחית;
// בלעדיה — מה שהגלריה מציגה עכשיו, כמו בלחיצה על כרטיס. מחזיר האם נפתח.
function openLightbox(imageId, items = null) {
    imageId = window.safeRecordId(imageId);
    currentFilteredImages = Array.isArray(items) ? items : getFilteredSortedImages();
    window.state.currentLightboxIndex = currentFilteredImages.findIndex(img => window.safeRecordId(img.id) === imageId);
    if (window.state.currentLightboxIndex === -1) return false;
    ensureLightboxInteractions();
    // ה-hash שלפני הפתיחה (#person/<id> של אלבום, למשל) חוזר בסגירה.
    const wasOpen = isLightboxOpen();
    if (!wasOpen) hashBeforeLightbox = hashToRestore(window.location?.hash);
    window.recordMediaView(imageId);
    // בפתיחה אין תמונה קודמת שכדאי להשאיר על המסך: הפריט מוצג מיד.
    updateLightbox(true);
    // קישור לפריט אחר כשהתצוגה כבר פתוחה: openModal שוב היה שומר כ"מוקד
    // הקודם" כפתור שבתוך התצוגה, והסגירה הייתה מחזירה את המוקד לחלון מוסתר.
    if (!wasOpen) {
        window.openModal('lightboxModal');
        syncLightboxBrand();
        if (!prefersReducedMotion()) morphOpen(document.getElementById('lightboxImage'), cardImageOf(imageId));
    }
    return true;
}

// תמונת הכרטיס של פריט, כשהוא מצויר ברשת — משם התצוגה המלאה נפתחת ולשם
// היא חוזרת.
function cardImageOf(id) {
    return galleryRenderedCards.find(card => card.id === window.safeRecordId(id))?.node?.querySelector?.('img.gallery-card-img') || null;
}

function syncLightboxFilmstrip() {
    renderFilmstrip(document.getElementById('lightboxFilmstrip'), currentFilteredImages, window.state.currentLightboxIndex, {
        idOf: item => window.safeRecordId(item.id),
        urlOf: heroTileUrl,
        labelOf: item => String(item.title || mediaAltText(item)),
        isVideo: item => window.isVideoRecord(item),
        onSelect: index => { showLightboxIndex(index); slideshowNoteNavigation(); },
        calm: prefersReducedMotion()
    });
}

// הלוגו של הגלריה מעל התצוגה המלאה — אותו לוגו שמצויר בהורדה (brand-mark.js):
// לצופה, כשמנהל־העל הפעיל סימן מים; מנהלים רואים את התמונה נקייה. ההגדרה
// נקראת ממטמון של חמש דקות (download-privacy-ui.js), ולכן אינה מאטה את הפתיחה.
let lightboxBrandModule = null;
async function syncLightboxBrand() {
    const badge = document.getElementById('lightboxBrand');
    if (!badge) return;
    if (window.state.isAdminLoggedIn) { badge.hidden = true; return; }
    try {
        lightboxBrandModule ||= Promise.all([import('./download-privacy-ui.js'), import('./download-privacy.js')]);
        const [{ loadDownloadSettings }, { watermarkTextFor }] = await lightboxBrandModule;
        const settings = await loadDownloadSettings();
        badge.hidden = !settings.watermarkEnabled;
        if (!settings.watermarkEnabled) return;
        badge.dataset.position = settings.watermarkPosition || 'bottom-left';
        badge.dataset.style = settings.watermarkStyle || 'seal';
        badge.dataset.size = settings.watermarkSize || 'm';
        badge.style.setProperty('--brand-opacity', String(settings.watermarkOpacity ?? 0.82));
        const text = document.getElementById('lightboxBrandText');
        if (text) text.textContent = watermarkTextFor(settings);
    } catch (error) {
        lightboxBrandModule = null;
        badge.hidden = true;
    }
}

function isLightboxOpen() {
    const lightbox = document.getElementById('lightboxModal');
    return Boolean(lightbox && !lightbox.classList.contains('hidden'));
}

function showLightboxIndex(index) {
    if (currentFilteredImages.length === 0) return;
    const activeVideo = document.getElementById('lightboxVideo');
    if (activeVideo) activeVideo.pause();
    window.state.currentLightboxIndex = (index + currentFilteredImages.length) % currentFilteredImages.length;
    updateLightbox();
}

function navigateLightbox(step) {
    if (currentFilteredImages.length === 0) return;
    showLightboxIndex(window.state.currentLightboxIndex + step);
    // במצגת: מעבר ידני נותן לשקופית החדשה זמן מלא.
    slideshowNoteNavigation();
}

// --- כיתוב ותגיות: עריכה למנהל מתוך התצוגה המלאה ---
// הרשומה נכתבת במיזוג (רק שדות התיאור), וה־Worker מנרמל אותה ומחזיר את
// הרשומה המלאה. captionSource: 'manual' מבטיח שריצת ההשלמה לא תדרוס את העריכה.
function replaceLoadedRecord(list, record) {
    if (!Array.isArray(list)) return list;
    const id = window.safeRecordId(record.id);
    return list.map(item => (window.safeRecordId(item?.id) === id ? record : item));
}

async function saveMediaDescription(imageId, { caption, sceneTags }) {
    if (!window.state.isAdminLoggedIn) throw new Error('עריכת הכיתוב זמינה למנהלים בלבד.');
    const id = window.safeRecordId(imageId);
    const current = currentFilteredImages.find(item => window.safeRecordId(item.id) === id)
        || (window.state.images || []).find(item => window.safeRecordId(item.id) === id);
    if (!id || !current) throw new Error('הפריט לא נמצא. רענן ונסה שוב.');
    const { doc, setDoc } = window.firestoreModules;
    const patch = { caption, sceneTags, captionSource: 'manual', captionEditedAt: Date.now() };
    const result = await setDoc(doc(window.db, 'artifacts', window.appId, 'public', 'data', 'images', id), patch, { merge: true });
    let saved;
    if (result?.data && typeof result.data === 'object') {
        saved = { ...result.data, id };
    } else {
        saved = { ...current, ...patch };
        if (!caption) delete saved.caption;
        if (!sceneTags.length) delete saved.sceneTags;
    }
    window.state.images = replaceLoadedRecord(window.state.images, saved);
    window.state.latestImages = replaceLoadedRecord(window.state.latestImages, saved);
    if (window.state.tempSearchResults !== null) window.state.tempSearchResults = replaceLoadedRecord(window.state.tempSearchResults, saved);
    currentFilteredImages = replaceLoadedRecord(currentFilteredImages, saved);
    window.noteGalleryImageUpserted?.(saved);
    window.renderImages();
    // בתצוגה המלאה מתעדכן רק התיאור; התמונה עצמה אינה נטענת מחדש.
    const lightbox = document.getElementById('lightboxModal');
    const shown = currentFilteredImages[window.state.currentLightboxIndex];
    if (lightbox && !lightbox.classList.contains('hidden') && window.safeRecordId(shown?.id) === id) {
        renderLightboxDescription(saved, { canEdit: true });
    }
    return saved;
}

// הפריט שמוצג עכשיו בתצוגה המלאה — לחלון התיוג הידני (manual-tags.js).
window.currentLightboxRecord = () => currentFilteredImages[window.state.currentLightboxIndex] || null;
window.openLightboxTagger = function() {
    if (!window.checkAdminPermission()) return;
    // מצגת שרצה הייתה מחליפה את הפריט שמאחורי החלון בזמן התיוג.
    stopSlideshow({ silent: true });
    window.openManualTagger?.();
};

// רשומה שהשתנתה מחוץ לזרימה הרגילה (עריכת סיבוב/חיתוך, תצוגות חדשות, סדר ידני):
// כל העותקים שבזיכרון מתעדכנים, והתצוגה המלאה מוצגת מחדש כשהפריט פתוח בה.
function applyUpdatedMediaRecords(records, { refreshLightbox = true } = {}) {
    const list = (Array.isArray(records) ? records : [records]).filter(record => window.safeRecordId(record?.id));
    if (!list.length) return;
    for (const saved of list) {
        window.state.images = replaceLoadedRecord(window.state.images, saved);
        window.state.latestImages = replaceLoadedRecord(window.state.latestImages, saved);
        if (window.state.tempSearchResults !== null) window.state.tempSearchResults = replaceLoadedRecord(window.state.tempSearchResults, saved);
        currentFilteredImages = replaceLoadedRecord(currentFilteredImages, saved);
        window.noteGalleryImageUpserted?.(saved);
        noteCoverRecord(saved);
    }
    window.renderImages();
    window.renderFolders();
    const lightbox = document.getElementById('lightboxModal');
    const shown = currentFilteredImages[window.state.currentLightboxIndex];
    if (refreshLightbox && lightbox && !lightbox.classList.contains('hidden')
        && list.some(record => window.safeRecordId(record.id) === window.safeRecordId(shown?.id))) {
        updateLightbox(true);
    }
}
window.applyGalleryRecordUpdates = applyUpdatedMediaRecords;

// --- כלי המנהל בתצוגה המלאה: עריכה, תמונת שער והורדת המקור ---
let mediaEditUiPromise = null;
function openMediaEditorFor(img) {
    if (!window.checkAdminPermission()) return;
    stopSlideshow({ silent: true });
    mediaEditUiPromise ||= import('./media-edit-ui.js').catch(error => {
        mediaEditUiPromise = null;
        throw error;
    });
    mediaEditUiPromise
        .then(module => module.openMediaEditor(img, { onSaved: record => applyUpdatedMediaRecords(record) }))
        .catch(error => {
            console.error('Media editor failed to load:', error);
            window.showNotification('עורך התמונה לא נטען. בדוק את החיבור ונסה שוב.', false);
        });
}

// "קבע כתמונת שער": השער של התיקייה שבה הפריט נמצא. לחיצה נוספת על שער קיים
// מחזירה את התיקייה לסמל (null מוחק את השדה בשרת).
async function setFolderCover(folderId, imageId) {
    if (!window.checkAdminPermission()) return;
    const folder = currentFolderTree().get(folderId);
    if (!folder) return;
    const id = window.safeRecordId(imageId);
    const clearing = window.safeRecordId(folder.coverImageId) === id;
    try {
        await window.saveFolderToCloud({ ...folder, coverImageId: clearing ? null : id });
        window.showNotification(clearing ? `תמונת השער של "${folder.name || 'התיקייה'}" הוסרה.` : `התמונה נקבעה כתמונת השער של "${folder.name || 'התיקייה'}".`);
        const shown = currentFilteredImages[window.state.currentLightboxIndex];
        if (shown) syncLightboxAdminTools(shown, window.isVideoRecord(shown));
    } catch (error) {
        console.error('Set folder cover failed:', error);
        window.showNotification(error.message || 'קביעת תמונת השער נכשלה.', false);
    }
}
window.setFolderCover = setFolderCover;

// לצופה הכלים מוסתרים; ה-Worker בודק את ההרשאה בכל מקרה.
function syncLightboxAdminTools(img, isVideo) {
    const admin = Boolean(window.state.isAdminLoggedIn) && !galleryEditBlocked();
    const folder = currentFolderTree().get(img?.folderId);
    const editButton = document.getElementById('lightboxEditMedia');
    if (editButton) {
        editButton.hidden = !admin || isVideo;
        editButton.onclick = admin && !isVideo ? () => openMediaEditorFor(img) : null;
    }
    const coverButton = document.getElementById('lightboxSetCover');
    if (coverButton) {
        const isCover = Boolean(folder) && window.safeRecordId(folder.coverImageId) === window.safeRecordId(img?.id);
        coverButton.hidden = !admin || !folder;
        coverButton.setAttribute('aria-pressed', isCover ? 'true' : 'false');
        coverButton.title = isCover ? 'זו תמונת השער של התיקייה — לחיצה מסירה אותה' : 'קבע כתמונת שער של התיקייה';
        coverButton.onclick = admin && folder ? () => setFolderCover(folder.id, img.id) : null;
    }
    const originalButton = document.getElementById('lightboxDownloadOriginal');
    if (originalButton) {
        const edited = !isVideo && Boolean(recordEdit(img));
        originalButton.hidden = !edited;
        originalButton.onclick = edited ? () => window.downloadGalleryMedia(img, { original: true }) : null;
    }
}

function editCurrentLightboxDescription() {
    if (!window.checkAdminPermission()) return;
    const img = currentFilteredImages[window.state.currentLightboxIndex];
    if (!img) return;
    // מצגת שרצה הייתה מחליפה את הפריט שמאחורי החלון בזמן העריכה.
    stopSlideshow({ silent: true });
    openDescriptionEditor(img, { onSave: values => saveMediaDescription(img.id, values) });
}

// תגית בתצוגה המלאה: סוגרת את התצוגה ומסננת את הגלריה לאותו סוג רגע.
function filterBySceneTagFromLightbox(tagId) {
    if (!isSceneTagId(tagId)) return;
    window.closeLightbox();
    if (activeSceneTag() !== tagId) window.setGallerySceneTag(tagId);
}

// נקרא גם מ-closeModal (Escape הכללי) וגם מכפתור הסגירה.
window.onLightboxClosed = function() {
    stopSlideshow({ silent: true });
    resetLightboxZoom();
    restoreHashAfterLightbox();
};

// --- קישור ישיר לפריט ושיתוף (media-link.js) ---
// בזמן שהתצוגה המלאה פתוחה הכתובת היא #media/<id> של הפריט המוצג, כך שאפשר
// להעתיק אותה מהדפדפן כמו מכפתור "שתף". כל השינויים ב-hash כאן הם
// replaceState: פתיחה, דפדוף וסגירה אינם מוסיפים רשומות להיסטוריה, וכפתור
// "חזור" אינו עובר תמונה־תמונה. replaceState גם אינו מפעיל hashchange,
// ולכן אינו חוזר אל הנתב שב-app.js.
let hashBeforeLightbox = '';
let lightboxOwnsHash = false;
// מתקדם בכל פתיחה מקישור ובכל איפוס (התנתקות, החלפת חשבון): קישור שהתחיל
// להיטען לפני כן אינו נפתח כשהתשובה חוזרת.
let mediaLinkGeneration = 0;

function replaceLocationHash(hash) {
    try {
        window.history.replaceState(window.history.state, document.title, `${window.location.pathname}${window.location.search}${hash}`);
    } catch (error) {
        // היסטוריה חסומה (למשל בתוך מסגרת): הכתובת פשוט אינה מתעדכנת.
    }
}

function syncLightboxHash(img) {
    const hash = mediaHash(window.safeRecordId(img?.id));
    // בלי כתובת (בדיקות Node של הגלריה) אין מה לעדכן.
    if (!hash || !window.location) return;
    lightboxOwnsHash = true;
    if (window.location.hash !== hash) replaceLocationHash(hash);
}

// הסגירה מחזירה את מה שהיה לפני הפתיחה — רק אם התצוגה היא שכתבה את ה-hash.
// סגירה כללית (closeModal) של תצוגה שלא נפתחה אינה מוחקת קישור שעוד ממתין
// לאישור הצפייה.
function restoreHashAfterLightbox() {
    if (!lightboxOwnsHash) return;
    lightboxOwnsHash = false;
    if (parseMediaRoute(window.location.hash)) replaceLocationHash(hashBeforeLightbox);
    hashBeforeLightbox = '';
}

// הגלריה פתוחה לצופה הזה: ההזנה של gallery-feed.js פועלת רק אחרי אישור הצפייה.
function canViewGallery() {
    return typeof window.isGalleryFeedActive === 'function' && window.isGalleryFeedActive();
}

// נקרא מ-app.js בכל שינוי של ה-hash, וגם אחרי שהגלריה נפתחה למשתמש מאושר
// (session-auth.js). לפני אישור הצפייה אין מה לפתוח: שער הגישה מוצג, והקישור
// נשאר בכתובת עד שהצפייה תאושר. פריט שבתצוגה הנוכחית נפתח בה; אחרת הרשומה
// נטענת לפי מזהה, והדפדוף הוא בתיקייה שלה (העמוד הראשון, מהמטמון של
// gallery-feed.js כשכבר נטען), עם הפריט עצמו גם כשהוא ישן יותר מהעמוד.
async function openMediaFromLink(hash = window.location.hash) {
    const route = parseMediaRoute(hash);
    if (!route) {
        // כפתור "חזור" מקישור שהודבק בלשונית פתוחה: התצוגה נסגרת איתו.
        if (lightboxOwnsHash && isLightboxOpen()) window.closeLightbox();
        return;
    }
    if (!canViewGallery()) return;
    const mediaId = route.mediaId;
    const shown = currentFilteredImages[window.state.currentLightboxIndex];
    if (isLightboxOpen() && window.safeRecordId(shown?.id) === mediaId) return;
    const generation = ++mediaLinkGeneration;
    // בדיקה לפני הפתיחה, כדי שתצוגה פתוחה לא תאבד את רשימת הדפדוף שלה
    // כשהפריט אינו ברשימה הנוכחית.
    const visible = getFilteredSortedImages();
    if (visible.some(img => window.safeRecordId(img.id) === mediaId)) {
        openLightbox(mediaId, visible);
        return;
    }
    try {
        const loaded = findRecordById([window.state.images, window.state.tempSearchResults, window.state.latestImages], mediaId, window.safeRecordId);
        const record = loaded || await window.fetchGalleryImageById(mediaId);
        if (generation !== mediaLinkGeneration || !canViewGallery()) return;
        if (!record) {
            if (parseMediaRoute(window.location.hash)?.mediaId === mediaId) replaceLocationHash('');
            window.showNotification('הפריט שבקישור לא נמצא. ייתכן שהוא נמחק, או שהקישור שגוי.', false);
            return;
        }
        const folderItems = await window.prefetchFolderImages(record.folderId).catch(error => {
            console.warn('Media link folder failed to load:', error);
            return [];
        });
        if (generation !== mediaLinkGeneration || !canViewGallery()) return;
        openLightbox(mediaId, sortGalleryItems(withRecord(folderItems, record, window.safeRecordId)));
    } catch (error) {
        if (generation !== mediaLinkGeneration) return;
        console.warn('Media link failed to open:', error);
        window.showNotification('פתיחת הקישור נכשלה. נסה שוב בעוד רגע.', false);
    }
}

// התנתקות, החלפת חשבון או אובדן אישור (clearPrivateGalleryViews ב-session-auth.js):
// פריט פרטי אינו נשאר על המסך, וקישור שכבר נפתח אינו נפתח מחדש למשתמש הבא
// (הסגירה מנקה את ה-hash). קישור שמבקר הגיע איתו ועוד לא נפתח נשאר בכתובת,
// כדי שייפתח אחרי הכניסה. גם ה-hash שלפני הפתיחה אינו חוזר: #person/<id> של
// אלבום שהמשתמש פתח היה נפתח מחדש למשתמש הבא (resetPeopleState ב-people.js
// אינו רואה אותו, כי בזמן הזה הכתובת היא עוד #media/<id>).
function resetMediaLinkState() {
    mediaLinkGeneration += 1;
    hashBeforeLightbox = '';
    if (isLightboxOpen()) window.closeLightbox();
}

// העתקה ללוח: Clipboard API, ובלעדיו (דף שאינו מאובטח, דפדפן ישן, הרשאה
// שנדחתה) העתקה משדה זמני. מחזיר האם הועתק.
async function copyTextToClipboard(text) {
    try {
        if (navigator.clipboard?.writeText) {
            await navigator.clipboard.writeText(text);
            return true;
        }
    } catch (error) {
        // ננסה את הדרך הישנה.
    }
    // הסימון בשדה הזמני לוקח את המוקד; אחרי ההעתקה הוא חוזר לכפתור "שתף".
    const focused = document.activeElement;
    const field = document.createElement('textarea');
    field.value = text;
    field.setAttribute('readonly', '');
    field.setAttribute('aria-hidden', 'true');
    field.style.position = 'fixed';
    field.style.opacity = '0';
    document.body.append(field);
    field.select();
    let copied = false;
    try {
        copied = document.execCommand('copy');
    } catch (error) {
        copied = false;
    }
    field.remove();
    focused?.focus?.({ preventScroll: true });
    return copied;
}

// כפתור "שתף" בתצוגה המלאה: חלון השיתוף של המערכת כשיש (טלפונים), אחרת
// העתקת הקישור. סגירת חלון השיתוף בלי יעד אינה כישלון; שיתוף שנכשל עובר להעתקה.
async function shareLightboxItem() {
    const img = currentFilteredImages[window.state.currentLightboxIndex];
    const url = mediaShareUrl(window.location, window.safeRecordId(img?.id));
    if (!img || !url) return;
    const data = mediaShareData({ title: img.title, isVideo: window.isVideoRecord(img) }, url);
    if (canUseNativeShare(navigator, data)) {
        try {
            await navigator.share(data);
            return;
        } catch (error) {
            if (isShareCancel(error)) return;
            console.warn('Native share failed, copying instead:', error);
        }
    }
    if (await copyTextToClipboard(url)) {
        window.showNotification('הקישור הועתק');
        return;
    }
    // אין דרך להעתיק מכאן: הקישור מוצג לסימון והעתקה ידנית.
    window.prompt('העתק את הקישור לפריט:', url);
}

window.closeLightbox = function() {
    const current = currentFilteredImages[window.state.currentLightboxIndex];
    if (current && isLightboxOpen() && !isSlideshowActive() && !prefersReducedMotion() && !window.isVideoRecord(current)) {
        morphClose(document.getElementById('lightboxImage'), cardImageOf(current.id));
    }
    window.onLightboxClosed();
    const activeVideo = document.getElementById('lightboxVideo');
    releaseLightboxStream();
    if (activeVideo) {
        activeVideo.pause();
        activeVideo.removeAttribute('src');
        activeVideo.load();
    }
    window.closeModal('lightboxModal');
};

// --- ניגון הסרטון בתצוגה המלאה ---
// סרטון שנשלח ל-Cloudflare Stream (שדה stream ברשומה) מנוגן ב-HLS דרך
// stream-player.js, שנטען רק כשבאמת יש סרטון כזה. בלי stream — המקור ב-R2,
// כמו תמיד; וכל תקלה ב-HLS נופלת אליו.
let lightboxStreamRelease = null;
let lightboxStreamRequest = 0;

function releaseLightboxStream() {
    lightboxStreamRequest += 1;
    document.getElementById('lightboxVideoStatus')?.remove();
    const video = document.getElementById('lightboxVideo');
    if (video) delete video.dataset.streamFor;
    const release = lightboxStreamRelease;
    lightboxStreamRelease = null;
    if (release) {
        try { release(); } catch (error) { /* כבר נוקה */ }
    }
}

// סרטון מה-Worker מנוגן כמו באתר הצ'אטים: יורד כטקסט מעורבל דרך הגשר ב-Supabase
// ומנוגן מ-blob בדפדפן (media-text-video.js), כי נטפרי חוסם הורדת וידאו רגילה.
// הקובץ האחרון נשמר בזיכרון, כדי שחזרה אליו לא תוריד שוב.
let lightboxBlobCache = null;

function playLightboxBlobVideo(video, record, fallbackUrl) {
    const mediaId = window.safeRecordId(record?.id) || fallbackUrl;
    if (video.dataset.streamFor === mediaId && lightboxStreamRelease) return true;
    releaseLightboxStream();
    if (lightboxBlobCache?.key === fallbackUrl) {
        video.dataset.streamFor = mediaId;
        lightboxStreamRelease = () => {};
        if (video.src !== lightboxBlobCache.url) { video.src = lightboxBlobCache.url; video.load(); }
        return true;
    }
    const request = lightboxStreamRequest;
    const controller = new AbortController();
    let earlyUrl = '';
    video.dataset.streamFor = mediaId;
    lightboxStreamRelease = () => {
        controller.abort();
        if (earlyUrl) URL.revokeObjectURL(earlyUrl);
    };
    video.removeAttribute('src');
    video.load();
    const setStatus = text => {
        const stage = document.getElementById('lightboxStage');
        if (!stage) return;
        let el = document.getElementById('lightboxVideoStatus');
        if (!text) { el?.remove(); return; }
        if (!el) {
            el = document.createElement('div');
            el.id = 'lightboxVideoStatus';
            el.setAttribute('aria-live', 'polite');
            el.style.cssText = 'position:absolute;left:50%;bottom:12px;transform:translateX(-50%);background:rgba(0,0,0,.65);color:#fff;padding:4px 12px;border-radius:12px;font-size:14px;pointer-events:none;z-index:5';
            stage.appendChild(el);
        }
        el.textContent = text;
    };
    setStatus('טוען את הסרטון…');
    Promise.resolve(window.getFirebaseIdToken?.().catch?.(() => null) ?? null)
        .catch(() => null)
        .then(token => import('./media-text-video.js').then(({ loadVideoBlob }) => loadVideoBlob(fallbackUrl, {
            token,
            signal: controller.signal,
            onProgress: share => {
                if (request !== lightboxStreamRequest) return;
                const pct = Math.round(share * 100);
                setStatus(earlyUrl ? `ממשיך לטעון את שאר הסרטון… ${pct}%` : `טוען את הסרטון… ${pct}%`);
            },
            onEarly: url => {
                if (request !== lightboxStreamRequest) { URL.revokeObjectURL(url); return; }
                earlyUrl = url;
                video.src = url;
                video.load();
                video.play?.()?.catch?.(() => {});
            }
        })))
        .then(result => {
            if (request !== lightboxStreamRequest) { URL.revokeObjectURL(result.url); return; }
            setStatus('');
            if (lightboxBlobCache) URL.revokeObjectURL(lightboxBlobCache.url);
            lightboxBlobCache = { key: fallbackUrl, url: result.url };
            const at = video.currentTime || 0;
            const playing = earlyUrl && !video.paused && !video.ended;
            const previous = earlyUrl;
            earlyUrl = '';
            if (previous) {
                video.addEventListener('loadedmetadata', () => {
                    try { if (at > 0) video.currentTime = at; } catch { /* מיקום לא זמין */ }
                    if (playing) video.play?.()?.catch?.(() => {});
                    URL.revokeObjectURL(previous);
                }, { once: true });
            }
            video.src = result.url;
            video.load();
        })
        .catch(error => {
            if (request !== lightboxStreamRequest || error?.name === 'AbortError') return;
            setStatus('');
            delete video.dataset.streamFor;
            lightboxStreamRelease = null;
            if (error?.message === 'not_bridged') { video.src = fallbackUrl; video.load(); return; }
            setStatus('הסרטון לא נטען. סגור ופתח שוב כדי לנסות שוב.');
        });
    return true;
}

function playLightboxVideo(video, record, fallbackUrl) {
    // HLS של Cloudflare Stream והורדת הווידאו הישירה נחסמים בנטפרי; סרטון מה-Worker
    // יורד תמיד כטקסט, כמו בצ'אט.
    if (/^https:\/\/simchas-gallery-api(?:-staging)?\.[a-z0-9-]+\.workers\.dev\/media\//i.test(fallbackUrl || '')) {
        playLightboxBlobVideo(video, record, fallbackUrl);
        return;
    }
    const hasStream = Boolean(record?.stream?.hls);
    if (!hasStream) {
        releaseLightboxStream();
        if (video.src !== fallbackUrl) {
            video.src = fallbackUrl;
            video.load();
        }
        return;
    }
    const mediaId = window.safeRecordId(record.id);
    if (video.dataset.streamFor === mediaId && lightboxStreamRelease) return;
    releaseLightboxStream();
    const request = lightboxStreamRequest;
    video.dataset.streamFor = mediaId;
    import('./stream-player.js')
        .then(({ attachVideoPlayback }) => attachVideoPlayback(video, { record, fallbackUrl }))
        .then(release => {
            if (request !== lightboxStreamRequest) release();
            else lightboxStreamRelease = release;
        })
        .catch(() => {
            if (request !== lightboxStreamRequest) return;
            delete video.dataset.streamFor;
            if (video.src !== fallbackUrl) {
                video.src = fallbackUrl;
                video.load();
            }
        });
}

// כפתור "הפעל מצגת" שבסרגל התצוגה המלאה: מפעיל, ובזמן מצגת — עוצר.
window.toggleGallerySlideshow = function() {
    ensureLightboxInteractions();
    if (isSlideshowActive()) stopSlideshow();
    else startSlideshow();
};

// "הפעל מצגת" בסרגל הגלריה ובדף האירוע: התיקייה המוצגת, מהפריט הראשון.
window.startGallerySlideshow = function() {
    const items = getFilteredSortedImages();
    if (!items.length) {
        window.showNotification('אין פריטים להצגת מצגת.', false);
        return;
    }
    openLightbox(items[0].id);
    if (!isSlideshowActive()) startSlideshow();
};

// פריטים חדשים (מסך גדול) נכנסים מיד אחרי הפריט המוצג: הם השקופיות הבאות
// במצגת, והסבב ממשיך אחריהם מאיפה שהיה. מחזיר כמה נוספו.
function insertLightboxItemsNext(items) {
    const known = new Set(currentFilteredImages.map(item => window.safeRecordId(item.id)));
    const fresh = (items || []).filter(item => !known.has(window.safeRecordId(item?.id)));
    if (!fresh.length) return 0;
    currentFilteredImages = insertAfterIndex(currentFilteredImages, window.state.currentLightboxIndex, fresh);
    const lbCounter = document.getElementById('lightboxCounter');
    if (lbCounter) lbCounter.innerText = `${window.state.currentLightboxIndex + 1} מתוך ${currentFilteredImages.length}`;
    preloadLightboxNeighbours();
    return fresh.length;
}

// פריטים שירדו מהתצוגה בזמן מסך גדול (נמחקו, הועברו או שאישורם בוטל) יוצאים
// גם מהסבב: תמונה שמנהל הסיר אינה ממשיכה לרוץ באולם. כשהמוצג עכשיו ביניהם
// מוצג הבא אחריו, כמו מעבר רגיל במצגת (זמן מלא לשקופית, גם בהשהיה). ids הם
// מזהים אחרי safeRecordId. מחזיר כמה הוסרו.
function removeLightboxItems(ids) {
    const result = removeFromRotation(currentFilteredImages, window.state.currentLightboxIndex, ids, {
        idOf: item => window.safeRecordId(item?.id),
        isEligible: item => isSlideshowEligible(item)
    });
    if (!result.removed) return 0;
    currentFilteredImages = result.items;
    // לא נשאר דבר: מי שקרא (big-screen.js) סוגר את התצוגה.
    if (!result.items.length) {
        window.state.currentLightboxIndex = -1;
        return result.removed;
    }
    if (result.currentRemoved) {
        showLightboxIndex(result.index);
        slideshowNoteNavigation();
        return result.removed;
    }
    window.state.currentLightboxIndex = result.index;
    const lbCounter = document.getElementById('lightboxCounter');
    if (lbCounter) lbCounter.innerText = `${window.state.currentLightboxIndex + 1} מתוך ${currentFilteredImages.length}`;
    preloadLightboxNeighbours();
    return result.removed;
}

// "מסך גדול" בסרגל הגלריה ובדף האירוע: מצגת של התצוגה הנוכחית לאולם
// (big-screen.js). שם האירוע הוא שם התיקייה הפעילה.
window.startBigScreen = function() {
    initBigScreen({
        getViewItems: () => getFilteredSortedImages(),
        getItems: () => currentFilteredImages,
        open: items => openLightbox(items[0]?.id, items),
        insertNext: items => insertLightboxItemsNext(items),
        removeItems: ids => removeLightboxItems(ids),
        // בזמן טעינה התצוגה ריקה לרגע; אין להסיק ממנה שהפריטים נמחקו.
        isViewLoading: () => Boolean(window.state.imagesLoading),
        refreshView: () => (typeof window.refreshActiveGalleryFolder === 'function' ? window.refreshActiveGalleryFolder() : Promise.resolve()),
        getEventName: () => {
            const id = window.safeRecordId(window.state.activeFolderId) || 'all';
            const folder = window.state.folders.find(item => window.safeRecordId(item.id) === id);
            if (folder?.name) return folder.name;
            return id === 'favorites' ? 'המועדפים' : 'גלריית שמחת התורה';
        },
        isOpen: () => isLightboxOpen(),
        close: () => window.closeLightbox(),
        notify: (text, ok) => window.showNotification(text, ok),
        idOf: item => window.safeRecordId(item?.id)
    });
    startBigScreen();
};

// --- טעינה מוקדמת ופענוח בתצוגה המלאה ---
// לכל היותר ארבע טעינות מוקדמות נשמרות בו־זמנית; הישנה שבהן נזנחת, ואם
// טרם הסתיימה — ההורדה שלה מבוטלת.
const LIGHTBOX_PRELOAD_LIMIT = 4;
// רשת איטית אינה משאירה את המשתמש על התמונה הקודמת לנצח: אחרי ההמתנה הזו
// התמונה הבאה מוצגת גם אם טרם פוענחה.
const LIGHTBOX_DECODE_TIMEOUT_MS = 6000;
const lightboxPreloads = new Map();
// מונה שמזהה את הבקשה האחרונה להצגת תמונה: דפדוף מהיר משאיר רק את האחרונה.
let lightboxImageRequest = 0;

// מה התצוגה המלאה מציגה עבור פריט — אותו מקור בדיוק, כדי שהטעינה המוקדמת
// תביא את הקובץ שיוצג ולא קובץ אחר: לתמונה התצוגה הבינונית עם srcset (ועותק
// AVIF כשיש), ולסרטון רק הפוסטר.
function lightboxPreviewSource(item) {
    if (!item) return { url: '', srcset: '', avifSrcset: '', sizes: '', fallbackUrl: '' };
    if (window.isVideoRecord(item)) {
        return { url: pickPosterSource(item, window.safeImageUrl), srcset: '', avifSrcset: '', sizes: '', fallbackUrl: '' };
    }
    return editAwareSource(item, pickLightboxSource(item, window.safeImageUrl));
}

function lightboxSourceKey(source) {
    return [source.url, source.srcset, source.sizes, source.avifSrcset].join('\n');
}

// מציב מקור על תמונת התצוגה המלאה (ועל ה-<source> של AVIF שב-<picture>).
function applyLightboxImageSource(lbImage, source) {
    // הסימון של עריכה שכבר צוירה שייך לפריט הקודם.
    delete lbImage.dataset.mediaEditApplied;
    if (source.fallbackUrl) lbImage.dataset.fallbackSrc = source.fallbackUrl;
    else delete lbImage.dataset.fallbackSrc;
    // מקור ה-AVIF שב-<picture> של התצוגה המלאה: בלי srcset הדפדפן מתעלם ממנו.
    const lbAvif = document.getElementById('lightboxImageAvif');
    if (lbAvif) {
        if (source.avifSrcset) {
            lbAvif.srcset = source.avifSrcset;
            if (source.sizes) lbAvif.sizes = source.sizes;
            else lbAvif.removeAttribute('sizes');
        } else {
            lbAvif.removeAttribute('srcset');
            lbAvif.removeAttribute('sizes');
        }
    }
    if (source.srcset) {
        lbImage.srcset = source.srcset;
        lbImage.sizes = source.sizes;
    } else {
        lbImage.removeAttribute('sizes');
        // srcset מפורש ב-1x ולא הסרה בלבד: אחרי תמונה עם srcset של רוחבים
        // Chromium שומר את צפיפות הפיקסלים הקודמת, והתמונה הייתה מוצגת
        // בממדים שגויים.
        if (source.url) lbImage.srcset = `${source.url} 1x`;
        else lbImage.removeAttribute('srcset');
    }
    lbImage.src = source.url;
}

// הרקע המטושטש מתחת לתמונת התצוגה המלאה, עד שהיא נטענת. הוא יורד אחרי הטעינה,
// כדי שלא ייראה מבעד לתמונה שקופה (PNG) ולא יישאר לפריט הבא.
function setLightboxPlaceholder(lbImage, placeholderUrl, request) {
    lbImage.classList?.toggle('has-placeholder', Boolean(placeholderUrl));
    if (placeholderUrl) lbImage.style?.setProperty?.('--media-placeholder', placeholderUrl);
    else lbImage.style?.removeProperty?.('--media-placeholder');
    if (!placeholderUrl || typeof lbImage.addEventListener !== 'function') return;
    const clear = () => {
        if (request !== lightboxImageRequest) return;
        lbImage.classList?.remove('has-placeholder');
        lbImage.style?.removeProperty?.('--media-placeholder');
    };
    lbImage.addEventListener('load', clear, { once: true });
}

function dataSaverEnabled() {
    return typeof navigator !== 'undefined' && navigator?.connection?.saveData === true;
}

// הטוען הוא <img> מנותק עם אותם srcset ו-sizes, כך שהדפדפן בוחר את אותו
// קובץ שיבחר בתצוגה המלאה. כשיש עותק AVIF הוא יושב בתוך <picture> מנותק עם
// <source type="image/avif">, ודפדפן שמפענח AVIF טוען אותו בדיוק כמו בתצוגה.
function createLightboxLoader(source, priority = '') {
    let loader;
    if (source.avifSrcset && typeof document.createElement === 'function') {
        const picture = document.createElement('picture');
        const avif = document.createElement('source');
        avif.type = 'image/avif';
        avif.srcset = source.avifSrcset;
        if (source.sizes) avif.sizes = source.sizes;
        picture.appendChild(avif);
        loader = document.createElement('img');
        picture.appendChild(loader);
    } else {
        loader = new Image();
    }
    loader.decoding = 'async';
    if (priority) loader.fetchPriority = priority;
    if (source.srcset) {
        loader.sizes = source.sizes;
        loader.srcset = source.srcset;
    }
    loader.src = source.url;
    return loader;
}

function startLightboxImageLoad(source, priority = '') {
    const key = lightboxSourceKey(source);
    const existing = lightboxPreloads.get(key);
    if (existing) {
        if (!priority && !existing.complete) existing.fetchPriority = 'high';
        return existing;
    }
    while (lightboxPreloads.size >= LIGHTBOX_PRELOAD_LIMIT) {
        const [oldestKey, oldest] = lightboxPreloads.entries().next().value;
        lightboxPreloads.delete(oldestKey);
        if (!oldest.complete) {
            oldest.removeAttribute?.('srcset');
            oldest.src = '';
        }
    }
    const loader = createLightboxLoader(source, priority);
    lightboxPreloads.set(key, loader);
    return loader;
}

// השכנים של הפריט הנוכחי — הבא והקודם — נטענים מראש כדי שהדפדוף יהיה
// מיידי. לסרטון נטען הפוסטר בלבד, לעולם לא קובץ הווידאו, ובמצב חיסכון
// בנתונים אין טעינה מוקדמת כלל.
function preloadLightboxNeighbours() {
    if (typeof Image !== 'function' || dataSaverEnabled()) return;
    const total = currentFilteredImages.length;
    if (total < 2) return;
    const current = window.state.currentLightboxIndex;
    for (const step of [1, -1]) {
        const source = lightboxPreviewSource(currentFilteredImages[(current + step + total) % total]);
        if (source.url) startLightboxImageLoad(source, 'low');
    }
}

// מבטיחה שהתמונה הורדה ופוענחה לפני שהיא מוצגת. ממתינה לכל היותר זמן קצוב,
// ובדפדפן בלי decode() מסתפקת בטעינה.
function loadDecodedImage(source) {
    if (typeof Image !== 'function') return Promise.resolve();
    const loader = startLightboxImageLoad(source);
    const loaded = new Promise((resolve, reject) => {
        if (loader.complete) {
            if (loader.naturalWidth > 0) resolve(); else reject(new Error('image failed'));
            return;
        }
        loader.addEventListener('load', () => resolve(), { once: true });
        loader.addEventListener('error', () => reject(new Error('image failed')), { once: true });
    });
    const decoded = loaded.then(() => (typeof loader.decode === 'function' ? loader.decode().catch(() => {}) : undefined));
    let timer = null;
    const timeout = new Promise(resolve => { timer = setTimeout(resolve, LIGHTBOX_DECODE_TIMEOUT_MS); });
    return Promise.race([decoded, timeout]).finally(() => clearTimeout(timer));
}

function updateLightbox(immediate = false) {
    const img = currentFilteredImages[window.state.currentLightboxIndex]; if (!img) return;
    // כל מעבר פריט מתחיל ב-1x, על התצוגה הבינונית.
    resetLightboxZoom();
    const f = window.state.folders.find(fold => fold.id === img.folderId);

    const lbImage = document.getElementById('lightboxImage');
    const lbVideo = document.getElementById('lightboxVideo');
    const lbStage = document.getElementById('lightboxStage');
    const imageUrl = window.safeImageUrl(img.url);
    const isVideo = window.isVideoRecord(img);
    // ההשתקפות ברקע: התצוגה הקטנה ביותר שקיימת (היא ממילא מטושטשת), ואם אין —
    // התמונה עצמה או תמונת הפוסטר של סרטון. בלי אחת מהן הרקע נשאר כהה ואחיד.
    // לתמונה היא מתחלפת יחד איתה, לא לפניה.
    const lbBackdrop = document.getElementById('lightboxBackdrop');
    const backdropUrl = pickBackdropSource(img, window.safeImageUrl);
    // הרקע המטושטש של הפריט, כשיש: מוצג מיד מתחת לתמונה ומתחת להשתקפות, עד
    // שהקבצים עצמם נטענים — כך התצוגה המלאה אינה נפתחת על מסך כהה וריק.
    const placeholderUrl = isVideo ? '' : placeholderCssUrl(img);
    const setBackdrop = () => {
        if (!lbBackdrop) return;
        lbBackdrop.hidden = !backdropUrl;
        if (lbBackdrop.style) lbBackdrop.style.backgroundImage = placeholderUrl;
        if (backdropUrl && lbBackdrop.src !== backdropUrl) lbBackdrop.src = backdropUrl;
        lbBackdrop.onerror = () => { lbBackdrop.hidden = true; };
    };
    // כל בקשת תצוגה חדשה מבטלת פענוח שעדיין רץ מהקודמת.
    const request = ++lightboxImageRequest;
    if (isVideo) {
        document.getElementById('lightboxImageFallback')?.remove();
        lbStage?.classList.remove('is-loading');
        setBackdrop();
        if (lbImage) lbImage.hidden = true;
        if (lbVideo) {
            lbVideo.classList.remove('hidden');
            const posterUrl = pickPosterSource(img, window.safeImageUrl);
            if (posterUrl) lbVideo.poster = posterUrl;
            else lbVideo.removeAttribute('poster');
            const progressKey = `simchat_video_progress_${window.safeRecordId(img.id)}`;
            lbVideo.dataset.mediaId = window.safeRecordId(img.id);
            lbVideo.onloadedmetadata = () => {
                const saved = Number(localStorage.getItem(progressKey));
                if (Number.isFinite(saved) && saved > 3 && saved < lbVideo.duration - 3) lbVideo.currentTime = saved;
            };
            lbVideo.ontimeupdate = () => {
                if (Math.floor(lbVideo.currentTime) % 3 === 0) localStorage.setItem(progressKey, String(lbVideo.currentTime));
            };
            lbVideo.onended = () => localStorage.removeItem(progressKey);
            playLightboxVideo(lbVideo, img, imageUrl);
        }
    } else if(lbImage) {
        releaseLightboxStream();
        if (lbVideo) {
            lbVideo.pause();
            lbVideo.removeAttribute('src');
            lbVideo.load();
            lbVideo.classList.add('hidden');
        }
        // medium עם srcset של thumb ו-medium: טלפון מקבל את הקטנה ומסך גדול
        // את הבינונית. ההורדה נשארת על המקור, וכך גם הנפילה אם התצוגה לא נטענת.
        // הטעינה המוקדמת של השכנים בונה בדיוק את אותו מקור (lightboxPreviewSource).
        const source = lightboxPreviewSource(img);
        const show = () => {
            if (request !== lightboxImageRequest) return;
            document.getElementById('lightboxImageFallback')?.remove();
            setBackdrop();
            lbImage.hidden = false;
            lbImage.onerror = () => window.handleImageError(lbImage);
            setLightboxPlaceholder(lbImage, placeholderUrl, request);
            applyLightboxImageSource(lbImage, source);
            lbStage?.classList.remove('is-loading');
            // תמונה ערוכה שהתצוגות שלה עוד אינן ערוכות: העריכה מצוירת על המקור.
            if (source.editPending) {
                loadMediaEditCanvas()
                    .then(module => (request === lightboxImageRequest ? module.applyEditToImage(lbImage, source.url, source.editPending, { maxSide: 2560 }) : null))
                    .catch(error => console.warn('Lightbox edit preview failed:', error));
            }
        };
        // התמונה הקודמת נשארת על המסך עד שהבאה פוענחה, ורק אז מתחלפת — בלי
        // הבזק של מסך ריק. בפתיחה, או כשאין תמונה קודמת (ממלא מקום של תמונה
        // שבורה), אין מה להשאיר ומציגים מיד.
        const preview = instantPreviewSource(source, loadedCardImageUrl(img));
        if (preview && !lightboxPreloads.get(lightboxSourceKey(source))?.complete) {
            // העותק של הכרטיס מיד, והתמונה הגדולה במקומו כשהיא מוכנה.
            document.getElementById('lightboxImageFallback')?.remove();
            setBackdrop();
            setLightboxPlaceholder(lbImage, '', request);
            lbStage?.classList.remove('is-loading');
            lbImage.onerror = null;
            lbImage.hidden = false;
            applyLightboxImageSource(lbImage, preview);
            loadDecodedImage(source).then(show, show).then(scheduleGalleryWarmup);
        } else if (immediate || lbImage.hidden || !source.url) {
            show();
        } else {
            lbStage?.classList.add('is-loading');
            loadDecodedImage(source).then(show, show);
        }
    }

    const lbTitle = document.getElementById('lightboxTitle');
    if(lbTitle) lbTitle.innerText = img.title;

    const lbDetails = document.getElementById('lightboxDetails');
    if(lbDetails) lbDetails.innerText = `${isVideo ? `סרטון${formatMediaDuration(img.duration) ? ` (${formatMediaDuration(img.duration)})` : ''}` : 'תמונה'} • ${lightboxDateLabel(img)} • תיקייה: ${f ? f.name : 'כללי'}`;

    // הכיתוב ותגיות הסצנה, וכפתור העריכה למנהל. הכיתוב הוא גם הטקסט החלופי
    // של התמונה לקוראי מסך, כשיש כזה; אחרת השם או התאריך (media-alt.js).
    renderLightboxDescription(img, { canEdit: Boolean(window.state.isAdminLoggedIn) });
    // תיוג ידני של אדם שהזיהוי פספס (manual-tags.js) — למנהלים בלבד.
    const tagButton = document.getElementById('lightboxTagPerson');
    if (tagButton) tagButton.hidden = !window.state.isAdminLoggedIn;
    if (lbImage && !isVideo) lbImage.alt = mediaAltText(img);

    const lbDownload = document.getElementById('lightboxDownload');
    if(lbDownload) {
        lbDownload.disabled = !imageUrl;
        lbDownload.setAttribute('aria-disabled', imageUrl ? 'false' : 'true');
        lbDownload.onclick = imageUrl ? () => window.downloadGalleryMedia(img) : null;
    }
    document.getElementById('lightboxDriveUpload')?.remove();
    if (lbDownload && imageUrl) {
        const drive = driveUploadButton(() => driveGalleryFile(img));
        drive.id = 'lightboxDriveUpload';
        lbDownload.after?.(drive);
    }
    syncLightboxAdminTools(img, isVideo);

    syncLightboxFavorite(img);

    const lbCounter = document.getElementById('lightboxCounter');
    if(lbCounter) lbCounter.innerText = `${window.state.currentLightboxIndex + 1} מתוך ${currentFilteredImages.length}`;
    // הכתובת עוקבת אחרי הפריט המוצג: בפתיחה, בדפדוף ובמצגת.
    syncLightboxHash(img);
    syncLightboxFilmstrip();
    preloadLightboxNeighbours();
    noteBigScreenSlide(img);
}

// כפתור המועדף שבסרגל התצוגה המלאה (גם F במקלדת, gallery-navigation-ui.js):
// אותו toggleFavorite של הלב שבכרטיס. התווית קבועה ו-aria-pressed מבטא את
// המצב, כך שקורא מסך מכריז "נלחץ" במקום תווית שמתחלפת מתחת לפוקוס.
function syncLightboxFavorite(img = currentFilteredImages[window.state.currentLightboxIndex]) {
    const button = document.getElementById('lightboxFavorite');
    const id = window.safeRecordId(img?.id);
    if (!button || !id) return;
    const isFavorite = window.state.favorites.has(id);
    button.classList.toggle('is-favorite', isFavorite);
    button.setAttribute('aria-pressed', String(isFavorite));
    button.onclick = event => window.toggleFavorite(event, id);
}

document.addEventListener('keydown', e => {
    const lightbox = document.getElementById('lightboxModal');
    // חלון עריכת הכיתוב וחלון קיצורי המקלדת יושבים מעל התצוגה המלאה: החצים
    // והרווח שייכים להם, ורק Escape ממשיך אל הסגירה הכללית שלמטה.
    const overlayOpen = ['mediaDescriptionModal', 'shortcutsHelpModal', 'mediaEditModal']
        .some(id => document.getElementById(id)?.classList.contains('hidden') === false);
    if (lightbox && !lightbox.classList.contains('hidden') && !overlayOpen) {
        // רווח ו-Escape שייכים למצגת כשהיא פועלת (Escape עוצר אותה בלבד).
        if (handleSlideshowKey(e)) return;
        if (e.key === 'ArrowLeft') navigateLightbox(1);
        else if (e.key === 'ArrowRight') navigateLightbox(-1);
    }
    if (e.key !== 'Escape') return;

    const openModals = Array.from(document.querySelectorAll('[id$="Modal"]:not(.hidden)'))
        .sort((first, second) => {
            const firstZ = Number.parseInt(getComputedStyle(first).zIndex, 10) || 0;
            const secondZ = Number.parseInt(getComputedStyle(second).zIndex, 10) || 0;
            return firstZ - secondZ;
        });
    const topModal = openModals.at(-1);
    if (topModal) {
        if (topModal.id === 'faceCameraModal') window.closeFaceCamera();
        else if (topModal.id === 'adminTaskModal') window.closeAdminTaskWindow?.();
        else window.closeModal(topModal.id);
        return;
    }
    const drawer = document.getElementById('adminDrawer');
    if (drawer?.classList.contains('translate-x-0')) { window.toggleAdminDrawer(); return; }
    window.dismissFloatingProfile?.();
});

// --- 9. חיפוש AI לפי תיאור חזותי ---
window.openAiImageSearchModal = function() {
    if (!window.state.isGoogleUser || window.state.userApprovalStatus !== 'approved') {
        window.showNotification('חיפוש AI זמין למשתמשים מאושרים בלבד.', false);
        return;
    }
    if (!Array.isArray(window.state.images) || (window.state.images.length === 0 && !(Number(window.state.imagesTotal) > 0))) {
        window.showNotification('הגלריה עדיין ריקה.', false);
        return;
    }
    const query = document.getElementById('aiImageSearchQuery');
    const status = document.getElementById('aiImageSearchStatus');
    if (query) query.value = '';
    if (status) {
        status.textContent = '';
        status.classList.add('hidden');
    }
    window.openModal('aiImageSearchModal');
    requestAnimationFrame(() => query?.focus());
};

window.setAiSearchExample = function(value) {
    const query = document.getElementById('aiImageSearchQuery');
    if (query) {
        query.value = String(value || '').slice(0, 240);
        query.focus();
    }
};

function showAiSearchResultBanner(count, query) {
    const banner = document.getElementById('tempSearchBanner');
    if (!banner) return;
    banner.className = "bg-gradient-to-r from-cyan-500/10 to-transparent border border-cyan-400/20 rounded-2xl p-4 flex justify-between items-center shadow-md animate-fade-in transition-all backdrop-blur-xl";
    banner.replaceChildren();

    const details = document.createElement('div');
    details.className = 'flex items-center gap-3 min-w-0';
    const icon = document.createElement('div');
    icon.className = 'bg-cyan-500/10 border border-cyan-400/20 p-2.5 rounded-xl text-cyan-300 shrink-0';
    icon.innerHTML = '<i data-lucide="brain-circuit" class="w-5 h-5"></i>';
    const copy = document.createElement('div');
    copy.className = 'min-w-0';
    const title = document.createElement('h4');
    title.className = 'font-bold text-white text-sm';
    title.textContent = 'תוצאות חיפוש AI';
    const summary = document.createElement('p');
    summary.className = 'text-xs text-cyan-300 font-semibold truncate';
    summary.textContent = `${count} תמונות תואמות ל־„${query}”`;
    copy.append(title, summary);
    details.append(icon, copy);

    const clear = document.createElement('button');
    clear.type = 'button';
    clear.onclick = clearTempSearchFilter;
    clear.className = 'text-xs font-bold btn-secondary-dark px-4 py-2 rounded-xl shadow-sm';
    clear.textContent = 'חזור לגלריה';
    banner.append(details, clear);
    banner.classList.remove('hidden');
    window.scheduleIconRefresh();
}

window.executeAiImageSearch = async function() {
    const queryInput = document.getElementById('aiImageSearchQuery');
    const status = document.getElementById('aiImageSearchStatus');
    const button = document.getElementById('aiImageSearchSubmitBtn');
    const query = String(queryInput?.value || '').trim();
    if (query.length < 3) {
        window.showNotification('כתוב לפחות שלוש אותיות לתיאור התמונה.', false);
        queryInput?.focus();
        return;
    }
    if (button?.disabled) return;
    const uid = window.state.currentUser?.uid;
    const folderId = window.state.activeFolderId;
    if (button) button.disabled = true;
    if (status) {
        status.classList.remove('hidden');
        status.textContent = 'מחפש באינדקס השמור…';
    }
    try {
        const result = await window.r2Request('/ai-search', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ query, ...(!['all', 'favorites', undefined, null, ''].includes(folderId) ? { folderId } : {}) })
        });
        if (window.state.currentUser?.uid !== uid || window.state.activeFolderId !== folderId) return;
        // New clients must never fall back to the old per-image scan.
        if (result?.mode !== 'indexed') throw new Error('שרת החיפוש עדיין לא עודכן. נסה שוב לאחר הפריסה.');
        if (!result.indexed && result.pending) {
            if (status) status.textContent = `${result.pending} תמונות ממתינות להכנת החיפוש בענן. אפשר לסגור את החלון ולנסות שוב לאחר ההשלמה.`;
            return;
        }
        const matches = (result.documents || []).map(item => ({ ...item.data, id: window.safeRecordId(item.id) }));
        window.state.tempSearchResults = matches;
        window.state.searchQuery = '';
        const regularSearch = document.getElementById('searchInput');
        if (regularSearch) regularSearch.value = '';
        window.renderImages();
        try { showAiSearchResultBanner(matches.length, query); } catch (error) { console.warn('AI search banner:', error); }
        window.closeModal('aiImageSearchModal');
        const note = result.pending ? `; ${result.pending} תמונות נוספות ממתינות לאינדוקס` : '';
        window.showNotification(`נמצאו ${matches.length} תמונות מתוך ${result.indexed} תמונות מוכנות לחיפוש${note}.`, matches.length > 0);
    } catch (error) {
        console.error('AI image search failed:', error);
        window.reportClientError?.(error, 'ai-search');
        if (status) status.textContent = error.message || 'חיפוש ה־AI נכשל. נסה שוב.';
        window.showNotification(error.message || 'חיפוש ה־AI נכשל.', false);
    } finally {
        if (button) button.disabled = false;
    }
};


// חשיפה ל-window עבור מטפלי onclick שנשארו ב-HTML ועבור מודולים אחרים.
window.setActiveFolder = setActiveFolder;
window.handleSearch = handleSearch;
window.showNewUpdates = showNewUpdates;
window.dismissNewUpdates = dismissNewUpdates;
window.resetNewUpdatesState = resetNewUpdatesState;
window.clearTempSearchFilter = clearTempSearchFilter;
window.submitUserUpload = submitUserUpload;
window.handleCreateEmptyFolder = handleCreateEmptyFolder;
window.handleAddPhotoAdmin = handleAddPhotoAdmin;
window.handleDeleteFolder = handleDeleteFolder;
window.handleDeleteImage = handleDeleteImage;
window.changeImageFolder = changeImageFolder;
window.openLightbox = openLightbox;
window.navigateLightbox = navigateLightbox;
window.openMediaFromLink = openMediaFromLink;
window.resetMediaLinkState = resetMediaLinkState;
window.shareLightboxItem = shareLightboxItem;
window.getFilteredSortedImages = getFilteredSortedImages;
window.saveMediaDescription = saveMediaDescription;

// מאפס את מצב ההשהיה של תור ההעלאה; נקרא מ-closeModal ב-app.js.
window.resetUploadPauseState = function() {
    uploadPaused = false;
    const pauseButton = document.getElementById('userUploadPauseBtn');
    if (pauseButton) pauseButton.textContent = 'השהה';
};

// נקודת האתחול של המודול. app.js קורא לה פעם אחת בטעינת האתר.
export function initGallery() {
    window.renderFolders?.();
    window.renderImages?.();
    const grid = document.getElementById('photosGrid');
    if (grid) installVideoHoverPreview(grid);
    // תיקייה בריחוף או במיקוד מהמקלדת מציגה את התמונות האחרונות שבה.
    const folderList = document.getElementById('folderList');
    if (folderList) installFolderHoverPreview(folderList, { framesFor: folderPreviewFrames, loadFrames: loadFolderPreviewFrames });
    // סוף הביקור נרשם כשהדף נסתר או נסגר; רענון מיד אחריו הוא המשך של אותו ביקור.
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') noteVisitSeen(); });
    window.addEventListener('pagehide', noteVisitSeen);
    window.addEventListener('resize', placeOpenDateRangePanel);
    // שבבי סוג הרגע, תגיות התצוגה המלאה וכפתור העריכה — מאזין אחד לכל אחד.
    installSceneFilterChips(document.getElementById('gallerySceneFilter'), tagId => window.setGallerySceneTag(tagId));
    installLightboxDescription({ onTagSelect: filterBySceneTagFromLightbox, onEdit: editCurrentLightboxDescription });
}
