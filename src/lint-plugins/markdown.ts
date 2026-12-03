const FENCE = /^ {0,3}(?<fence>`{3,}|~{3,})/u;

// The lines of a Markdown document outside fenced code blocks, in order. A fence closes only on a
// marker of the same character that is at least as long as the one that opened it. A heading, an
// import, or a list entry inside a fence is an example, not part of the document's structure.
export function linesOutsideFences(markdown: string): string[] {
  const lines: string[] = [];
  let fence: string | undefined;
  for (const line of markdown.split("\n")) {
    const marker = FENCE.exec(line)?.groups?.["fence"];
    if (fence === undefined && marker !== undefined) {
      fence = marker;
    } else if (fence !== undefined) {
      if (marker !== undefined && marker[0] === fence[0] && marker.length >= fence.length) {
        fence = undefined;
      }
    } else {
      lines.push(line);
    }
  }
  return lines;
}
