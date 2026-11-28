/**
 * Window-level record of held keys. Each room is a fresh scene with fresh Phaser Key objects,
 * and a new Key does not know it is already held, so a jump carried through a room change
 * read as "released" (cutting the jump short) and a held direction stopped at the doorway.
 * This tracker lives for the whole page, so held keys survive room changes.
 */
const held = new Set<number>();
let installed = false;

export function installHeldKeys() {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  window.addEventListener('keydown', (e) => held.add(e.keyCode), true);
  window.addEventListener('keyup', (e) => held.delete(e.keyCode), true);
  window.addEventListener('blur', () => held.clear());
  document.addEventListener('visibilitychange', () => document.hidden && held.clear());
}

export function isHeld(keyCode: number) {
  return held.has(keyCode);
}
