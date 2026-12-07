import { BuildKit } from '../../assets';
import { USE_CLIP_BY_CATEGORY, USE_CLIPS } from '../../assets/clips/use';
import type { Content } from '../../content';
import { Hands } from './hands';
import { setHeldModels } from './player';

/**
 * Loads after startup (B63): Rook's hands (the models of everything he can hold but the crowbar, each
 * built the first time he holds it, and the swap motion) and the clips for eating, drinking and
 * bandaging.
 */
export function installHeldModels(content: Content): void {
  const kit = new BuildKit('held');
  setHeldModels(
    (grip, offGrip, startup) => new Hands(kit, grip, offGrip, startup),
    USE_CLIPS,
    (item) => (content.items.has(item) ? USE_CLIP_BY_CATEGORY[content.items.get(item).category] : undefined),
  );
}
