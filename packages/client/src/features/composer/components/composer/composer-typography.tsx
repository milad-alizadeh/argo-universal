import { useTextStyle } from '@repo/kit/primitives/content/text';
import type { ReactElement, ReactNode } from 'react';
import { ScopedVariables, useResolveClassNames } from 'uniwind';

const composerRoles = [
  'body',
  'title',
  'heading',
  'secondary',
  'control',
  'badge',
  'code',
  'code-inline',
  'nav-title',
  'nav-action',
  'row',
  'row-detail',
];

// Prompt content follows Body; phone pills retain the compact Control metrics.
export function ComposerTypography({
  children,
  compact,
}: {
  children: ReactNode;
  compact?: boolean;
}): ReactElement {
  const variables = useComposerVariables(compact);

  return <ScopedVariables variables={variables}>{children}</ScopedVariables>;
}

function useComposerVariables(
  compact: boolean | undefined,
): Record<string, string | number> {
  // A compact Composer takes the control size and a wide one the body size, so each resolves only its own.
  const body = useTextStyle(compact ? undefined : 'body');
  const control = useResolveClassNames(compact ? 'text-sm leading-5' : '');
  const roles = compact ? ['control', 'badge'] : composerRoles;

  return roleVariables(compact ? control : body, roles);
}

type RoleStyle = Pick<
  ReturnType<typeof useTextStyle>,
  'fontSize' | 'lineHeight'
>;

function roleVariables(
  { fontSize, lineHeight }: RoleStyle,
  roles: string[],
): Record<string, string | number> {
  if (fontSize === undefined || lineHeight === undefined) return {};

  return Object.fromEntries(
    roles.flatMap((role) => [
      [`--text-${role}`, fontSize],
      [`--text-${role}-wide`, fontSize],
      [`--leading-${role}`, lineHeight],
      [`--leading-${role}-wide`, lineHeight],
    ]),
  );
}
