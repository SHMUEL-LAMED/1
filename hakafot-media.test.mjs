// העיצוב החדש אינו נוגע במנגנון התמונות: המדיה עוברת רק דרך <img> עם הכתובות
// שהגלריה כבר בנתה, וה-Service Worker מטפל בהן כמו תמיד. בלי זה סינון התוכן
// עלול לחסום את התמונות.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = name => readFileSync(new URL(name, import.meta.url), "utf8");
const code = name => read(name).replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\s)\/\/.*$/gm, "$1");
const MODULES = [
    "motion.js", "hakafa-orbit.js", "hakafa-ui.js", "hakafa-threads.js",
    "lightbox-filmstrip.js", "command-palette.js", "command-palette-model.js", "first-visit-intro.js",
];

test("מודולי העיצוב אינם מורידים מדיה ואינם בונים כתובות", () => {
    const forbidden = /\bfetch\s*\(|XMLHttpRequest|createObjectURL|new\s+Image\b|FileReader|data:image|drawImage|texImage2D|crossOrigin|serviceWorker/;
    for (const name of MODULES) assert.doesNotMatch(code(name), forbidden, name);
});

test("גיליון העיצוב אינו טוען תמונות מהרשת", () => {
    for (const [, url] of read("hakafot.css").matchAll(/url\(\s*["']?([^"')]+)/g)) {
        assert.match(url, /^(?:#|data:image\/svg\+xml)/, url);
    }
});

test("תמונות הפס והסגירה הן אלה שכבר מוצגות בכרטיסים", () => {
    const source = code("lightbox-filmstrip.js");
    assert.deepEqual([...source.matchAll(/\.src = ([^;]+);/g)].map(match => match[1]), ["cardImage.currentSrc || cardImage.src", "url"]);
});
