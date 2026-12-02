/** The validated content the build serves (`tools/build/contentPlugin.ts`). */
declare module 'virtual:content' {
  // eslint-disable-next-line @typescript-eslint/consistent-type-imports -- an ambient module can't import by relative path
  const data: import('./assemble').ContentData;
  export default data;
}

/** Item, structure and tech descriptions by kind and id (ADR 0028): read through `text.ts`. */
declare module 'virtual:content-text' {
  const text: Record<'items' | 'structures' | 'tech', Record<string, string>>;
  export default text;
}

/** The maps (B31), served apart from the rest: `loadMaps()` in `index.ts` adds them to the content. */
declare module 'virtual:content-maps' {
  // eslint-disable-next-line @typescript-eslint/consistent-type-imports -- an ambient module can't import by relative path
  const maps: import('./schemas').MapDef[];
  export default maps;
}

/** Balance sections only after-startup features read (B43): `loadMaps()` adds them to the content. */
declare module 'virtual:content-late' {
  // eslint-disable-next-line @typescript-eslint/consistent-type-imports -- an ambient module can't import by relative path
  const late: Partial<import('./schemas').Balance>;
  export default late;
}
