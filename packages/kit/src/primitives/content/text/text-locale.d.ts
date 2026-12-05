declare module 'react-native-web' {
  import type { ReactElement, ReactNode } from 'react';

  type Direction = 'ltr' | 'rtl' | 'auto';

  export function unstable_createElement(
    component: 'div',
    props: { dir?: Direction; lang?: string; children?: ReactNode },
  ): ReactElement;

  export function useLocaleContext(): {
    direction?: Direction;
    locale?: string;
  };
}
