export type PermissionCategory =
  | "general"
  | "membership"
  | "text"
  | "voice"
  | "stage"
  | "events"
  | "apps";

export interface PermissionCategoryMeta {
  id: PermissionCategory;
  label: string;
}

export const PERMISSION_CATEGORIES: readonly PermissionCategoryMeta[] = [
  { id: "general", label: "General Server" },
  { id: "membership", label: "Membership & Moderation" },
  { id: "text", label: "Text Channels & Threads" },
  { id: "voice", label: "Voice Channels" },
  { id: "stage", label: "Stage Channels" },
  { id: "events", label: "Events" },
  { id: "apps", label: "Apps & Commands" },
] as const;

export interface PermissionFlagDef {
  key: string;
  label: string;
  bit: bigint;
  category: PermissionCategory;
  overwriteSupported: boolean;
  description: string;
}

export const PERMISSION_FLAGS: readonly PermissionFlagDef[] = [
  // General Server
  {
    key: "VIEW_CHANNEL",
    label: "View Channels",
    bit: 1n << 10n,
    category: "general",
    overwriteSupported: true,
    description: "Allows viewing channels and reading text channels.",
  },
  {
    key: "MANAGE_CHANNELS",
    label: "Manage Channels",
    bit: 1n << 4n,
    category: "general",
    overwriteSupported: true,
    description: "Allows creating, editing, and deleting channels.",
  },
  {
    key: "MANAGE_ROLES",
    label: "Manage Roles",
    bit: 1n << 28n,
    category: "general",
    overwriteSupported: true,
    description: "Allows managing roles below the actor's top role.",
  },
  {
    key: "CREATE_GUILD_EXPRESSIONS",
    label: "Create Expressions",
    bit: 1n << 43n,
    category: "general",
    overwriteSupported: false,
    description: "Allows adding custom emojis, stickers, and soundboard sounds.",
  },
  {
    key: "MANAGE_GUILD_EXPRESSIONS",
    label: "Manage Expressions",
    bit: 1n << 30n,
    category: "general",
    overwriteSupported: false,
    description: "Allows editing and deleting custom emojis, stickers, and sounds.",
  },
  {
    key: "VIEW_AUDIT_LOG",
    label: "View Audit Log",
    bit: 1n << 7n,
    category: "general",
    overwriteSupported: false,
    description: "Allows viewing the server's native Discord audit log.",
  },
  {
    key: "VIEW_GUILD_INSIGHTS",
    label: "View Server Insights",
    bit: 1n << 19n,
    category: "general",
    overwriteSupported: false,
    description: "Allows viewing Discord server insights and analytics.",
  },
  {
    key: "VIEW_CREATOR_MONETIZATION_ANALYTICS",
    label: "View Creator Monetization",
    bit: 1n << 41n,
    category: "general",
    overwriteSupported: false,
    description: "Allows viewing creator subscription monetization analytics.",
  },
  {
    key: "MANAGE_WEBHOOKS",
    label: "Manage Webhooks",
    bit: 1n << 29n,
    category: "general",
    overwriteSupported: true,
    description: "Allows creating, editing, and deleting channel webhooks.",
  },
  {
    key: "MANAGE_GUILD",
    label: "Manage Server",
    bit: 1n << 5n,
    category: "general",
    overwriteSupported: false,
    description: "Allows managing general server settings and invites.",
  },
  {
    key: "ADMINISTRATOR",
    label: "Administrator",
    bit: 1n << 3n,
    category: "general",
    overwriteSupported: false,
    description: "Full administrative access across every channel and setting.",
  },

  // Membership & Moderation
  {
    key: "CREATE_INSTANT_INVITE",
    label: "Create Invite",
    bit: 1n << 0n,
    category: "membership",
    overwriteSupported: true,
    description: "Allows creating instant server invite links.",
  },
  {
    key: "CHANGE_NICKNAME",
    label: "Change Nickname",
    bit: 1n << 26n,
    category: "membership",
    overwriteSupported: false,
    description: "Allows members to change their own nickname.",
  },
  {
    key: "MANAGE_NICKNAMES",
    label: "Manage Nicknames",
    bit: 1n << 27n,
    category: "membership",
    overwriteSupported: false,
    description: "Allows changing other members' nicknames.",
  },
  {
    key: "KICK_MEMBERS",
    label: "Kick Members",
    bit: 1n << 1n,
    category: "membership",
    overwriteSupported: false,
    description: "Allows kicking members from the server.",
  },
  {
    key: "BAN_MEMBERS",
    label: "Ban Members",
    bit: 1n << 2n,
    category: "membership",
    overwriteSupported: false,
    description: "Allows banning members from the server.",
  },
  {
    key: "MODERATE_MEMBERS",
    label: "Timeout Members",
    bit: 1n << 40n,
    category: "membership",
    overwriteSupported: false,
    description: "Allows timing out members in the server.",
  },

  // Text Channels & Threads
  {
    key: "SEND_MESSAGES",
    label: "Send Messages",
    bit: 1n << 11n,
    category: "text",
    overwriteSupported: true,
    description: "Allows sending messages in text channels and posts in forums.",
  },
  {
    key: "SEND_MESSAGES_IN_THREADS",
    label: "Send Messages in Threads",
    bit: 1n << 38n,
    category: "text",
    overwriteSupported: true,
    description: "Allows sending messages inside threads.",
  },
  {
    key: "CREATE_PUBLIC_THREADS",
    label: "Create Public Threads",
    bit: 1n << 35n,
    category: "text",
    overwriteSupported: true,
    description: "Allows creating public threads.",
  },
  {
    key: "CREATE_PRIVATE_THREADS",
    label: "Create Private Threads",
    bit: 1n << 36n,
    category: "text",
    overwriteSupported: true,
    description: "Allows creating invite-only private threads.",
  },
  {
    key: "EMBED_LINKS",
    label: "Embed Links",
    bit: 1n << 14n,
    category: "text",
    overwriteSupported: true,
    description: "Allows links shared to display rich previews.",
  },
  {
    key: "ATTACH_FILES",
    label: "Attach Files",
    bit: 1n << 15n,
    category: "text",
    overwriteSupported: true,
    description: "Allows uploading images, videos, and files.",
  },
  {
    key: "ADD_REACTIONS",
    label: "Add Reactions",
    bit: 1n << 6n,
    category: "text",
    overwriteSupported: true,
    description: "Allows adding emoji reactions to messages.",
  },
  {
    key: "USE_EXTERNAL_EMOJIS",
    label: "Use External Emojis",
    bit: 1n << 18n,
    category: "text",
    overwriteSupported: true,
    description: "Allows using emojis from other Discord servers.",
  },
  {
    key: "USE_EXTERNAL_STICKERS",
    label: "Use External Stickers",
    bit: 1n << 37n,
    category: "text",
    overwriteSupported: true,
    description: "Allows using stickers from other Discord servers.",
  },
  {
    key: "MENTION_EVERYONE",
    label: "Mention @everyone / @here",
    bit: 1n << 17n,
    category: "text",
    overwriteSupported: true,
    description: "Allows pinging @everyone, @here, and unmentionable roles.",
  },
  {
    key: "MANAGE_MESSAGES",
    label: "Manage Messages",
    bit: 1n << 13n,
    category: "text",
    overwriteSupported: true,
    description: "Allows deleting and pinning messages from other members.",
  },
  {
    key: "MANAGE_THREADS",
    label: "Manage Threads",
    bit: 1n << 34n,
    category: "text",
    overwriteSupported: true,
    description: "Allows archiving, locking, and deleting threads.",
  },
  {
    key: "READ_MESSAGE_HISTORY",
    label: "Read Message History",
    bit: 1n << 16n,
    category: "text",
    overwriteSupported: true,
    description: "Allows reading previous messages sent in channels.",
  },
  {
    key: "SEND_TTS_MESSAGES",
    label: "Send TTS Messages",
    bit: 1n << 12n,
    category: "text",
    overwriteSupported: true,
    description: "Allows sending /tts text-to-speech messages.",
  },
  {
    key: "SEND_VOICE_MESSAGES",
    label: "Send Voice Messages",
    bit: 1n << 46n,
    category: "text",
    overwriteSupported: true,
    description: "Allows recording and sending voice notes in text channels.",
  },
  {
    key: "SEND_POLLS",
    label: "Create Polls",
    bit: 1n << 49n,
    category: "text",
    overwriteSupported: true,
    description: "Allows creating interactive polls in text channels.",
  },

  // Voice Channels
  {
    key: "CONNECT",
    label: "Connect",
    bit: 1n << 20n,
    category: "voice",
    overwriteSupported: true,
    description: "Allows connecting to voice and stage channels.",
  },
  {
    key: "SPEAK",
    label: "Speak",
    bit: 1n << 21n,
    category: "voice",
    overwriteSupported: true,
    description: "Allows speaking in voice channels.",
  },
  {
    key: "STREAM",
    label: "Video & Screen Share",
    bit: 1n << 9n,
    category: "voice",
    overwriteSupported: true,
    description: "Allows streaming video and sharing screen in voice channels.",
  },
  {
    key: "USE_SOUNDBOARD",
    label: "Use Soundboard",
    bit: 1n << 42n,
    category: "voice",
    overwriteSupported: true,
    description: "Allows playing sounds from this server's soundboard.",
  },
  {
    key: "USE_EXTERNAL_SOUNDS",
    label: "Use External Sounds",
    bit: 1n << 45n,
    category: "voice",
    overwriteSupported: true,
    description: "Allows playing soundboard clips from other servers.",
  },
  {
    key: "USE_VAD",
    label: "Use Voice Activity",
    bit: 1n << 25n,
    category: "voice",
    overwriteSupported: true,
    description: "Allows speaking without Push-to-Talk.",
  },
  {
    key: "PRIORITY_SPEAKER",
    label: "Priority Speaker",
    bit: 1n << 8n,
    category: "voice",
    overwriteSupported: true,
    description: "Lowers volume of other speakers when talking.",
  },
  {
    key: "MUTE_MEMBERS",
    label: "Mute Members",
    bit: 1n << 22n,
    category: "voice",
    overwriteSupported: true,
    description: "Allows server-muting members in voice channels.",
  },
  {
    key: "DEAFEN_MEMBERS",
    label: "Deafen Members",
    bit: 1n << 23n,
    category: "voice",
    overwriteSupported: true,
    description: "Allows server-deafening members in voice channels.",
  },
  {
    key: "MOVE_MEMBERS",
    label: "Move Members",
    bit: 1n << 24n,
    category: "voice",
    overwriteSupported: true,
    description: "Allows moving or disconnecting members across voice channels.",
  },

  // Stage Channels
  {
    key: "REQUEST_TO_SPEAK",
    label: "Request to Speak",
    bit: 1n << 32n,
    category: "stage",
    overwriteSupported: true,
    description: "Allows requesting speaker permission in Stage channels.",
  },

  // Events
  {
    key: "CREATE_EVENTS",
    label: "Create Events",
    bit: 1n << 44n,
    category: "events",
    overwriteSupported: true,
    description: "Allows creating scheduled server events.",
  },
  {
    key: "MANAGE_EVENTS",
    label: "Manage Events",
    bit: 1n << 33n,
    category: "events",
    overwriteSupported: true,
    description: "Allows editing, starting, and cancelling scheduled events.",
  },

  // Apps & Commands
  {
    key: "USE_APPLICATION_COMMANDS",
    label: "Use Application Commands",
    bit: 1n << 31n,
    category: "apps",
    overwriteSupported: true,
    description: "Allows invoking slash commands and context menu actions.",
  },
  {
    key: "USE_EMBEDDED_ACTIVITIES",
    label: "Use Activities",
    bit: 1n << 39n,
    category: "apps",
    overwriteSupported: true,
    description: "Allows launching Discord voice activities.",
  },
  {
    key: "USE_EXTERNAL_APPS",
    label: "Use External Apps",
    bit: 1n << 50n,
    category: "apps",
    overwriteSupported: true,
    description: "Allows user-installed apps to respond publicly in channels.",
  },
] as const;

export const OVERWRITE_PERMISSION_FLAGS: readonly PermissionFlagDef[] = PERMISSION_FLAGS.filter(
  (flag) => flag.overwriteSupported,
);

export function parseBitmask(raw: string | number | null | undefined): bigint {
  if (raw === null || raw === undefined || raw === "") {
    return 0n;
  }
  try {
    return BigInt(raw);
  } catch {
    return 0n;
  }
}

export function hasBit(mask: string, bit: bigint): boolean {
  return (parseBitmask(mask) & bit) === bit;
}

export function toggleBit(mask: string, bit: bigint): string {
  const current = parseBitmask(mask);
  const next = (current & bit) === bit ? current & ~bit : current | bit;
  return next.toString();
}

export function grantBits(mask: string, bits: readonly bigint[]): string {
  let next = parseBitmask(mask);
  for (const bit of bits) {
    next |= bit;
  }
  return next.toString();
}

export function revokeBits(mask: string, bits: readonly bigint[]): string {
  let next = parseBitmask(mask);
  for (const bit of bits) {
    next &= ~bit;
  }
  return next.toString();
}

export function countGrantedBits(mask: string): number {
  const value = parseBitmask(mask);
  let count = 0;
  for (const flag of PERMISSION_FLAGS) {
    if ((value & flag.bit) === flag.bit) {
      count += 1;
    }
  }
  return count;
}

export type OverwriteState = "allow" | "inherit" | "deny";

export function getOverwriteState(allow: string, deny: string, bit: bigint): OverwriteState {
  if (hasBit(allow, bit)) return "allow";
  if (hasBit(deny, bit)) return "deny";
  return "inherit";
}

export function setOverwriteState(
  allow: string,
  deny: string,
  bit: bigint,
  nextState: OverwriteState,
): { allow: string; deny: string } {
  let allowVal = parseBitmask(allow) & ~bit;
  let denyVal = parseBitmask(deny) & ~bit;
  if (nextState === "allow") {
    allowVal |= bit;
  } else if (nextState === "deny") {
    denyVal |= bit;
  }
  return {
    allow: allowVal.toString(),
    deny: denyVal.toString(),
  };
}

export function colorIntToHex(color: number): string {
  const clamped = Math.max(0, Math.min(0xffffff, Math.trunc(color)));
  return `#${clamped.toString(16).padStart(6, "0")}`;
}

export function hexToColorInt(hex: string): number {
  const cleaned = hex.replace(/^#/, "").trim();
  if (!/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    return 0;
  }
  return Number.parseInt(cleaned, 16);
}
