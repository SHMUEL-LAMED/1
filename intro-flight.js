// intro-flight.js — מנוע ההנפשה של הפתיח (first-visit-intro.js).
//
// תמונות מהגלריה טסות בחלל תלת־ממדי ומסתדרות שוב ושוב בצורה אחרת: מנהרה,
// כדור, גלקסיה, סליל, טבעות, סופה ומסדרון גלי. בין צורה לצורה הכול מתפוצץ,
// מסתחרר ונאסף מחדש. הסדר אקראי בכל כניסה, והתמונות מתחלפות תוך כדי תנועה.
//
// הציור ב-Canvas 2D אחד: תמונה מותרת בו גם בלי CORS, ולכן יורדת באותה כתובת
// ובאותה דרך כמו בכרטיסי הגלריה, ומשרתת אותם אחר כך מהמטמון. כל תמונה מוקטנת
// פעם אחת, וכל פריים הוא רק ציור של העותק הקטן.
//
// החלק הראשון טהור ונבדק ב-Node. יחידת המרחק היא 1 = "רדיוס" המסך; x ימינה,
// y למטה ו-z אל תוך המסך. כיוון של תמונה הוא yaw, pitch, roll; 0 = מול הצופה.

const TAU = Math.PI * 2;
const GOLDEN = Math.PI * (3 - Math.sqrt(5));
const wrap = value => value - Math.floor(value);
export const smooth = value => { const t = Math.min(1, Math.max(0, value)); return t * t * (3 - 2 * t); };

// כיוון שפונה החוצה מנקודה על מעטפת סביב הציר האנכי.
const outward = (x, z) => Math.atan2(-x, -z);

// כל צורה: מיקום וכיוון של תמונה i מתוך n בשנייה t. seed קבוע לכל תמונה (0..1).
export const FORMATIONS = {
    tunnel(i, n, t, seed) {
        const z = 3.5 - wrap(i / n + t * .2) * 4.2;
        const angle = i * GOLDEN + t * .55 + z * .8;
        const radius = .98 + seed * .35;
        return { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius, z, yaw: Math.cos(angle) * .95, pitch: -Math.sin(angle) * .95, roll: 0 };
    },
    sphere(i, n, t) {
        const y = 1 - 2 * (i + .5) / n;
        const angle = i * GOLDEN + t * .6;
        const ring = Math.sqrt(1 - y * y);
        const x = Math.cos(angle) * ring;
        const z = Math.sin(angle) * ring;
        return { x: x * 1.2, y: y * 1.05, z: z * 1.2 + .35, yaw: outward(x, z), pitch: Math.asin(y) * .9, roll: 0 };
    },
    galaxy(i, n, t, seed) {
        const radius = .35 + 1.9 * Math.sqrt((i + .5) / n);
        // שלוש זרועות מפוזרות: בלי הפיזור התמונות נערמות זו על זו
        const angle = (i % 3) * TAU / 3 + (wrap(i * .618) - .5) * 1.7 + radius * 2.1 + t * .55 / (.35 + radius * .5);
        const x = Math.cos(angle) * radius;
        const flat = Math.sin(angle) * radius;
        const lift = (seed - .5) * .34;
        return { x, y: flat * .52 + lift, z: flat * -.85 + .5, yaw: -x * .35, pitch: -.35, roll: Math.sin(angle) * .25 };
    },
    helix(i, n, t) {
        const along = (wrap(i / n + t * .035) - .5) * 4.6;
        const angle = along * 2.1 + (i % 2) * Math.PI + t * 1.05;
        const y = Math.cos(angle) * .74;
        const z = Math.sin(angle) * .74;
        return { x: along, y, z: z + .3, yaw: 0, pitch: Math.sin(angle) > 0 ? y * .7 : -y * .7, roll: Math.cos(angle) * .22 };
    },
    rings(i, n, t) {
        const ring = i % 4;
        const spin = (ring % 2 ? -1 : 1) * (.62 - ring * .08);
        const angle = Math.floor(i / 4) / Math.ceil(n / 4) * TAU + t * spin + ring;
        const radius = .92 + ring * .3;
        const tilt = [.42, -.62, .95, -.25][ring] + Math.sin(t * .3 + ring) * .12;
        const lean = [.15, .5, -.42, -.12][ring];
        const flatX = Math.cos(angle) * radius;
        const flatZ = Math.sin(angle) * radius;
        const y = flatZ * Math.sin(tilt);
        return {
            x: flatX * Math.cos(lean) - y * Math.sin(lean), y: flatX * Math.sin(lean) + y * Math.cos(lean), z: flatZ * Math.cos(tilt) + .4,
            yaw: outward(flatX, flatZ) * .5, pitch: 0, roll: lean * .6
        };
    },
    tornado(i, n, t, seed) {
        const height = wrap(i / n + t * .05);
        const radius = .2 + 1.45 * Math.pow(height, 1.4) + seed * .16;
        const angle = i * GOLDEN + t * (2.5 - 1.6 * height);
        const x = Math.cos(angle) * radius;
        const z = Math.sin(angle) * radius;
        return { x: x + Math.sin(t * .9 + height * 3) * .12, y: 1.02 - height * 2.04, z: z + .45, yaw: outward(x, z) * .8, pitch: .2, roll: -.18 };
    },
    waves(i, n, t) {
        const side = i % 2 ? 1 : -1;
        const columns = 6;
        const index = Math.floor(i / 2);
        const rows = Math.ceil(n / 2 / columns);
        const x = ((index % columns) + .5) / columns * 4.4 - 2.2;
        const z = 3.2 - wrap(Math.floor(index / columns) / rows + t * .1) * 3.7;
        const swell = Math.sin(x * 1.8 + t * 1.7) * .13 + Math.cos(z * 2.3 + t * 1.3) * .13;
        return { x, y: side * (.86 + swell), z, yaw: 0, pitch: side * -.95, roll: Math.cos(x * 1.8 + t * 1.7) * .16 };
    }
};

// תמיד פותחים בטיסה במנהרה, והשאר בסדר אקראי; אף צורה אינה חוזרת מיד.
export function flightPlan(random = Math.random) {
    const rest = Object.keys(FORMATIONS).filter(name => name !== 'tunnel');
    for (let index = rest.length - 1; index > 0; index -= 1) {
        const other = Math.floor(random() * (index + 1));
        [rest[index], rest[other]] = [rest[other], rest[index]];
    }
    return ['tunnel', ...rest];
}

// הכותרת מופיעה אחרי שתי הצורות הראשונות; מכאן הצורות מתחלפות לאט יותר.
export const INTRO_REVEAL_MS = 4300;
export const SHOW_HOLD_MS = 1650;
export const IDLE_HOLD_MS = 5200;
export const MORPH_MS = 1150;

// הצורה הנוכחית, הבאה, והמעבר ביניהן (0..1), לפי הזמן מתחילת המופע.
export function flightStage(elapsed) {
    const fast = SHOW_HOLD_MS + MORPH_MS;
    const slow = IDLE_HOLD_MS + MORPH_MS;
    const quick = Math.ceil(INTRO_REVEAL_MS / fast);
    const time = Math.max(0, elapsed);
    const inShow = time < quick * fast;
    const local = inShow ? time : time - quick * fast;
    const span = inShow ? fast : slow;
    const step = Math.floor(local / span);
    return { index: step + (inShow ? 0 : quick), morph: Math.min(1, Math.max(0, (local - step * span - (span - MORPH_MS)) / MORPH_MS)) };
}

const mix = (a, b, amount) => a + (b - a) * amount;

export function placePhoto(plan, { index, morph }, i, n, t, seed) {
    const now = FORMATIONS[plan[index % plan.length]](i, n, t, seed);
    if (!morph) return now;
    const next = FORMATIONS[plan[(index + 1) % plan.length]](i, n, t, seed);
    // כל תמונה יוצאת ברגע קצת אחר, ובאמצע הדרך כולן נזרקות החוצה ומתהפכות.
    const amount = smooth(morph * 1.35 - seed * .35);
    const blast = Math.sin(amount * Math.PI);
    const swirl = blast * (1.1 + seed * .8);
    const x = mix(now.x, next.x, amount) * (1 + blast * .85);
    const y = mix(now.y, next.y, amount) * (1 + blast * .85);
    return {
        x: x * Math.cos(swirl) - y * Math.sin(swirl),
        y: x * Math.sin(swirl) + y * Math.cos(swirl),
        z: mix(now.z, next.z, amount) - blast * .45 * seed,
        yaw: mix(now.yaw, next.yaw, amount) + amount * TAU,
        pitch: mix(now.pitch, next.pitch, amount),
        roll: mix(now.roll, next.roll, amount) + blast * (seed - .5) * 2.4
    };
}

const FOCAL = 2.2;
const NEAR = -1.25;
const FAR = 3.5;

// מצלמה והיטל: מיקום על המסך, קנה מידה, ושני הצירים של התמונה (כיוון הרוחב
// והגובה שלה). תמונה שגבה אלינו מוצגת ישרה ולא במראה.
export function projectPhoto(place, camera) {
    const turn = ([x, y, z], yaw, pitch) => {
        const depth = y * Math.sin(pitch) + z * Math.cos(pitch);
        return [x * Math.cos(yaw) + depth * Math.sin(yaw), y * Math.cos(pitch) - z * Math.sin(pitch), depth * Math.cos(yaw) - x * Math.sin(yaw)];
    };
    const axis = vector => turn(turn(vector, place.yaw, place.pitch), camera.yaw, camera.pitch);
    const [x, y, z] = turn([place.x, place.y, place.z], camera.yaw, camera.pitch);
    const depth = z - camera.z;
    if (depth < NEAR || depth > FAR + .6) return null;
    const scale = FOCAL / (FOCAL + depth);
    let right = axis([Math.cos(place.roll), Math.sin(place.roll), 0]);
    const down = axis([-Math.sin(place.roll), Math.cos(place.roll), 0]);
    if (right[0] * down[1] - right[1] * down[0] < 0) right = right.map(value => -value);
    const flip = down[1] < 0 ? -1 : 1;
    return {
        x: x * scale, y: y * scale, depth, scale,
        a: right[0] * flip, b: right[1] * flip, c: down[0] * flip, d: down[1] * flip,
        // נמוגה בעומק, ונעלמת רגע לפני שהיא עוברת דרך הצופה
        alpha: Math.min(1, Math.max(0, (FAR + .4 - depth) / 1.5)) * Math.min(1, (depth - NEAR) / .3)
    };
}

// --- הציור -----------------------------------------------------------------------
const STRANDS = ['#4DBDFF', '#C04FB0', '#FF5266', '#F6F0FF'];
const SPACE = '12, 6, 16';
const SPRITE_SIZE = 260;
const STARS = 260;
const LEAVE_MS = 1100;
const MAX_SPARES = 5;
const PARALLEL = 6;

// כמה תמונות באוויר בבת אחת, וכמה יורדות לכל היותר בפתיח אחד.
export function flightBudget({ width = 1280, saveData = false, calm = false } = {}) {
    if (saveData) return { flying: 16, downloads: 16 };
    const small = width < 768;
    if (calm) return small ? { flying: 28, downloads: 28 } : { flying: 44, downloads: 44 };
    return small ? { flying: 80, downloads: 110 } : { flying: 150, downloads: 220 };
}

// עותק קטן של התמונה עם שוליים לבנים דקים; השטח שווה לרוחב ולגובה.
function makeSprite(image) {
    const ratio = Math.min(1.7, Math.max(.6, image.naturalWidth / image.naturalHeight));
    const width = Math.round(SPRITE_SIZE * Math.sqrt(ratio));
    const height = Math.round(SPRITE_SIZE / Math.sqrt(ratio));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) return null;
    context.fillStyle = '#F6F0FF';
    context.beginPath();
    if (context.roundRect) context.roundRect(0, 0, width, height, 12);
    else context.rect(0, 0, width, height);
    context.fill();
    context.clip();
    const cover = Math.max((width - 10) / image.naturalWidth, (height - 10) / image.naturalHeight);
    const cropWidth = (width - 10) / cover;
    const cropHeight = (height - 10) / cover;
    context.drawImage(image, (image.naturalWidth - cropWidth) / 2, (image.naturalHeight - cropHeight) / 2, cropWidth, cropHeight, 5, 5, width - 10, height - 10);
    return { canvas, width: width / SPRITE_SIZE, height: height / SPRITE_SIZE };
}

function makeGlow(color) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 128;
    const context = canvas.getContext('2d');
    if (!context) return canvas;
    const gradient = context.createRadialGradient(64, 64, 0, 64, 64, 64);
    gradient.addColorStop(0, color);
    gradient.addColorStop(1, 'transparent');
    context.fillStyle = gradient;
    context.fillRect(0, 0, 128, 128);
    return canvas;
}

// nextPhotos() מחזיר עוד כתובות של תמונות (מערך ריק = אין עוד).
export function startFlight(canvas, { calm = false, budget, nextPhotos, onReveal = () => {} }) {
    const context = canvas.getContext('2d', { alpha: false });
    const plan = flightPlan();
    const glows = STRANDS.slice(0, 3).map(makeGlow);
    const photos = []; // { sprite, seed, born, copy }
    let unique = 0;      // כמה מהן אינן עותק זמני
    const spares = [];
    const queue = [];
    const stars = Array.from({ length: STARS }, (_, index) => ({
        x: (Math.random() - .5) * 5, y: (Math.random() - .5) * 5, z: Math.random() * 5, color: STRANDS[index % 4]
    }));
    const opened = performance.now();
    const pointer = { x: 0, y: 0, yaw: 0, pitch: 0 };
    let width = 0;
    let height = 0;
    let ratio = 1;
    let frame = 0;
    let last = opened;
    let clock = 0;          // זמן הטיסה, בשניות; רץ מהר יותר במעברים
    let showStart = 0;
    let revealed = false;
    let leavingAt = 0;
    let stopped = false;
    let visible = budget.flying;
    let slowness = 16;
    let frames = 0;
    let started = 0;
    let loading = 0;
    let asking = false;
    let exhausted = false;
    let swapAt = 0;
    let swapIndex = 0;

    const resize = () => {
        ratio = Math.min(window.devicePixelRatio || 1, 1.5);
        width = canvas.clientWidth;
        height = canvas.clientHeight;
        canvas.width = Math.round(width * ratio);
        canvas.height = Math.round(height * ratio);
    };

    // --- הורדת התמונות: מעט במקביל, וממשיכים רק כשיש מה להחליף ---
    const pump = () => {
        if (stopped || leavingAt) return;
        if (queue.length < PARALLEL && !asking && !exhausted && started < budget.downloads) {
            asking = true;
            Promise.resolve(nextPhotos()).catch(() => []).then(urls => {
                asking = false;
                if (!urls?.length) exhausted = true;
                else queue.push(...urls);
                pump();
            });
        }
        while (queue.length && loading < PARALLEL && started < budget.downloads && (unique + loading < budget.flying || spares.length + loading < MAX_SPARES)) {
            const image = document.createElement('img');
            loading += 1;
            started += 1;
            const done = () => { loading -= 1; pump(); };
            image.decoding = 'async';
            image.onload = () => {
                const sprite = !stopped && image.naturalWidth ? makeSprite(image) : null;
                if (sprite) addPhoto(sprite);
                done();
                if (calm) drawStill();
            };
            image.onerror = done;
            image.src = queue.shift();
        }
    };

    // תמונה חדשה תופסת קודם מקום של עותק זמני, אחר כך מקום פנוי, ואז ממתינה להחלפה.
    function addPhoto(sprite) {
        const copy = photos.findIndex(photo => photo.copy);
        if (copy >= 0) photos[copy] = { sprite, seed: photos[copy].seed, born: photos[copy].born };
        else if (photos.length < budget.flying) photos.push({ sprite, seed: Math.random(), born: performance.now() });
        else { spares.push(sprite); return; }
        unique += 1;
    }

    // עד שכל התמונות יורדות הצורה מתמלאת בעותקים של אלה שכבר כאן, כדי שתיראה שלמה.
    const fillWithCopies = now => {
        for (let added = 0; added < 3 && unique && photos.length < budget.flying; added += 1) {
            photos.push({ sprite: photos[Math.floor(Math.random() * photos.length)].sprite, seed: Math.random(), born: now, copy: true });
        }
    };

    const reveal = () => { if (!revealed) { revealed = true; onReveal(); } };

    const drawSky = (energy, delta, dive) => {
        context.setTransform(ratio, 0, 0, ratio, 0, 0);
        context.globalCompositeOperation = 'source-over';
        context.globalAlpha = 1;
        // במהירות גבוהה הפריים הקודם נשאר לרגע, וכל תמונה מושכת שובל
        context.fillStyle = `rgba(${SPACE}, ${calm ? 1 : mix(1, .34, energy)})`;
        context.fillRect(0, 0, width, height);
        context.globalCompositeOperation = 'lighter';
        const span = Math.max(width, height);
        glows.forEach((glow, index) => {
            const angle = clock * .22 + index * TAU / 3;
            const size = span * (.95 + energy * .35);
            context.globalAlpha = .13 + energy * .09;
            context.drawImage(glow, width / 2 + Math.cos(angle) * width * .3 - size / 2, height / 2 + Math.sin(angle * 1.3) * height * .3 - size / 2, size, size);
        });
        const speed = calm ? 0 : .35 + energy * 5 + dive * 9;
        const reach = span * .5;
        context.lineCap = 'round';
        for (const star of stars) {
            star.z -= speed * delta;
            if (star.z <= .06) { star.z += 5; star.x = (Math.random() - .5) * 5; star.y = (Math.random() - .5) * 5; }
            const tail = star.z + .012 + speed * .045;
            context.globalAlpha = Math.min(.85, (5 - star.z) / 4);
            context.strokeStyle = star.color;
            context.lineWidth = Math.min(2.6, .7 / star.z + .5);
            context.beginPath();
            context.moveTo(width / 2 + star.x / star.z * reach, height / 2 + star.y / star.z * reach);
            context.lineTo(width / 2 + star.x / tail * reach, height / 2 + star.y / tail * reach);
            context.stroke();
        }
    };

    const drawPhotos = (stage, now, dive) => {
        const unit = Math.min(Math.max(width, height) * .42, Math.min(width, height) * .74);
        const spreadX = Math.max(1, width / height * .62);
        const spreadY = Math.max(1, height / width * .62);
        const card = unit * (width < 768 ? .3 : .25);
        const camera = {
            yaw: Math.sin(clock * .31) * .22 + pointer.yaw,
            pitch: Math.sin(clock * .23) * .12 + pointer.pitch,
            z: dive * dive * 4.5
        };
        const count = Math.min(photos.length, visible);
        const drawn = [];
        for (let i = 0; i < count; i += 1) {
            const photo = photos[i];
            const place = placePhoto(plan, stage, i, count, clock, photo.seed);
            place.x *= spreadX;
            place.y *= spreadY;
            const view = projectPhoto(place, camera);
            if (!view) continue;
            view.photo = photo;
            drawn.push(view);
        }
        drawn.sort((first, second) => second.depth - first.depth);
        context.globalCompositeOperation = 'source-over';
        for (const view of drawn) {
            const { sprite, born } = view.photo;
            // תמונה חדשה נורית מהמרכז אל המקום שלה
            const birth = calm ? 1 : smooth((now - born) / 800);
            const size = card * view.scale * (.15 + .85 * birth);
            const x = (width / 2 + view.x * unit * birth) * ratio;
            const y = (height / 2 + view.y * unit * birth) * ratio;
            const across = size * sprite.width * ratio;
            const tall = size * sprite.height * ratio;
            context.globalAlpha = view.alpha * birth;
            context.setTransform(view.a * across, view.b * across, view.c * tall, view.d * tall, x, y);
            context.drawImage(sprite.canvas, -.5, -.5, 1, 1);
        }
        context.setTransform(ratio, 0, 0, ratio, 0, 0);
    };

    // גל הדף: טבעת אור שמתפשטת בכל התפוצצות.
    const drawShock = morph => {
        if (morph <= 0 || morph >= 1) return;
        context.globalCompositeOperation = 'lighter';
        STRANDS.forEach((color, index) => {
            const grow = smooth(morph) * (1 - index * .09);
            context.globalAlpha = Math.sin(morph * Math.PI) * (1 - morph) * .34;
            context.strokeStyle = color;
            context.lineWidth = 1 + (1 - morph) * 7;
            context.beginPath();
            context.arc(width / 2, height / 2, grow * Math.max(width, height) * .72, 0, TAU);
            context.stroke();
        });
    };

    const swapPhoto = now => {
        if (!spares.length || now < swapAt) return;
        swapAt = now + (revealed ? 650 : 260);
        // צעד שאינו מחלק את המספר, כדי שההחלפות יתפזרו על כל הצורה
        swapIndex = (swapIndex + 31) % photos.length;
        photos[swapIndex] = { sprite: spares.shift(), seed: photos[swapIndex].seed, born: now };
        pump();
    };

    const keepPace = delta => {
        frames += 1;
        slowness += (delta * 1000 - slowness) * .06;
        if (frames < 40 || slowness < 32 || visible <= 40) return;
        frames = 0;
        // קודם פחות פיקסלים, ורק אם זה לא מספיק פחות תמונות
        if (ratio > 1) { ratio = 1; canvas.width = width; canvas.height = height; }
        else visible = Math.max(40, Math.round(visible * .75));
    };

    const step = now => {
        const real = (now - last) / 1000;
        const delta = Math.min(.05, Math.max(0, real));
        last = now;
        if (real < .25) keepPace(real); // לשונית שחזרה מהרקע אינה מכשיר איטי
        if (!showStart && (photos.length >= Math.min(14, budget.flying) || (photos.length && now - opened > 2600))) showStart = now;
        const elapsed = showStart ? now - showStart : 0;
        if (showStart ? elapsed >= INTRO_REVEAL_MS : now - opened > 5000) reveal();
        const stage = flightStage(elapsed);
        const dive = leavingAt ? Math.min(1, (now - leavingAt) / LEAVE_MS) : 0;
        // לפני שהתמונות מגיעות טסים בין הכוכבים
        const energy = Math.max(Math.sin(stage.morph * Math.PI), dive, showStart ? 1 - smooth(elapsed / 1200) : .45);
        clock += delta * (1 + energy * 1.6) * (revealed ? .72 : 1);
        pointer.yaw += (pointer.x * .3 - pointer.yaw) * .05;
        pointer.pitch += (pointer.y * .2 - pointer.pitch) * .05;
        if (showStart) fillWithCopies(now);
        swapPhoto(now);
        drawSky(energy, delta, dive);
        drawPhotos(stage, now, dive);
        drawShock(stage.morph);
        frame = requestAnimationFrame(step);
    };

    // תנועה עצורה: הטבעות עומדות, והתמונות מתווספות אליהן.
    function drawStill() {
        if (stopped) return;
        clock = 1.4;
        drawSky(0, 0, 0);
        drawPhotos({ index: plan.indexOf('rings'), morph: 0 }, performance.now(), 0);
    }

    const onResize = () => { resize(); if (calm) drawStill(); };
    const onPointer = event => {
        pointer.x = event.clientX / (width || 1) * 2 - 1;
        pointer.y = event.clientY / (height || 1) * 2 - 1;
    };
    resize();
    window.addEventListener('resize', onResize);
    if (context) {
        pump();
        if (calm) { drawStill(); reveal(); }
        else {
            window.addEventListener('pointermove', onPointer, { passive: true });
            frame = requestAnimationFrame(step);
        }
    } else reveal();

    return {
        // למעקב בבדיקות: כמה תמונות באוויר עכשיו
        get flying() { return photos.length; },
        get unique() { return unique; },
        leave() { leavingAt = performance.now(); },
        stop() {
            stopped = true;
            cancelAnimationFrame(frame);
            window.removeEventListener('resize', onResize);
            window.removeEventListener('pointermove', onPointer);
        }
    };
}
