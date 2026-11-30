import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";

import { captureWindowErrors, startLiveTranslator, translateTextNodes } from "./dom-mutations";

/**
 * Meta-tests: validan que el propio simulador SÍ detecta el fallo real. Sin esto
 * un simulador mal hecho daría "verde" siempre y la red de seguridad sería falsa.
 */

function Fragile({ pending }: { pending: boolean }) {
  return (
    <button>
      {pending ? (
        <i data-testid="spinner" />
      ) : (
        <>
          Guardar <b />
        </>
      )}
    </button>
  );
}

function Robust({ pending }: { pending: boolean }) {
  return (
    <button>
      {pending ? (
        <i data-testid="spinner" />
      ) : (
        <>
          <span>Guardar</span> <b />
        </>
      )}
    </button>
  );
}

describe("dom-mutations simulator", () => {
  it("wraps text nodes in <font> like the browser translator", () => {
    const { container } = render(<Robust pending={false} />);
    expect(translateTextNodes(container)).toBeGreaterThan(0);
    expect(container.querySelector("font")).not.toBeNull();
  });

  it("detects the real failure: bare text next to an element, removed after translation", () => {
    const { container, rerender } = render(<Fragile pending={false} />);
    const capture = captureWindowErrors();
    const stop = startLiveTranslator(container);

    // Según el punto del commit, React lo lanza directo o lo reporta en `window`.
    let thrown = "";
    try {
      rerender(<Fragile pending />);
    } catch (e) {
      thrown = String(e);
    }

    stop();
    capture.stop();
    expect([thrown, ...capture.errors].join(" ")).toMatch(/removeChild|not a child/i);
  });

  it("does not flag the robust pattern (text inside its own element)", () => {
    const { container, rerender } = render(<Robust pending={false} />);
    const capture = captureWindowErrors();
    const stop = startLiveTranslator(container);

    rerender(<Robust pending />);
    rerender(<Robust pending={false} />);

    stop();
    capture.stop();
    expect(capture.errors).toEqual([]);
    expect(container.querySelector("button")).not.toBeNull();
  });
});
