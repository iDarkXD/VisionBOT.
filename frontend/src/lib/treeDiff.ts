import type {
  CategoryNode,
  ChannelNode,
  GuildTree,
  PermissionOverwriteNode,
  RoleNode,
} from "@/types/visionbot";

export interface TreeDiff {
  rolesCreated: number;
  rolesUpdated: number;
  rolesDeleted: number;
  categoriesCreated: number;
  categoriesUpdated: number;
  categoriesDeleted: number;
  channelsCreated: number;
  channelsUpdated: number;
  channelsDeleted: number;
  hasChanges: boolean;
  totalChanges: number;
  hasDestructiveChanges: boolean;
}

function overwritesEqual(a: PermissionOverwriteNode[], b: PermissionOverwriteNode[]): boolean {
  if (a.length !== b.length) return false;
  const mapA = new Map(
    a.map((ow) => [`${ow.target_type}:${ow.target_id ?? ow.target_temp_id ?? ""}`, `${ow.allow}:${ow.deny}`]),
  );
  for (const ow of b) {
    const key = `${ow.target_type}:${ow.target_id ?? ow.target_temp_id ?? ""}`;
    if (mapA.get(key) !== `${ow.allow}:${ow.deny}`) return false;
  }
  return true;
}

function roleChanged(prev: RoleNode, next: RoleNode): boolean {
  return (
    prev.name !== next.name ||
    prev.color !== next.color ||
    prev.permissions !== next.permissions ||
    prev.hoist !== next.hoist ||
    prev.mentionable !== next.mentionable ||
    prev.position !== next.position
  );
}

function categoryChanged(prev: CategoryNode, next: CategoryNode): boolean {
  return (
    prev.name !== next.name ||
    prev.position !== next.position ||
    !overwritesEqual(prev.overwrites, next.overwrites)
  );
}

function channelChanged(prev: ChannelNode, next: ChannelNode): boolean {
  return (
    prev.name !== next.name ||
    prev.type !== next.type ||
    prev.position !== next.position ||
    prev.category_id !== next.category_id ||
    prev.category_temp_id !== next.category_temp_id ||
    (prev.topic ?? "") !== (next.topic ?? "") ||
    prev.nsfw !== next.nsfw ||
    prev.slowmode_delay !== next.slowmode_delay ||
    prev.bitrate !== next.bitrate ||
    prev.user_limit !== next.user_limit ||
    !overwritesEqual(prev.overwrites, next.overwrites)
  );
}

export function computeTreeDiff(baseline: GuildTree, current: GuildTree): TreeDiff {
  const baseRoles = new Map(baseline.roles.filter((r) => r.id !== null).map((r) => [r.id!, r]));
  const baseCats = new Map(baseline.categories.filter((c) => c.id !== null).map((c) => [c.id!, c]));
  const baseChans = new Map(baseline.channels.filter((c) => c.id !== null).map((c) => [c.id!, c]));

  let rolesCreated = 0;
  let rolesUpdated = 0;
  let rolesDeleted = 0;
  for (const role of current.roles) {
    if (role.delete) {
      if (role.id !== null) rolesDeleted += 1;
      continue;
    }
    if (role.id === null) {
      rolesCreated += 1;
      continue;
    }
    const prev = baseRoles.get(role.id);
    if (!prev || roleChanged(prev, role)) rolesUpdated += 1;
  }

  let categoriesCreated = 0;
  let categoriesUpdated = 0;
  let categoriesDeleted = 0;
  for (const cat of current.categories) {
    if (cat.delete) {
      if (cat.id !== null) categoriesDeleted += 1;
      continue;
    }
    if (cat.id === null) {
      categoriesCreated += 1;
      continue;
    }
    const prev = baseCats.get(cat.id);
    if (!prev || categoryChanged(prev, cat)) categoriesUpdated += 1;
  }

  let channelsCreated = 0;
  let channelsUpdated = 0;
  let channelsDeleted = 0;
  for (const ch of current.channels) {
    if (ch.delete) {
      if (ch.id !== null) channelsDeleted += 1;
      continue;
    }
    if (ch.id === null) {
      channelsCreated += 1;
      continue;
    }
    const prev = baseChans.get(ch.id);
    if (!prev || channelChanged(prev, ch)) channelsUpdated += 1;
  }

  const totalChanges =
    rolesCreated +
    rolesUpdated +
    rolesDeleted +
    categoriesCreated +
    categoriesUpdated +
    categoriesDeleted +
    channelsCreated +
    channelsUpdated +
    channelsDeleted;

  return {
    rolesCreated,
    rolesUpdated,
    rolesDeleted,
    categoriesCreated,
    categoriesUpdated,
    categoriesDeleted,
    channelsCreated,
    channelsUpdated,
    channelsDeleted,
    hasChanges: totalChanges > 0,
    totalChanges,
    hasDestructiveChanges: rolesDeleted + categoriesDeleted + channelsDeleted > 0,
  };
}
