export interface HostedPlayerProps {
  // The video site's embedded player, already asked to play at once.
  embedUrl: string;
  // The page the link named, opened in the browser when the player cannot load.
  href: string;
}
