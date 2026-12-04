/**
 * The shipyard's text (B49): the hulk's prompt, why a stage can't start, and feed lines. Loads with
 * the shipyard chunk, after startup.
 */
export const EN_SHIPYARD = {
  start: (stage: string, n: number, of: number) => `${stage} (stage ${n} of ${of})`,
  cost: (list: string) => `Needs ${list}`,
  underway: (stage: string) => `${stage}: the work goes on overnight. Done by dawn`,
  why: {
    claim: 'The hulk: claim the shipyard first',
    tech: 'The hulk: it needs Metalworking',
    cost: (list: string) => `Short of ${list}`,
  },
  feed: {
    started: (stage: string) => `${stage}: underway. It'll be done by dawn`,
    stage: (stage: string, done: number, of: number) => `Shipyard: ${stage.toLowerCase()} done (${done} of ${of})`,
    launched: (name: string) => `The ${name} slides down the slipway. She floats`,
    refused: {
      claim: 'Claim the shipyard before working on the hulk',
      tech: 'You need Metalworking to work on the hulk',
      cost: "You don't have what this stage takes (backpack and the yard's stash)",
      working: 'A stage is underway. Come back after dawn',
      done: '',
    },
  },
} as const;
