import test from "node:test";
import assert from "node:assert/strict";
import { CRUISE_SPEED, clamp, dragToAngle, nextSpeed, spreadAt, TAU, tilePlacement } from "./hakafa-orbit.js";

const near = (actual, expected, tolerance = 1e-9) => assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} ≠ ${expected}`);

test("סיבוב שלם נמשך יותר מדקה, כדי שאפשר יהיה להתבונן", () => {
    assert.ok(TAU / CRUISE_SPEED >= 60);
});

test("התנופה דועכת אל מהירות השיוט, והכיוון שנבחר בגרירה נשמר", () => {
    near(nextSpeed(4, 60), CRUISE_SPEED, 1e-6);
    near(nextSpeed(-4, 60), -CRUISE_SPEED, 1e-6);
    assert.ok(nextSpeed(4, .1) < 4);
    assert.equal(nextSpeed(4, 0), 4);
});

test("הדעיכה אינה תלויה בקצב הפריימים", () => {
    let speed = 3;
    for (let frame = 0; frame < 120; frame += 1) speed = nextSpeed(speed, 1 / 120);
    near(speed, nextSpeed(3, 1), 1e-9);
});

test("המעגל נפתח מהמרכז ונעצר פתוח", () => {
    assert.equal(spreadAt(0), 0);
    assert.equal(spreadAt(-1), 0);
    assert.equal(spreadAt(99), 1);
    let previous = 0;
    for (let step = 1; step <= 20; step += 1) {
        const now = spreadAt(step * .1);
        assert.ok(now >= previous);
        previous = now;
    }
});

test("גרירה: הצד הקדמי זז עם האצבע, ומעגל קטן אינו משתולל", () => {
    assert.ok(dragToAngle(100, 400) < 0);
    assert.ok(dragToAngle(-100, 400) > 0);
    assert.equal(dragToAngle(60, 10), dragToAngle(60, 120));
});

test("clamp", () => {
    assert.deepEqual([clamp(-1, 0, 1), clamp(.5, 0, 1), clamp(9, 0, 1)], [0, .5, 1]);
});

test("התמונות מתחלקות שווה על האליפסה, והראשונה מלפנים במרכז", () => {
    const tiles = Array.from({ length: 9 }, (_, index) => tilePlacement(index, 9, { rx: 500, ry: 200 }));
    near(tiles[0].x, 0, 1e-6);
    near(tiles[0].y, 200, 1e-6);
    assert.equal(tiles[0].front, 1);
    assert.equal(Math.max(...tiles.map(tile => tile.layer)), tiles[0].layer);
    near(tiles.reduce((sum, tile) => sum + tile.x, 0), 0, 1e-6);
    near(tiles.reduce((sum, tile) => sum + tile.y, 0), 0, 1e-6);
    for (const { x, y } of tiles) near((x / 500) ** 2 + (y / 200) ** 2, 1, 1e-9);
    const closed = tilePlacement(3, 9, { rx: 500, ry: 200, spread: 0 });
    near(closed.x, 0);
    near(closed.y, 0);
});
