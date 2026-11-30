import type {
  MarkdownFence,
  MarkdownFencePairing,
} from '@repo/kit/primitives/content/markdown';
import { Chart } from '@repo/kit/primitives/visual';
import { parsedChartFence } from './parsed-chart-fence';

const isChart = (language: string | undefined): boolean =>
  language?.trim().toLowerCase() === 'chart';

// Two drawn Charts sent back to back share a row on a wide Feed (ADR-0066); an open or broken fence stands alone.
export const pairsChartFence: MarkdownFencePairing = ({ language, raw }) =>
  isChart(language) && parsedChartFence(raw).valid;

export function renderChartFence({
  language,
  raw,
  fallback,
}: MarkdownFence): React.JSX.Element | null {
  if (!isChart(language)) return null;

  const chart = parsedChartFence(raw);

  return chart.valid ? <Chart {...chart.data} fallback={fallback} /> : null;
}
