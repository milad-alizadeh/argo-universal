import { Redirect, useLocalSearchParams } from 'expo-router';
import {
  useEffect,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { ScreenNavigationEnabled } from '#primitives/scaffolds/screen';
import {
  hasPushedScreen,
  pushedContent,
  routePushedScreen,
  subscribePushedScreens,
} from './pushed-screen-store';

// The router's own not-found page, where any address no route answers goes.
const unknownAddress = '/+not-found';

/*
 * The route every pushed page uses, `/screen/[id]`, or `/sheet/[id]` for one presented as a sheet: the App's
 * `app/screen/[id].tsx` and `app/sheet/[id].tsx` and a story's `withStack` all render it. An id no opener has pushed (a link, a reload) names no page, so it goes where any unknown address goes.
 */
export function PushedScreenRoute(): ReactNode {
  const { id } = useLocalSearchParams<{ id: string }>();
  // Read once, as the page mounts: an opener that unmounts while its page leaves must not send the leaving page away.
  const [isPushed] = useState(() => hasPushedScreen(id));

  if (!isPushed) return <Redirect href={unknownAddress} />;

  return <PushedPage id={id} />;
}

function PushedPage({ id }: { id: string }): ReactNode {
  const content = useSyncExternalStore(subscribePushedScreens, () =>
    pushedContent(id),
  );

  useEffect(() => {
    routePushedScreen(id, true);

    return (): void => routePushedScreen(id, false);
  }, [id]);

  return <ScreenNavigationEnabled value>{content}</ScreenNavigationEnabled>;
}
