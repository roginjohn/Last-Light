import { SAVE_VERSION } from './format';

/** One step up the save format: takes a raw save of version `from` and returns it as `from + 1`. */
export interface Migration {
  from: number;
  migrate(raw: Record<string, unknown>): Record<string, unknown>;
}

/**
 * The migration chain (B21, BUILD_PLAN §5.16). Empty at version 1; each format change adds a step
 * here and a fixture of the old version in `tests/fixtures/saves/`, which must keep loading.
 */
const MIGRATIONS: readonly Migration[] = [];

/**
 * Brings a raw save up to `target` one step at a time. Throws on a save from the future or a gap in
 * the chain (both mean this build can't read it).
 */
export function migrate(raw: unknown, steps: readonly Migration[] = MIGRATIONS, target = SAVE_VERSION): Record<string, unknown> {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new Error('not a save');
  let out = raw as Record<string, unknown>;
  let version = typeof out.version === 'number' ? out.version : NaN;
  if (!Number.isInteger(version) || version < 1) throw new Error('no save version');
  if (version > target) throw new Error(`save version ${version} is newer than this game (${target})`);
  while (version < target) {
    const step = steps.find((m) => m.from === version);
    if (!step) throw new Error(`no migration from save version ${version}`);
    out = { ...step.migrate(out), version: version + 1 };
    version++;
  }
  return out;
}
