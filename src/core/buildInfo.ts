export interface BuildInfo {
  version: string;
  commit: string;
  builtAt: string;
}

export const buildInfo: BuildInfo = { version: __APP_VERSION__, commit: __APP_COMMIT__, builtAt: __APP_BUILT_AT__ };

/** Short label shown in-game so testers always know which build they are playing. */
export function formatBuildLabel(info: BuildInfo, batch: string): string {
  const day = info.builtAt.slice(0, 10);
  return `Last Light · ${batch} · v${info.version} · ${info.commit} · ${day}`;
}
