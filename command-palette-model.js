// command-palette-model.js — לוח הפקודות: ההיגיון הטהור, בלי DOM.
//
// הפקודות הן הכלים שכבר קיימים בדף (כל אחת היא שם של פונקציה גלובלית), כך
// שהלוח הוא דרך מהירה אליהם ולא מימוש שני. האירועים, האנשים וסוגי הרגע
// מגיעים ממנגנון ההצעות של החיפוש (search-suggest.js), באותו דירוג עברי.
import { foldHebrew, prepareQuery } from './search-suggest.js';

export const PALETTE_ACTIONS = Object.freeze([
    { id: 'latest', label: 'מה חדש בגלריה', words: 'חדשות אחרונות עדכונים', icon: 'sparkle', run: 'showLatestMedia', home: true },
    { id: 'find-me', label: 'התמונות שלי', words: 'איפה אני מופיע פנים סלפי', icon: 'user-round-search', run: 'openFindMe', home: true },
    { id: 'people', label: 'כל האנשים בגלריה', words: 'שמות חברים', icon: 'users-round', run: 'openPeopleDirectory', home: true },
    { id: 'random', label: 'תמונה אקראית', words: 'הפתע אותי הפתעה', icon: 'dices', run: 'openRandomGalleryItem', home: true },
    { id: 'slideshow', label: 'הפעלת מצגת', words: 'שקופיות נגן', icon: 'play', run: 'startGallerySlideshow', home: true },
    { id: 'big-screen', label: 'מסך גדול לאולם', words: 'הקרנה טלוויזיה מקרן', icon: 'tv', run: 'startBigScreen' },
    { id: 'faces', label: 'חיפוש לפי פנים', words: 'זיהוי מצלמה', icon: 'scan-face', run: 'openFaceSearchModal' },
    { id: 'describe', label: 'חיפוש לפי תיאור התמונה', words: 'חכם ai', icon: 'brain-circuit', run: 'openAiImageSearchModal' },
    { id: 'favorites', label: 'המועדפים שלי', words: 'לב אהובים שמורים', icon: 'heart', run: 'openFavoritesFromProfile' },
    { id: 'filters', label: 'סינון לפי תאריך, סוג וכיוון', words: 'מסננים שנה חודש סרטונים', icon: 'sliders-horizontal', run: 'openGalleryFilters' },
    { id: 'clear', label: 'ניקוי כל המסננים', words: 'איפוס הכל', icon: 'filter-x', run: 'clearGalleryFilters' },
    { id: 'upload', label: 'העלאת תמונות', words: 'הוספה שליחה', icon: 'cloud-upload', run: 'openUserUpload' },
    { id: 'my-uploads', label: 'ההעלאות שלי', words: 'מה העליתי', icon: 'folder-up', run: 'openMyUploads' },
    { id: 'theme', label: 'החלפה בין מצב בהיר לכהה', words: 'צבעים לילה יום', icon: 'sun-moon', run: 'toggleSiteTheme' },
    { id: 'motion', label: 'עצירה או הפעלה של התנועה', words: 'אנימציה סיבוב השהיה', icon: 'pause', run: 'toggleSiteMotion' },
    { id: 'shortcuts', label: 'קיצורי מקלדת', words: 'עזרה מקשים', icon: 'keyboard', run: 'openShortcutsHelp' }
]);

export const PALETTE_ICONS = Object.freeze({ folder: 'folder-open', person: 'user-round', tag: 'tag', uploader: 'cloud-upload' });
const HOME_FOLDERS = 6;

// פקודה מתאימה כשכל מילה שהוקלדה מופיעה בשם שלה או במילות העזר.
export function matchActions(text, actions = PALETTE_ACTIONS) {
    const words = foldHebrew(text).split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    const query = prepareQuery(text);
    return actions
        .map(action => {
            const folded = foldHebrew(`${action.label} ${action.words || ''}`);
            if (!words.every(word => folded.includes(word))) return null;
            const label = foldHebrew(action.label);
            const rank = label.startsWith(query.folded) ? 0 : words.every(word => label.includes(word)) ? 1 : 2;
            return { action, rank };
        })
        .filter(Boolean)
        .sort((left, right) => left.rank - right.rank)
        .map(({ action }) => action);
}

const actionRow = action => ({ kind: 'action', id: action.id, key: `action:${action.id}`, label: action.label, icon: action.icon, run: action.run, meta: '' });
const suggestionRow = item => ({ ...item, icon: PALETTE_ICONS[item.kind] || 'search', meta: item.meta || '' });

// הקבוצות שמוצגות. בלי טקסט: פעולות נפוצות ואירועים. עם טקסט: ההצעות של
// החיפוש, הפקודות המתאימות, ותמיד בסוף — חיפוש הטקסט עצמו בכל הגלריה.
export function paletteGroups(text, { suggestions = [], folders = [], available = () => true } = {}) {
    const actions = PALETTE_ACTIONS.filter(available);
    const query = String(text || '').trim();
    if (!query) {
        return [
            { kind: 'action', label: 'פעולות מהירות', items: actions.filter(action => action.home).map(actionRow) },
            { kind: 'folder', label: 'אירועים', items: folders.slice(0, HOME_FOLDERS).map(suggestionRow) }
        ].filter(group => group.items.length);
    }
    const groups = suggestions.map(group => ({ ...group, items: group.items.map(suggestionRow) }));
    const matched = matchActions(query, actions).slice(0, 5).map(actionRow);
    if (matched.length) groups.push({ kind: 'action', label: 'פעולות', items: matched });
    groups.push({
        kind: 'search', label: 'חיפוש',
        items: [{ kind: 'search', id: query, key: 'search', label: `חיפוש „${query}” בכל הגלריה`, icon: 'search', meta: '' }]
    });
    return groups;
}

// השורה הפעילה אחרי חץ: עוברת מהסוף להתחלה ולהפך.
export function stepIndex(index, step, count) {
    if (!count) return -1;
    if (index < 0) return step > 0 ? 0 : count - 1;
    return (index + step + count) % count;
}

