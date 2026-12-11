import { useCallback, useState, type RefCallback } from 'react';
import type { ViewInstance } from 'react-native';

interface ViewportIntersection {
  visible: boolean;
  attach: RefCallback<ViewInstance>;
}

// The browser observer includes clipping by every enclosing scroll view.
export function useViewportIntersection(minimum = 0): ViewportIntersection {
  const [visible, setVisible] = useState(false);

  const attach = useCallback(
    (node: ViewInstance | null) => {
      if (!(node instanceof Element)) return;

      const observer = new IntersectionObserver(
        ([entry]) => {
          setVisible(
            Boolean(
              entry?.isIntersecting && entry.intersectionRatio >= minimum,
            ),
          );
        },
        { threshold: minimum },
      );

      observer.observe(node);

      return (): void => observer.disconnect();
    },
    [minimum],
  );

  return { visible, attach };
}
