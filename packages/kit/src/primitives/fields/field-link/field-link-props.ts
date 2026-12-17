import type { Tone } from '#primitives/content/text';
import type { IconName } from '../../../symbols/icon-names';
import type { FieldGroupKitProps } from '../../kit-props';

type KitLink = FieldGroupKitProps<'FieldGroup.Link'>;

export type FieldLinkMarkData = Omit<
  NonNullable<KitLink['leadingMark']>,
  'icon'
> & {
  icon: IconName;
};

export type FieldLinkRowProps = Omit<KitLink, 'leadingMark'> & {
  // App rows can also draw the stock SVG glyphs the desktop Workbench uses.
  leadingMark?: FieldLinkMarkData;
  status?: { label: string; tone?: Tone };
  // Kit-only: names the page the link opens, so a Settings sidebar marks it selected when that is its `selected` page.
  href?: string;
  roomy?: boolean;
  wrapSubtitle?: boolean;
  // Kit-only: a small ring before the value drawing the share used. It is how the row looks, so it stays out of the Plugin contract.
  ring?: FieldLinkRing;
};

export interface FieldLinkRing {
  // 0 to 100.
  percent: number;
  // Danger turns the ring and the value red, for a share close to its end.
  tone?: 'danger';
}
