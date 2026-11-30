import {
  useCallback,
  createContext,
  useContext,
  useId,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { Platform } from 'react-native';

// Chromium keeps 16 live WebGL contexts a page and Skia takes one per chart, so Skia tiles stop short of it.
const tileLimits = { svg: 24, skia: 14 };

type DrawingKind = keyof typeof tileLimits;

type Budgets = Record<DrawingKind, DrawingBudget>;

interface DrawingEntry {
  index: number;
  listener: () => void;
}

class DrawingBudget {
  private readonly entries = new Map<string, DrawingEntry>();
  private slots = new Set<string>();

  public constructor(private readonly limit: number) {}

  public subscribe(
    id: string,
    index: number,
    listener: () => void,
  ): () => void {
    this.entries.set(id, { index, listener });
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
    // A recycled cell keeps its subscription while visible. Rank by its row index,
    // so earlier tiles take precedence even when they became visible later.
    const ordered = [...this.entries].sort(([, a], [, b]) => a.index - b.index);
    this.slots = new Set(ordered.slice(0, this.limit).map(([id]) => id));

    for (const { listener } of this.entries.values()) listener();
  }
}

const BudgetContext = createContext<Budgets | null>(null);

const newBudgets = (): Budgets => ({
  svg: new DrawingBudget(tileLimits.svg),
  skia: new DrawingBudget(tileLimits.skia),
});

interface TileDrawing {
  index: number;
  visible: boolean;
  intersects: boolean;
}

export const SvgCell = createContext<TileDrawing | null>(null);

// A screen shares one budget across its lists; recycled cells release their place when hidden.
export function SvgBudget({ children }: { children: ReactNode }): ReactNode {
  const inherited = useContext(BudgetContext);
  const [budget] = useState(newBudgets);

  return <BudgetContext value={inherited ?? budget}>{children}</BudgetContext>;
}

const noSubscription = (): (() => void) => () => {};

interface CellDrawing {
  budget: DrawingBudget | null;
  visible: boolean;
  index: number;
}

const budgetFor = (
  budgets: Budgets | null,
  kind: DrawingKind,
): DrawingBudget | null => budgets?.[kind] ?? null;

function useCellDrawing(kind: DrawingKind): CellDrawing {
  const inherited = useContext(BudgetContext);
  const cell = useContext(SvgCell);

  const webChart = kind === 'skia' && Platform.OS === 'web';

  return {
    budget: cell ? budgetFor(inherited, kind) : null,
    visible: (webChart ? cell?.intersects : cell?.visible) ?? true,
    index: webChart ? (cell?.index ?? 0) : 0,
  };
}

export function useSvgDrawing(kind: DrawingKind = 'svg'): boolean {
  const { budget, visible, index } = useCellDrawing(kind);
  const id = useId();

  const subscribe = useCallback(
    (listener: () => void) =>
      subscribeDrawing({ budget, visible, index }, id, listener),
    [budget, visible, index, id],
  );

  return useSyncExternalStore(
    subscribe,
    () => visible && (budget === null || budget.draws(id)),
    () => false,
  );
}

function subscribeDrawing(
  { budget, visible, index }: CellDrawing,
  id: string,
  listener: () => void,
): () => void {
  return budget && visible
    ? budget.subscribe(id, index, listener)
    : noSubscription();
}
