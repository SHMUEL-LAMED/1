// command-palette.js — לוח הפקודות (Ctrl+K, או הכפתורים "חיפוש מהיר").
//
// שדה אחד שמוצא אירוע, אדם או סוג רגע, ומפעיל כל כלי בדף. נטען בלחיצה
// הראשונה. ההצעות והפעלתן הן אלה של תיבת החיפוש (search-suggest-ui.js);
// הרכב הרשימה ב-command-palette-model.js, בלי DOM.
import { paletteGroups, stepIndex } from './command-palette-model.js';
import { applySuggestion, loadPeopleSuggestions, suggestionsFor } from './search-suggest-ui.js';

const MODAL_ID = 'commandPaletteModal';
let rows = [];
let active = 0;

const modal = () => document.getElementById(MODAL_ID);
const input = () => document.getElementById('paletteInput');
const list = () => document.getElementById('paletteList');
const isOpen = () => modal()?.classList.contains('hidden') === false;

function build() {
    if (modal()) return;
    const root = document.createElement('div');
    root.id = MODAL_ID;
    root.className = 'palette fixed inset-0 z-[120] flex justify-center p-4 hidden';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-label', 'חיפוש מהיר ופקודות');
    root.innerHTML = `
        <div class="palette-card">
            <div class="palette-field">
                <i data-lucide="search" class="w-5 h-5" aria-hidden="true"></i>
                <input id="paletteInput" type="text" role="combobox" aria-expanded="true" aria-autocomplete="list" aria-controls="paletteList"
                    aria-label="מה לחפש או לעשות" placeholder="אירוע, אדם, תאריך או פעולה…" autocomplete="off" spellcheck="false" enterkeyhint="go">
                <button type="button" class="modal-close" data-palette-close aria-label="סגירת החיפוש המהיר"><i data-lucide="x" class="w-5 h-5"></i></button>
            </div>
            <div id="paletteList" class="palette-list" role="listbox" aria-label="תוצאות"></div>
            <p class="palette-hint" aria-hidden="true"><span><kbd>↑</kbd><kbd>↓</kbd> מעבר</span><span><kbd>Enter</kbd> בחירה</span><span><kbd>Esc</kbd> סגירה</span></p>
            <p id="paletteStatus" class="sr-only" role="status" aria-live="polite"></p>
        </div>`;
    document.body.append(root);
    root.addEventListener('click', event => {
        if (event.target === root || event.target.closest('[data-palette-close]')) { close(); return; }
        const option = event.target.closest('[role="option"]');
        if (option) run(rows[Number(option.dataset.index)]);
    });
    root.addEventListener('pointermove', event => {
        const option = event.target.closest?.('[role="option"]');
        if (option) setActive(Number(option.dataset.index), { scroll: false });
    });
    input().addEventListener('input', () => render());
    root.addEventListener('keydown', onKey);
}

// פקודה מוצגת רק כשהיא קיימת בדף, והעלאה — רק למי שהכפתור שלה גלוי לו.
function available(action) {
    if (typeof window[action.run] !== 'function') return false;
    if (action.id === 'upload' || action.id === 'my-uploads') {
        return document.getElementById('userUploadAccessCard')?.classList.contains('hidden') === false;
    }
    if (action.id === 'clear') return document.getElementById('galleryActiveFilters')?.hidden === false;
    return true;
}

function topFolders() {
    const counts = window.state?.folderCounts || {};
    return (window.state?.folders || [])
        .map(folder => ({ kind: 'folder', id: window.safeRecordId(folder?.id), label: String(folder?.name || '') }))
        .filter(folder => folder.id && folder.id !== 'all' && folder.label)
        .map(folder => ({ ...folder, key: `folder:${folder.id}`, meta: Number(counts[folder.id]) > 0 ? `${counts[folder.id]} פריטים` : '' }));
}

function render() {
    const text = input().value;
    const groups = paletteGroups(text, { suggestions: suggestionsFor(text), folders: topFolders(), available });
    rows = groups.flatMap(group => group.items);
    const target = list();
    let index = 0;
    target.replaceChildren(...groups.map((group, groupIndex) => {
        const section = document.createElement('div');
        section.setAttribute('role', 'group');
        section.setAttribute('aria-labelledby', `paletteGroup${groupIndex}`);
        const heading = document.createElement('p');
        heading.id = `paletteGroup${groupIndex}`;
        heading.className = 'palette-group';
        heading.textContent = group.label;
        section.append(heading, ...group.items.map(item => {
            const option = document.createElement('div');
            option.id = `paletteOption${index}`;
            option.className = 'palette-option';
            option.dataset.index = String(index);
            option.dataset.kind = item.kind;
            option.style.setProperty('--row', String(index));
            option.setAttribute('role', 'option');
            index += 1;
            const icon = document.createElement('i');
            icon.dataset.lucide = item.icon;
            icon.className = 'w-5 h-5';
            const label = document.createElement('span');
            label.className = 'palette-label';
            label.textContent = item.label;
            option.append(icon, label);
            if (item.meta) {
                const meta = document.createElement('span');
                meta.className = 'palette-meta';
                meta.textContent = item.meta;
                option.append(meta);
            }
            return option;
        }));
        return section;
    }));
    setActive(0);
    window.scheduleIconRefresh?.(target);
    document.getElementById('paletteStatus').textContent = text.trim() ? `${rows.length} תוצאות` : '';
}

function setActive(index, { scroll = true } = {}) {
    active = index;
    list().querySelectorAll('[role="option"]').forEach((option, position) => {
        option.setAttribute('aria-selected', String(position === index));
        if (position === index) {
            input().setAttribute('aria-activedescendant', option.id);
            if (scroll) option.scrollIntoView({ block: 'nearest' });
        }
    });
    if (scroll && index === 0) list().scrollTop = 0;
}

function onKey(event) {
    if (event.isComposing) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        setActive(stepIndex(active, event.key === 'ArrowDown' ? 1 : -1, rows.length));
    } else if (event.key === 'Enter' && document.activeElement === input()) {
        event.preventDefault();
        run(rows[active]);
    } else if (event.key === 'Tab') {
        // החלון מודאלי: שני הפקדים שבו, והפוקוס אינו יוצא אל הדף שמאחור.
        event.preventDefault();
        const closeButton = modal().querySelector('[data-palette-close]');
        (document.activeElement === input() ? closeButton : input()).focus();
    }
}

function close() {
    window.closeModal(MODAL_ID);
}

async function run(row) {
    if (!row) return;
    close();
    if (row.kind === 'action') { window[row.run]?.(); return; }
    if (row.kind === 'search') {
        const field = document.getElementById('searchInput');
        if (field) field.value = row.id;
        window.handleSearch?.(row.id);
    } else {
        await applySuggestion(row);
    }
    if (row.kind !== 'person') window.scrollToGallery?.();
}

window.openCommandPalette = function() {
    build();
    if (isOpen()) { close(); return; }
    input().value = '';
    render();
    window.openModal(MODAL_ID);
    window.scheduleIconRefresh?.(modal());
    // שמות האנשים יורדים ברקע; כשהם מגיעים — ההצעות מתחדשות.
    loadPeopleSuggestions().then(changed => { if (changed && isOpen() && input().value) render(); });
};
