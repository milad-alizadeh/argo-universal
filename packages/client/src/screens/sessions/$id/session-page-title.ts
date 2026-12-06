import type {
  SessionDetailViewProps,
  SessionHeaderPage,
} from './session-detail-view';

// While its Feed opens, a Session page carries the title its Sessions list row drew, so the header is titled at once.
export const withListedTitle = (
  props: SessionDetailViewProps,
  title?: string,
): SessionDetailViewProps =>
  props.state === 'opening' && title !== undefined
    ? { ...props, title }
    : props;

// The Session's own title once it is open; until then the list's, or "Session" for one no list drew, such as a link.
export const sessionPageTitle = (
  props: SessionDetailViewProps | SessionHeaderPage,
): string => {
  if (props.state === 'open') return props.header.title;

  return (props.state === 'opening' && props.title) || 'Session';
};
