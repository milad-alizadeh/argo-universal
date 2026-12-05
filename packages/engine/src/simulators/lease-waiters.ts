// The leases waiting for a free device; each wakes when one ends, or after its own wait.
export class LeaseWaiters {
  private readonly wakers = new Set<() => void>();

  public wait(ms: number): Promise<void> {
    return new Promise((resolve) => {
      const done = (): void => {
        clearTimeout(timer);
        this.wakers.delete(done);
        resolve();
      };

      const timer = setTimeout(done, ms);

      this.wakers.add(done);
    });
  }

  public wake(): void {
    for (const wake of this.wakers) wake();
  }
}
