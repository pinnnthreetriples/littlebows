// What the checks of the source code share.

/** The code with every comment blanked (line ends kept), read in order so that a «/*» inside a line comment or a
 * string (e.g. `// wheel/*.ts`) does not open a block comment and hide the lines after it. */
export function stripComments(s: string): string {
  let out = "", i = 0;
  while (i < s.length) {
    const c = s[i], d = s[i + 1];
    if (c === "/" && d === "/") {
      while (i < s.length && s[i] !== "\n") i++;
    } else if (c === "/" && d === "*") {
      const end = s.indexOf("*/", i + 2), stop = end < 0 ? s.length : end + 2;
      out += s.slice(i, stop).replace(/[^\n]/g, "");
      i = stop;
    } else if (c === '"' || c === "'" || c === "`") {
      let j = i + 1;
      while (j < s.length && s[j] !== c && !(c !== "`" && s[j] === "\n")) j += s[j] === "\\" ? 2 : 1;
      out += s.slice(i, j + 1);
      i = j + 1;
    } else {
      out += c;
      i++;
    }
  }
  return out;
}
