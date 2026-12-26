import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { matchActions, PALETTE_ACTIONS, paletteGroups, stepIndex } from "./command-palette-model.js";

const kinds = groups => groups.map(group => group.kind);

test("לכל פקודה מזהה ייחודי, ופונקציה שקיימת באתר", () => {
    assert.equal(new Set(PALETTE_ACTIONS.map(action => action.id)).size, PALETTE_ACTIONS.length);
    const source = readdirSync(new URL(".", import.meta.url))
        .filter(name => name.endsWith(".js") && !name.startsWith("command-palette"))
        .map(name => readFileSync(new URL(name, import.meta.url), "utf8")).join("\n");
    for (const { run } of PALETTE_ACTIONS) {
        assert.match(source, new RegExp(`(?:window|win)\\.${run}\\s*=|Object\\.assign\\(window,[^)]*\\b${run}\\b`), run);
    }
});

test("כל מילה שהוקלדה חייבת להתאים, ושם הפקודה קודם למילות העזר", () => {
    assert.equal(matchActions("מצגת")[0].id, "slideshow");
    assert.equal(matchActions("הפתע")[0].id, "random");
    assert.deepEqual(matchActions("מצגת חתול"), []);
    assert.deepEqual(matchActions("   "), []);
});

test("בלי טקסט: פעולות נפוצות ואירועים", () => {
    const folders = Array.from({ length: 10 }, (_, index) => ({ kind: "folder", id: `f${index}`, label: `אירוע ${index}` }));
    const groups = paletteGroups("", { folders });
    assert.deepEqual(kinds(groups), ["action", "folder"]);
    assert.equal(groups[1].items.length, 6);
    assert.ok(groups[0].items.every(item => item.run && item.icon));
});

test("עם טקסט: ההצעות, הפקודות, ותמיד בסוף חיפוש הטקסט", () => {
    const suggestions = [{ kind: "folder", label: "תיקיות", items: [{ kind: "folder", id: "a", label: "מסך" }] }];
    const groups = paletteGroups(" מסך ", { suggestions });
    assert.deepEqual(kinds(groups), ["folder", "action", "search"]);
    assert.equal(groups.at(-1).items[0].id, "מסך");
    assert.deepEqual(kinds(paletteGroups("אין כזה דבר")), ["search"]);
});

test("פקודה שאינה זמינה בדף אינה מוצגת", () => {
    const available = action => action.id !== "find-me";
    assert.ok(!paletteGroups("", { available })[0].items.some(item => item.id === "find-me"));
    assert.ok(!paletteGroups("התמונות שלי", { available }).some(group => group.items.some(item => item.id === "find-me")));
});

test("החיצים עוברים מהסוף להתחלה ולהפך", () => {
    assert.equal(stepIndex(-1, 1, 3), 0);
    assert.equal(stepIndex(-1, -1, 3), 2);
    assert.equal(stepIndex(2, 1, 3), 0);
    assert.equal(stepIndex(0, -1, 3), 2);
    assert.equal(stepIndex(0, 1, 0), -1);
});
