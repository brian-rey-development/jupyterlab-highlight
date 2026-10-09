/* Same pattern as the markdown viewer's `removeFrontMatter` in
   @jupyterlab/markdownviewer, including its unescaped dots, so offsets
   line up with what the viewer actually renders. */
const FRONT_MATTER = /^---\n[^]*?\n(---|...)\n/;

/** Length of the YAML front matter the markdown viewer hides, or 0. */
export function frontMatterLength(source: string): number {
  return FRONT_MATTER.exec(source)?.[0].length ?? 0;
}

/**
 * Offset at which `rendered` sits inside `text`: 0 when they are equal,
 * the front matter length when only front matter was hidden, null when the
 * text changed since it was rendered.
 */
export function renderedOffset(text: string, rendered: string): number | null {
  if (text === rendered) {
    return 0;
  }
  const length = frontMatterLength(text);
  return length > 0 && text.slice(length) === rendered ? length : null;
}
