import { project, selectedGroupId, selectedLayerId, effectiveMultiLayers, toggleMultiLayer, clearMultiSelection, addCircleToGroup, removeCircleFromGroup, addCircleToGenerativeGroup } from '../model/store';
import { Plus, Trash } from 'iconoir-react';
import type { MetaballGroup } from '../model/types';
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

function GroupItem({ group }: { group: MetaballGroup }) {
  const isSelected = selectedGroupId.value === group.id;
  const isGen = !!group.generative;

  return (
    <div class="layer-group">
      <div
        class={`layer-group-header ${isSelected ? 'selected' : ''}`}
        onClick={() => {
          clearMultiSelection();
          selectedGroupId.value = group.id;
          selectedLayerId.value = null;
        }}
      >
        <span class="layer-group-name">{group.name}</span>
        <span
          class="layer-add-circle"
          onClick={(e) => {
            e.stopPropagation();
            if (isGen) addCircleToGenerativeGroup(group.id);
            else addCircleToGroup(group.id);
          }}
          title={isGen ? 'Refill empty slot' : 'Add circle'}
        >
          <Plus width={16} height={16} />
        </span>
      </div>

      {group.circles.map(circle => (
        <LayerItem
          key={circle.id}
          layerId={circle.id}
          name={circle.name}
          groupId={group.id}
          canDelete={group.circles.length > 2}
        />
      ))}
    </div>
  );
}

function LayerItem({ layerId, name, groupId, canDelete }: {
  layerId: string; name: string; groupId: string; canDelete: boolean;
}) {
  const isSelected = selectedLayerId.value === layerId;
  // Read from the effective set so a layer whose every keyframe is
  // selected on the timeline gets the same orange stripe as an
  // explicitly shift-clicked layer — they behave identically downstream.
  const isMultiSelected = effectiveMultiLayers.value.has(layerId);

  return (
    <div
      class={`layer-item ${isSelected ? 'selected' : ''} ${isMultiSelected ? 'multi-selected' : ''}`}
      onClick={(e: MouseEvent) => {
        if (e.shiftKey) {
          // Shift-click: toggle this layer in the multi-selection set.
          // Keeps single-layer selection in sync so the editor panel
          // follows the most recently clicked layer.
          toggleMultiLayer(groupId, layerId);
          return;
        }
        // Plain click: replace multi-selection with just this layer.
        clearMultiSelection();
        selectedGroupId.value = groupId;
        selectedLayerId.value = layerId;
      }}
    >
      <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
        {name}
      </span>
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

