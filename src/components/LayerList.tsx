import { project, selectedGroupId, selectedLayerId, effectiveMultiLayers, toggleMultiLayer, clearMultiSelection, addCircleToGroup, removeCircleFromGroup, isGroupCollapsedDisplay, toggleGroupCollapsed, draggingGroupId, dragOverGroupId, dragOverPosition, moveGroup, isLayerBridgesExpanded, toggleLayerBridgesExpanded, selectedBridge, selectBridge, hoveredBridge, toggleExpandWithKeyframes } from '../model/store';
import { Plus, Trash, NavArrowDown, Expand } from 'iconoir-react';
import type { MetaballGroup, CircleLayer } from '../model/types';
import { bridgePairKey } from '../model/types';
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
      <div class="layer-sidebar-header">
        <button
          class="layer-header-btn"
          onClick={toggleExpandWithKeyframes}
          title="Expand groups & layers with keyframes (click again to collapse all)"
          aria-label="Expand with keyframes"
        >
          <Expand width={14} height={14} strokeWidth={2.2} />
        </button>
      </div>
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
  const expanded = hasConnections && isLayerBridgesExpanded(group.id, circle.id);

  // The bridge sub-list is conceptually part of the layer's row block.
  // The whole block reads as "selected" whenever (a) the layer itself is
  // the active focus, or (b) any of its bridges is — so the orange
  // stripe + halo extend across parent + all sub-rows as a unified card.
  const sb = selectedBridge.value;
  // Only the parent layer whose sub-list is currently open owns the
  // bridge sub-row visually — bridge pair keys are order-independent, so
  // without the `expanded` gate the OTHER endpoint layer would also light
  // up "as if it owned" the same bridge.
  const layerHasBridgeSelected = expanded && sb && sb.groupId === group.id
    && targets.some(tid => bridgePairKey(circle.id, tid) === sb.pairKey);
  const groupOnlySelected = selectedGroupId.value === group.id && selectedLayerId.value === null && !sb;
  const blockSelected = groupOnlySelected || (selectedLayerId.value === circle.id && !sb) || !!layerHasBridgeSelected;

  // Plain-click handler shared by the row and the branch button so opening
  // the bridge sub-list also makes the parent layer the active focus.
  const selectThisLayer = () => focusRow(group.id, circle.id);

  return (
    <>
      <LayerItem
        layerId={circle.id}
        name={circle.name}
        groupId={group.id}
        canDelete={canDelete}
        hasConnections={hasConnections}
        expanded={expanded}
        blockSelected={blockSelected}
        onToggleBridges={() => {
          // Selecting the layer alongside the toggle keeps the inspector
          // glued to this row when the user reveals its bridges. The
          // chevron does double-duty: it claims focus AND expands.
          selectThisLayer();
          toggleLayerBridgesExpanded(group.id, circle.id);
        }}
        selectThisLayer={selectThisLayer}
      />
      {expanded && targets.map(tid => {
        const target = group.circles.find(c => c.id === tid);
        if (!target) return null;
        return (
          <BridgeItem
            key={`${circle.id}->${tid}`}
            groupId={group.id}
            toLetter={lastToken(target.name)}
            pairKey={bridgePairKey(circle.id, tid)}
            blockSelected={blockSelected}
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
  // The whole layer block (parent + bridge sub-rows) shares a single
  // `selected` state. The text-color "primary focus" cue still belongs
  // only to whichever specific row the user is on — see CSS for the
  // accent-color rule scoped to that.
  const isMultiSelected = effectiveMultiLayers.value.has(layerId);
  const isPrimaryFocus = selectedLayerId.value === layerId && selectedBridge.value === null;

  return (
    <div
      class={`layer-item ${blockSelected ? 'selected' : ''} ${isPrimaryFocus ? 'primary' : ''} ${isMultiSelected ? 'multi-selected' : ''} ${expanded ? 'bridges-expanded' : ''}`}
      onClick={(e: MouseEvent) => {
        if (e.shiftKey) {
          // Shift-click: toggle this layer in the multi-selection set.
          // Keeps single-layer selection in sync so the editor panel
          // follows the most recently clicked layer.
          selectedBridge.value = null;
          toggleMultiLayer(groupId, layerId);
          return;
        }
        // Plain click: replace multi-selection with just this layer.
        selectThisLayer();
      }}
    >
      {hasConnections ? (
        <button
          class={`layer-item-chevron ${expanded ? 'open' : ''}`}
          onClick={(e) => { e.stopPropagation(); onToggleBridges(); }}
          aria-label={expanded ? 'Hide bridges' : 'Show bridges'}
          aria-expanded={expanded}
          title={expanded ? 'Hide bridges' : 'Show bridges'}
        >
          <NavArrowDown width={12} height={12} strokeWidth={2.2} />
        </button>
      ) : (
        <span class="layer-item-chevron-spacer" aria-hidden="true" />
      )}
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
function BridgeItem({ groupId, toLetter, pairKey, blockSelected }: {
  groupId: string; toLetter: string; pairKey: string; blockSelected: boolean;
}) {
  const sel = selectedBridge.value;
  const isPrimaryFocus = sel?.groupId === groupId && sel?.pairKey === pairKey;
  return (
    <div
      class={`layer-item layer-bridge-item ${blockSelected ? 'selected' : ''} ${isPrimaryFocus ? 'primary' : ''}`}
      onClick={(e: MouseEvent) => { e.stopPropagation(); selectBridge(groupId, pairKey); }}
      onMouseEnter={() => { hoveredBridge.value = { groupId, pairKey }; }}
      onMouseLeave={() => { if (hoveredBridge.value?.groupId === groupId && hoveredBridge.value?.pairKey === pairKey) hoveredBridge.value = null; }}
      title={`Bridge to ${toLetter}`}
    >
<span class="layer-item-title">Bridge to {toLetter}</span>
    </div>
  );
}

