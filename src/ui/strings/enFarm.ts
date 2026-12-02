/** The full farm's text (B42, mockup 27): plots, soil, the weather's risks, and the feed. Loads with farming. */
export const EN_FARM = {
  plot: { 'garden-bed': 'Garden bed', field: 'Field', greenhouse: 'Greenhouse' } as Record<string, string>,
  soil: (n: number, max: number) => `Soil ${'★'.repeat(n)}${'☆'.repeat(Math.max(0, max - n))}`,
  risk: {
    open: 'Outside: crows by day, storms flatten tall crops',
    guarded: 'A scarecrow keeps the crows off',
    cover: 'Under glass: no rain, heat or storms (water it)',
    bed: 'Storms flatten tall crops',
  },
  fertilize: 'Fertilize',
  detail: { fertilize: (n: number, max: number) => `Compost · soil ★${n} → ★${Math.min(max, n + 1)}` },
  feed: {
    fertilized: (n: number) => `Compost worked in: soil ★${n}`,
    flattened: (crop: string) => `The storm flattened the ${crop.toLowerCase()}`,
    crows: (n: number) => `Crows got into the field: ${n} plants lost`,
  },
};
