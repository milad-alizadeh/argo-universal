import type { ReactElement } from 'react';
import { View } from 'react-native';
import { ColumnScope } from '#kit/content-column/content-column';
import { ScreenScrollContext } from '#kit/screen-scroll';
import {
  SelectionModeScope,
  useClaimedSelectionMode,
} from '#kit/selection-mode';
import { ActionShortcutScope } from '#primitives/actions/action';
import { SvgBudget } from '#primitives/visual';
import { ScreenAccessory } from './screen-accessory';
import { ScreenAside, ScreenLead, useAsideFrame } from './screen-aside';
import type { AsideLayout, AsidePlace } from './screen-aside-place';
import { ScreenBody } from './screen-body';
import { ScreenColumnEdgesContext } from './screen-column';
import { ScreenFooterFrame } from './screen-footer';
import { ScreenHeadingBody } from './screen-heading-row';
import { ListColumnScreen } from './screen-list-column-screen';
import { ScreenNavigation } from './screen-navigation';
import { PageOptionsSheet } from './screen-page-options';
import type { ScreenHeaderPlanned, ScreenProps } from './screen-props';
import { ShortcutAnchors } from './screen-shortcut-anchors';
import { useHeaderDrawing } from './use-header-drawing';
import { useScreenInsets } from './use-screen-insets';

// Search text is always the caller's: an App's state, or a Plugin's field in Plugin controls.
export function Screen(props: ScreenProps): ReactElement {
  return (
    <SvgBudget>
      <ActionShortcutScope>
        <ColumnScope>
          <ScreenSurface {...props} />
        </ColumnScope>
      </ActionShortcutScope>
    </SvgBudget>
  );
}

// A List below may select, and then its header replaces this Screen's (ADR-0043).
function ScreenSurface(props: ScreenProps): ReactElement {
  return (
    <SelectionModeScope>
      <ScreenHeaderSource {...props} />
    </SelectionModeScope>
  );
}

// The header draws where its plan says (header-site.ts); each site's adapter only draws.
function ScreenHeaderSource(props: ScreenProps): ReactElement {
  const header = useHeaderDrawing(props, 'screen', useClaimedSelectionMode());
  const drawing = { ...props, ...header };

  if (header.plan.site === 'list column')
    return <ListColumnScreen {...drawing} />;

  return <ScreenDrawing {...drawing} />;
}

// The heading, then the body with the aside's rows over it and the footer under it, beside the aside's column.
function ScreenFrame(
  props: ScreenHeaderPlanned & { place: AsidePlace },
): ReactElement {
  return (
    <ScreenAside aside={props.aside} width={props.width} place={props.place}>
      {props.plan.site === 'heading' ? <ScreenHeadingBody {...props} /> : null}
      <ScreenFooterFrame footer={props.footer} width={props.width}>
        <ScreenLead width={props.width} />
        <ScreenBody {...props} />
      </ScreenFooterFrame>
    </ScreenAside>
  );
}

const drawingClass =
  'min-h-0 flex-1 bg-content wide:mt-frame-inset web:bg-transparent ios:bg-transparent';

// Web: the window paints the content colour, so the sidebar's shadow falls on it uncovered. iOS: the stack paints it, as a painted view here would hide the list from the large title.
function ScreenDrawing(props: ScreenHeaderPlanned): ReactElement {
  const aside = useAsideFrame(props.width);
  const { style, claim } = useScreenInsets(props);

  return (
    <View
      testID={props.testID}
      onLayout={aside.onLayout}
      className={drawingClass}
      style={style}
    >
      <ShortcutAnchors anchors={props.declaration.anchors} />
      <ScreenScrollContext value={claim}>
        <ScreenColumns {...props} layout={aside} />
      </ScreenScrollContext>
      <ScreenEnd {...props} />
    </View>
  );
}

// The frame, with the column where the aside leaves it.
function ScreenColumns({
  layout,
  ...props
}: ScreenHeaderPlanned & { layout: AsideLayout }): ReactElement {
  const edges = layout.column ?? null;

  return (
    <ScreenColumnEdgesContext value={edges}>
      <ScreenFrame {...props} place={layout.place} />
    </ScreenColumnEdgesContext>
  );
}

/*
 * After the body: iOS's docked search is a native view, and UIKit's large title only finds a scroll view that comes
 * first. A navigator's header only opens the page's options, so their sheet draws here, inside the Screen's tree.
 */
function ScreenEnd(props: ScreenHeaderPlanned): ReactElement {
  return (
    <>
      <ScreenNavigation {...props} />
      <ScreenAccessory {...props} />
      <PageOptionsSheet options={props.pageOptions} />
    </>
  );
}
