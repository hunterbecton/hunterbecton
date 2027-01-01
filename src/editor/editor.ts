import './editor.css';
import copy from '../data/copy.json';

type Mode = 'minimized' | 'edit' | 'preview';
/** A new paragraph has the id and text of the one above it, which say where it goes. */
type Draft = { element: HTMLElement; id: string; before: string; added: boolean };

const session = 'hunter:copy-editor';
const root = document.querySelector<HTMLElement>('#copy-editor')!;
const field = '[data-copy]';
const paragraph = '[data-copy*=".story."]';
const editing = ['contenteditable', 'role', 'aria-label', 'aria-keyshortcuts'];
const find = (selector: string) => [...document.querySelectorAll<HTMLElement>(selector)];
const values = new Map<string, string>();
let draft: Draft | undefined;
let saving = false;
/** An update from another tab that arrived during a save. */
let missed: typeof copy | undefined;

// Keep other open pages in sync without replacing the passage being typed.
function refresh(data: typeof copy) {
  values.clear();
  for (const [name, value] of Object.entries(data.site)) values.set('site.' + name, value);
  for (const [slug, project] of Object.entries(data.projects)) {
    for (const [key, value] of Object.entries(project)) {
      if (Array.isArray(value)) value.forEach((text, index) => values.set(slug + '.story.' + index, text));
      else values.set(slug + '.' + key, String(value));
    }
  }
  renderCopy();
}

/** An empty paragraph with the same attributes, including the ones Astro's scoped styles need. */
function blankLike(element: HTMLElement) {
  const blank = element.cloneNode() as HTMLElement;
  for (const name of editing) blank.removeAttribute(name);
  return blank;
}

// Give the page as many paragraphs as the saved story. A new one doesn't count until it's saved.
function renderStory() {
  const saved = find(paragraph).filter(element => !(draft?.added && element === draft.element));
  if (!saved.length) return;
  const story = saved[0]!.dataset.copy!.replace(/\d+$/, '');
  let count = 0;
  while (values.has(story + count)) count++;
  while (saved.length < count) {
    const last = saved.at(-1)!;
    const next = blankLike(last);
    last.after(next);
    saved.push(next);
  }
  for (const extra of saved.splice(count)) if (extra !== draft?.element) extra.remove();
  saved.forEach((element, index) => { element.dataset.copy = story + index; });
}

function renderCopy() {
  renderStory();
  for (const element of find(field)) {
    const value = values.get(element.dataset.copy!);
    if (value === undefined) continue;
    if (element !== draft?.element && element.textContent !== value) element.textContent = value;
    if (element.matches('.stage h2')) {
      element.parentElement!.querySelector('a')!.ariaLabel = 'View project ' + value;
    }
    if (element.matches('.stage h1')) {
      document.title = value + ' | Hunter Becton';
      const visit = document.querySelector('.details a .sweep');
      if (visit) visit.textContent = 'Visit ' + value;
    }
    if (element.matches('.stage.page p')) {
      for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="description"], meta[property="og:description"]')) {
        meta.content = value;
      }
    }
    if (element.dataset.copy === 'site.email') {
      const button = document.querySelector<HTMLButtonElement>('#copy-email')!;
      element.setAttribute('href', 'mailto:' + value);
      button.querySelector('span')!.textContent = value;
      button.ariaLabel = 'Copy email address ' + value;
    }
  }
}

function start() {
  const button = (action: string) => root.querySelector<HTMLButtonElement>('[data-action="' + action + '"]')!;
  const open = button('open'), preview = button('preview'), minimize = button('minimize');
  const saveButton = button('save'), cancel = button('cancel'), add = button('add');
  const bar = root.querySelector('section')!;
  const status = bar.querySelector('[role="status"] span')!;
  const hint = bar.querySelector('small')!;
  const modifier = /Mac|iP(hone|ad|od)/.test(navigator.platform) ? '⌘' : 'Ctrl';
  let mode: Mode = 'minimized';

  function show(message = '', error = false) {
    root.dataset.mode = mode;
    root.toggleAttribute('data-error', error);
    open.hidden = mode !== 'minimized';
    bar.hidden = !open.hidden;
    preview.hidden = minimize.hidden = !!draft;
    preview.textContent = mode === 'preview' ? 'Edit copy' : 'Preview';
    saveButton.hidden = cancel.hidden = !draft;
    add.hidden = !draft?.element.matches(paragraph);
    saveButton.disabled = cancel.disabled = add.disabled = saving;
    status.textContent = message || (saving ? 'Saving…' : draft ? 'Editing copy' :
      mode === 'preview' ? 'Preview' : 'Click text to edit');
    hint.textContent = !draft || error || saving ? '' :
      draft.id.endsWith('.title') ? 'Shared project name' :
      draft.id.endsWith('.summary') ? 'Homepage and project page' :
      draft.id.includes('.story.') ? modifier + ' Enter adds a paragraph' :
      draft.id.startsWith('site.') ? 'Site copy' : 'Project copy';
  }

  function setMode(next: Mode) {
    mode = next;
    document.documentElement.toggleAttribute('data-editing', mode === 'edit');
    for (const element of find(field)) {
      if (mode === 'edit') element.tabIndex = 0;
      else element.removeAttribute('tabindex');
    }
    try {
      if (mode === 'minimized') sessionStorage.removeItem(session);
      else sessionStorage.setItem(session, mode);
    } catch { /* Editing also works with storage blocked. */ }
    show();
  }

  function begin(element: HTMLElement, click?: MouseEvent, above?: HTMLElement) {
    draft = { element, id: element.dataset.copy!, before: (above ?? element).textContent!, added: !!above };
    element.contentEditable = 'plaintext-only';
    element.setAttribute('role', 'textbox');
    element.setAttribute('aria-label', 'Edit copy');
    element.setAttribute('aria-keyshortcuts', 'Meta+S Control+S Escape');
    element.focus({ preventScroll: true });
    // An element that already had focus gets no caret when it becomes editable.
    window.getSelection()?.selectAllChildren(element);
    window.getSelection()?.collapseToEnd();
    if (click?.detail) {
      const caret = document.caretPositionFromPoint?.(click.clientX, click.clientY);
      if (caret && element.contains(caret.offsetNode))
        window.getSelection()?.collapse(caret.offsetNode, caret.offset);
    }
    show();
    const box = element.getBoundingClientRect();
    const controls = bar.getBoundingClientRect();
    const covered = box.top < controls.bottom && box.bottom > controls.top;
    // A new paragraph can open below the screen.
    if (covered || (above && box.bottom > innerHeight))
      element.scrollIntoView({ block: 'center', behavior: 'instant' });
    window.addEventListener('beforeunload', warn);
  }

  /** Close the draft and show the saved copy. `drop` takes the paragraph off the page. */
  function finish(message = '', data?: typeof copy, drop = false) {
    const { element } = draft!;
    const paragraphs = find(paragraph);
    const index = paragraphs.indexOf(element);
    for (const name of editing) element.removeAttribute(name);
    if (drop) element.remove();
    draft = undefined;
    window.removeEventListener('beforeunload', warn);
    if (data) refresh(data);
    else renderCopy();
    show(message);
    (drop ? paragraphs[index - 1] ?? paragraphs[1] : element)?.focus({ preventScroll: true });
  }

  function warn(event: BeforeUnloadEvent) {
    if (!draft || draft.element.textContent === (draft.added ? '' : draft.before)) return;
    event.preventDefault();
  }

  async function save(then?: () => void) {
    if (saving || !draft) return;
    const { element, id, before, added } = draft;
    const text = element.innerText.replace(/\s+/g, ' ').trim();
    const action = added ? 'add' : !text && element.matches(paragraph) ? 'remove' : undefined;
    let data: typeof copy | undefined;
    if (added ? text : text !== before) {
      saving = true;
      show();
      try {
        const response = await fetch('/__copy', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Copy-Editor': '1' },
          body: JSON.stringify({ id, before, text, action }),
        });
        const result = await response.text();
        if (!response.ok) {
          throw new Error([400, 409].includes(response.status) ? result : 'Could not save. Try again.');
        }
        data = JSON.parse(result);
      } catch (error) {
        saving = false;
        if (missed) refresh(missed);
        missed = undefined;
        show(error instanceof Error ? error.message : 'Could not save. Try again.', true);
        element.focus({ preventScroll: true });
        return;
      }
      saving = false;
      missed = undefined;
    }
    // A new paragraph that never got any text leaves without a save.
    finish(!data ? '' : action === 'remove' ? 'Paragraph removed' : 'Saved locally', data, !text);
    then?.();
  }

  function select(element: HTMLElement, event?: MouseEvent) {
    if (draft) void save(() => begin(element, event));
    else begin(element, event);
  }

  function addParagraph() {
    if (saving || !draft) return;
    const { element } = draft;
    if (!element.matches(paragraph)) {
      show('Only project stories can have more paragraphs. ' + modifier + ' S saves.', true);
      return;
    }
    // The new paragraph is already open, or this one is about to be removed.
    if (!element.innerText.trim()) return;
    void save(() => {
      const next = blankLike(element);
      element.after(next);
      begin(next, undefined, element);
    });
  }

  document.addEventListener('click', event => {
    if (mode !== 'edit' || !(event.target instanceof Element) || root.contains(event.target)) return;
    const element = event.target.closest<HTMLElement>(field);
    if (!element && !(draft && event.target.closest('a, button'))) return;
    event.preventDefault();
    event.stopPropagation();
    if (element && element !== draft?.element) select(element, event);
    if (!element) show('Save or cancel before leaving this edit.', true);
  }, true);

  document.addEventListener('keydown', event => {
    if (mode !== 'edit' || event.isComposing || !(event.target instanceof Element)) return;
    const command = (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey;
    const saves = command && event.key.toLowerCase() === 's';
    // In edit mode the browser's own Save dialog is never what you want.
    if (saves) event.preventDefault();
    if (draft && (saves || event.key === 'Escape' || (command && event.key === 'Enter'))) {
      event.preventDefault();
      event.stopPropagation();
      if (saving || event.repeat) return;
      if (event.key === 'Escape') finish('', undefined, draft.added);
      else if (saves) void save();
      else addParagraph();
      return;
    }
    if (event.key !== 'Enter') return;
    const target = event.target.closest<HTMLElement>(field);
    if (!target) return;
    event.preventDefault();
    if (target !== draft?.element) select(target);
  }, true);

  document.addEventListener('beforeinput', event => {
    if (draft && (saving || event.inputType === 'insertParagraph' || event.inputType === 'insertLineBreak'))
      event.preventDefault();
  });

  open.onclick = () => { setMode('edit'); preview.focus({ preventScroll: true }); };
  preview.onclick = () => setMode(mode === 'edit' ? 'preview' : 'edit');
  minimize.onclick = () => {
    const url = new URL(location.href);
    url.searchParams.delete('edit');
    history.replaceState(history.state, '', url);
    setMode('minimized');
    open.focus({ preventScroll: true });
  };
  cancel.onclick = () => finish('', undefined, draft?.added);
  add.onclick = addParagraph;
  saveButton.onclick = () => void save();

  let saved;
  try { saved = sessionStorage.getItem(session); } catch { /* Use the pencil or ?edit. */ }
  refresh(copy);
  setMode(new URLSearchParams(location.search).has('edit') ? 'edit' :
    saved === 'edit' || saved === 'preview' ? saved : 'minimized');
  root.hidden = false;
}

if (root && window.top === window && ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)) {
  start();
  if (import.meta.hot) {
    import.meta.hot.accept('../data/copy.json', updated => {
      if (!updated) return;
      // The save's own response is newer.
      if (saving) missed = updated.default;
      else refresh(updated.default);
    });
  }
}
