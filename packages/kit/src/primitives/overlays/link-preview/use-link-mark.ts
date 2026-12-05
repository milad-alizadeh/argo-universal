import { useContext, useEffect } from 'react';
import { LinkPreviewContext, type LinkMark } from './link-preview-context';

// The App keeps the mark current while the Link is drawn, independently of the preview.
export function useLinkMark(href: string): LinkMark | null {
  const marks = useContext(LinkPreviewContext)?.marks;
  const track = marks?.track;

  useEffect(() => track?.(href), [track, href]);

  return marks?.of.get(href) ?? null;
}
