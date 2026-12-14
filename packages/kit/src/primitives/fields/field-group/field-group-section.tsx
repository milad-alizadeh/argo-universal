import { FieldGroup as ExpoFieldGroup } from '@expo/ui';
import type { ReactElement, ReactNode } from 'react';
import { flattenedChildren } from '#kit/flattened-children';
import { useInMenu } from '#kit/list-place';
import { NativeText } from '#primitives/content/native-text';
import { expandInlinePickers } from '#primitives/fields/field-picker';
import type { FieldGroupKitProps } from '../../kit-props';
import { MenuSection } from './field-group-menu';
import { sectionRows } from './field-group-rows';
import { SectionHeading } from './field-group-section-heading';
import { markedSection } from './field-group-section-mark';

export type FieldGroupSectionProps =
  FieldGroupKitProps<'FieldGroup.Section'> & {
    /*
     * Each child is ONE row: the Section frames it at the row height and draws a separator between it and the next. A
     * component that renders several rows and is passed as a single child is therefore one row to the Section: its rows
     * share one frame, pack at their text's height and get no separators. Nothing warns, because a child's type does not
     * say how many rows it draws. To render several, make each its own child: a keyed list, or a Fragment, which opens in
     * place.
     *
     *   <FieldGroup.Section>
     *     {values.map((value) => (
     *       <FieldGroup.Value key={value.id} title={value.title} value={value.text} />
     *     ))}
     *   </FieldGroup.Section>
     *
     * A component that draws exactly one row (TextRow around a hook, say) is fine.
     */
    children?: ReactNode;
  };

/*
 * Expo UI's FieldGroup.Section, its title and subtitle in its header slot and its footer in its footer slot. Each
 * child is one row; see `children` on FieldGroupSectionProps.
 */
export function FieldGroupSection(props: FieldGroupSectionProps): ReactElement {
  const inMenu = useInMenu();

  return inMenu ? <MenuSection {...props} /> : sectionElement(props);
}

markedSection(FieldGroupSection);

export function sectionElement(props: FieldGroupSectionProps): ReactElement {
  return (
    <ExpoFieldGroup.Section>
      {sectionHeader(props)}
      {sectionRows(expandInlinePickers(flattenedChildren(props.children)))}
      {sectionFooter(props.footer)}
    </ExpoFieldGroup.Section>
  );
}

// Called, not rendered: Expo finds the header and footer slots by element type.
function sectionHeader(props: FieldGroupSectionProps): ReactNode {
  if (!props.title && !props.subtitle) return null;

  return (
    <ExpoFieldGroup.SectionHeader>
      <SectionHeading title={props.title} subtitle={props.subtitle} />
    </ExpoFieldGroup.SectionHeader>
  );
}

function sectionFooter(footer: string | undefined): ReactNode {
  if (!footer) return null;

  return (
    <ExpoFieldGroup.SectionFooter>
      <NativeText role="secondary" tone="muted">
        {footer}
      </NativeText>
    </ExpoFieldGroup.SectionFooter>
  );
}
