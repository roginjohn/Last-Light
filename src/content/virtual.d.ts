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
