/** The trader's text (B41, mockup 19). */
export const EN_TRADER = {
  tab: 'Trader',
  heading: (site: string) => `Trader · ${site}`,
  name: 'Mack the Peddler',
  trust: (n: number) => `Trust ${n}/5: better offers as trust grows`,
  leaves: 'Leaves at first light · stock changes each visit',
  rare: 'RARE',
  trade: 'Trade',
  locked: (n: number) => `Trust ${n}`,
  sold: 'Sold',
  need: (n: number) => `Need ${n}`,
  whyTitle: 'Why a trader:',
  why: 'hoarding pays off, and scarce things get a reliable source. Mack never sells walls or the relay parts the masts need, and he only barters.',
  prompt: 'Trade with Mack',
  feed: {
    arrived: (site: string) => `Mack's cart is at ${site} today`,
    left: 'Mack has moved on',
    traded: (count: number, name: string) => `Traded with Mack: ${count} ${name}`,
    trust: (n: number) => `Mack trusts you more: trust ${n}/5`,
    refused: {
      gone: 'That offer is gone',
      away: 'Get closer to the cart to trade',
      sold: 'Mack has no more of that',
      trust: 'Mack wants more trust for that one',
      cost: "You don't have enough to trade",
    },
  },
};
