import { isNativeAndroid } from './runtime';

function isEditableElement(el: Element | null): el is HTMLElement {
  if (!el || !(el instanceof HTMLElement)) return false;
  const tag = el.tagName.toLowerCase();
  if (tag === 'input' || tag === 'textarea' || tag === 'select') {
    return true;
  }
  return el.isContentEditable;
}

function setKeyboardOpenDataset(open: boolean): void {
  if (typeof document === 'undefined') return;
  document.documentElement.dataset.keyboardOpen = open ? 'true' : 'false';
}

function scrollActiveFieldIntoView(): void {
  if (typeof document === 'undefined') return;
  const active = document.activeElement;
  if (!isEditableElement(active)) return;
  try {
    active.scrollIntoView({ block: 'center', behavior: 'smooth' });
  } catch {
    active.scrollIntoView();
  }
}

/**
 * Wires `@capacitor/keyboard` show/hide events on Native Android so:
 * - Mobile bottom navigation hides while the IME is visible (`data-keyboard-open="true"`).
 * - Focused inputs scroll smoothly into view above the keyboard.
 * Safe no-op on Web/SSR.
 */
export async function attachKeyboardListeners(): Promise<() => void> {
  if (!isNativeAndroid() || typeof document === 'undefined') {
    return () => {};
  }

  setKeyboardOpenDataset(false);

  let disposed = false;
  let scrollTimer: ReturnType<typeof setTimeout> | null = null;
  const removers: Array<() => Promise<void> | void> = [];

  const cleanup = () => {
    disposed = true;
    if (scrollTimer !== null) {
      clearTimeout(scrollTimer);
      scrollTimer = null;
    }
    setKeyboardOpenDataset(false);
    while (removers.length > 0) {
      const remove = removers.pop();
      if (!remove) continue;
      try {
        void remove();
      } catch {
        // Ignore teardown errors
      }
    }
  };

  try {
    const { Keyboard } = await import('@capacitor/keyboard');
    if (disposed) {
      cleanup();
      return () => {};
    }

    const showHandle = await Keyboard.addListener('keyboardWillShow', () => {
      if (disposed) return;
      setKeyboardOpenDataset(true);
      if (scrollTimer !== null) clearTimeout(scrollTimer);
      scrollTimer = setTimeout(() => {
        scrollTimer = null;
        scrollActiveFieldIntoView();
      }, 120);
    });
    if (disposed) {
      void showHandle.remove();
      cleanup();
      return () => {};
    }
    removers.push(() => showHandle.remove());

    const hideHandle = await Keyboard.addListener('keyboardWillHide', () => {
      if (disposed) return;
      if (scrollTimer !== null) {
        clearTimeout(scrollTimer);
        scrollTimer = null;
      }
      setKeyboardOpenDataset(false);
    });
    if (disposed) {
      void hideHandle.remove();
      cleanup();
      return () => {};
    }
    removers.push(() => hideHandle.remove());
  } catch {
    cleanup();
    return () => {
      setKeyboardOpenDataset(false);
    };
  }

  return cleanup;
}
