/** What matters most in rules text: damage, the defense it attacks, and what it does to you. */
const KEYWORDS = new RegExp(
  [
    String.raw`(?:\bongoing )?(?:\d+d\d+(?:[+-]\d+)? |\b\d+ )?(?:\b(?:cold|fire|lightning|necrotic|psychic|radiant|thunder) )?\bdamage\b`,
    String.raw`(?<=\bvs )(?:AC|Fortitude|Reflex|Will)\b`,
    String.raw`\b(?:knock prone|prone|marked|slowed|immobilized|can't shift|dazed|blinded|weakened|bloodied|combat advantage)\b`,
    String.raw`\b(?:push(?:es)?|pull) \d+\b`,
    String.raw`\b(?:erupts|minion|save ends)\b`,
    String.raw`[+-]\d+ to (?:attack rolls|all defenses|AC|hit)\b`,
  ].join("|"),
  "gi",
);

/** Splits a text at its keywords. Odd positions are the keywords. */
export function splitKeywords(text: string): string[] {
  const parts: string[] = [];
  let from = 0;
  for (const match of text.matchAll(KEYWORDS)) {
    parts.push(text.slice(from, match.index), match[0]);
    from = match.index + match[0].length;
  }
  return [...parts, text.slice(from)];
}

/** Make the keywords in an element's text bold. */
export function boldKeywords(node: HTMLElement): void {
  node.replaceChildren(...splitKeywords(node.textContent ?? "").map((text, i) => {
    if (i % 2 === 0) return text;
    const bold = document.createElement("b");
    bold.textContent = text;
    return bold;
  }));
}
