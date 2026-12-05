import type { ReactElement } from 'react';

export interface ServerTabAreaProps {
  children: ReactElement;
}

export interface ServerTabSceneProps extends ServerTabAreaProps {
  selected: boolean;
}

export function ServerTabArea({ children }: ServerTabAreaProps): ReactElement {
  return children;
}

export function ServerTabScene({
  children,
}: ServerTabSceneProps): ReactElement {
  return children;
}
