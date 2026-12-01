/** Text for the garage's prompts and feed (B34) and for driving (B35). Its own module: it loads with them, not at startup. */
export const EN_DRIVE = {
  garage: {
    strip: (name: string) => `Strip ${name} for its frame`,
    why: {
      tool: (name: string) => `${name}: you need a wrench`,
      garage: (name: string) => `${name}: build a Garage at home first`,
      dock: (name: string) => `${name}: build a Dock at home first`,
      max: (name: string) => `${name}: no room at home for another vehicle`,
    },
    feed: {
      stripped: (name: string) => `${name} is stripped and hauled onto the Garage lift (Bag → Garage)`,
      started: (name: string) => `${name} is on the Garage lift`,
      fitted: (part: string, name: string) => `Fitted: ${part} on ${name}`,
      removed: (part: string, where: string) => `Took off the ${part.toLowerCase()} (in your ${where})`,
      ready: (name: string) => `${name} has every part it needs to drive`,
    },
  },
  drive: {
    enter: (name: string) => `Get in ${name}`,
    refuel: 'hold: refuel',
    needs: (name: string, slots: string) => `${name} needs: ${slots}`,
    hitch: (name: string) => `Hitch ${name}`,
    unhitch: (name: string) => `Unhitch ${name}`,
    exit: 'Get out',
    /** A boat out on open water (B36): no getting out until it's beside the shore or a pier. */
    row: 'Row to the shore or a pier to get out',
    hints: 'Space brake · Click or H horn · L lights · E get out',
    horn: 'Horn',
    brake: 'Brake',
    lights: 'Lights',
    fuel: 'Fuel',
    kmh: 'km/h',
    condition: 'Condition',
    towing: (name: string) => `Towing ${name}`,
    feed: {
      empty: (name: string) => `${name} is out of fuel`,
      broke: (name: string, part: string) => `${name}: the ${part.toLowerCase()} is worn out. Mend it at the Garage`,
      hitched: (on: boolean) => (on ? 'Trailer hitched' : 'Trailer unhitched'),
      full: (name: string) => `${name}'s tank is full`,
      noLand: 'Nowhere to step out here: row to the shore or a pier',
      moored: (name: string, on: boolean) => (on ? `${name} is tied up at the mooring` : `${name} isn't tied up: it will drift`),
      hauled: (name: string, place: string) => `${name} hauled to ${place}`,
    },
  },
};
