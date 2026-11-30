import { expect } from "vitest";

/**
 * Utilidades para simular agentes externos que reescriben el DOM de la página
 * (traductor de Chrome, extensiones, etc.) y comprobar que React no se rompe.
 *
 * Contexto: Google Translate reemplaza cada nodo de texto por `<font>…</font>`.
 * React conserva la referencia al nodo original, y cuando después intenta
 * quitarlo lanza `NotFoundError: removeChild`, que desmonta TODA la app.
 */

/** Reemplaza cada nodo de texto con contenido por `<font>texto</font>`. */
export function translateTextNodes(root: Node): number {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const texts: Text[] = [];
  while (walker.nextNode()) {
    const node = walker.currentNode as Text;
    if (node.nodeValue?.trim() && node.parentElement?.tagName !== "FONT") {
      texts.push(node);
    }
  }
  for (const node of texts) {
    const font = document.createElement("font");
    font.textContent = node.nodeValue;
    node.parentNode?.replaceChild(font, node);
  }
  return texts.length;
}

/**
 * Traductor "en vivo": traduce lo que hay ahora y vuelve a traducir cada nodo
 * de texto nuevo que React vaya montando (como hace Chrome mientras navegas).
 * Devuelve la función que lo detiene.
 */
export function startLiveTranslator(root: Node): () => void {
  translateTextNodes(root);
  const observer = new MutationObserver(() => {
    translateTextNodes(root);
  });
  observer.observe(root, { childList: true, subtree: true });
  return () => {
    observer.disconnect();
  };
}

/**
 * React reporta los fallos de commit como evento `error` de la ventana (no como
 * excepción de `fireEvent`), por eso hay que capturarlos explícitamente.
 */
export function captureWindowErrors() {
  const errors: string[] = [];
  const onError = (e: ErrorEvent) => {
    errors.push(e.message);
    e.preventDefault();
  };
  window.addEventListener("error", onError);
  return {
    errors,
    stop: () => {
      window.removeEventListener("error", onError);
    },
  };
}

/**
 * Ejecuta `body` con un traductor en vivo activo sobre `root` y exige que no
 * se haya producido ningún error de DOM (p. ej. `removeChild`).
 */
export async function underBrowserTranslation(
  root: HTMLElement,
  body: () => Promise<void> | void,
): Promise<void> {
  const capture = captureWindowErrors();
  const stop = startLiveTranslator(root);
  try {
    await body();
  } finally {
    stop();
    capture.stop();
  }
  expect(capture.errors).toEqual([]);
}

/** Promesa controlable desde el test, para mantener visible el estado "cargando". */
export function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}
