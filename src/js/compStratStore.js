/**
 * SquadCalc Comp: local, user-authored map drawing notebooks.
 * Stores only explicitly drawn annotation geometry and notebook metadata.
 * Does not inspect the game client or store/calculate firing solutions.
 */

export const STORAGE_KEY = "squadcalc.comp.strats.v1";
const MAX_RECORDS = 100;
const MAX_SHAPES = 300;
const MAX_POINTS = 3000;
const KINDS = new Set(["strat", "bookmark", "request"]);
const STATUSES = new Set(["open", "acknowledged", "completed", "cancelled"]);

const safeText = (value, limit) => typeof value === "string" ? value.trim().slice(0, limit) : "";
const safeColor = (value) => typeof value === "string" && /^#[0-9a-f]{3,8}$/i.test(value) ? value : "#65a9dc";

function point(value) {
    const lat = Array.isArray(value) ? value[0] : value?.lat;
    const lng = Array.isArray(value) ? value[1] : value?.lng;
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 1e6 || Math.abs(lng) > 1e6) {
        throw new Error("Invalid drawing point");
    }
    return [lat, lng];
}

function validateShape(shape) {
    const color = safeColor(shape.color);
    switch (shape.type) {
        case "line": {
            if (!Array.isArray(shape.points) || shape.points.length < 2 || shape.points.length > MAX_POINTS) {
                throw new Error("Invalid line");
            }
            return { type: "line", color, points: shape.points.map(point) };
        }
        case "rectangle":
        case "arrow":
            return { type: shape.type, color, start: point(shape.start), end: point(shape.end) };
        case "circle":
            if (!Number.isFinite(shape.radius) || shape.radius <= 0 || shape.radius > 1e6) throw new Error("Invalid circle");
            return { type: "circle", color, center: point(shape.center), radius: shape.radius };
        default:
            throw new Error("Unsupported annotation type");
    }
}

/** Capture user-created drawings only. Weapon and target layers are not read. */
export function captureDrawings(map) {
    const lines = (map.activePolylines || []).map(shape => ({
        type: "line", color: shape.color, points: shape.latlngs
    }));
    const rectangles = (map.activeRectangles || []).map(shape => ({
        type: "rectangle", color: shape.color, start: shape.startLatLng, end: shape.endLatLng
    }));
    const arrows = (map.activeArrows || []).map(shape => ({
        type: "arrow", color: shape.color, start: shape.startLatLng, end: shape.endLatLng
    }));
    const circles = (map.activeCircles || []).map(shape => ({
        type: "circle", color: shape.color, center: shape.latLng, radius: shape.radius
    }));
    return validateDrawings([...lines, ...rectangles, ...arrows, ...circles]);
}

export function validateDrawings(shapes) {
    if (!Array.isArray(shapes) || shapes.length > MAX_SHAPES) throw new Error("Too many drawings");
    return shapes.map(validateShape);
}

export function validateRecord(record) {
    if (!record || typeof record !== "object") throw new Error("Invalid notebook entry");
    const id = safeText(record.id, 100);
    const name = safeText(record.name, 100);
    const map = safeText(record.map, 200);
    const layer = safeText(record.layer, 200);
    if (!id || !name || !map) throw new Error("Name and map are required");
    return {
        id, name, map, layer,
        mapLabel: safeText(record.mapLabel, 200) || map,
        layerLabel: safeText(record.layerLabel, 200),
        kind: KINDS.has(record.kind) ? record.kind : "strat",
        status: STATUSES.has(record.status) ? record.status : "open",
        notes: safeText(record.notes, 5000),
        createdAt: Number.isFinite(record.createdAt) ? record.createdAt : 0,
        updatedAt: Number.isFinite(record.updatedAt) ? record.updatedAt : 0,
        drawings: validateDrawings(record.drawings || [])
    };
}

export function decodeRecords(raw) {
    if (raw == null) return [];
    const data = JSON.parse(raw);
    if (data.version !== 1 || !Array.isArray(data.records) || data.records.length > MAX_RECORDS) {
        throw new Error("Unsupported or oversized notebook");
    }
    const records = data.records.map(validateRecord);
    if (new Set(records.map(record => record.id)).size !== records.length) throw new Error("Duplicate entry ID");
    return records;
}

export function encodeRecords(records) {
    const raw = JSON.stringify({ version: 1, records });
    decodeRecords(raw);
    return raw;
}

export function readRecords(storage) {
    return decodeRecords(storage.getItem(STORAGE_KEY));
}

export function writeRecords(storage, records) {
    storage.setItem(STORAGE_KEY, encodeRecords(records));
}

export function sameMap(record, current) {
    return record.map === current.map && record.layer === current.layer;
}

/** Skip identical hand-drawn annotations when reopening a notebook entry. */
export function missingDrawings(saved, existing) {
    const seen = new Set(validateDrawings(existing).map(shape => JSON.stringify(shape)));
    return validateDrawings(saved).filter(shape => {
        const key = JSON.stringify(shape);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
    });
}
