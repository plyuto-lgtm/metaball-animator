import { project, selectedGroupId, selectedLayerId, addCircleToGroup, removeCircleFromGroup, addGroup } from '../model/store';
import { Plus, Trash } from 'iconoir-react';
import { UIButton } from './UI';
import type { MetaballGroup } from '../model/types';

export function LayerList() {
  const groups = project.value.groups;

  return (
    <div class="layer-sidebar">
      <div class="layer-sidebar-header">
        <UIButton size="sm" onClick={addGroup} style={{ width: '100%' }}>
          <Plus width={12} height={12} /> Add Metaball
        </UIButton>
      </div>
      {groups.map(group => (
        <GroupItem key={group.id} group={group} />
      ))}
    </div>
  );
}

function GroupItem({ group }: { group: MetaballGroup }) {
  const isSelected = selectedGroupId.value === group.id;

  return (
    <div class="layer-group">
      <div
        class={`layer-group-header ${isSelected ? 'selected' : ''}`}
        onClick={() => { selectedGroupId.value = group.id; selectedLayerId.value = null; }}
      >
        <ColorDot color={group.color} />
        <span class="layer-group-name">{group.name}</span>
        <span
          class="layer-add-circle"
          onClick={(e) => { e.stopPropagation(); addCircleToGroup(group.id); }}
          title="Add circle"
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

function ColorDot({ color }: { color: string }) {
  return (
    <div
      class="layer-group-dot"
      style={{ background: color, width: '8px', height: '8px', borderRadius: '50%', flexShrink: 0 }}
    />
  );
}

function LayerItem({ layerId, name, groupId, canDelete }: {
  layerId: string; name: string; groupId: string; canDelete: boolean;
}) {
  const isSelected = selectedLayerId.value === layerId;

  return (
    <div
      class={`layer-item ${isSelected ? 'selected' : ''}`}
      onClick={() => {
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
          <Trash width={11} height={11} />
        </button>
      )}
    </div>
  );
}
