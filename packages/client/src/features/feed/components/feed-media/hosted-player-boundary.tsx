import { Component, type ReactNode, useEffect } from 'react';
import { Linking } from 'react-native';

// Opens the video's page in the browser instead, once.
function OpenInBrowser({ href }: { href: string }): null {
  useEffect(() => {
    void Linking.openURL(href);
  }, [href]);

  return null;
}

interface Props {
  // The video's page, which the browser plays when the app cannot.
  href: string;
  children: ReactNode;
}

interface State {
  // Set once the player has thrown.
  broken?: true;
}

/*
 * A build of the app made before the WebView library came cannot draw a video site's player; the browser plays the
 * link instead, and a video of the Server's own plays as ever.
 */
export class HostedPlayerBoundary extends Component<Props, State> {
  public override state: State = {};
  public static getDerivedStateFromError(): State {
    return { broken: true };
  }
  public override render(): ReactNode {
    const { href, children } = this.props;

    if (!this.state.broken) return children;

    return <OpenInBrowser href={href} />;
  }
}
