import { describe, it, expect } from "vitest";
import html from "../../index.html?raw";

/**
 * La interfaz es solo en español. Si `index.html` vuelve a declarar otro idioma
 * (o pierde las marcas de "no traducir"), Chrome ofrece/aplica traducción
 * automática, reescribe el DOM y React falla con `removeChild`
 * (incidente: portal del cliente, `/portal/entrar`).
 */
describe("index.html", () => {
  it("declares Spanish as the page language", () => {
    expect(html).toMatch(/<html[^>]*\blang="es"/);
  });

  it("opts the whole app out of browser auto-translation", () => {
    expect(html).toMatch(/<html[^>]*\btranslate="no"/);
    expect(html).toMatch(/<meta\s+name="google"\s+content="notranslate"/);
  });
});
