import { v4 as uuidv4 } from "uuid";
import { MapArrow, MapCircle, MapDrawing, MapRectangle } from "./squadShapes.js";
import {
    captureDrawings, decodeRecords, encodeRecords, missingDrawings,
    readRecords, sameMap, validateRecord, writeRecords
} from "./compStratStore.js";

/** Reads the companion website's own manually chosen map/layer controls. */
function currentMap() {
    const mapEl = document.querySelector("#mapSelector select");
    const layerEl = document.querySelector("#layerSelector select");
    return {
        map: mapEl?.value || "",
        layer: layerEl?.value || "",
        mapLabel: mapEl?.selectedOptions[0]?.textContent?.trim() || "",
        layerLabel: layerEl?.selectedOptions[0]?.textContent?.trim() || ""
    };
}

function appendDrawings(map, drawings) {
    // These are the existing generic drawing tools, not calculator targets.
    for (const shape of drawings) {
        if (shape.type === "line") new MapDrawing(map, shape.color, shape.points).finalize(false);
        else if (shape.type === "rectangle") new MapRectangle(map, shape.color, shape.start, shape.end);
        else if (shape.type === "circle") new MapCircle(map, shape.color, shape.center, shape.radius);
        else if (shape.type === "arrow") new MapArrow(map, shape.color, shape.start, shape.end);
    }
}

function makeButton(text, handler) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = text;
    button.addEventListener("click", handler);
    return button;
}

function makeText(tag, text) {
    const el = document.createElement(tag);
    el.textContent = text;
    return el;
}

/** All storage is local; does not join sessions or send requests to the game. */
export function initCompStrats(getApp) {
    const opener = document.querySelector("#compStratsOpen");
    if (!opener || document.querySelector("#compStratsDialog")) return;

    const dialog = document.createElement("dialog");
    dialog.id = "compStratsDialog";
    dialog.setAttribute("aria-labelledby", "compStratsTitle");
    dialog.innerHTML = `
        <div class="comp-strats-heading">
            <h2 id="compStratsTitle">Strat notebook</h2>
            <button type="button" data-action="close" aria-label="Close notebook">Close</button>
        </div>
        <p data-field="map" class="comp-strats-current"></p>
        <p class="comp-strats-help">Save existing hand-drawn lines, arrows and areas alongside notes. Calculator and weapon markers are not included.</p>
        <form class="comp-strats-form">
            <label>Name<input name="name" required maxlength="100" placeholder="e.g. Scrim prep"></label>
            <label>Type<select name="kind">
                <option value="strat">Strat</option><option value="bookmark">Bookmark</option>
                <option value="request">Request</option>
            </select></label>
            <label>Notes<textarea name="notes" maxlength="5000" rows="3" placeholder="Optional match notes"></textarea></label>
            <label data-field="request-status" hidden>Request status<select name="status">
                <option value="open">Open</option><option value="acknowledged">Acknowledged</option>
                <option value="completed">Completed</option><option value="cancelled">Cancelled</option>
            </select></label>
            <label class="comp-strats-check"><input name="drawings" type="checkbox" checked> Include current hand-drawn annotations</label>
            <div class="comp-strats-actions">
                <button type="submit">Save new entry</button>
                <button type="button" data-action="reset">Clear form</button>
            </div>
        </form>
        <div class="comp-strats-actions comp-strats-library">
            <h3>Saved entries</h3>
            <button type="button" data-action="export">Export JSON</button>
            <button type="button" data-action="import">Import JSON</button>
            <input type="file" accept=".json,application/json" hidden data-field="file">
        </div>
        <label class="comp-strats-filter">Search saved entries<input type="search" data-field="search" placeholder="Name, map or notes"></label>
        <p role="status" aria-live="polite" data-field="status"></p>
        <ul class="comp-strats-list" data-field="list"></ul>
    `;
    document.body.append(dialog);

    const form = dialog.querySelector("form");
    const search = dialog.querySelector('[data-field="search"]');
    const status = dialog.querySelector('[data-field="status"]');
    const list = dialog.querySelector('[data-field="list"]');
    const fileInput = dialog.querySelector('[data-field="file"]');
    const mapLabel = dialog.querySelector('[data-field="map"]');
    const submit = form.querySelector('button[type="submit"]');
    let records = [];
    let editing = null;
    let storageOK = true;

    function notify(message) {
        status.textContent = message;
    }

    function read() {
        try {
            records = readRecords(localStorage);
            storageOK = true;
            submit.disabled = false;
            return true;
        } catch (error) {
            records = [];
            storageOK = false;
            submit.disabled = true;
            notify("Saved data could not be opened. It has not been overwritten. " + error.message);
            return false;
        }
    }

    function commit(next) {
        if (!storageOK) throw new Error("Storage is not available");
        writeRecords(localStorage, next);
        records = next;
    }

    function updateKind() {
        dialog.querySelector('[data-field="request-status"]').hidden = form.elements.kind.value !== "request";
    }

    function reset() {
        editing = null;
        form.reset();
        submit.textContent = "Save new entry";
        updateKind();
    }

    function render() {
        const current = currentMap();
        mapLabel.textContent = [current.mapLabel, current.layerLabel].filter(Boolean).join(" · ") || "Choose a map first.";
        list.replaceChildren();
        const term = search.value.trim().toLowerCase();
        const visible = records.slice().sort((a, b) => b.updatedAt - a.updatedAt).filter(record =>
            [record.name, record.notes, record.kind, record.mapLabel, record.layerLabel].some(value => value.toLowerCase().includes(term))
        );
        if (!visible.length) {
            list.append(makeText("li", "No entries found."));
            return;
        }
        for (const record of visible) {
            const item = document.createElement("li");
            item.append(makeText("strong", record.name));
            item.append(makeText("small", [
                record.kind, record.mapLabel, record.layerLabel, record.kind === "request" ? record.status : "",
                record.drawings.length + " drawings",
                record.updatedAt ? new Date(record.updatedAt).toLocaleString() : ""
            ].filter(Boolean).join(" · ")));
            if (record.notes) item.append(makeText("p", record.notes));
            const actions = document.createElement("div");
            actions.className = "comp-strats-actions";
            const load = makeButton("Load drawings", () => {
                try {
                    const app = getApp();
                    if (app?.session?.ws?.readyState === 1) throw new Error("Load is available outside shared sessions only.");
                    if (!sameMap(record, currentMap())) throw new Error("Select the original map and layer before loading.");
                    if (!app?.minimap) throw new Error("Map is not ready.");
                    const drawings = missingDrawings(record.drawings, captureDrawings(app.minimap));
                    appendDrawings(app.minimap, drawings);
                    notify(drawings.length ? "Loaded " + drawings.length + " drawings. Existing annotations were kept." : "Drawings are already on the map.");
                    if (drawings.length) dialog.close();
                } catch (error) {
                    notify(error.message);
                }
            });
            load.disabled = !record.drawings.length || !sameMap(record, current);
            actions.append(load, makeButton("Edit notes", () => {
                editing = record.id;
                form.elements.name.value = record.name;
                form.elements.kind.value = record.kind;
                form.elements.notes.value = record.notes;
                form.elements.status.value = record.status;
                updateKind();
                form.elements.drawings.checked = false;
                submit.textContent = "Update entry";
                form.elements.name.focus();
            }), makeButton("Delete", () => {
                if (!window.confirm("Delete saved entry “" + record.name + "”? Map drawings will not be changed.")) return;
                try {
                    if (!read()) return;
                    commit(records.filter(entry => entry.id !== record.id));
                    if (editing === record.id) reset();
                    render();
                    notify("Entry deleted.");
                } catch (error) {
                    notify(error.message);
                }
            }));
            item.append(actions);
            list.append(item);
        }
    }

    opener.addEventListener("click", () => {
        if (read()) notify("");
        reset();
        render();
        dialog.showModal();
    });
    dialog.querySelector('[data-action="close"]').addEventListener("click", () => dialog.close());
    dialog.querySelector('[data-action="reset"]').addEventListener("click", reset);
    search.addEventListener("input", render);
    form.elements.kind.addEventListener("change", updateKind);

    form.addEventListener("submit", event => {
        event.preventDefault();
        try {
            if (!read()) return;
            const prior = records.find(entry => entry.id === editing);
            if (editing && !prior) throw new Error("Entry no longer exists.");
            const current = currentMap();
            if (prior && form.elements.drawings.checked && !sameMap(prior, current)) {
                throw new Error("Change to the original map and layer before replacing drawings.");
            }
            const map = getApp()?.minimap;
            if (form.elements.drawings.checked && !map) throw new Error("Map is not ready.");
            const now = Date.now();
            const entry = validateRecord({
                ...(prior || current),
                id: prior?.id || uuidv4(),
                name: form.elements.name.value,
                kind: form.elements.kind.value,
                notes: form.elements.notes.value,
                status: form.elements.status.value,
                drawings: form.elements.drawings.checked ? captureDrawings(map) : prior?.drawings || [],
                createdAt: prior?.createdAt || now,
                updatedAt: now
            });
            commit([...records.filter(record => record.id !== entry.id), entry]);
            notify(prior ? "Entry updated." : "Entry saved on this browser.");
            reset();
            render();
        } catch (error) {
            notify(error.message);
        }
    });

    dialog.querySelector('[data-action="export"]').addEventListener("click", () => {
        try {
            if (!read()) return;
            const url = URL.createObjectURL(new Blob([encodeRecords(records)], { type: "application/json" }));
            const link = document.createElement("a");
            link.href = url;
            link.download = "squadcalc-comp-strats.json";
            document.body.append(link);
            link.click();
            link.remove();
            // Let the browser begin reading the Blob before revoking its URL.
            setTimeout(() => URL.revokeObjectURL(url), 1000);
        } catch (error) {
            notify(error.message);
        }
    });
    dialog.querySelector('[data-action="import"]').addEventListener("click", () => fileInput.click());
    fileInput.addEventListener("change", async () => {
        try {
            const file = fileInput.files[0];
            if (!file) return;
            if (file.size > 5 * 1024 * 1024) throw new Error("Notebook file is too large.");
            const incoming = decodeRecords(await file.text());
            if (!read()) return;
            const existing = new Set(records.map(record => record.id));
            const added = incoming.filter(record => !existing.has(record.id));
            commit([...records, ...added]);
            render();
            notify("Imported " + added.length + " entries; duplicate IDs were skipped.");
        } catch (error) {
            notify(error.message);
        } finally {
            fileInput.value = "";
        }
    });
}
