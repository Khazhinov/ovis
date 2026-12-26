export const FONT_FAMILY_MAX_CHARS = 200;

// what could close the declaration or the style element, escape, or hide in the value
const UNSAFE_CHARS = /[;{}<>\\\u0000-\u001f\u007f]/g;
const QUOTES = /["']/g;
// a name CSS reads unquoted: one identifier (non-ASCII letters included), no spaces
const IDENTIFIER = /^-?[A-Za-z_\u0080-￿][\w\u0080-￿-]*$/;
// unquoted, these are keywords rather than names and make the whole list invalid
const RESERVED = new Set(["inherit", "initial", "unset", "revert", "revert-layer", "default"]);

function normalizeName(raw: string): string {
  const trimmed = raw.trim();
  const quoted = trimmed.length >= 2 && (trimmed[0] === '"' || trimmed[0] === "'") && trimmed.at(-1) === trimmed[0];
  // a stray quote inside a name would end the CSS string early: it cannot be part of a name
  const name = (quoted ? trimmed.slice(1, -1) : trimmed).replace(QUOTES, "").replace(/\s+/g, " ").trim();
  if (name === "") return "";
  // a name the user quoted stays quoted: "monospace" is a font called monospace, not the generic
  return quoted || !IDENTIFIER.test(name) || RESERVED.has(name.toLowerCase()) ? `"${name}"` : name;
}

/**
 * A typed family list as a CSS `font-family` value: composed (NFC), unsafe characters dropped,
 * each name trimmed, empty ones removed, names CSS cannot read bare quoted. Names past the length
 * limit are dropped whole, so a cut never leaves an open quote. Anything that is not a string is
 * no list at all.
 */
export function sanitizeFontFamily(value: unknown): string {
  if (typeof value !== "string") return "";
  // composed: a name copied from a macOS file name can arrive decomposed (NFD), and the browser
  // matches family names as written, so it would miss the installed font and fall back silently
  const names = value.normalize("NFC").replace(UNSAFE_CHARS, "").split(",").map(normalizeName).filter((name) => name !== "");
  let family = "";
  for (const name of names) {
    const next = family === "" ? name : `${family}, ${name}`;
    if (next.length > FONT_FAMILY_MAX_CHARS) break;
    family = next;
  }
  return family;
}
