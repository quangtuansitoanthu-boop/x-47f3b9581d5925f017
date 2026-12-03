const ALLOWED_COPY_SELECTOR = [
  'input',
  'textarea',
  '[contenteditable="true"]',
  '[contenteditable=""]',
  '[contenteditable="plaintext-only"]',
  '.reader-modal .reader-content',
  '.pdf-selectable-text',
  '.pdf-text-layer',
  '.source.admin-copy',
  '.guide-link-address',
  '.selectable-text',
].join(', ');

function toElement(node: EventTarget | Node | null | undefined): Element | null {
  if (!node) return null;
  if (typeof Element !== 'undefined' && node instanceof Element) return node;
  return (node as Node).parentElement ?? null;
}

export function isTextCopyAllowed(
  target: EventTarget | Node | null | undefined,
  selectionAnchor?: Node | null,
): boolean {
  const targetEl = toElement(target);
  if (targetEl?.closest(ALLOWED_COPY_SELECTOR)) return true;
  const anchorEl = toElement(selectionAnchor);
  if (anchorEl?.closest(ALLOWED_COPY_SELECTOR)) return true;
  return false;
}

export function installNativeSelectionGuard(doc: Document = document): () => void {
  const onCopy = (event: ClipboardEvent) => {
    const selectionAnchor = doc.getSelection?.()?.anchorNode ?? null;
    if (!isTextCopyAllowed(event.target, selectionAnchor)) {
      event.preventDefault();
    }
  };
  doc.addEventListener('copy', onCopy);
  return () => doc.removeEventListener('copy', onCopy);
}
