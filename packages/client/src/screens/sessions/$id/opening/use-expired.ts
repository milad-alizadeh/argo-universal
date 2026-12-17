import { useEffect, useState } from 'react';

// True once a request to New Session has waited `waitMs`; a new request starts the wait over.
export function useExpired(requested: boolean, waitMs: number): boolean {
  const [expired, setExpired] = useState(false);

  useEffect(() => {
    if (!requested) return;

    const timer = setTimeout(() => setExpired(true), waitMs);

    return (): void => {
      clearTimeout(timer);
      setExpired(false);
    };
  }, [requested, waitMs]);

  return expired;
}
