import { describe, it, expect } from "vitest";
import ts from "typescript";

/**
 * Guard estático: en un condicional de JSX, ni el texto suelto puede alternar con
 * un elemento, ni un fragmento puede mezclar texto suelto con otros nodos. Si un
 * traductor del navegador envuelve ese texto en `<font>`, React ya no puede
 * quitarlo y lanza `removeChild`, tumbando la app. Solución: el texto va en su
 * propio `<span>`.
 *
 * Mal:   {pending ? <Spinner /> : "Guardar"}
 *        {pending ? <Spinner /> : <>Guardar <Icon /></>}
 * Bien:  {pending ? <Spinner /> : <span>Guardar</span>}
 *        {pending ? <Spinner /> : <><span>Guardar</span> <Icon /></>}
 */

// Todos los .tsx de producción (sin tests), leídos como texto por Vite: así no
// hace falta `node:fs` ni `@types/node`.
const sources = import.meta.glob<string>(["../**/*.tsx", "!../**/*.test.tsx"], {
  query: "?raw",
  import: "default",
  eager: true,
});

const unwrap = (n: ts.Expression): ts.Expression =>
  ts.isParenthesizedExpression(n) ? unwrap(n.expression) : n;

const isBareText = (n: ts.Node) =>
  ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n) || ts.isTemplateExpression(n);

const isNode = (n: ts.Node) =>
  ts.isJsxElement(n) || ts.isJsxSelfClosingElement(n) || ts.isJsxFragment(n);

/** Fragmento con texto suelto junto a otros hijos. */
function fragmentMixesText(n: ts.Node): boolean {
  if (!ts.isJsxFragment(n)) {
    return false;
  }
  const hasText = n.children.some((c) => ts.isJsxText(c) && c.text.trim() !== "");
  const hasOther = n.children.some(
    (c) => ts.isJsxElement(c) || ts.isJsxSelfClosingElement(c) || ts.isJsxExpression(c),
  );
  return hasText && hasOther;
}

function findViolations(file: string, text: string): string[] {
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const found: string[] = [];

  const visit = (n: ts.Node) => {
    if (ts.isConditionalExpression(n) && ts.isJsxExpression(n.parent)) {
      const a = unwrap(n.whenTrue);
      const b = unwrap(n.whenFalse);
      const textVsNode =
        (isBareText(a) && isNode(b)) ||
        (isBareText(b) && isNode(a)) ||
        // Una rama es un texto/expresión de cadena y la otra un elemento.
        (isBareText(a) && ts.isJsxFragment(b)) ||
        (isBareText(b) && ts.isJsxFragment(a));
      if (textVsNode || fragmentMixesText(a) || fragmentMixesText(b)) {
        const { line } = sf.getLineAndCharacterOfPosition(n.getStart());
        found.push(`${file.replace("../", "")}:${String(line + 1)}`);
      }
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return found;
}

describe("bare text in JSX conditionals (browser-translation safe)", () => {
  it("has no conditional that swaps bare text with an element", () => {
    expect(Object.keys(sources).length).toBeGreaterThan(50); // el glob sí encontró el código
    const violations = Object.entries(sources).flatMap(([file, text]) =>
      findViolations(file, text),
    );
    expect(violations, "Envuelve el texto en un <span> (ver el comentario de este test).").toEqual(
      [],
    );
  });

  it("the detector itself flags the known-bad pattern", () => {
    const bad = `const x = <b>{p ? <Spinner /> : "Guardar"}</b>;
                 const y = <b>{p ? <Spinner /> : <>Guardar <Icon /></>}</b>;`;
    const sf = ts.createSourceFile("x.tsx", bad, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    let count = 0;
    const visit = (n: ts.Node) => {
      if (ts.isConditionalExpression(n)) {
        const a = unwrap(n.whenTrue);
        const b = unwrap(n.whenFalse);
        if ((isBareText(b) && isNode(a)) || fragmentMixesText(b)) {
          count += 1;
        }
      }
      ts.forEachChild(n, visit);
    };
    visit(sf);
    expect(count).toBe(2);
  });
});
