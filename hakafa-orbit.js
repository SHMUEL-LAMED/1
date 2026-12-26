// hakafa-orbit.js — מעגל התמונות שבראש הדף.
//
// ה-CSS (hakafot.css) מציב את התמונות על אליפסה עומדת. כאן מזיזים אותן: סיבוב
// איטי, גרירה עם תנופה, ופתיחה במהירות שנרגעת — כמו תחילת הקפה. בלי JS, או
// כשהתנועה עצורה, המעגל עומד פתוח במקומו.
//
// המיקום נכתב ישר על כל תמונה (transform), ולא כמשתנה CSS על המכל: משתנה
// שעובר בירושה מחשב מחדש את הסגנון של כל האזור בכל פריים, ובמחשב בלי מאיץ
// גרפי זה מעסיק את המעבד בלי הפסקה.
//
// התמונות עצמן, הכתובות שלהן והטעינה שלהן שייכות ל-gallery.js בלבד.
import { motionIsCalm, onMotionChange } from './motion.js';

export const TAU = Math.PI * 2;
// סיבוב שלם ב-100 שניות: אפשר להתבונן בכל תמונה שעוברת.
export const CRUISE_SPEED = TAU / 100;
export const MAX_SPEED = 5;
export const DRAG_THRESHOLD_PX = 6;
const OPENING_SPEED = 2.4;
const FRICTION_PER_SECOND = 1.7;
const SPREAD_SECONDS = 1.5;
const DIVE_SCROLL_PX = 620;
const DIVE_STRETCH = .6;

export const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

// המהירות דועכת מעריכית אל מהירות השיוט, בלי תלות בקצב הפריימים. הכיוון
// נשמר: מי שסובב לצד השני — המעגל ממשיך לשם.
export function nextSpeed(speed, seconds, { cruise = CRUISE_SPEED, friction = FRICTION_PER_SECOND } = {}) {
    const target = speed < 0 ? -cruise : cruise;
    return target + (speed - target) * Math.exp(-friction * Math.max(0, seconds));
}

// פתיחת המעגל: מ-0 ל-1 בהאטה.
export function spreadAt(seconds, duration = SPREAD_SECONDS) {
    const progress = clamp(seconds / duration, 0, 1);
    return 1 - Math.pow(1 - progress, 4);
}

// המקום של תמונה אחת על האליפסה. אותה נוסחה כמו ב-hakafot.css (.hero-mosaic >
// span), שמציב אותן לפני שהסקריפט רץ: הראשונה מלפנים, במרכז.
export function tilePlacement(index, count, { angle = 0, spread = 1, rx, ry }) {
    const at = angle + TAU / 4 + index * TAU / Math.max(1, count);
    const side = Math.cos(at);
    const depth = Math.sin(at);
    return { x: side * rx * spread, y: depth * ry * spread, side, front: .5 + .5 * depth, layer: 10 + Math.round(9 * depth) };
}

// גרירה אופקית בפיקסלים לזווית: הצד הקדמי של המעגל זז עם האצבע.
export function dragToAngle(deltaX, radius) {
    return -deltaX / Math.max(120, radius);
}

export function initHakafaOrbit(section, { onOpen = () => {}, win = globalThis.window } = {}) {
    const mosaic = section?.querySelector('#heroMosaic');
    if (!mosaic) return;
    let angle = 0;
    let speed = OPENING_SPEED;
    let opened = 0;
    let last = 0;
    let frame = 0;
    let visible = true;
    let drag = null;
    let radii = { rx: 0, ry: 0 };

    // הרדיוסים באחוזים מגודל האזור, כמו ב-hakafot.css.
    const measure = () => {
        const style = win.getComputedStyle(section);
        const share = name => (Number.parseFloat(style.getPropertyValue(name)) || 0) / 100;
        radii = { rx: section.clientWidth * share('--ring-rx'), ry: section.clientHeight * share('--ring-ry') };
    };
    const paint = () => {
        if (!radii.rx) return;
        // בגלילה למטה המעגל נפתח סביב הצופה.
        const dive = motionIsCalm(win) ? 0 : clamp(win.scrollY / DIVE_SCROLL_PX, 0, 1);
        const place = { angle, spread: spreadAt(opened), rx: radii.rx * (1 + DIVE_STRETCH * dive), ry: radii.ry };
        const tiles = mosaic.children;
        for (let index = 0; index < tiles.length; index += 1) {
            const { x, y, side, front, layer } = tilePlacement(index, tiles.length, place);
            const { style } = tiles[index];
            style.transform = `translate(calc(${x.toFixed(2)}px - 50%), calc(${y.toFixed(2)}px - 50%)) perspective(900px) rotateY(${(side * -34).toFixed(2)}deg) rotateZ(${(side * -2.5).toFixed(2)}deg) scale(${(.46 + .54 * front).toFixed(4)})`;
            if (style.zIndex !== String(layer)) style.zIndex = String(layer);
            // ההצללה מצוירת מחדש בכל שינוי, ולכן היא מתעדכנת במדרגות.
            const shade = (Math.round(front * 40) / 40).toFixed(3);
            if (style.getPropertyValue('--front') !== shade) style.setProperty('--front', shade);
        }
    };
    const step = now => {
        frame = 0;
        // data-economy: בלי כרטיס מסך (hakafa-ui.js) מספיקים 30 פריימים בשנייה.
        if (last && now - last < 30 && 'economy' in section.dataset) { schedule(); return; }
        const seconds = last ? Math.min(.05, (now - last) / 1000) : 0;
        last = now;
        if (mosaic.childElementCount) opened += seconds;
        if (!drag) {
            speed = nextSpeed(speed, seconds);
            angle = (angle + speed * seconds) % TAU;
        }
        paint();
        schedule();
    };
    const running = () => visible && !win.document.hidden && !motionIsCalm(win);
    function schedule() {
        if (frame || !running()) return;
        frame = win.requestAnimationFrame(step);
    }
    const sync = () => {
        last = 0;
        if (running()) { schedule(); return; }
        if (frame) win.cancelAnimationFrame(frame);
        frame = 0;
        // עצור: המעגל פתוח במלואו, בזווית שבה עמד.
        if (motionIsCalm(win)) { opened = SPREAD_SECONDS; paint(); }
    };

    new win.IntersectionObserver(entries => {
        visible = entries[entries.length - 1].isIntersecting;
        sync();
    }).observe(section);
    new win.ResizeObserver(() => { measure(); paint(); }).observe(section);
    win.document.addEventListener('visibilitychange', sync);
    onMotionChange(sync, win);

    // גרירה: אופקית מסובבת, אנכית נשארת גלילה של הדף (touch-action: pan-y).
    const surface = section.querySelector('.hakafa-orbit') || mosaic;
    const radius = () => mosaic.clientWidth * .42;
    surface.addEventListener('pointerdown', event => {
        if (event.button !== 0) return;
        drag = { id: event.pointerId, x: event.clientX, lastX: event.clientX, at: event.timeStamp, moved: false, velocity: 0, target: event.target };
    });
    win.addEventListener('pointermove', event => {
        if (!drag || event.pointerId !== drag.id) return;
        if (!drag.moved && Math.abs(event.clientX - drag.x) < DRAG_THRESHOLD_PX) return;
        if (!drag.moved) { drag.moved = true; section.dataset.dragging = ''; }
        const turn = dragToAngle(event.clientX - drag.lastX, radius());
        const seconds = Math.max(.008, (event.timeStamp - drag.at) / 1000);
        drag.velocity = drag.velocity * .6 + (turn / seconds) * .4;
        drag.lastX = event.clientX;
        drag.at = event.timeStamp;
        angle = (angle + turn) % TAU;
        if (motionIsCalm(win)) paint();
    }, { passive: true });
    const release = event => {
        if (!drag || event.pointerId !== drag.id) return;
        const { moved, velocity, target, at } = drag;
        drag = null;
        delete section.dataset.dragging;
        if (moved) {
            // אצבע שעצרה לפני ההרמה אינה זורקת את המעגל.
            speed = event.timeStamp - at > 90 ? speed : clamp(velocity, -MAX_SPEED, MAX_SPEED);
            return;
        }
        if (event.type !== 'pointerup') return;
        const tile = target?.closest?.('#heroMosaic > span[data-hero-id]');
        if (tile) onOpen(tile.dataset.heroId);
    };
    win.addEventListener('pointerup', release);
    win.addEventListener('pointercancel', release);

    // תמונות שנכנסו למעגל כשהוא עומד מקבלות את הזווית שבה הוא נעצר.
    new win.MutationObserver(paint).observe(mosaic, { childList: true });
    measure();
    sync();
}
