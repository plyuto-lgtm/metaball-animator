import { project, currentFrame, selectedGroupId, selectedLayerId, selectedChannel, effectiveMultiLayers, selectedMultiLayers, toggleMultiLayer, selectAllKeyframesForLayers, clearMultiSelection, addCircleToGroup, removeCircleFromGroup, isGroupCollapsedDisplay, toggleGroupCollapsed, draggingGroupId, dragOverGroupId, dragOverPosition, moveGroup, isItemExpanded, toggleItemExpanded, selectedBridge, selectBridge, hoveredBridge, isBridgeGroupExpanded, toggleBridgeGroupExpanded, BRIDGE_GROUP_THRESHOLD, bridgesVisible } from '../model/store';
import { Plus, Trash, NavArrowDown } from 'iconoir-react';
import type { MetaballGroup, CircleLayer } from '../model/types';
import { bridgePairKey } from '../model/types';
import { sampleCircle, interpolateBridge } from '../engine/interpolation';
import type { Ref } from 'preact';

/** The groups-list container scrolls independently of the pinned header.
 *  The caller (Timeline) passes a ref + onScroll so it can mirror the
 *  scrollTop onto the timeline canvas's `scrollY`, keeping each sidebar
 *  row glued to its track in the canvas on the right. The header is kept
 *  as an empty 32px spacer so the first layer row lines up with the
 *  canvas ruler on the right. */
export function LayerList({ scrollRef, onScroll }: {
  scrollRef?: Ref<HTMLDivElement>;
  onScroll?: (e: Event) => void;
} = {}) {
  const groups = project.value.groups;

  return (
    <div class="layer-sidebar" data-tour="layers">
      <div class="layer-sidebar-header" />
      <div class="layer-sidebar-scroll" ref={scrollRef} onScroll={onScroll}>
        {groups.map(group => (
          <GroupItem key={group.id} group={group} />
        ))}
      </div>
    </div>
  );
}

/** Replace any pending multi/bridge selection with a single-row focus.
 *  Both the group header and individual layer rows lead with this exact
 *  reset; centralising it keeps the four signal writes in lockstep so a
 *  future addition to the selection state can't drift between handlers. */
function focusRow(groupId: string, layerId: string | null) {
  clearMultiSelection();
  selectedBridge.value = null;
  selectedGroupId.value = groupId;
  selectedLayerId.value = layerId;
}

function GroupItem({ group }: { group: MetaballGroup }) {
  const isSelected = selectedGroupId.value === group.id && selectedLayerId.value === null && selectedBridge.value === null;
  const isCollapsed = isGroupCollapsedDisplay(group.id);
  const isDragging = draggingGroupId.value === group.id;
  const dragOverPos = dragOverGroupId.value === group.id ? dragOverPosition.value : null;

  // Drag handlers — header is the drag affordance for the whole group.
  // HTML5 DnD natively distinguishes drag from click via a small movement
  // threshold, so onClick still fires for clean clicks.
  const onDragStart = (e: DragEvent) => {
    draggingGroupId.value = group.id;
    if (e.dataTransfer) {
      e.dataTransfer.effectAllowed = 'move';
      // Required for Firefox to register the drag.
      e.dataTransfer.setData('text/plain', group.id);
    }
  };
  const onDragOver = (e: DragEvent) => {
    const src = draggingGroupId.value;
    if (!src || src === group.id) return;
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const above = e.clientY < rect.top + rect.height / 2;
    const pos: 'above' | 'below' = above ? 'above' : 'below';
    if (dragOverGroupId.value !== group.id || dragOverPosition.value !== pos) {
      dragOverGroupId.value = group.id;
      dragOverPosition.value = pos;
    }
  };
  const onDragLeave = (e: DragEvent) => {
    // Only clear if leaving to outside this header (not a child).
    const next = e.relatedTarget as Node | null;
    if (!(e.currentTarget as Node).contains(next)) {
      if (dragOverGroupId.value === group.id) dragOverGroupId.value = null;
    }
  };
  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    const src = draggingGroupId.value;
    const pos = dragOverPosition.value;
    draggingGroupId.value = null;
    dragOverGroupId.value = null;
    if (src && src !== group.id) moveGroup(src, group.id, pos);
  };
  const onDragEnd = () => {
    draggingGroupId.value = null;
    dragOverGroupId.value = null;
  };

  return (
    <div class={`layer-group ${isDragging ? 'dragging' : ''}`}>
      {dragOverPos === 'above' && <div class="layer-group-drop-indicator" />}
      <div
        class={`layer-group-header ${isSelected ? 'selected' : ''} ${isCollapsed ? 'collapsed' : ''}`}
        draggable
        onDragStart={onDragStart}
        onDragOver={onDragOver}
        onDragLeave={onDragLeave}
        onDrop={onDrop}
        onDragEnd={onDragEnd}
        onClick={() => focusRow(group.id, null)}
      >
        <button
          class="layer-group-chevron"
          onClick={(e) => {
            e.stopPropagation();
            const wasCollapsed = isGroupCollapsedDisplay(group.id);
            toggleGroupCollapsed(group.id);
            // Only claim focus when expanding — collapsing a selected group
            // intentionally drops selection so the collapse takes visual effect.
            if (wasCollapsed) focusRow(group.id, null);
          }}
          aria-label={isCollapsed ? 'Expand group' : 'Collapse group'}
          aria-expanded={!isCollapsed}
          title={isCollapsed ? 'Expand' : 'Collapse'}
        >
          <NavArrowDown width={14} height={14} strokeWidth={2.2} />
        </button>
        <span class="layer-group-folder" aria-hidden="true">
          <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" xmlns="http://www.w3.org/2000/svg">
            <path d="M2 4.5C2 3.67157 2.67157 3 3.5 3H6.58579C6.851 3 7.10536 3.10536 7.29289 3.29289L8.41421 4.41421C8.60175 4.60175 8.85611 4.70711 9.12132 4.70711H12.5C13.3284 4.70711 14 5.37868 14 6.20711V11.5C14 12.3284 13.3284 13 12.5 13H3.5C2.67157 13 2 12.3284 2 11.5V4.5Z" />
          </svg>
        </span>
        <span class="layer-group-name">{group.name}</span>
        <span class="layer-group-count" title={`${group.circles.length} item${group.circles.length === 1 ? '' : 's'}`}>
          {group.circles.length}
        </span>
        <span
          class="layer-add-circle"
          onClick={(e) => {
            e.stopPropagation();
            addCircleToGroup(group.id);
          }}
          title="Add circle"
        >
          <Plus width={16} height={16} />
        </span>
      </div>

      {!isCollapsed && group.circles.map(circle => (
        <LayerItemWithBridges
          key={circle.id}
          group={group}
          circle={circle}
          canDelete={group.circles.length > 2}
        />
      ))}
      {dragOverPos === 'below' && <div class="layer-group-drop-indicator" />}
    </div>
  );
}

/** Returns the trailing token of a name — typically the letter for the
 *  default `Item A`/`Item B` naming, but degrades gracefully (e.g. a
 *  custom name like `Outer Ring` returns "Ring"). Used in the bridge
 *  sub-row labels. */
function lastToken(name: string): string {
  const trimmed = name.trim();
  const parts = trimmed.split(/\s+/);
  return parts[parts.length - 1] || trimmed;
}

/** Renders a layer item plus, when expanded, its bridge sub-rows directly
 *  underneath. Wraps `LayerItem` so the parent groups stay flat. */
function LayerItemWithBridges({ group, circle, canDelete }: {
  group: MetaballGroup; circle: CircleLayer; canDelete: boolean;
}) {
  const targets = circle.relation.targets.filter(tid => group.circles.some(c => c.id === tid));
  const hasConnections = targets.length > 0;
  // Single item-level expand state — when the item is expanded, all
  // sub-rows are visible (Position, Size, and each bridge directly,
  // no extra "Bridges" group). Collapsing the item hides them all.
  const itemExpanded = isItemExpanded(group.id, circle.id);

  // The bridge rows are conceptually part of the layer's row block —
  // selecting any of them lights up the parent block alongside.
  const sb = selectedBridge.value;
  const layerHasBridgeSelected = itemExpanded && sb && sb.groupId === group.id
    && sb.layerId === circle.id;
  const groupOnlySelected = selectedGroupId.value === group.id && selectedLayerId.value === null && !sb;
  // Multi-selected siblings are part of the active set too — propagating
  // `blockSelected` to them tints their Position/Size sub-rows with the
  // accent-faint chrome, so a range-select reads as a unified block of
  // selected layers instead of "header is highlighted, contents aren't".
  const blockSelected = groupOnlySelected || (selectedLayerId.value === circle.id && !sb) || !!layerHasBridgeSelected || effectiveMultiLayers.value.has(circle.id);

  const selectThisLayer = () => focusRow(group.id, circle.id);

  return (
    <>
      <LayerItem
        layerId={circle.id}
        name={circle.name}
        groupId={group.id}
        canDelete={canDelete}
        hasConnections={hasConnections}
        expanded={itemExpanded}
        blockSelected={blockSelected}
        onToggleBridges={() => {
          // The Item chevron now toggles the WHOLE sub-stack (Position +
          // Size + Bridges header + bridges). Bridges have their own
          // separate header chevron rendered below.
          selectThisLayer();
          toggleItemExpanded(group.id, circle.id);
        }}
        selectThisLayer={selectThisLayer}
      />
      {itemExpanded && <>
        {/* Channel sub-rows — Position + Size are independent timelines.
            They appear right under the Item header; clicking sets the
            active channel for editing. */}
        <ChannelItem
          label="Position" channel="pos"
          layer={circle}
          layerId={circle.id}
          blockSelected={blockSelected}
          onSelect={selectThisLayer}
        />
        <ChannelItem
          label="Size" channel="size"
          layer={circle}
          layerId={circle.id}
          blockSelected={blockSelected}
          onSelect={selectThisLayer}
        />
      </>}
      {/* Bridge rows: render flat under the item when there are only
          a couple, but wrap them in a collapsible "Bridges (n)" group
          once the count crosses the threshold so the sidebar doesn't
          balloon for densely-connected items. The global
          `bridgesVisible` toggle hides every bridge row regardless of
          per-item state. */}
      {itemExpanded && bridgesVisible.value && targets.length >= BRIDGE_GROUP_THRESHOLD && (
        <BridgesHeader
          groupId={group.id}
          parentLayerId={circle.id}
          count={targets.length}
          blockSelected={blockSelected}
        />
      )}
      {itemExpanded && bridgesVisible.value && targets.length > 0
        && (targets.length < BRIDGE_GROUP_THRESHOLD
            || isBridgeGroupExpanded(group.id, circle.id))
        && targets.map(tid => {
          const target = group.circles.find(c => c.id === tid);
          if (!target) return null;
          return (
            <BridgeItem
              key={`${circle.id}->${tid}`}
              groupId={group.id}
              parentLayerId={circle.id}
              toLetter={lastToken(target.name)}
              pairKey={bridgePairKey(circle.id, tid)}
              blockSelected={blockSelected}
              grouped={targets.length >= BRIDGE_GROUP_THRESHOLD}
            />
          );
        })}
    </>
  );
}

function LayerItem({ layerId, name, groupId, canDelete, hasConnections, expanded, blockSelected, onToggleBridges, selectThisLayer }: {
  layerId: string; name: string; groupId: string; canDelete: boolean;
  hasConnections: boolean; expanded: boolean; blockSelected: boolean;
  onToggleBridges: () => void; selectThisLayer: () => void;
}) {
  // The Item row carries the primary stripe ONLY when the active focus
  // is at the layer level (no channel chosen, no bridge chosen). When
  // the user picks Position or Size, that sub-row owns the primary
  // chrome instead and the Item row falls back to the muted block tint.
  // The whole stack still reads as "selected" via `blockSelected` →
  // shared faint accent fill across parent + sub-rows.
  const isMultiSelected = effectiveMultiLayers.value.has(layerId);
  const isPrimaryFocus = selectedLayerId.value === layerId
    && selectedBridge.value === null
    && selectedChannel.value === null;

  return (
    <div
      class={`layer-item ${blockSelected ? 'selected' : ''} ${isPrimaryFocus ? 'primary' : ''} ${isMultiSelected ? 'multi-selected' : ''} ${expanded ? 'bridges-expanded' : ''}`}
      onClick={(e: MouseEvent) => {
        if (e.shiftKey) {
          // Shift-click → range select (Finder/Photoshop semantics).
          // Builds the flat layer order across all groups, then selects
          // every item between the anchor (current primary) and the
          // clicked item, inclusive. Falls back to toggle when there's
          // no anchor yet so a lone shift-click still adds an item.
          selectedBridge.value = null;
          const anchorId = selectedLayerId.value;
          if (anchorId && anchorId !== layerId) {
            const flat: { groupId: string; layerId: string }[] = [];
            for (const g of project.value.groups) {
              for (const c of g.circles) flat.push({ groupId: g.id, layerId: c.id });
            }
            const aIdx = flat.findIndex(x => x.layerId === anchorId);
            const bIdx = flat.findIndex(x => x.layerId === layerId);
            if (aIdx >= 0 && bIdx >= 0) {
              const [lo, hi] = aIdx < bIdx ? [aIdx, bIdx] : [bIdx, aIdx];
              const next = new Set<string>();
              for (let i = lo; i <= hi; i++) next.add(flat[i].layerId);
              selectedMultiLayers.value = next;
              selectedGroupId.value = groupId;
              selectedLayerId.value = layerId;
              // Mirror the multi-layer set on the timeline so each
              // selected layer's diamonds light up immediately.
              selectAllKeyframesForLayers(next);
              return;
            }
          }
          toggleMultiLayer(groupId, layerId);
          return;
        }
        // Plain click: replace multi-selection with just this layer.
        selectThisLayer();
      }}
    >
      {/* Every item has Position + Size sub-rows, so the chevron is
          always present — toggling expands/collapses the entire stack
          (Position + Size + Bridges header + bridges). */}
      <button
        class={`layer-item-chevron ${expanded ? 'open' : ''}`}
        onClick={(e) => { e.stopPropagation(); onToggleBridges(); }}
        aria-label={expanded ? 'Collapse item' : 'Expand item'}
        aria-expanded={expanded}
        title={expanded ? 'Collapse' : 'Expand'}
      >
        <NavArrowDown width={12} height={12} strokeWidth={2.2} />
      </button>
      {/* `hasConnections` is no longer used here but kept on the props
          so the existing call sites compile without churn. */}
      {void hasConnections}
      <span class="layer-item-title">{name}</span>
      {canDelete && (
        <button
          class="layer-delete-btn"
          onClick={(e) => { e.stopPropagation(); removeCircleFromGroup(groupId, layerId); }}
          title="Remove circle"
        >
          <Trash width={12} height={12} strokeWidth={2.2} />
        </button>
      )}
    </div>
  );
}

/** A bridge sub-row — sits indented under its parent layer in the sidebar
 *  and represents one animatable connection between two circles. The
 *  parent layer's "block selection" is shared, so the orange stripe runs
 *  continuously across parent + every bridge under it. */
/** Visual sub-row for a circle's Position or Size channel. Lights up
 *  with the accent ("primary") treatment when the active focus is on
 *  THIS channel of THIS layer — driven by `selectedChannel` which the
 *  canvas updates on every kf/segment hit. Mirrors the bridge sub-row
 *  styling pattern so the whole layer block reads as one stack. */
function ChannelItem({ label, channel, layer, layerId, blockSelected, onSelect }: {
  label: string; channel: 'pos' | 'size';
  layer: CircleLayer;
  layerId: string;
  blockSelected: boolean; onSelect: () => void;
}) {
  // The channel sub-row IS independently selectable — there's exactly
  // one "active row" at a time across the layer block, and Position /
  // Size are valid targets for that role. When picked, the row carries
  // the primary stripe + accent text; otherwise it shares the muted
  // block tint with its siblings.
  const isPrimaryFocus = selectedLayerId.value === layerId
    && selectedChannel.value === channel;
  // Right-aligned muted readout: the channel's interpolated value at
  // the current frame. Position shows `x:NN  y:NN`; Size shows `⌀NN`
  // — the displayed number is the diameter (twice the internal radius)
  // because the user-facing model is "circle size = diameter".
  const sample = sampleCircle(layer, currentFrame.value);
  const fmt = (v: number) => Math.round(v).toString();
  const readout = channel === 'pos'
    ? `x:${fmt(sample.x)}  y:${fmt(sample.y)}`
    : `⌀${fmt(sample.r * 2)}`;
  return (
    <div
      class={`layer-item layer-channel-item ${blockSelected ? 'selected' : ''} ${isPrimaryFocus ? 'primary' : ''}`}
      onClick={(e: MouseEvent) => {
        e.stopPropagation();
        onSelect();
        selectedChannel.value = channel;
      }}
      title={label}
    >
      <span class="layer-item-title">{label}</span>
      {/* Readout only on the active channel row — keeps inactive rows
          quiet and makes the value naturally follow whichever row the
          user has picked for editing. */}
      {isPrimaryFocus && <span class="layer-channel-readout">{readout}</span>}
    </div>
  );
}

function BridgeItem({ groupId, parentLayerId, toLetter, pairKey, blockSelected, grouped }: {
  groupId: string; parentLayerId: string; toLetter: string; pairKey: string; blockSelected: boolean; grouped?: boolean;
}) {
  const sel = selectedBridge.value;
  const isPrimaryFocus = sel?.groupId === groupId && sel?.pairKey === pairKey && sel?.layerId === parentLayerId;
  // Sample the bridge progress at the current frame for the right-aligned
  // muted readout — only shown on the active bridge row, mirroring the
  // Position / Size channel rows. Falls back to the group's default
  // connectionProgress when this pair has no per-bridge timeline yet.
  let pct = 100;
  if (isPrimaryFocus) {
    const group = project.value.groups.find(g => g.id === groupId);
    if (group) {
      const sampled = interpolateBridge(group.bridges?.[pairKey], currentFrame.value);
      const v = sampled ?? (group.connectionProgress ?? 1);
      pct = Math.round(v * 100);
    }
  }
  return (
    <div
      class={`layer-item layer-bridge-item ${grouped ? 'grouped' : ''} ${blockSelected ? 'selected' : ''} ${isPrimaryFocus ? 'primary' : ''}`}
      onClick={(e: MouseEvent) => { e.stopPropagation(); selectBridge(groupId, pairKey, parentLayerId); }}
      onMouseEnter={() => { hoveredBridge.value = { groupId, pairKey }; }}
      onMouseLeave={() => { if (hoveredBridge.value?.groupId === groupId && hoveredBridge.value?.pairKey === pairKey) hoveredBridge.value = null; }}
      title={`Bridge to ${toLetter}`}
    >
      <BridgeIcon />
      <span class="layer-item-title">Bridge to {toLetter}</span>
      {isPrimaryFocus && <span class="layer-channel-readout">{pct}%</span>}
    </div>
  );
}

/** Header row for the grouped bridge sub-stack. Renders only when an
 *  item has 3+ bridges; below that, bridges sit flat under the item
 *  with no header. The chevron toggles `collapsedBridgeGroups`. */
function BridgesHeader({ groupId, parentLayerId, count, blockSelected }: {
  groupId: string; parentLayerId: string; count: number; blockSelected: boolean;
}) {
  const expanded = isBridgeGroupExpanded(groupId, parentLayerId);
  return (
    <div
      class={`layer-item layer-bridges-header ${blockSelected ? 'selected' : ''}`}
      onClick={(e: MouseEvent) => {
        e.stopPropagation();
        focusRow(groupId, parentLayerId);
        toggleBridgeGroupExpanded(groupId, parentLayerId);
      }}
      title={expanded ? 'Collapse bridges' : 'Expand bridges'}
    >
      <span class={`layer-item-chevron ${expanded ? 'open' : ''}`} aria-hidden="true">
        <NavArrowDown width={12} height={12} strokeWidth={2.2} />
      </span>
      <span class="layer-item-title">Bridges</span>
      <span class="layer-bridges-count">{count}</span>
    </div>
  );
}

/** Tiny "circle + tail" glyph that reads as a bridge endpoint —
 *  cleaner than an iconoir match and keeps the row visually anchored
 *  to its parent item without taking much horizontal space. */
function BridgeIcon() {
  return (
    <svg width="14" height="10" viewBox="0 0 14 10" class="layer-bridge-icon" aria-hidden="true">
      <circle cx="3" cy="5" r="2.5" fill="none" stroke="currentColor" strokeWidth="1.4" />
      <line x1="6" y1="5" x2="13" y2="5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}

