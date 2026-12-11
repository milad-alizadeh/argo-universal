import type { SimulatorPhase } from '@repo/contracts';
import { useEffect, useRef } from 'react';
import type { SessionPanels } from '#features/sessions';
import { useContentWide } from '#lib/product/content-layout';
import { simulatorTabKey } from './sections/simulator-section';
import { beganOpening } from './simulator-readiness';

/*
 * A wide window shows the Simulator as a device begins to open, so the person sees what the Agent drives. A phone
 * never pushes the Simulator's screen over the Feed by itself; its header icon opens it.
 */
export function useSimulatorFollow(
  phase: SimulatorPhase | null | undefined,
  panels: SessionPanels,
): void {
  const wide = useContentWide();
  const previous = useRef(phase);
  const { select } = panels;

  useEffect(() => {
    const began = beganOpening(previous.current, phase);

    previous.current = phase;

    if (began && wide) select(simulatorTabKey);
  }, [phase, wide, select]);
}
