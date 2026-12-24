import { useState } from 'react';
import { Image, Platform, StyleSheet, View, type GestureResponderEvent, type ViewStyle } from 'react-native';

import { t } from '@/i18n';
import { useTheme } from '@/ui/theme';

import { MarkLayer } from './MarkLayer';
import { endMark, fitContain, moveMark, startMark, toImagePoint, toScreenMarks, type MarkupState, type Size, type Tool } from './markup';
import type { PickedImage } from './pickImage';

export interface MarkupCanvasProps {
  image: PickedImage;
  state: MarkupState;
  tool: Tool;
  /** Changes the marks. It takes a function, so that fast moves never read an old state. */
  update: (change: (state: MarkupState) => MarkupState) => void;
}

// On the web, the browser must not scroll or zoom the page while the finger draws.
const noBrowserGesture = Platform.OS === 'web' ? ({ touchAction: 'none', userSelect: 'none' } as unknown as ViewStyle) : null;

/**
 * The image to mark up, as large as the box allows, with the marks over it.
 * A drag on the image draws with the pen or hides a rectangle. The marks
 * keep their place on the image when the box changes size.
 */
export function MarkupCanvas({ image, state, tool, update }: MarkupCanvasProps) {
  const { colors } = useTheme();
  const [box, setBox] = useState<Size>({ width: 0, height: 0 });
  const frame = fitContain(image, box);
  const shown = state.draft ? [...state.marks, state.draft] : state.marks;

  // The touch layer has no children, so the location of a touch is always in its own points.
  const at = (event: GestureResponderEvent) =>
    toImagePoint({ x: event.nativeEvent.locationX, y: event.nativeEvent.locationY }, frame);
  const onImage = (event: GestureResponderEvent) => {
    const { locationX: x, locationY: y } = event.nativeEvent;
    return x >= frame.x && x <= frame.x + frame.width && y >= frame.y && y <= frame.y + frame.height;
  };

  return (
    <View
      style={[styles.box, { backgroundColor: colors.field }]}
      onLayout={(event) => setBox({ width: event.nativeEvent.layout.width, height: event.nativeEvent.layout.height })}
    >
      {frame.width > 0 && (
        <View
          style={[styles.image, { left: frame.x, top: frame.y, width: frame.width, height: frame.height }]}
          accessible
          accessibilityRole="image"
          accessibilityLabel={t.screenshot.canvas}
          accessibilityHint={t.screenshot.canvasHint}
        >
          <Image source={{ uri: image.uri }} style={StyleSheet.absoluteFill} resizeMode="stretch" />
          <MarkLayer shapes={toScreenMarks(shown, image)} image={image} width={frame.width} height={frame.height} />
        </View>
      )}
      <View
        testID="markup-touch"
        style={[StyleSheet.absoluteFill, noBrowserGesture]}
        onStartShouldSetResponder={onImage}
        onMoveShouldSetResponder={() => false}
        onResponderTerminationRequest={() => false}
        onResponderGrant={(event) => {
          const point = at(event);
          update((current) => startMark(current, tool, point));
        }}
        onResponderMove={(event) => {
          const point = at(event);
          update((current) => moveMark(current, point));
        }}
        onResponderRelease={() => update(endMark)}
        onResponderTerminate={() => update(endMark)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { flex: 1, overflow: 'hidden' },
  image: { position: 'absolute' },
});
