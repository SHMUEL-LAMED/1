// lightbox-filmstrip.js — פס התמונות שבתחתית התצוגה המלאה, והמעבר אליה וממנה.
//
// הפס מציג את השכנות של הפריט המוצג, ולחיצה עוברת אליהן ישר. התמונות הן
// בדיוק התצוגות הקטנות של הכרטיסים (אותה כתובת, אותו <img>), ולכן הן עוברות
// באותו מנגנון של שאר הגלריה ולרוב כבר נמצאות במטמון.

export const FILMSTRIP_REACH = 8;

// חלון הפריטים שמוצגים בפס: reach לכל צד, בלי לצאת מהרשימה.
export function filmstripWindow(index, count, reach = FILMSTRIP_REACH) {
    if (!(count > 1) || index < 0 || index >= count) return { start: 0, end: 0 };
    return { start: Math.max(0, index - reach), end: Math.min(count, index + reach + 1) };
}

// הטרנספורמציה שמניחה את התמונה הגדולה (to) בדיוק על הכרטיס (from), שבו היא
// חתוכה (cover): הזזה, הקטנה, וחיתוך של מה שהכרטיס מסתיר.
export function morphFrame(from, to) {
    if (!(from?.width > 0 && from?.height > 0 && to?.width > 0 && to?.height > 0)) return null;
    const scale = Math.max(from.width / to.width, from.height / to.height);
    const clipX = Math.max(0, (to.width - from.width / scale) / 2);
    const clipY = Math.max(0, (to.height - from.height / scale) / 2);
    return {
        x: from.left + from.width / 2 - (to.left + to.width / 2),
        y: from.top + from.height / 2 - (to.top + to.height / 2),
        scale, clipX, clipY
    };
}

const frameStyle = (frame, radius) => ({
    transform: `translate(${frame.x}px, ${frame.y}px) scale(${frame.scale})`,
    clipPath: `inset(${frame.clipY}px ${frame.clipX}px round ${radius / frame.scale}px)`
});
const REST = { transform: 'none', clipPath: 'inset(0px 0px round 0px)' };

const inViewport = rect => rect.width > 0 && rect.bottom > 0 && rect.top < window.innerHeight && rect.right > 0 && rect.left < window.innerWidth;

// הכרטיס "נפתח" אל התצוגה המלאה: התמונה הגדולה מתחילה מהמקום של הכרטיס.
export function morphOpen(image, cardImage) {
    if (!image || !cardImage || image.hidden || typeof image.animate !== 'function') return;
    const from = cardImage.getBoundingClientRect();
    if (!inViewport(from)) return;
    const frame = morphFrame(from, image.getBoundingClientRect());
    if (!frame) return;
    image.animate([frameStyle(frame, 14), REST], { duration: 460, easing: 'cubic-bezier(.16,1,.3,1)' });
}

// בסגירה התצוגה נעלמת מיד, ותמונת הכרטיס — שכבר טעונה — מתכווצת חזרה למקומה.
export function morphClose(image, cardImage) {
    if (!image || image.hidden || !cardImage?.complete || !cardImage.naturalWidth) return;
    const from = image.getBoundingClientRect();
    const to = cardImage.getBoundingClientRect();
    if (!inViewport(to) || !from.width) return;
    const ghost = document.createElement('img');
    ghost.src = cardImage.currentSrc || cardImage.src;
    ghost.alt = '';
    ghost.setAttribute('aria-hidden', 'true');
    ghost.className = 'morph-ghost';
    Object.assign(ghost.style, { left: `${from.left}px`, top: `${from.top}px`, width: `${from.width}px`, height: `${from.height}px` });
    document.body.append(ghost);
    const frame = morphFrame(to, from);
    const animation = ghost.animate([REST, frameStyle(frame, 14)], { duration: 380, easing: 'cubic-bezier(.3,.9,.3,1)' });
    const done = () => ghost.remove();
    animation.onfinish = done;
    animation.oncancel = done;
}

// מצייר מחדש רק מה שהשתנה: כפתור של פריט שנשאר בחלון נשאר אותו כפתור, ולכן
// התמונה שלו אינה נטענת שוב והפוקוס אינו נופל.
export function renderFilmstrip(strip, items, index, { idOf, urlOf, labelOf, isVideo, onSelect, calm = false }) {
    if (!strip) return;
    const { start, end } = filmstripWindow(index, items.length);
    strip.hidden = end - start < 2;
    if (strip.hidden) { strip.replaceChildren(); return; }
    const existing = new Map([...strip.children].map(button => [button.dataset.filmId, button]));
    const buttons = [];
    for (let position = start; position < end; position += 1) {
        const item = items[position];
        const id = idOf(item);
        const url = urlOf(item);
        let button = existing.get(id);
        if (!button) {
            button = document.createElement('button');
            button.type = 'button';
            button.className = 'filmstrip-item';
            button.dataset.filmId = id;
            if (url) {
                const image = document.createElement('img');
                image.alt = '';
                image.decoding = 'async';
                image.onerror = () => image.remove();
                image.src = url;
                button.append(image);
            }
            if (isVideo(item)) button.dataset.video = '';
        }
        const current = position === index;
        button.setAttribute('aria-label', `${position + 1}: ${labelOf(item)}`);
        button.tabIndex = current ? 0 : -1;
        if (current) button.setAttribute('aria-current', 'true');
        else button.removeAttribute('aria-current');
        button.onclick = () => onSelect(position);
        buttons.push(button);
    }
    const focused = strip.contains(document.activeElement);
    if (buttons.length !== strip.children.length || buttons.some((button, position) => strip.children[position] !== button)) {
        strip.replaceChildren(...buttons);
    }
    const current = strip.querySelector('[aria-current]');
    if (focused) current.focus({ preventScroll: true });
    const offset = current.getBoundingClientRect().left + current.offsetWidth / 2 - (strip.getBoundingClientRect().left + strip.clientWidth / 2);
    strip.scrollBy({ left: offset, behavior: calm ? 'auto' : 'smooth' });
}
