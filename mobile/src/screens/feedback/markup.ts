/**
 * The marks on a screenshot: pure functions, no React.
 *
 * A mark keeps its points as fractions of the image (0 to 1 on each
 * side), not as screen points. So a mark stays on the same place of the
 * image on any screen size, and the merge draws it on the pixels of the
 * produced image (`toPixelMarks`). The screen draws them on the picked
 * image (`toScreenMarks`).
 */

import { targetSize } from './imageSize';

export interface Size {
  width: number;
  height: number;
}

export interface Point {
  x: number;
  y: number;
}

/** A rectangle in view points: where the image shows in its box. */
export interface Frame extends Point, Size {}

export type Tool = 'pen' | 'mask';

/** A pen line (one point is a dot), or an opaque mask between two corners. */
export type Mark = { kind: 'pen'; points: Point[] } | { kind: 'mask'; from: Point; to: Point };

export interface MarkupState {
  /** The finished marks, the oldest first. */
  marks: Mark[];
  /** The mark that the finger draws now. It is not kept until the finger lifts. */
  draft: Mark | null;
}

/** A screenshot in the form: the picked image and its marks. The marks merge into the file only at the end. */
export interface ScreenshotDraft {
  image: Size & { uri: string };
  marks: Mark[];
}

export const EMPTY_MARKUP: MarkupState = { marks: [], draft: null };

/** The colors of the marks: a red pen and a black mask. They are the same in both modes. */
export const MARK_COLORS = { pen: '#E5262B', mask: '#000000' } as const;

/** The pen width, as a fraction of the long side of the image. */
const PEN_WIDTH = 0.012;

/** A mask narrower than this fraction of the image, on either side, is a slip and is dropped. */
export const MIN_MASK_SIDE = 0.01;

/**
 * The margin of a mask in the produced file, in pixels on each side. The
 * image is reduced before the mask is drawn, so the pixel next to the mask
 * can blend in a little of what is under it. The margin covers that blend.
 */
export const MASK_MARGIN = 2;

/** A pen point closer than this to the last point adds nothing. */
const MIN_PEN_STEP = 0.002;

/** Where an image shows in a box, at the largest size that keeps its ratio, centred. */
export function fitContain(image: Size, box: Size): Frame {
  if (!(image.width > 0 && image.height > 0 && box.width > 0 && box.height > 0)) {
    return { x: 0, y: 0, width: 0, height: 0 };
  }
  const scale = Math.min(box.width / image.width, box.height / image.height);
  const width = image.width * scale;
  const height = image.height * scale;
  return { x: (box.width - width) / 2, y: (box.height - height) / 2, width, height };
}

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

/** A point of the view, as a fraction of the image. A point outside the image goes to its edge. */
export function toImagePoint(view: Point, frame: Frame): Point {
  if (frame.width <= 0 || frame.height <= 0) return { x: 0, y: 0 };
  return { x: clamp01((view.x - frame.x) / frame.width), y: clamp01((view.y - frame.y) / frame.height) };
}

/** A point of the image (fractions), in view points. */
export function toViewPoint(image: Point, frame: Frame): Point {
  return { x: frame.x + image.x * frame.width, y: frame.y + image.y * frame.height };
}

/** The pen width in the units of `size`: the same share of the image on screen and in the file. */
export function penWidth(size: Size): number {
  return Math.max(1, Math.max(size.width, size.height) * PEN_WIDTH);
}

/** The rectangle of a mask, as fractions of the image, whatever the direction of the drag. */
export function maskRect(mark: Extract<Mark, { kind: 'mask' }>): Frame {
  const x = Math.min(mark.from.x, mark.to.x);
  const y = Math.min(mark.from.y, mark.to.y);
  return { x, y, width: Math.abs(mark.to.x - mark.from.x), height: Math.abs(mark.to.y - mark.from.y) };
}

/** The finger touches the image: a new mark starts. */
export function startMark(state: MarkupState, tool: Tool, point: Point): MarkupState {
  const draft: Mark = tool === 'pen' ? { kind: 'pen', points: [point] } : { kind: 'mask', from: point, to: point };
  return { ...state, draft };
}

/** The finger moves: the pen adds a point, the mask moves its second corner. */
export function moveMark(state: MarkupState, point: Point): MarkupState {
  const { draft } = state;
  if (!draft) return state;
  if (draft.kind === 'mask') return { ...state, draft: { ...draft, to: point } };
  const last = draft.points[draft.points.length - 1];
  if (Math.hypot(point.x - last.x, point.y - last.y) < MIN_PEN_STEP) return state;
  return { ...state, draft: { ...draft, points: [...draft.points, point] } };
}

/** The finger lifts: the mark is kept, unless it is a mask too small to hide anything. */
export function endMark(state: MarkupState): MarkupState {
  const { draft } = state;
  if (!draft) return state;
  if (draft.kind === 'mask') {
    const rect = maskRect(draft);
    if (rect.width < MIN_MASK_SIDE || rect.height < MIN_MASK_SIDE) return { ...state, draft: null };
  }
  return { marks: [...state.marks, draft], draft: null };
}

/**
 * The marks to keep when the screen closes, by "Done" or by the back
 * button: the mark under the finger counts as if the finger had lifted, so
 * a mask that the user sees is never lost.
 */
export function finishMarkup(state: MarkupState): Mark[] {
  return endMark(state).marks;
}

/** "Undo": removes the last mark only. */
export function undoMark(state: MarkupState): MarkupState {
  if (state.marks.length === 0) return state;
  return { marks: state.marks.slice(0, -1), draft: null };
}

/** A mark in the pixels of the produced image, ready to draw. */
export type PixelMark =
  | { kind: 'pen'; points: Point[]; width: number }
  | { kind: 'mask'; x: number; y: number; width: number; height: number };

/**
 * The marks in the pixels of an image of `size`. A mask grows to whole
 * pixels, so that it covers each pixel that it touches, even in part, and
 * then by `MASK_MARGIN` on each side, inside the image: nothing under it
 * can show in the file.
 */
export function toPixelMarks(marks: readonly Mark[], size: Size): PixelMark[] {
  const width = penWidth(size);
  return marks.map((mark): PixelMark => {
    if (mark.kind === 'pen') {
      return { kind: 'pen', points: mark.points.map((p) => ({ x: p.x * size.width, y: p.y * size.height })), width };
    }
    const rect = maskRect(mark);
    const left = Math.max(0, Math.floor(rect.x * size.width) - MASK_MARGIN);
    const top = Math.max(0, Math.floor(rect.y * size.height) - MASK_MARGIN);
    const right = Math.min(size.width, Math.ceil((rect.x + rect.width) * size.width) + MASK_MARGIN);
    const bottom = Math.min(size.height, Math.ceil((rect.y + rect.height) * size.height) + MASK_MARGIN);
    return { kind: 'mask', x: left, y: top, width: right - left, height: bottom - top };
  });
}

/**
 * The marks to draw on screen, in the pixels of the picked image of
 * `image`. A pen line is the same as in the file. A mask hides what the file
 * hides, never more: the drawn rectangle, and around it the margin of the
 * file at the first try of the encoder (`MASK_MARGIN` pixels of a file of
 * `targetSize(image)`), without its rounding to whole pixels. A later try
 * makes a smaller file, where the same margin covers more of the image, so
 * this margin fits in the file at each try. An image without a size draws
 * nothing.
 */
export function toScreenMarks(marks: readonly Mark[], image: Size): PixelMark[] {
  if (!(image.width > 0 && image.height > 0 && Number.isFinite(image.width) && Number.isFinite(image.height))) return [];
  const file = targetSize(image);
  const marginX = (MASK_MARGIN * image.width) / file.width;
  const marginY = (MASK_MARGIN * image.height) / file.height;
  return marks.map((mark): PixelMark => {
    if (mark.kind === 'pen') return toPixelMarks([mark], image)[0];
    const rect = maskRect(mark);
    const left = Math.max(0, rect.x * image.width - marginX);
    const top = Math.max(0, rect.y * image.height - marginY);
    const right = Math.min(image.width, (rect.x + rect.width) * image.width + marginX);
    const bottom = Math.min(image.height, (rect.y + rect.height) * image.height + marginY);
    return { kind: 'mask', x: left, y: top, width: right - left, height: bottom - top };
  });
}
