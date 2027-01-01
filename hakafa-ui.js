// hakafa-ui.js — החיים של דף הגלריה: המעגל, אותיות הכותרת, מדף האירועים,
// הסרגל הצף ולוח הפקודות. קישוט וקיצורי דרך בלבד: כל רכיב שחסר — מדולג,
// והנתונים והתמונות נשארים באחריות gallery.js.
import { initMotionControls, motionIsCalm } from './motion.js';
import { initHakafaOrbit } from './hakafa-orbit.js';

const finePointer = () => window.matchMedia('(hover: hover) and (pointer: fine)').matches;

// פריים אחד לכל היותר לכל רצף של אירועי סמן.
function perFrame(run) {
    let queued = null;
    return event => {
        const first = !queued;
        queued = event;
        if (first) requestAnimationFrame(() => { const latest = queued; queued = null; run(latest); });
    };
}

// --- הכותרת: כל אות בתיבה ברוחב קבוע (הרוחב שלה במשקל הרגיל), כך שההתעבות
// ליד הסמן אינה מזיזה את האותיות האחרות. ---
function initKineticTitle(section) {
    const title = section.querySelector('[data-kinetic]');
    if (!title) return;
    let order = 0;
    title.replaceChildren(...title.textContent.trim().split(/\s+/).flatMap((word, index) => {
        const group = document.createElement('span');
        group.className = 'kinetic-word';
        for (const letter of word) {
            const cell = document.createElement('span');
            cell.className = 'kinetic-letter';
            cell.style.setProperty('--i', String(order++));
            cell.textContent = letter;
            group.append(cell);
        }
        return index ? [' ', group] : [group];
    }));
    const letters = [...title.querySelectorAll('.kinetic-letter')];
    const measure = () => {
        const size = Number.parseFloat(getComputedStyle(title).fontSize) || 1;
        // offsetWidth אינו מושפע מה-transform של אנימציית הכניסה.
        const widths = letters.map(letter => letter.offsetWidth);
        letters.forEach((letter, index) => { letter.style.inlineSize = `${(widths[index] / size).toFixed(3)}em`; });
        title.dataset.ready = '';
    };
    // המדידה מחכה לגופן של הכותרת עצמה, ולא רק לגופנים שכבר התחילו לרדת.
    const font = getComputedStyle(title);
    Promise.resolve(document.fonts?.load?.(`${font.fontWeight} 40px ${font.fontFamily}`, title.textContent)).catch(() => {}).then(measure);
    if (!finePointer()) return;
    section.addEventListener('pointermove', perFrame(event => {
        if (motionIsCalm()) return;
        const boxes = letters.map(letter => letter.getBoundingClientRect());
        letters.forEach((letter, index) => {
            const box = boxes[index];
            const distance = Math.hypot(event.clientX - (box.left + box.width / 2), event.clientY - (box.top + box.height / 2));
            letter.style.setProperty('--near', Math.exp(-((distance / 130) ** 2)).toFixed(3));
        });
    }), { passive: true });
    section.addEventListener('pointerleave', () => letters.forEach(letter => letter.style.setProperty('--near', '0')));
}

// --- מדף האירועים: חצים, פריסה לרשת, והאירוע הפתוח תמיד בתוך המדף. ---
function initShelf() {
    const deck = document.querySelector('.collections-deck');
    const list = document.getElementById('folderList');
    if (!deck || !list) return;
    const arrows = [...deck.querySelectorAll('[data-shelf-step]')];
    const expand = document.getElementById('shelfExpand');
    const paint = () => {
        const travel = list.scrollWidth - list.clientWidth;
        const position = Math.abs(list.scrollLeft);
        deck.toggleAttribute('data-overflow', travel > 8);
        arrows.forEach(arrow => {
            const atEdge = Number(arrow.dataset.shelfStep) > 0 ? position >= travel - 8 : position <= 8;
            arrow.setAttribute('aria-disabled', String(atEdge));
        });
    };
    arrows.forEach(arrow => arrow.addEventListener('click', () => {
        // הדף מימין לשמאל: "הבאים" נמצאים משמאל, בגלילה שלילית.
        const left = -Number(arrow.dataset.shelfStep) * list.clientWidth * .82;
        list.scrollBy({ left, behavior: motionIsCalm() ? 'auto' : 'smooth' });
    }));
    list.addEventListener('scroll', perFrame(paint), { passive: true });
    expand?.addEventListener('click', () => {
        const open = deck.dataset.expanded !== 'true';
        deck.dataset.expanded = String(open);
        expand.setAttribute('aria-expanded', String(open));
        expand.querySelector('span').textContent = open ? 'כיווץ לשורה' : 'הצגת כולם';
        paint();
    });
    let shown = '';
    const follow = () => {
        paint();
        const current = list.querySelector('.collection-card.is-active');
        const id = current?.dataset.folderId || '';
        if (!id || id === shown) return;
        const first = !shown;
        shown = id;
        if (first || deck.dataset.expanded === 'true') return;
        const offset = current.getBoundingClientRect().left + current.offsetWidth / 2 - (list.getBoundingClientRect().left + list.clientWidth / 2);
        list.scrollBy({ left: offset, behavior: motionIsCalm() ? 'auto' : 'smooth' });
    };
    new MutationObserver(follow).observe(list, { childList: true });
    new ResizeObserver(paint).observe(list);
    follow();
}

// --- הסרגל הצף: הכפתור שמתחת לסמן גדל, ושכניו קצת פחות. ---
function initDock() {
    const track = document.querySelector('.dock-track');
    if (!track) return;
    // data-more: יש עוד כלים בהמשך הגלילה, והחץ שבקצה הסרגל מוצג.
    const markMore = () => track.parentElement.toggleAttribute('data-more', track.scrollWidth - track.clientWidth - Math.abs(track.scrollLeft) > 4);
    track.addEventListener('scroll', perFrame(markMore), { passive: true });
    new ResizeObserver(markMore).observe(track);
    new MutationObserver(markMore).observe(track, { subtree: true, attributes: true, attributeFilter: ['class'] });
    markMore();
    if (!finePointer()) return;
    const buttons = () => track.querySelectorAll('.tool-button');
    track.addEventListener('pointermove', perFrame(event => {
        if (motionIsCalm()) return;
        const centers = [...buttons()].map(button => [button, button.offsetWidth ? button.getBoundingClientRect() : null]);
        centers.forEach(([button, box]) => {
            if (!box) return;
            const distance = event.clientX - (box.left + box.width / 2);
            button.style.setProperty('--near', Math.exp(-((distance / 74) ** 2)).toFixed(3));
        });
    }), { passive: true });
    track.addEventListener('pointerleave', () => requestAnimationFrame(() => buttons().forEach(button => button.style.setProperty('--near', '0'))));
}

// --- הכרטיסים נוטים אחרי הסמן, והברק שעליהם זז איתו (hakafot.css). ---
function initCardTilt() {
    if (!finePointer()) return;
    let current = null;
    const settle = () => {
        current?.style.removeProperty('--tilt-x');
        current?.style.removeProperty('--tilt-y');
        current = null;
    };
    document.addEventListener('pointermove', perFrame(event => {
        const card = event.target instanceof Element ? event.target.closest('#photosGrid .gallery-card, .collection-card') : null;
        if (card !== current) settle();
        if (!card || motionIsCalm()) return;
        current = card;
        const box = card.getBoundingClientRect();
        const x = (event.clientX - box.left) / box.width;
        const y = (event.clientY - box.top) / box.height;
        card.style.setProperty('--tilt-x', (x - .5).toFixed(3));
        card.style.setProperty('--tilt-y', (y - .5).toFixed(3));
        card.style.setProperty('--glare-x', `${Math.round(x * 100)}%`);
        card.style.setProperty('--glare-y', `${Math.round(y * 100)}%`);
    }), { passive: true });
}

// --- Ctrl+K מכל מקום, כל עוד אין חלון אחר פתוח והגלריה אינה נעולה. ---
function initPaletteShortcut() {
    document.addEventListener('keydown', event => {
        if (event.code !== 'KeyK' || !(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return;
        if (document.body.classList.contains('gallery-locked')) return;
        const open = document.querySelector('[role="dialog"]:not(.hidden):not([inert])[aria-modal="true"]');
        if (open && open.id !== 'commandPaletteModal') return;
        event.preventDefault();
        window.openCommandPalette();
    });
}

function startThreadsWhenIdle(section) {
    const canvas = section.querySelector('#hakafaThreads');
    if (!canvas) return;
    const start = () => import('./hakafa-threads.js')
        .then(({ startThreads }) => {
            // אין כרטיס מסך שמצייר: טבעות ה-CSS נשארות, והמעגל חוסך במעבד.
            if (!startThreads(canvas, { host: section })) section.dataset.economy = '';
        })
        .catch(error => console.warn('Threads failed to load:', error));
    if (typeof requestIdleCallback === 'function') requestIdleCallback(start, { timeout: 2500 });
    else setTimeout(start, 600);
}

export function initHakafaUi() {
    initMotionControls();
    window.openUserUpload = () => window.openModal('userUploadModal');
    const section = document.querySelector('.hakafa');
    if (section) {
        initHakafaOrbit(section, { onOpen: id => window.openHeroTile?.(id) });
        initKineticTitle(section);
        startThreadsWhenIdle(section);
    }
    initShelf();
    initDock();
    initCardTilt();
    initPaletteShortcut();
}
