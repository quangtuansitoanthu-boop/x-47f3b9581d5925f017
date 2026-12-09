/** Visual line wrappers add no characters to the saved draft. Native Enter does. */
export function richCopyText(root: Node): string {
  return serializeCopyText(root, 0);
}

// Offset dùng cùng quy tắc xuống dòng với bản nháp, không tạo bản sao DOM từng prefix.
function serializeCopyText(root: Node, offset: number, visit?: (node: Node, offset: number) => void): string {
  visit?.(root, offset);
  if (root.nodeType === 3) return root.textContent ?? '';
  if (root instanceof HTMLBRElement) {
    if (root.hasAttribute('data-copy-placeholder')) return '';
    const block = root.parentElement?.closest('div, p');
    const soleInEmptyBlock = Boolean(block && (block.textContent ?? '') === '' && block.querySelectorAll('br').length === 1)
      || (root.parentElement instanceof HTMLElement && /^(DIV|P)$/.test(root.parentElement.tagName) && root.parentElement.childNodes.length === 1);
    return soleInEmptyBlock ? '' : '\n';
  }
  let text = '';
  let hasPreviousBlock = false;
  let previousNativeParagraph = false, previousEmptyParagraph = false;
  let previousCopyLine: string | null = null;
  for (const child of root.childNodes) {
    const isBlock = child instanceof HTMLElement && /^(DIV|P)$/.test(child.tagName);
    const copyLine = isBlock ? child.getAttribute('data-copy-line') : null;
    const explicitBreak = isBlock && child.hasAttribute('data-copy-break');
    // Duplicate data-copy-line nodes occur when WebView Enter clones a formatted line wrapper.
    const nativeParagraph = isBlock && (copyLine === null || copyLine === previousCopyLine || explicitBreak);
    // An empty native paragraph still occupies a line. Its separator must not
    // absorb the next paragraph, including a leading or trailing blank line.
    if (((explicitBreak && hasPreviousBlock)
      || (nativeParagraph && (text || previousNativeParagraph)))
      && (!text.endsWith('\n') || previousEmptyParagraph)) {
      text += '\n';
    }
    const childText = serializeCopyText(child, offset + text.length, visit);
    text += childText;
    if (isBlock) hasPreviousBlock = true;
    previousNativeParagraph = nativeParagraph;
    previousEmptyParagraph = nativeParagraph && childText === '';
    if (copyLine !== null) previousCopyLine = copyLine;
  }
  return text;
}

export function richCopySelection(root: HTMLElement): [number, number] | null {
  const selection = window.getSelection();
  if (!selection?.rangeCount || !root.contains(selection.anchorNode) || !root.contains(selection.focusNode)) return null;
  const range = selection.getRangeAt(0);
  const offset = (node: Node, end: number) => {
    const prefix = document.createRange(); prefix.selectNodeContents(root); prefix.setEnd(node, end);
    return richCopyText(prefix.cloneContents()).length;
  };
  const start = offset(range.startContainer, range.startOffset);
  return [start, range.collapsed ? start : offset(range.endContainer, range.endOffset)];
}

export function setRichCopySelection(root: HTMLElement, start: number, end: number): void {
  const bound = (offset: number) => Math.max(0, Number.isFinite(offset) ? Math.trunc(offset) : 0);
  start = bound(start); end = Math.max(start, bound(end));
  type Point = [Node, number];
  let first: Point | undefined, last: Point | undefined;
  serializeCopyText(root, 0, (node, offset) => {
    if (first && last) return;
    if (node.nodeType === 3) {
      const content = node.textContent ?? '';
      const point = (position: number): Point => {
        if (position === offset + content.length && /\n[ \t]*$/u.test(content)) {
          const nextParagraph = node.parentElement?.closest('[data-copy-line]')?.nextElementSibling;
          const nextText = nextParagraph?.querySelector('[data-copy-paragraph-start]')?.firstChild;
          if (nextText) return [nextText, 0];
          if (nextParagraph?.querySelector('br[data-copy-placeholder]')) return [nextParagraph, 0];
          if (nextParagraph) {
            const firstText = document.createTreeWalker(nextParagraph, NodeFilter.SHOW_TEXT).nextNode();
            return firstText ? [firstText, 0] : [nextParagraph, 0];
          }
        }
        return [node, position - offset];
      };
      if (!first && start >= offset && start <= offset + content.length) first = point(start);
      if (!last && end >= offset && end <= offset + content.length) last = start === end && first ? first : point(end);
    } else if (node !== root && ((start === offset && !first) || (end === offset && !last))) {
      let point: Point | undefined;
      if (node instanceof HTMLElement && /^(DIV|P)$/.test(node.tagName)
        && (node.hasAttribute('data-copy-break') || node.querySelector(':scope > br[data-copy-placeholder]'))) {
        const firstText = document.createTreeWalker(node, NodeFilter.SHOW_TEXT).nextNode();
        point = firstText ? [firstText, 0] : [node, 0];
      } else if (node instanceof HTMLBRElement && !node.hasAttribute('data-copy-placeholder')) {
        point = [node.parentNode!, Array.prototype.indexOf.call(node.parentNode!.childNodes, node)];
      }
      if (point) {
        if (!first && start === offset) first = point;
        if (!last && end === offset) last = start === end && first ? first : point;
      }
    }
  });
  const fallback: Point = [root, root.childNodes.length];
  const range = document.createRange();
  range.setStart(...(first ?? fallback)); range.setEnd(...(last ?? fallback));
  const selection = window.getSelection(); selection?.removeAllRanges(); selection?.addRange(range);
}
