export interface PermissionFlagDef {
  key: string;
  label: string;
  bit: bigint;
  description: string;
}

export const PERMISSION_FLAGS: readonly PermissionFlagDef[] = [
  {
    key: "VIEW_CHANNEL",
    label: "View Channels",
    bit: 1n << 10n,
    description: "Allows viewing channels and reading text channels.",
  },
  {
    key: "SEND_MESSAGES",
    label: "Send Messages",
    bit: 1n << 11n,
    description: "Allows sending messages in text channels.",
  },
  {
    key: "MANAGE_MESSAGES",
    label: "Manage Messages",
    bit: 1n << 13n,
    description: "Allows deleting and pinning messages from others.",
  },
  {
    key: "EMBED_LINKS",
    label: "Embed Links",
    bit: 1n << 14n,
    description: "Allows links to show embedded content.",
  },
  {
    key: "ATTACH_FILES",
    label: "Attach Files",
    bit: 1n << 15n,
    description: "Allows uploading images and files.",
  },
  {
    key: "READ_MESSAGE_HISTORY",
    label: "Read History",
    bit: 1n << 16n,
    description: "Allows reading previous messages.",
  },
  {
    key: "CONNECT",
    label: "Connect (Voice)",
    bit: 1n << 20n,
    description: "Allows connecting to voice channels.",
  },
  {
    key: "SPEAK",
    label: "Speak (Voice)",
    bit: 1n << 21n,
    description: "Allows speaking in voice channels.",
  },
  {
    key: "MANAGE_CHANNELS",
    label: "Manage Channels",
    bit: 1n << 4n,
    description: "Allows creating, editing, and deleting channels.",
  },
  {
    key: "MANAGE_ROLES",
    label: "Manage Roles",
    bit: 1n << 28n,
    description: "Allows managing roles below the actor's top role.",
  },
  {
    key: "MODERATE_MEMBERS",
    label: "Timeout Members",
    bit: 1n << 40n,
    description: "Allows timing out members in the server.",
  },
  {
    key: "ADMINISTRATOR",
    label: "Administrator",
    bit: 1n << 3n,
    description: "Full administrative access across all channels.",
  },
] as const;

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
