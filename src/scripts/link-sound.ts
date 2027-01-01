const links = 'a[href], #copy-email';

let loading: Promise<typeof import('./link-click')> | undefined;
const load = () => (loading ??= import('./link-click'));

// Fetch the sound once the visitor starts using the page, so it doesn't compete with the first load.
for (const type of ['pointerover', 'scroll']) {
  addEventListener(type, () => void load().catch(() => {}), { once: true, passive: true });
}

function linkAt({ target }: Event) {
  if (!(target instanceof Element) || !target.closest(links)) return false;
  // Clicking a passage in the local editor selects its text.
  return !(import.meta.env.DEV && document.documentElement.hasAttribute('data-editing') && target.closest('[data-copy]'));
}

export const playSound = (action: 'playLink' | 'playCopied' | 'primeLink') => void load().then(sound => sound[action](), () => {});
let pressed = false;

// Audio can take 100 ms to start. Tabbing to a link gives it time before Enter opens the page.
addEventListener('keydown', () => playSound('primeLink'), { once: true });

// A mouse press sounds right away, which leaves time to hear it before the next page opens.
// A finger may be starting a scroll, so touch waits for the click.
document.addEventListener('pointerdown', event => {
  pressed = false;
  if (event.button !== 0 || !linkAt(event)) return;
  pressed = event.pointerType === 'mouse';
  playSound(pressed ? 'playLink' : 'primeLink');
});
document.addEventListener('click', event => {
  // Keyboard clicks have detail 0.
  if ((!pressed || event.detail === 0) && linkAt(event)) playSound('playLink');
  pressed = false;
});
