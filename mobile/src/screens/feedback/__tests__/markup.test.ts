import {
  EMPTY_MARKUP,
  endMark,
  finishMarkup,
  fitContain,
  MASK_MARGIN,
  maskRect,
  MIN_MASK_SIDE,
  moveMark,
  penWidth,
  startMark,
  toImagePoint,
  toPixelMarks,
  toViewPoint,
  undoMark,
  type Mark,
  type MarkupState,
} from '../markup';

/** Draws one mark from `from` to `to` (view points), through the state functions. */
function drag(state: MarkupState, tool: 'pen' | 'mask', from: [number, number], to: [number, number], frame = FRAME) {
  let next = startMark(state, tool, toImagePoint({ x: from[0], y: from[1] }, frame));
  next = moveMark(next, toImagePoint({ x: (from[0] + to[0]) / 2, y: (from[1] + to[1]) / 2 }, frame));
  next = moveMark(next, toImagePoint({ x: to[0], y: to[1] }, frame));
  return endMark(next);
}

// A screenshot of 1170 × 2532 pixels, shown in a box of 358 × 500 points.
const IMAGE = { width: 1170, height: 2532 };
const FRAME = fitContain(IMAGE, { width: 358, height: 500 });

describe('fitContain', () => {
  it('fits a tall image to the height of the box, centred, with its ratio', () => {
    expect(FRAME.height).toBe(500);
    expect(FRAME.width).toBeCloseTo((1170 / 2532) * 500, 6);
    expect(FRAME.y).toBe(0);
    expect(FRAME.x).toBeCloseTo((358 - FRAME.width) / 2, 6);
  });

  it('fits a wide image to the width of the box', () => {
    const frame = fitContain({ width: 1600, height: 900 }, { width: 320, height: 400 });
    expect(frame).toEqual({ x: 0, y: (400 - 180) / 2, width: 320, height: 180 });
  });

  it('gives an empty frame for an unknown size', () => {
    expect(fitContain({ width: 0, height: 100 }, { width: 320, height: 400 })).toEqual({ x: 0, y: 0, width: 0, height: 0 });
    expect(fitContain({ width: 100, height: 100 }, { width: 0, height: 400 })).toEqual({ x: 0, y: 0, width: 0, height: 0 });
  });
});

describe('positions', () => {
  it('keeps a point on the same place of the image at any screen size', () => {
    // The user touches the centre of the image on a phone of 320 points.
    const small = fitContain(IMAGE, { width: 296, height: 420 });
    const centre = toImagePoint({ x: small.x + small.width / 2, y: small.y + small.height / 2 }, small);
    expect(centre.x).toBeCloseTo(0.5, 6);
    expect(centre.y).toBeCloseTo(0.5, 6);
    // The same mark, shown on a wide browser window, is still at the centre of the image.
    const wide = fitContain(IMAGE, { width: 1100, height: 760 });
    const shown = toViewPoint(centre, wide);
    expect(shown.x).toBeCloseTo(wide.x + wide.width / 2, 6);
    expect(shown.y).toBeCloseTo(wide.y + wide.height / 2, 6);
  });

  it('round-trips a point between the view and the image', () => {
    for (const box of [
      { width: 296, height: 420 },
      { width: 358, height: 500 },
      { width: 1100, height: 760 },
    ]) {
      const frame = fitContain(IMAGE, box);
      const view = { x: frame.x + frame.width * 0.3, y: frame.y + frame.height * 0.8 };
      const back = toViewPoint(toImagePoint(view, frame), frame);
      expect(back.x).toBeCloseTo(view.x, 6);
      expect(back.y).toBeCloseTo(view.y, 6);
    }
  });

  it('keeps a touch outside the image on its edge', () => {
    expect(toImagePoint({ x: -40, y: 900 }, FRAME)).toEqual({ x: 0, y: 1 });
  });

  it('places the marks on the pixels of the produced image', () => {
    const marks: Mark[] = [
      { kind: 'mask', from: { x: 0.25, y: 0.5 }, to: { x: 0.5, y: 0.75 } },
      { kind: 'pen', points: [{ x: 0, y: 0 }, { x: 1, y: 1 }] },
    ];
    const pixels = toPixelMarks(marks, { width: 739, height: 1600 });
    // 184.75..369.5 × 800..1200, grown to whole pixels, then by the margin of 2 pixels on each side.
    expect(MASK_MARGIN).toBe(2);
    expect(pixels[0]).toEqual({ kind: 'mask', x: 182, y: 798, width: 190, height: 404 });
    expect(pixels[1]).toEqual({
      kind: 'pen',
      points: [{ x: 0, y: 0 }, { x: 739, y: 1600 }],
      width: penWidth({ width: 739, height: 1600 }),
    });
  });

  it('covers every pixel that a mask touches, even in part', () => {
    // 0.105 × 333 = 34.97 and 0.199 × 333 = 66.27: the mask covers pixels 34 to 66, also the parts of 34 and
    // 66, and then 2 more pixels on each side (32 to 68), against the blend of the reduction at its edge.
    const [mask] = toPixelMarks([{ kind: 'mask', from: { x: 0.199, y: 0.199 }, to: { x: 0.105, y: 0.105 } }], { width: 333, height: 333 });
    expect(mask).toEqual({ kind: 'mask', x: 32, y: 32, width: 37, height: 37 });
  });

  it('keeps the margin of a mask inside the image', () => {
    // On the left and bottom edges.
    const [bottomLeft] = toPixelMarks([{ kind: 'mask', from: { x: 0, y: 0.999 }, to: { x: 0.5, y: 1 } }], { width: 100, height: 1000 });
    expect(bottomLeft).toEqual({ kind: 'mask', x: 0, y: 997, width: 52, height: 3 });
    // On the top and right edges.
    const [topRight] = toPixelMarks([{ kind: 'mask', from: { x: 0.5, y: 0 }, to: { x: 1, y: 0.001 } }], { width: 100, height: 1000 });
    expect(topRight).toEqual({ kind: 'mask', x: 48, y: 0, width: 52, height: 3 });
  });

  it('draws the pen with the same width on the image, whatever its size', () => {
    expect(penWidth({ width: 1600, height: 900 }) / 1600).toBeCloseTo(penWidth({ width: 320, height: 180 }) / 320, 6);
    expect(penWidth({ width: 10, height: 10 })).toBeGreaterThanOrEqual(1);
  });
});

describe('marks', () => {
  it('adds a pen mark and a mask', () => {
    let state = drag(EMPTY_MARKUP, 'pen', [100, 100], [200, 200]);
    state = drag(state, 'mask', [80, 300], [250, 350]);
    expect(state.marks.map((mark) => mark.kind)).toEqual(['pen', 'mask']);
    expect(state.draft).toBeNull();
    const pen = state.marks[0];
    expect(pen.kind === 'pen' && pen.points).toHaveLength(3);
  });

  it('shows the mark while the finger moves, and keeps it only at the end', () => {
    const moving = moveMark(startMark(EMPTY_MARKUP, 'mask', { x: 0.1, y: 0.1 }), { x: 0.6, y: 0.4 });
    expect(moving.marks).toHaveLength(0);
    expect(moving.draft).toEqual({ kind: 'mask', from: { x: 0.1, y: 0.1 }, to: { x: 0.6, y: 0.4 } });
    expect(endMark(moving).marks).toHaveLength(1);
  });

  it('keeps a tap with the pen as a dot', () => {
    const state = endMark(startMark(EMPTY_MARKUP, 'pen', { x: 0.5, y: 0.5 }));
    expect(state.marks).toEqual([{ kind: 'pen', points: [{ x: 0.5, y: 0.5 }] }]);
  });

  it('drops a mask too small to hide anything', () => {
    const tiny = MIN_MASK_SIDE / 2;
    let state = moveMark(startMark(EMPTY_MARKUP, 'mask', { x: 0.5, y: 0.5 }), { x: 0.5 + tiny, y: 0.9 });
    state = endMark(state);
    expect(state.marks).toEqual([]);
  });

  it('skips the points of a pen mark that do not move', () => {
    let state = startMark(EMPTY_MARKUP, 'pen', { x: 0.5, y: 0.5 });
    state = moveMark(state, { x: 0.5, y: 0.5 });
    state = moveMark(state, { x: 0.5001, y: 0.5 });
    state = moveMark(state, { x: 0.6, y: 0.5 });
    const [mark] = endMark(state).marks;
    expect(mark.kind === 'pen' && mark.points).toEqual([
      { x: 0.5, y: 0.5 },
      { x: 0.6, y: 0.5 },
    ]);
  });

  it('undoes one mark at a time, the last one first', () => {
    let state = drag(EMPTY_MARKUP, 'pen', [100, 100], [200, 200]);
    state = drag(state, 'mask', [80, 300], [250, 350]);
    state = drag(state, 'pen', [120, 50], [130, 400]);
    const [first, second] = state.marks;
    state = undoMark(state);
    expect(state.marks).toEqual([first, second]);
    state = undoMark(state);
    expect(state.marks).toEqual([first]);
    state = undoMark(state);
    expect(state.marks).toEqual([]);
    expect(undoMark(state)).toBe(state);
  });

  it('ignores a move or an end with no mark started', () => {
    expect(moveMark(EMPTY_MARKUP, { x: 0.2, y: 0.2 })).toBe(EMPTY_MARKUP);
    expect(endMark(EMPTY_MARKUP)).toBe(EMPTY_MARKUP);
  });

  it('gives a mask the same rectangle in all four drag directions', () => {
    const expected = { x: 0.2, y: 0.3, width: 0.4, height: 0.2 };
    const corners: [number, number][] = [
      [0.2, 0.3],
      [0.6, 0.3],
      [0.2, 0.5],
      [0.6, 0.5],
    ];
    for (let i = 0; i < 4; i += 1) {
      const [fx, fy] = corners[i];
      const [tx, ty] = corners[3 - i];
      const rect = maskRect({ kind: 'mask', from: { x: fx, y: fy }, to: { x: tx, y: ty } });
      expect(rect.x).toBeCloseTo(expected.x, 9);
      expect(rect.y).toBeCloseTo(expected.y, 9);
      expect(rect.width).toBeCloseTo(expected.width, 9);
      expect(rect.height).toBeCloseTo(expected.height, 9);
    }
  });

  it('keeps the mark under the finger when the screen closes', () => {
    const pen = endMark(startMark(EMPTY_MARKUP, 'pen', { x: 0.1, y: 0.1 }));
    // A mask is still under the finger when the user presses "Done" or the back button.
    const open = moveMark(startMark(pen, 'mask', { x: 0.2, y: 0.2 }), { x: 0.7, y: 0.5 });
    expect(finishMarkup(open)).toEqual([
      ...pen.marks,
      { kind: 'mask', from: { x: 0.2, y: 0.2 }, to: { x: 0.7, y: 0.5 } },
    ]);
    // With nothing under the finger, the marks stay as they are.
    expect(finishMarkup(pen)).toEqual(pen.marks);
    // A slip too small to hide anything is still dropped.
    expect(finishMarkup(startMark(pen, 'mask', { x: 0.3, y: 0.3 }))).toEqual(pen.marks);
  });
});
