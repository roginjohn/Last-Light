/**
 * What the inventory screen shows and sends (B13). Mirrors the sim's shapes so the UI never imports
 * the sim: the game builds these views from its containers and runs the operations as commands.
 */
export type ContainerName = 'backpack' | 'stash' | 'equipment';

export type InventoryAction =
  | { kind: 'move'; from: ContainerName; fromSlot: number; to: ContainerName; toSlot: number; count?: number }
  | { kind: 'quick'; from: ContainerName; slot: number }
  | { kind: 'use'; from: ContainerName; slot: number }
  | { kind: 'select'; key: number }
  | { kind: 'bind'; key: number; item: string };

export interface SlotView {
  item: string;
  name: string;
  category: string;
  count: number;
  stack: number;
  /** 0..1 durability left, or −1 for items that don't wear. */
  wear: number;
  /** Eat, drink or use (B16), or null when it can't be used. */
  use: 'eat' | 'drink' | 'use' | 'throw' | 'fit' | null;
  /** Extra lines for the details panel (weapon stats). */
  stats: readonly { label: string; value: string }[];
}

export interface InventoryView {
  backpack: readonly (SlotView | null)[];
  /** Null when there's no home (the sandbox). */
  stash: readonly (SlotView | null)[] | null;
  stashReachable: boolean;
  /** Beside a vehicle (B36), its cargo stands in for the stash: its name heads the pane. */
  stashName?: string;
  equipment: readonly { slot: string; label: string; item: SlotView | null }[];
  quickbar: readonly { key: number; item: SlotView | null; total: number; active: boolean }[];
}
