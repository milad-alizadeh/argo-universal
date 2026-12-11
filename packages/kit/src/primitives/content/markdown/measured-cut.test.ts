import { describe, expect, it } from 'vitest';
import { type AskLeaf, measuredCut } from './measured-cut';
import type { MeasuredLeaf } from './whole-line-cut';

const paragraph = (y: number): MeasuredLeaf => ({
  y,
  height: 40,
  lineHeight: 20,
});

const answersNow =
  (leaf: MeasuredLeaf | null): AskLeaf =>
  (onMeasured) =>
    onMeasured(leaf);

describe('measuredCut', () => {
  it('gives the cut before it returns when every leaf answers inside the call', () => {
    const cuts: number[] = [];

    measuredCut(
      [answersNow(paragraph(0)), answersNow(paragraph(52))],
      80,
      (cut) => cuts.push(cut),
    );

    expect(cuts).toEqual([72]);
  });

  it('gives the cut once the last leaf has answered when they answer later', () => {
    const cuts: number[] = [];
    const answers: (() => void)[] = [];

    const answersLater =
      (y: number): AskLeaf =>
      (onMeasured) =>
        answers.push(() => onMeasured(paragraph(y)));

    measuredCut([answersLater(0), answersLater(52)], 80, (cut) =>
      cuts.push(cut),
    );
    expect(cuts).toEqual([]);

    for (const answer of answers) answer();

    expect(cuts).toEqual([72]);
  });

  it('leaves out a leaf that cannot be measured', () => {
    const cuts: number[] = [];

    measuredCut([answersNow(paragraph(0)), answersNow(null)], 80, (cut) =>
      cuts.push(cut),
    );

    expect(cuts).toEqual([40]);
  });

  it('cuts at the limit when nothing is drawn to measure', () => {
    const cuts: number[] = [];

    measuredCut([], 80, (cut) => cuts.push(cut));

    expect(cuts).toEqual([80]);
  });
});
