import {
  useCallback,
  createContext,
  useContext,
  useId,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';

// Chromium keeps 16 live WebGL contexts a page and Skia takes one per chart, so Skia tiles stop short of it.
const tileLimits = { svg: 24, skia: 14 };

type DrawingKind = keyof typeof tileLimits;

type Budgets = Record<DrawingKind, DrawingBudget>;

interface DrawingPosition {
  listId: string;
  index: number;
}

interface DrawingEntry extends DrawingPosition {
  listener: () => void;
}

class DrawingBudget {
  private readonly entries = new Map<string, DrawingEntry>();
  private slots = new Set<string>();

  public constructor(private readonly limit: number) {}

  public subscribe(
    id: string,
    position: DrawingPosition,
    listener: () => void,
  ): () => void {
    this.entries.set(id, { ...position, listener });
    this.notify();

    return () => {
      this.entries.delete(id);
      this.notify();
    };
  }

  public draws(id: string): boolean {
    return this.slots.has(id);
  }

  private notify(): void {
    this.slots = this.selectSlots();

    for (const { listener } of this.entries.values()) listener();
  }

  private selectSlots(): Set<string> {
    const entries = [...this.entries];
    const listSlots = new Map<string, number>();

    // Lists keep their share of the budget in subscription order.
    for (const [, { listId }] of entries.slice(0, this.limit))
      listSlots.set(listId, (listSlots.get(listId) ?? 0) + 1);

    // Within each list, visual order outranks recycled cells' subscriptions.
    const slots = new Set<string>();

    for (const [id, { listId }] of entries.sort(
      ([, a], [, b]) => a.index - b.index,
    )) {
      const remaining = listSlots.get(listId) ?? 0;

      if (remaining === 0) continue;

      slots.add(id);
      listSlots.set(listId, remaining - 1);
    }

    return slots;
  }
}

// Inline Feed Charts and tile Lists share the browser's page-wide context limit.
const webChartBudget = new DrawingBudget(tileLimits.skia);

const BudgetContext = createContext<Budgets | null>(null);

const newBudgets = (): Budgets => ({
  svg: new DrawingBudget(tileLimits.svg),
  skia: new DrawingBudget(tileLimits.skia),
});

interface TileDrawing extends DrawingPosition {
  visible: boolean;
}

export const DrawingCell = createContext<TileDrawing | null>(null);

// A screen shares one budget across its lists; recycled cells release their place when hidden.
export function SvgBudget({ children }: { children: ReactNode }): ReactNode {
  const inherited = useContext(BudgetContext);
  const [budget] = useState(newBudgets);

  return <BudgetContext value={inherited ?? budget}>{children}</BudgetContext>;
}

const noSubscription = (): (() => void) => () => {};

interface CellDrawing extends DrawingPosition {
  budget: DrawingBudget | null;
  visible: boolean;
}

const budgetFor = (
  budgets: Budgets | null,
  kind: DrawingKind,
): DrawingBudget | null => budgets?.[kind] ?? null;

function useCellDrawing(
  kind: DrawingKind,
  intersection?: boolean,
): CellDrawing {
  const inherited = useContext(BudgetContext);
  const cell = useContext(DrawingCell);

  return {
    budget:
      intersection !== undefined
        ? webChartBudget
        : cell
          ? budgetFor(inherited, kind)
          : null,
    visible: intersection ?? cell?.visible ?? true,
    index: intersection === undefined ? 0 : (cell?.index ?? 0),
    listId: intersection === undefined ? '' : (cell?.listId ?? ''),
  };
}

export function useSvgDrawing(
  kind: DrawingKind = 'svg',
  intersection?: boolean,
): boolean {
  const { budget, visible, index, listId } = useCellDrawing(kind, intersection);
  const id = useId();

  const subscribe = useCallback(
    (listener: () => void) =>
      subscribeDrawing({ budget, visible, index, listId }, id, listener),
    [budget, visible, index, listId, id],
  );

  return useSyncExternalStore(
    subscribe,
    () => visible && (budget === null || budget.draws(id)),
    () => false,
  );
}

function subscribeDrawing(
  { budget, visible, index, listId }: CellDrawing,
  id: string,
  listener: () => void,
): () => void {
  return budget && visible
    ? budget.subscribe(id, { index, listId }, listener)
    : noSubscription();
}
