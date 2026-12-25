import { StyleSheet } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

import { MARK_COLORS, type PixelMark, type Size } from './markup';

export interface MarkLayerProps {
  /**
   * The marks to draw, in the pixels of `image`: `toScreenMarks` on screen,
   * `toPixelMarks` in the file of the phone merge.
   */
  shapes: readonly PixelMark[];
  /** The size of the image in pixels: the marks are drawn in these units. */
  image: Size;
  /** The size of the layer on screen, in points. */
  width: number;
  height: number;
}

/** An SVG path through the points of a pen mark. */
export function penPath(points: readonly { x: number; y: number }[]): string {
  return points.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(2)} ${p.y.toFixed(2)}`).join(' ');
}

function MarkShape({ mark }: { mark: PixelMark }) {
  if (mark.kind === 'mask') {
    return <Rect x={mark.x} y={mark.y} width={mark.width} height={mark.height} fill={MARK_COLORS.mask} />;
  }
  if (mark.points.length === 1) {
    const [p] = mark.points;
    return <Circle cx={p.x} cy={p.y} r={mark.width / 2} fill={MARK_COLORS.pen} />;
  }
  return (
    <Path
      d={penPath(mark.points)}
      stroke={MARK_COLORS.pen}
      strokeWidth={mark.width}
      strokeLinecap="round"
      strokeLinejoin="round"
      fill="none"
    />
  );
}

/**
 * The marks over the image, in the order the user drew them: a later mark
 * covers an earlier one. The merge on the phone draws this same layer into
 * the file, and the web merge draws the same shapes on a canvas. On screen,
 * a mask hides what the file hides, never more (`toScreenMarks`).
 */
export function MarkLayer({ shapes, image, width, height }: MarkLayerProps) {
  return (
    <Svg
      width={width}
      height={height}
      viewBox={`0 0 ${image.width} ${image.height}`}
      preserveAspectRatio="none"
      pointerEvents="none"
      // Over the image, also on the web, where a positioned image covers a static sibling.
      style={styles.layer}
    >
      {shapes.map((mark, index) => (
        <MarkShape key={index} mark={mark} />
      ))}
    </Svg>
  );
}

const styles = StyleSheet.create({
  layer: { position: 'absolute', left: 0, top: 0 },
});
