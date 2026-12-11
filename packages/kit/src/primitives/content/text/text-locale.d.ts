declare module 'react-native-web' {
  type Direction = 'ltr' | 'rtl' | 'auto';

  export function useLocaleContext(): {
    direction?: Direction;
    locale?: string;
  };
}
