import { signal } from '@preact/signals';
import type { ComponentType, JSX } from 'preact';

/**
 * A component whose code loads on first use (B16): menus stay out of the startup bundle. `preload()`
 * fetches it early (the game does once it's running), so opening a menu is still instant.
 */
export function lazyComponent<P extends object>(
  load: () => Promise<ComponentType<P>>,
): {
  Lazy: (props: P) => JSX.Element | null;
  preload: () => Promise<void>;
} {
  const loaded = signal<ComponentType<P> | null>(null);
  let pending: Promise<void> | null = null;
  const preload = () =>
    (pending ??= load().then((c) => {
      loaded.value = c;
    }));
  function Lazy(props: P): JSX.Element | null {
    const C = loaded.value;
    if (!C) {
      void preload();
      return null;
    }
    return <C {...props} />;
  }
  return { Lazy, preload };
}
