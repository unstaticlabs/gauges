import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

import { useTheme } from '@/ui/theme';

const HEIGHT = 4;
/** The time of one pass of the segment, from the left to the right. */
const LOOP_MS = 1500;
/** The width of the segment, as a share of the track. */
const SEGMENT = 0.3;

/**
 * Shows that a send runs, with no number: the app cannot know how many
 * bytes left. A segment of the accent color slides from left to right in
 * a track of the color of the fields, in a loop. Screen readers do not see
 * it: the text above it says what runs. With "reduce motion" on, it shows
 * nothing; a still bar would look finished.
 */
export function ActivityBar() {
  const reduceMotion = useReducedMotion();
  const { colors } = useTheme();
  const [width, setWidth] = useState(0);
  const progress = useSharedValue(0);

  useEffect(() => {
    if (reduceMotion) return;
    progress.value = 0;
    progress.value = withRepeat(withTiming(1, { duration: LOOP_MS, easing: Easing.inOut(Easing.quad) }), -1, false);
    return () => cancelAnimation(progress);
  }, [progress, reduceMotion]);

  const segment = width * SEGMENT;
  const slide = useAnimatedStyle(() => ({
    transform: [{ translateX: -segment + progress.value * (width + segment) }],
  }));

  if (reduceMotion) return null;
  return (
    <View
      style={[styles.track, { backgroundColor: colors.field }]}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      aria-hidden
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      testID="feedback-activity-bar"
    >
      <Animated.View style={[styles.segment, { width: segment, backgroundColor: colors.accent }, slide]} />
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    height: HEIGHT,
    borderRadius: HEIGHT / 2,
    overflow: 'hidden',
    width: '100%',
  },
  segment: {
    height: HEIGHT,
    borderRadius: HEIGHT / 2,
  },
});
