import { describe, expect, it } from 'vitest';
import {
  markdownAfterPasting,
  marksAfterPasting,
  roundTripWithPasteCleanUp,
} from './rich-textarea-headless.mocks';

// Lexical draws underline as a theme class, so only the editor's text nodes show it is gone.
const pastedMarks = [
  { pasted: 'underline', html: '<u>under</u>', marks: [[]] },
  {
    pasted: 'a case change',
    html: '<span style="text-transform: uppercase">loud</span>',
    marks: [[]],
  },
  {
    pasted: 'bold underline',
    html: '<b><u>both</u></b>',
    marks: [['bold']],
  },
];

describe('RichTextarea paste', () => {
  it.each(pastedMarks)(
    'keeps only markdown marks from pasted $pasted',
    ({ html, marks }) => {
      expect(marksAfterPasting(html)).toEqual(marks);
    },
  );

  // Only a paste loses links Argo does not follow; a typed or restored draft keeps them.
  it.each([
    '[docs](./README.md)',
    '[a](#top)',
    '[files](sftp://argo.dev/files)',
  ])('keeps the relative or other link %s in a draft', (markdown) => {
    expect(roundTripWithPasteCleanUp(markdown)).toBe(markdown);
  });

  it('merges pasted per-line monospace divs into one code block', () => {
    const html = [
      `<div style="font-family: ui-monospace, monospace; white-space: pre;">  outlineStyle: 'solid',</div>`,
      `<div style="font-family: ui-monospace, monospace; white-space: pre;">  outlineWidth: 0,</div>`,
      `<div style="font-family: ui-monospace, monospace; white-space: pre;">  outlineColor: 'transparent',</div>`,
    ].join('');

    expect(markdownAfterPasting(html)).toBe(
      [
        '```',
        "  outlineStyle: 'solid',",
        '  outlineWidth: 0,',
        "  outlineColor: 'transparent',",
        '```',
      ].join('\n'),
    );
  });

  it('preserves blank lines when merging pasted per-line code blocks', () => {
    const html = [
      `<div style="font-family: monospace;">const a = 1;</div>`,
      `<div style="font-family: monospace;"><br></div>`,
      `<div style="font-family: monospace;">const b = 2;</div>`,
    ].join('');

    expect(markdownAfterPasting(html)).toBe(
      ['```', 'const a = 1;', '', 'const b = 2;', '```'].join('\n'),
    );
  });
});
