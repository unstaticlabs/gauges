import { type ReactNode, useCallback, useState } from 'react';
import { AccessibilityInfo, Platform, StyleSheet, Text } from 'react-native';

import { announceWith, nextLiveText } from './announce';

/**
 * Makes screen readers speak a text once. On iOS and Android it calls the
 * announcement of the system. On the web it fills a live region that the
 * screen renders from the start, empty, and that only screen readers see.
 * Render `region` in the screen, also on iOS and Android (it is `null` there).
 */
export function useAnnouncer(testID: string): { announce: (text: string) => void; region: ReactNode } {
  const [live, setLive] = useState('');
  const mode = announceWith(Platform.OS);
  const announce = useCallback(
    (text: string) => {
      if (mode === 'announce') AccessibilityInfo.announceForAccessibility(text);
      else setLive((previous) => nextLiveText(previous, text));
    },
    [mode],
  );
  const region =
    mode === 'liveRegion' ? (
      <Text aria-live="polite" style={styles.hidden} testID={testID}>
        {live}
      </Text>
    ) : null;
  return { announce, region };
}

/** Seen by screen readers only. */
const styles = StyleSheet.create({
  hidden: {
    position: 'absolute',
    width: 1,
    height: 1,
    margin: -1,
    padding: 0,
    overflow: 'hidden',
    opacity: 0,
  },
});
