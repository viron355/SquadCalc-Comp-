import test from "node:test";
import assert from "node:assert/strict";
import {
    captureDrawings, decodeRecords, encodeRecords, missingDrawings,
    readRecords, sameMap, validateRecord, writeRecords
} from "../src/js/compStratStore.js";

const shape = { type: "rectangle", color: "#abcd12", start: [1, 2], end: [4, 5] };
const entry = {
    id: "test", name: "Practice", map: "game-map", layer: "practice-layer",
    mapLabel: "Practice Map", notes: "Manually entered note", kind: "strat",
    createdAt: 100, updatedAt: 200, drawings: [shape]
};

test("stores and restores a user annotation notebook", () => {
    let data = null;
    const storage = { getItem: () => data, setItem: (_, value) => { data = value; } };
    assert.deepEqual(readRecords(storage), []);
    writeRecords(storage, [entry]);
    assert.deepEqual(readRecords(storage), [validateRecord(entry)]);
});

test("captures only hand-drawn annotation arrays", () => {
    const map = {
        activeRectangles: [{ color: shape.color, startLatLng: { lat: 1, lng: 2 }, endLatLng: { lat: 4, lng: 5 } }],
        activePolylines: [{ color: "#abc", latlngs: [[3, 4], [5, 6]] }],
        activeArrows: [],
        activeCircles: []
    };
    Object.defineProperty(map, "activeTargetsMarkers", { get() { throw new Error("Must not read"); } });
    Object.defineProperty(map, "activeWeaponsMarkers", { get() { throw new Error("Must not read"); } });
    const drawings = captureDrawings(map);
    assert.equal(drawings.length, 2);
    assert.deepEqual(drawings[1], shape);
});

test("map and layer must both match", () => {
    assert.equal(sameMap(entry, { map: entry.map, layer: entry.layer }), true);
    assert.equal(sameMap(entry, { map: entry.map, layer: "other" }), false);
    assert.equal(sameMap(entry, { map: "other", layer: entry.layer }), false);
});

test("repeat loads do not duplicate annotations", () => {
    const other = { ...shape, end: [6, 7] };
    assert.deepEqual(missingDrawings([shape, other, other], [shape]), [other]);
});

test("rejects invalid or unsupported imports", () => {
    assert.throws(() => decodeRecords("{}"), /Unsupported/);
    assert.throws(() => encodeRecords([entry, entry]), /Duplicate/);
    assert.throws(() => validateRecord({ ...entry, drawings: [{ type: "unrecognised" }] }), /Unsupported/);
    assert.throws(() => validateRecord({ ...entry, drawings: [{ ...shape, end: [Infinity, 2] }] }), /Invalid drawing point/);
});

test("metadata is whitelisted and extra fields are discarded", () => {
    const record = validateRecord({ ...entry, unrelated: "not stored" });
    assert.equal(Object.hasOwn(record, "unrelated"), false);
    assert.equal(record.drawings.length, 1);
});
