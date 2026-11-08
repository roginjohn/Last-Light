/**
 * Feature flags (BUILD_PLAN.md §1). Every feature module is behind a flag so it can be turned off,
 * moved to a later update, or tested in isolation. Overrides come from the URL, e.g.
 * `?flags=-sandbox,debugGrid` (enable `debugGrid`, disable `sandbox`).
 */
export class FeatureFlags {
  private readonly values = new Map<string, boolean>();

  constructor(defaults: Readonly<Record<string, boolean>>) {
    for (const [k, v] of Object.entries(defaults)) this.values.set(k, v);
  }

  isEnabled(id: string): boolean {
    return this.values.get(id) ?? false;
  }

  set(id: string, enabled: boolean): void {
    this.values.set(id, enabled);
  }

  /** Applies "a,-b,+c" style overrides. Unknown ids are accepted (they may be dev-only flags). */
  applyOverrides(spec: string | null | undefined): void {
    if (!spec) return;
    for (const raw of spec.split(',')) {
      const token = raw.trim();
      if (!token) continue;
      const off = token.startsWith('-');
      const id = token.replace(/^[-+]/, '');
      if (id) this.set(id, !off);
    }
  }

  snapshot(): Record<string, boolean> {
    return Object.fromEntries(this.values);
  }
}
