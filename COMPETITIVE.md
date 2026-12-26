# SquadCalc Comp — Strat notebook (v0.1)

The **Strats** button in the map toolbar opens the local notebook.

1. Choose a Squad game map and layer using the existing controls.
2. Use the existing drawing tools to add any annotations you wish to keep.
3. Open Strats, give the entry a name, choose Strat, Bookmark or Request, add notes, and save.
4. Search or edit entries in the notebook. Requests have a manually managed status.
5. On the same map and layer, **Load drawings** appends the saved hand-drawn annotations without deleting current annotations. Exact duplicates are skipped.
6. Export a JSON backup or import entries from another backup. Existing IDs are skipped on import.

Notebook data is saved in browser local storage and is not synchronised with a server. Export a backup before clearing browser data, switching browser profiles or migrating hosting.

## Competitive constraints

- No screen capture, OCR, game memory access, game client integration, or automated game inputs are introduced.
- The notebook captures only existing user-drawn annotation shapes and website metadata. It excludes calculator and weapon markers.
- No target candidates, firing solutions, firing sequences, or coverage patterns are generated.
- Loading saved drawings is disabled during a shared session; current drawings and their history are preserved.
- This feature must still be reviewed against the rules of the specific league.

## Development and tests

Requires the same Node.js version and dependencies as upstream.

```sh
npm ci
node --test tests/compStratStore.test.js
npm run build
npm start
```

Manual smoke test: choose a map/layer, draw at least one annotation, save a strat, reload the page, choose the same map/layer, and load the saved annotation. Repeat loading to confirm that duplicates are skipped. Verify that a different layer prevents loading and that editing notes leaves the original drawings unchanged.

The upstream source licence is non-commercial and requires preservation of its original attributions. This patch leaves those notices unchanged.
