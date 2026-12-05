import test from "node:test";
import assert from "node:assert/strict";
import {
    normalizeVideoOptions, DEFAULT_VIDEO_OPTIONS, prepareVideoItems, buildTimeline, frameAt,
    TRANSITION_SECONDS, TITLE_SECONDS, OUTRO_SECONDS, transitionFor, TRANSITION_IDS,
    kenBurnsPlan, kenBurnsAt, coverRect, easeInOutCubic, seededRandom, hashSeed,
    pickRecorderType, videoFileName, formatDuration, VIDEO_MAX_ITEMS, videoSize
} from "./video-maker.js";

const photo = (id, extra = {}) => ({ id, url: `https://cdn.example/${id}.jpg`, mimeType: "image/jpeg", ...extra });

test("אפשרויות: ערכים לא מוכרים חוזרים לברירת המחדל", () => {
    assert.deepEqual(normalizeVideoOptions(null), { ...DEFAULT_VIDEO_OPTIONS });
    const options = normalizeVideoOptions({ transition: "cube", aspect: "portrait", theme: "ivory", slideSeconds: "6", kenBurns: false, logo: false });
    assert.equal(options.transition, "cube");
    assert.equal(options.aspect, "portrait");
    assert.equal(options.theme, "ivory");
    assert.equal(options.slideSeconds, 6);
    assert.equal(options.kenBurns, false);
    assert.equal(options.logo, false);
    assert.equal(options.titleCard, true);
    assert.equal(normalizeVideoOptions({ transition: "<script>", slideSeconds: 99 }).transition, "mix");
    assert.equal(normalizeVideoOptions({ slideSeconds: 99 }).slideSeconds, 4);
});

test("הפריטים: בלי כפילויות, לפי סדר הצילום, סרטון — הפוסטר, ובלי http", () => {
    const records = [
        photo("b", { capturedAt: "2026-10-02T10:00:00Z" }),
        photo("a", { capturedAt: "2026-10-01T10:00:00Z", caption: "  ריקוד   בחצר " }),
        photo("a"),
        { id: "v1", mimeType: "video/mp4", url: "https://cdn.example/v1.mp4", variants: { poster: { url: "https://cdn.example/v1-poster.jpg" } } },
        { id: "v2", mimeType: "video/mp4", url: "https://cdn.example/v2.mp4" },
        { id: "x", url: "http://insecure.example/x.jpg" }
    ];
    const result = prepareVideoItems(records);
    assert.deepEqual(result.items.map(item => item.id).sort(), ["a", "b", "v1"]);
    assert.equal(result.items.find(item => item.id === "v1").src, "https://cdn.example/v1-poster.jpg");
    assert.equal(result.items.find(item => item.id === "a").caption, "ריקוד בחצר");
    assert.equal(result.skipped, 2);
    const many = prepareVideoItems(Array.from({ length: VIDEO_MAX_ITEMS + 5 }, (_, i) => photo(`p${i}`)));
    assert.equal(many.items.length, VIDEO_MAX_ITEMS);
    assert.equal(many.truncated, 5);
});

test("ציר הזמן: פתיחה, תמונות וסיום, עם חפיפה של זמן המעבר", () => {
    const timeline = buildTimeline(3, { slideSeconds: 4 }, 7);
    assert.deepEqual(timeline.slides.map(slide => slide.kind), ["title", "photo", "photo", "photo", "outro"]);
    const expected = TITLE_SECONDS + 3 * 4 + OUTRO_SECONDS - 4 * TRANSITION_SECONDS;
    assert.ok(Math.abs(timeline.duration - expected) < 1e-9);
    assert.equal(timeline.slides.at(-1).transition, null);
    for (let index = 1; index < timeline.slides.length; index += 1) {
        const previous = timeline.slides[index - 1];
        assert.ok(Math.abs(timeline.slides[index].start - (previous.end - TRANSITION_SECONDS)) < 1e-9);
    }
    const bare = buildTimeline(2, { titleCard: false, slideSeconds: 3 }, 1);
    assert.deepEqual(bare.slides.map(slide => slide.kind), ["photo", "photo"]);
    assert.equal(buildTimeline(0, {}, 1).duration, 0);
});

test("frameAt: שקופית אחת באמצע, ושתיים בזמן המעבר", () => {
    const timeline = buildTimeline(2, { titleCard: false, slideSeconds: 4, transition: "circle" }, 1);
    const middle = frameAt(timeline, 1);
    assert.equal(middle.current.item, 0);
    assert.equal(middle.next, null);
    const during = frameAt(timeline, 4 - TRANSITION_SECONDS / 2);
    assert.equal(during.current.item, 0);
    assert.equal(during.next.item, 1);
    assert.equal(during.transition, "circle");
    assert.ok(Math.abs(during.progress - 0.5) < 1e-9);
    const end = frameAt(timeline, 999);
    assert.equal(end.current.item, 1);
    assert.ok(Math.abs(end.local - 1) < 1e-9);
});

test("מגוון מעברים: דטרמיניסטי, בלי חזרה ברצף, ומתוך הרשימה", () => {
    const options = { transition: "mix" };
    const run = Array.from({ length: 30 }, (_, i) => transitionFor(options, i, 42));
    assert.deepEqual(run, Array.from({ length: 30 }, (_, i) => transitionFor(options, i, 42)));
    run.forEach((id, i) => {
        assert.ok(TRANSITION_IDS.includes(id));
        if (i) assert.notEqual(id, run[i - 1]);
    });
    assert.ok(new Set(run).size >= 6, "המגוון אמור להשתמש בהרבה מעברים");
});

test("Ken Burns ו-cover: התמונה ממלאת את המסגרת ולעולם אינה חושפת רקע", () => {
    for (let index = 0; index < 20; index += 1) {
        const plan = kenBurnsPlan(index, 99);
        for (const progress of [0, 0.3, 0.7, 1]) {
            const motion = kenBurnsAt(plan, progress);
            const rect = coverRect(1280, 853, 720, 1280, motion);
            assert.ok(rect.x <= 1e-6 && rect.y <= 1e-6, "הפינה העליונה בתוך המסגרת");
            assert.ok(rect.x + rect.width >= 720 - 1e-6 && rect.y + rect.height >= 1280 - 1e-6, "הפינה התחתונה מכסה");
        }
    }
    assert.deepEqual(kenBurnsAt(kenBurnsPlan(0, 1), 0.5, false), { scale: 1, x: 0, y: 0 });
});

test("עזרים: עקומות, זרע, סוג הקלטה, שם קובץ ומשך", () => {
    assert.equal(easeInOutCubic(0), 0);
    assert.equal(easeInOutCubic(1), 1);
    assert.equal(easeInOutCubic(0.5), 0.5);
    const a = seededRandom(hashSeed("אלבום"));
    const b = seededRandom(hashSeed("אלבום"));
    assert.equal(a(), b());
    assert.equal(pickRecorderType(type => type.startsWith("video/webm")), "video/webm;codecs=vp9,opus");
    assert.equal(pickRecorderType(type => type === "video/mp4"), "video/mp4");
    assert.equal(pickRecorderType(() => false), "");
    assert.equal(videoFileName('שמחת "תורה" / תשפ״ז', "video/mp4"), "שמחת תורה תשפ״ז.mp4");
    assert.equal(videoFileName("", "video/webm"), "סרטון.webm");
    assert.equal(formatDuration(75.4), "1:15");
});

test('יצירה בענן: קובץ המקור באיכות מלאה, והתצוגה הבינונית רק כגיבוי', async () => {
    const { prepareVideoItems } = await import('./video-maker.js');
    const record = { id: 'a', url: 'https://api.test/media/approved/a.jpg', variants: { medium: { url: 'https://api.test/media/variants/a-m.webp' } } };
    assert.equal(prepareVideoItems([record], { preferOriginal: true }).items[0].src, 'https://api.test/media/approved/a.jpg');
    assert.equal(prepareVideoItems([{ ...record, url: '' }], { preferOriginal: true }).items[0].src, 'https://api.test/media/variants/a-m.webp');
});

test("איכות: Full HD מגדיל ל-1080p, רגילה נשארת 720p, ריבוע תמיד 1080", () => {
    assert.equal(normalizeVideoOptions({}).quality, "hd");
    assert.equal(normalizeVideoOptions({ quality: "8k" }).quality, "hd");
    assert.deepEqual(videoSize({ aspect: "landscape", quality: "hd" }), { width: 1920, height: 1080 });
    assert.deepEqual(videoSize({ aspect: "portrait", quality: "hd" }), { width: 1080, height: 1920 });
    assert.deepEqual(videoSize({ aspect: "landscape", quality: "standard" }), { width: 1280, height: 720 });
    assert.deepEqual(videoSize({ aspect: "square", quality: "hd" }), { width: 1080, height: 1080 });
    assert.deepEqual(videoSize({ aspect: "square", quality: "standard" }), { width: 1080, height: 1080 });
});

test("סדר התמונות: לפי זמן, מהחדשה, ומעורבב — קבוע לאותן תמונות", () => {
    const records = ["a", "b", "c", "d", "e", "f"].map((id, index) => photo(id, { capturedAt: `2026-10-0${index + 1}T10:00:00Z` }));
    const ids = order => prepareVideoItems(records, { order }).items.map(item => item.id).join("");
    assert.equal(normalizeVideoOptions({ order: "zzz" }).order, "chronological");
    assert.equal(ids("chronological"), "abcdef");
    assert.equal(ids("reverse"), "fedcba");
    const shuffled = ids("shuffle");
    assert.equal(shuffled, ids("shuffle"));
    assert.equal([...shuffled].sort().join(""), "abcdef");
    assert.notEqual(shuffled, "abcdef");
    assert.equal(prepareVideoItems([...records].reverse(), { order: "shuffle" }).items.map(item => item.id).join(""), shuffled);
});

test('קיצור מוזיקה: זיהוי MP3/WAV, דילוג על תגית ID3, וחיתוך לפי אורך הסרטון', async () => {
    const { musicKind, id3v2Size, mp3TrimLength, planWavTrim, MUSIC_TRIM_MARGIN_SECONDS } = await import('./video-maker.js');
    const id3 = new Uint8Array([0x49, 0x44, 0x33, 4, 0, 0, 0, 0, 0x02, 0x00]); // ID3, גודל 256
    assert.equal(musicKind(id3), 'mp3');
    assert.equal(musicKind(new Uint8Array([0xff, 0xfb, 0x90, 0x00])), 'mp3');
    assert.equal(musicKind(new Uint8Array([0, 0, 0, 0x20, 0x66, 0x74, 0x79, 0x70]), 'song.m4a', 'audio/mp4'), '');
    assert.equal(id3v2Size(id3), 10 + 256);
    // שיר של 300 שניות, סרטון של 58: שומרים (58+2)/300 מהשמע, ואת התגית כולה.
    assert.equal(mp3TrimLength(266 + 3000, 266, 300, 58), 266 + 600);
    assert.equal(MUSIC_TRIM_MARGIN_SECONDS, 2);
    // שיר קצר מהסרטון, או משך לא ידוע — לא חותכים (הענן יחזור על המוזיקה).
    assert.equal(mp3TrimLength(5000, 0, 30, 58), 5000);
    assert.equal(mp3TrimLength(5000, 0, 0, 58), 5000);

    const header = new Uint8Array(44);
    const view = new DataView(header.buffer);
    header.set([82, 73, 70, 70], 0); header.set([87, 65, 86, 69], 8); header.set([102, 109, 116, 32], 12);
    view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 2, true);
    view.setUint32(24, 8000, true); view.setUint32(28, 32000, true); view.setUint16(32, 4, true); view.setUint16(34, 16, true);
    header.set([100, 97, 116, 97], 36); view.setUint32(40, 32000 * 100, true);
    assert.equal(musicKind(header), 'wav');
    const plan = planWavTrim(header, 44 + 32000 * 100, 10);
    assert.equal(plan.dataStart, 44);
    assert.equal(plan.dataBytes, 32000 * 12);
    const patched = new DataView(plan.header.buffer);
    assert.equal(patched.getUint32(40, true), 32000 * 12);
    assert.equal(patched.getUint32(4, true), 36 + 32000 * 12);
    assert.equal(view.getUint32(40, true), 32000 * 100, 'הכותרת המקורית לא השתנתה');
    assert.equal(planWavTrim(header, 44 + 32000 * 5, 10).dataBytes, 32000 * 5);
    const { mp3LengthTagPatch } = await import('./video-maker.js');
    const frame = new Uint8Array(300);
    frame.set([0xff, 0xfb, 0x90, 0x00]);
    frame.set([73, 110, 102, 111], 36); // Info
    const patch = mp3LengthTagPatch(frame, 0);
    assert.equal(patch.length, 40);
    assert.deepEqual([...patch.subarray(36, 40)], [0, 0, 0, 0]);
    assert.equal(frame[36], 73, 'המקור לא השתנה');
    assert.equal(mp3LengthTagPatch(new Uint8Array(300), 0), null);
});

test("קולאז': אחרי ארבע בודדות — שלוש יחד, רק כשנשארו מספיק", async () => {
    const { photoSlidePlan, COLLAGE_EVERY, COLLAGE_SIZE } = await import("./video-maker.js");
    const plan = photoSlidePlan(12, true);
    assert.deepEqual(plan.map(entry => entry.kind), ["photo", "photo", "photo", "photo", "collage", "photo", "photo", "photo", "photo", "photo"]);
    const covered = plan.flatMap(entry => entry.kind === "collage" ? entry.items : [entry.item]);
    assert.deepEqual(covered, Array.from({ length: 12 }, (_, i) => i));
    assert.equal(plan.find(entry => entry.kind === "collage").items.length, COLLAGE_SIZE);
    assert.ok(photoSlidePlan(COLLAGE_EVERY + 2, true).every(entry => entry.kind === "photo"));
    assert.ok(photoSlidePlan(12, false).every(entry => entry.kind === "photo"));
});

test("סנכרון לקצב: כל מעבר מתחיל על פעמה, ובלי קצב — כמו קודם", async () => {
    const { beatUnit } = await import("./video-maker.js");
    const options = { bpm: 128, beatSync: true, beatOffset: 250, slideSeconds: 4 };
    const timeline = buildTimeline(10, options, 3);
    const unit = beatUnit(60 / 128);
    for (const slide of timeline.slides.slice(1)) {
        const beats = (slide.start - 0.25) / unit;
        assert.ok(Math.abs(beats - Math.round(beats)) < 1e-6, `slide ${slide.index} at ${slide.start}`);
        assert.ok(slide.start - timeline.slides[slide.index - 1].start >= 1.5 - 1e-9);
    }
    const off = buildTimeline(10, { ...options, beatSync: false }, 3);
    assert.equal(off.beat, 0);
    assert.deepEqual(buildTimeline(3, { bpm: 30, slideSeconds: 4 }, 1).options.bpm, 0);
});

test("זיהוי הקצב: מוצא 128 BPM במקצב סינתטי", async () => {
    const { onsetEnvelope, estimateTempo, beatPulse } = await import("./video-maker.js");
    const rate = 22050, seconds = 20, data = new Float32Array(rate * seconds);
    for (let at = 0.3; at < seconds; at += 60 / 128) {
        const start = Math.round(at * rate);
        for (let k = 0; k < 600; k += 1) data[start + k] = Math.sin(k / 3) * Math.exp(-k / 150);
    }
    const { envelope, rate: envRate } = onsetEnvelope(data, rate, 256);
    const tempo = estimateTempo(envelope, envRate);
    assert.ok(Math.abs(tempo.bpm - 128) < 1.5, String(tempo.bpm));
    assert.equal(estimateTempo(new Float32Array(10), envRate), null);
    assert.equal(beatPulse(1, 0), 0);
    assert.ok(beatPulse(0.5, 0.5, 0) > 0.99);
});

test("מראה ומעברים חדשים: נשמרים באפשרויות, ולא מוכר — חוזר לברירת המחדל", () => {
    assert.equal(normalizeVideoOptions({ look: "noir" }).look, "noir");
    assert.equal(normalizeVideoOptions({ look: "x" }).look, DEFAULT_VIDEO_OPTIONS.look);
    for (const id of ["lightleak", "spin", "diamond", "glide"]) assert.ok(TRANSITION_IDS.includes(id));
    assert.equal(normalizeVideoOptions({ theme: "stone" }).theme, "stone");
});
