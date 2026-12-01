// Quotes the opening sentence of a case study's own "Problem" section, so the
// project index shows the engineering question without restating it by hand.
export function problemStatement(body = ""): string | undefined {
  const section = body.match(/^## (?:Problem|Problema)[ \t]*\r?\n+([\s\S]*?)(?:\r?\n\s*\r?\n|\r?\n## |$)/m);
  const paragraph = section?.[1].replace(/\s+/g, " ").trim();
  if (!paragraph) return undefined;
  return paragraph.match(/^.+?[.!?](?=\s+[\p{Lu}"“`]|$)/u)?.[0] ?? paragraph;
}

// Splits inline Markdown code spans so they can be rendered as <code>.
export function inlineCode(text: string) {
  return text.split("`").map((value, index) => ({ value, code: index % 2 === 1 }));
}
