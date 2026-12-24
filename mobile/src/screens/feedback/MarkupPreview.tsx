import { useEffect, useRef, useState } from 'react';
import { Image, Platform, ScrollView, Text, View } from 'react-native';

import { Button } from '@/ui/components';
import { useTheme } from '@/ui/theme';

import type { EncodedImage } from './imageSize';
import type { ScreenshotDraft } from './markup';
import { useImageMerger } from './mergeImage';
import { discardScreenshot, ScreenshotField } from './ScreenshotField';

/**
 * Development only: the screenshot field alone, and a check of the merge.
 * The feedback form does not show the screenshot yet, so this page is the
 * way to try it. `app/dev/markup.tsx` shows it in a development build only.
 * The text here is for developers, so it is not in `@/i18n`.
 */
export function MarkupPreview() {
  const { colors, spacing, typography } = useTheme();
  const [draft, setDraft] = useState<ScreenshotDraft | null>(null);
  const [result, setResult] = useState<EncodedImage | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const merger = useImageMerger();
  // Leaving the page deletes the copy of the picked image, as the form will.
  const latest = useRef(draft);
  useEffect(() => {
    latest.current = draft;
  }, [draft]);
  useEffect(() => () => void discardScreenshot(latest.current), []);

  const check = async () => {
    if (!draft) return;
    setBusy(true);
    setFailure(null);
    setResult(null);
    try {
      const merged = await merger.merge(draft);
      setResult(merged);
      // On a phone, the file goes to the Metro log, so that a check can read it (see README.md).
      if (Platform.OS !== 'web') console.log(`[markup check] ${merged.width}x${merged.height} ${merged.bytes} BEGIN ${merged.base64} END`);
    } catch (error) {
      setFailure(String(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={{ padding: spacing.page, gap: spacing.lg }}>
      <Text style={[typography.callout, { color: colors.textMuted }]}>
        Development preview of the screenshot of a feedback message. Users do not see it yet.
      </Text>
      <ScreenshotField
        value={draft}
        onChange={(value) => {
          setDraft(value);
          setResult(null);
        }}
      />
      {draft && <Button label="Check the merge" variant="secondary" busy={busy} onPress={() => void check()} testID="dev-merge" />}
      {failure && <Text style={[typography.caption, { color: colors.danger }]}>{failure}</Text>}
      {result && (
        <View style={{ gap: spacing.xs }} testID="dev-merge-result">
          <Text style={[typography.caption, { color: colors.text }]} testID="dev-merge-info">
            {`${result.width} × ${result.height} px, ${result.bytes} bytes`}
          </Text>
          <Image
            testID="dev-merge-image"
            source={{ uri: `data:image/jpeg;base64,${result.base64}` }}
            style={{ width: '100%', aspectRatio: result.width / result.height }}
            resizeMode="contain"
          />
        </View>
      )}
      {merger.renderer}
    </ScrollView>
  );
}
