import { isStockIconName } from '@repo/contracts/kit-symbols';
import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { flattenedChildren } from '#kit/flattened-children';
import { Icon } from '#primitives/content/icon';
import { isFieldGroupSection } from '#primitives/fields/field-group';
import { FieldLink } from '#primitives/fields/field-link';
import {
  isFieldPicker,
  type FieldPickerSingle,
} from '#primitives/fields/field-picker';
import { RowFrame } from '#primitives/fields/field-row';
import { ListSection } from '#primitives/lists/list';
import { ListItem } from '#primitives/lists/list-item';
import { Menu } from '#primitives/overlays/menu';

/*
 * The wide web sidebar keeps single-choice Pickers and page Links in one titled group, so Theme and This Device read
 * as part of the list above them. Other last sections use the list footer.
 */
function sidebarChoice(section: ReactNode): ReactElement | undefined {
  if (!isFieldGroupSection(section)) return undefined;

  const rows = flattenedChildren(section.props.children);

  if (!rows.every(isSidebarRow)) return undefined;

  return (
    <ListSection key={section.key} title={section.props.title}>
      {rows.map((row) =>
        isSinglePicker(row) ? (
          <ChoiceRow key={row.key} {...row.props} />
        ) : (
          <RowFrame key={row.key} flush>
            {row}
          </RowFrame>
        ),
      )}
    </ListSection>
  );
}

const isSinglePicker = (
  node: ReactNode,
): node is ReactElement<FieldPickerSingle> =>
  isFieldPicker(node) && node.props.multiple !== true;

const isSidebarRow = (node: ReactNode): node is ReactElement =>
  isSinglePicker(node) || (isValidElement(node) && node.type === FieldLink);

const ChoiceRow = (props: FieldPickerSingle): ReactElement => (
  <Menu
    accessibilityLabel={props.title}
    disabled={props.disabled}
    value={props.value}
    options={props.options}
    onValueChange={props.onValueChange}
    trigger={choiceTrigger(props)}
  />
);

/*
 * The row names the Picker and shows its choice; the menu's trigger hands it its press, so it is a button. It is the
 * ListItem element itself, not a component around one, so the trigger's handlers and ref reach the row.
 */
function choiceTrigger(props: FieldPickerSingle): ReactElement {
  const chosen = props.options.find((option) => option.value === props.value);

  return (
    <ListItem
      role="button"
      accessibilityLabel={props.title}
      title={props.title}
      leading={leadingIcon(props.leading)}
      value={chosen?.label}
      trailing={<Icon name="chevron-up-down" className="text-tertiary" />}
      disabled={props.disabled}
    />
  );
}

const leadingIcon = (icon: FieldPickerSingle['leading']): ReactNode =>
  icon && isStockIconName(icon) ? <Icon name={icon} /> : undefined;

export function sidebarChoices(sections: ReactNode): ReactNode[] | undefined {
  const choices = flattenedChildren(sections)
    .map(sidebarChoice)
    .filter(Boolean);

  return choices.length ? choices : undefined;
}

export function sidebarRemainder(sections: ReactNode): ReactNode {
  const remaining = flattenedChildren(sections).filter(
    (section) => !sidebarChoice(section),
  );

  return remaining.length ? remaining : undefined;
}
