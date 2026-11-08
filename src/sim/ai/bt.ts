/**
 * Behavior trees (B09, BUILD_PLAN.md §5.8): small, reactive and allocation-free. Trees are built
 * once per archetype and shared by every agent; per-agent state lives in the agent's blackboard,
 * so ticking a tree for 300 zombies allocates nothing. Reactive: the tree is evaluated from the
 * root every decision tick, so a higher-priority branch interrupts a running one.
 */
export const Status = { Success: 0, Failure: 1, Running: 2 } as const;
export type Status = (typeof Status)[keyof typeof Status];

export interface Node<A> {
  /** For debugging and tests: which leaf ran last. */
  readonly name: string;
  tick(agent: A): Status;
}

/** First child that doesn't fail wins (priority order). */
export function selector<A>(name: string, children: readonly Node<A>[]): Node<A> {
  return {
    name,
    tick(agent) {
      for (const c of children) {
        const s = c.tick(agent);
        if (s !== Status.Failure) return s;
      }
      return Status.Failure;
    },
  };
}

/** Every child in order; stops at the first that doesn't succeed. */
export function sequence<A>(name: string, children: readonly Node<A>[]): Node<A> {
  return {
    name,
    tick(agent) {
      for (const c of children) {
        const s = c.tick(agent);
        if (s !== Status.Success) return s;
      }
      return Status.Success;
    },
  };
}

export function condition<A>(name: string, test: (agent: A) => boolean): Node<A> {
  return { name, tick: (agent) => (test(agent) ? Status.Success : Status.Failure) };
}

export function action<A>(name: string, run: (agent: A) => Status): Node<A> {
  return { name, tick: run };
}

export function inverter<A>(child: Node<A>): Node<A> {
  return {
    name: `not ${child.name}`,
    tick(agent) {
      const s = child.tick(agent);
      return s === Status.Success ? Status.Failure : s === Status.Failure ? Status.Success : s;
    },
  };
}
