import { $$ } from './dom.ts';

/** Clipboard API where available (secure contexts), otherwise select the text and use execCommand. */
async function copyText(box: HTMLElement): Promise<boolean> {
  const text = box.textContent ?? '';
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const range = document.createRange();
    range.selectNodeContents(box);
    const sel = getSelection();
    sel?.removeAllRanges();
    sel?.addRange(range);
    return document.execCommand('copy');
  }
}

export function initCopyboxes(): void {
  for (const btn of $$('[data-copy]')) {
    const box = btn.parentElement?.querySelector<HTMLElement>('.cb-t');
    if (!box) continue;
    let timer = 0;
    btn.addEventListener('click', () => {
      void copyText(box).then((ok) => {
        if (!ok) return;
        btn.dataset.done = '1';
        clearTimeout(timer);
        timer = window.setTimeout(() => delete btn.dataset.done, 2000);
      });
    });
  }
}
