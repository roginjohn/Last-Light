/** Scout's commands (B24): the command menu's order. */
export const SCOUT_COMMANDS = ['follow', 'stay', 'guard', 'lure', 'fetch'] as const;
export type ScoutCommand = (typeof SCOUT_COMMANDS)[number];
/** What Scout is doing, for his animation and the HUD. */
export type ScoutMode = 'wait' | 'idle' | 'sit' | 'walk' | 'run' | 'bark' | 'limp' | 'rest' | 'eat';
