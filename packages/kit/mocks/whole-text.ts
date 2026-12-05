/*
 * A text matcher for `findByText` that finds text however it is split. Streamed Markdown draws each arriving run in a
 * span of its own (arriving-run.web.tsx), so a paragraph still fading in is several text nodes. Matches the innermost
 * element that holds the whole of `text`.
 */
export const wholeText =
  (text: string) =>
  (_content: string, element: Element | null): boolean =>
    element?.textContent === text &&
    ![...element.children].some((child) => child.textContent === text);
