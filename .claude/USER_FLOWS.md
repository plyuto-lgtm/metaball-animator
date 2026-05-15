# Metaballer — User Flow Reference

A catalog of every user-driven action in the app, intended for scripted
simulation (e.g. Remotion sequences). Each flow lists the entry point,
the DOM/keyboard input, and the resulting state change so a recording
can be reconstructed step-by-step.

Selectors prefixed with `@` are `data-tour` keys (`[data-tour="@name"]`).
All other selectors are CSS. State refs point to signals in
`src/model/store.ts` unless noted.

────────────────────────────────────────────────────────────────────
## 1. Project / file management

### 1.1 Open Projects sheet
- Trigger: click `.toolbar` → ghost button with `<ViewGrid/>` icon (first child of `@toolbar`)
- Effect: `<ProjectsSheet/>` mounts as side sheet; tabs **Mine** / **Showcases**.

### 1.2 Create new project
- In Projects sheet → "New project" tile.
- Cap: `MAX_PROJECTS` (see `model/projects.ts`); button disabled at cap.

### 1.3 Open / rename / duplicate / delete project
- Each project card: click body → switch active project.
- "More actions" (⋯) menu on card → `Rename`, `Duplicate`, `Delete` (delete asks for confirm).

### 1.4 Clear all projects + replay tutorial
- Projects sheet footer: "Clear all" → confirm → wipes localStorage + replays onboarding.

### 1.5 Rename via File menu
- Toolbar → `File` dropdown → `Rename…` → `window.prompt`.
- Writes through `setProjectName(name)`.

### 1.6 Resize canvas
- Toolbar → `File` → `Size` row → numeric W × H inputs (100..7680 / 100..4320).

────────────────────────────────────────────────────────────────────
## 2. Toolbar — global controls

| Action | Control | State / Effect |
|---|---|---|
| About menu | `About` button → dropdown | Shows version, author, `Shortcuts` modal, replay `Tutorial` |
| Snap to pixel | Magnet icon | `snapToPixel` toggle |
| Debug overlay | Bug icon | `showDebug` toggle |
| Zoom preset | Zoom dropdown (`Fit/50/75/100/200%`) | `zoomCommand = { zoom, centerOnCanvas: true }` |
| Undo | Undo icon / `⌘Z` | `undo()`, disabled when `!canUndo()` |
| Redo | Redo icon / `⇧⌘Z` | `redo()`, disabled when `!canRedo()` |
| Export | Primary "Export" button / `⌘E` | Mounts `<ExportModal/>` |
| Settings → Geometry | Settings → hover `Geometry` | Connection params submenu |
| Settings → Nudge | Settings → hover `Nudge` | Small / Big step inputs (1..999 px) |
| Settings → Clip to canvas | Toggle row | `clipToCanvas` |
| Settings → Theme | Segmented `Light/Dark/Auto` | `setTheme(choice)` |

────────────────────────────────────────────────────────────────────
## 3. Viewport (`@viewport`)

### 3.1 Add metaball group
- Click floating `+ Add Metaball` button → `addGroup()`.

### 3.2 Drag a circle
- Pointer-down on a circle in canvas → drag → moves circle (and inserts/updates a position keyframe at `currentFrame`).
- Hold `Shift` while dragging → axis lock (X or Y, whichever has greater delta first).

### 3.3 Pan / zoom
- Drag empty canvas → pan camera.
- Wheel / pinch → zoom under cursor.

### 3.4 Select / multi-select
- Click circle → sets `selectedGroupId` + `selectedLayerId`.
- `Shift`+click another circle → adds to `selectedMultiKeyframes` / multi-layer set.
- Click empty canvas → clears selection.

### 3.5 Nudge selected circle(s)
- Arrow keys → move by `nudgeStep` px.
- `Shift`+arrow → move by `nudgeStepShift` px.
- Falls back to playhead scrub if nothing is selected (Left/Right only).

────────────────────────────────────────────────────────────────────
## 4. Layer list (`@layers`)

### 4.1 Group row
- Click row → focus group (no specific layer).
- Chevron → expand/collapse children.
- `+` button → add a circle to that group.
- Drag row → reorder groups.

### 4.2 Layer (circle) row
- Click → select layer (`selectedLayerId`).
- Eye icon → toggle layer visibility.
- `×` icon (hover) → `removeCircleFromGroup(groupId, layerId)`.
- Drag → reorder within group.

### 4.3 Bridges
- Bridges sub-row under a layer (when ≥2 circles in group).
- Click a bridge chip → `selectBridge(groupId, pairKey, parentLayerId)` → `<BridgeEditor/>` appears in sidebar.
- Toggle bridges visible globally: playback bar bridge icon (see §6).

────────────────────────────────────────────────────────────────────
## 5. Timeline (`@timeline` → tracks `@tracks`)

### 5.1 Scrub playhead
- Drag the playhead handle, or click anywhere on the time ruler → `scrubTo(frame)`.

### 5.2 Resize timeline panel
- Drag `.resize-handle-h` (top edge) → height clamped 120..500 px.

### 5.3 Track interactions (canvas-rendered)
- Click a keyframe diamond → select that keyframe (`selectedMultiKeyframes`).
- `Shift`+click → toggle in multi-set.
- Drag keyframe → move along time axis.
- Click between two keyframes (segment region) → `selectedSegmentIdx = { idx, channel }`.
- `Shift`+click another segment → multi-segment selection.
- Wheel over track → vertical scroll (mirrored to layer list).

### 5.4 Easing curves view
- Playback bar's `Value graphs` toggle → `showEasingCurves`. Tracks expand to show value-over-time curves.

────────────────────────────────────────────────────────────────────
## 6. Playback bar

| Action | Control | Shortcut | Effect |
|---|---|---|---|
| Go to start | `<SkipPrev/>` | `Home` | `goToStart()` |
| Step back | `<Rewind/>` | `←` | `stepBackward()` |
| Play / pause | `<Play/>` / `<Pause/>` | `Space` | `togglePlayback()` |
| Step forward | `<Forward/>` | `→` | `stepForward()` |
| Go to end | `<SkipNext/>` | `End` | `goToEnd()` |
| Loop | `<Repeat/>` | — | `isLooping` toggle |
| Add keyframe | `<KeyframePlus/>` | — | `addKeyframeAtCurrentFrame()` (needs selected group) |
| Flip segment | `<FlipReverse/>` | — | `flipSelectedSegment()` (needs `selectedSegmentIdx`) |
| Stagger | `<StaggerIcon/>` → popover (Gap input + Apply) | — | `staggerSelectedKeyframes(gap)` (needs ≥2 anchors) |
| Value graphs | `<GraphUp/>` | — | `showEasingCurves` toggle |
| Bridges visibility | bridge glyph | — | `toggleBridgesVisible()` |
| FPS | `{fps} fps` dropdown (24/30/60) | — | `setProjectFps(n)` (preserves time) |
| Duration | numeric input | — | `project.duration` |

────────────────────────────────────────────────────────────────────
## 7. Right sidebar (`@right-sidebar`) — appears only on selection

### 7.1 Drag panel between corners
- Pointer-down on top 28px of the stack → drag freely → on release, snaps to nearest corner (`rb / rt / lb / lt`).

### 7.2 Inspector cards (stack contents)
- **Relations**: shown for a single layer in a group of ≥2.
- **Alignment**: shown for multi-layer selection or group focus.
- **KeyframeEditor**: single-layer mode (position, size, color, easing of selected kf).
- **MultiSegmentEditor**: ≥2 segments selected.
- **BridgeEditor**: a bridge is selected.

────────────────────────────────────────────────────────────────────
## 8. Export modal

- Opened via toolbar `Export` or `⌘E`.
- Format options: MP4, WebM, GIF, SVG, Lottie, Custom JSON (see `src/export/`).
- Closing: `Esc`, click outside, or modal close button.

────────────────────────────────────────────────────────────────────
## 9. Onboarding tour

- Auto-runs on first visit (gated by `localStorage["metaballer:onboarded"]`).
- Manual replay: About → `Tutorial` (or after Clear-all-projects).
- Steps in order: Welcome → Viewport → Toolbar → Layers → Inspector → Keyframes (tracks) → Value graph → Flip segment → Outro.
- Keyboard: `→` / `Enter` next, `←` back, `Esc` dismiss.

────────────────────────────────────────────────────────────────────
## 10. Global keyboard shortcuts

| Key | Action |
|---|---|
| `Space` | Play / pause |
| `←` / `→` | Step frame (or nudge selected circle X) |
| `↑` / `↓` | Nudge selected circle Y |
| `Shift+←/→/↑/↓` | Bigger nudge (or scrub by `nudgeStepShift` if no selection) |
| `Home` / `End` | Jump to project start / end |
| `⌘Z` / `Ctrl+Z` | Undo |
| `⇧⌘Z` / `Ctrl+Shift+Z` | Redo |
| `⌘E` / `Ctrl+E` | Open Export modal |
| `Esc` | Close modal / dismiss tour |

Inputs (`<input>`) swallow these — handler bails when `e.target.tagName === 'INPUT'`.
