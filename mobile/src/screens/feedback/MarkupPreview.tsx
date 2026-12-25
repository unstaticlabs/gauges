import { useEffect, useRef, useState } from 'react';
import { Image, Platform, ScrollView, Text, View } from 'react-native';

import { Button } from '@/ui/components';
import { useTheme } from '@/ui/theme';

import { clearPickedImages, countPickedImages } from './discardImage';
import type { EncodedImage } from './imageSize';
import type { ScreenshotDraft } from './markup';
import { useImageMerger } from './mergeImage';
import { pickImage } from './pickImage';
import { discardScreenshot, ScreenshotField } from './ScreenshotField';

/** The state of the folder of the picker, for a person who tries the page on a phone. */
function folderText(count: number | null): string {
  if (count === null) return Platform.OS === 'web' ? 'Picker folder: none on the web.' : 'Picker folder: cannot be read.';
  return `Picker folder: ${count} ${count === 1 ? 'file' : 'files'}.`;
}

/**
 * Development only: the screenshot field alone, and a check of the merge,
 * so that a person can look at a merged file on a phone (see `README.md`). `app/dev/markup.tsx` shows it in a development build only.
 * It empties the folder of the picker when it opens, and shows the answer
 * of the last delete and the number of files left in that folder.
 * The text here is for developers, so it is not in `@/i18n`.
 */
export function MarkupPreview() {
  const { colors, spacing, typography } = useTheme();
  const [draft, setDraft] = useState<ScreenshotDraft | null>(null);
  const [result, setResult] = useState<EncodedImage | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);
  const [lastDelete, setLastDelete] = useState<string | null>(null);
  const [folder, setFolder] = useState<number | null>(null);
  const merger = useImageMerger();
  // Opening the page empties the folder of the picker: a copy left when the app was closed goes.
  useEffect(() => {
    void clearPickedImages().then((left) => {
      setFolder(left);
      // The web has no folder (`null`); on a phone, `null` shows as "cannot be read".
      if (left !== null) setLastDelete(left === 0 ? 'Folder emptied on opening: done.' : 'Folder emptied on opening: not done.');
    });
  }, []);
  // Leaving the page deletes the copy of the picked image, as the form will.
  const latest = useRef(draft);
  useEffect(() => {
    latest.current = draft;
  }, [draft]);
  useEffect(() => () => void discardScreenshot(latest.current), []);

  // The page has no Send: the picked image goes in as it comes.
  const add = async () => {
    setAdding(true);
    try {
      const image = await pickImage();
      if (!image) return false;
      setDraft({ image, marks: [] });
      setResult(null);
      setFolder(countPickedImages());
      return true;
    } finally {
      setAdding(false);
    }
  };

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
        Development preview of the screenshot of a feedback message, to check a merged file.
      </Text>
      <ScreenshotField
        value={draft}
        onAdd={add}
        adding={adding}
        onChange={(value) => {
          setDraft(value);
          setResult(null);
          setFolder(countPickedImages());
        }}
        onDiscard={(deleted) => {
          setLastDelete(`Last delete: ${deleted ? 'done' : 'not done'}.`);
          setFolder(countPickedImages());
        }}
      />
      <View style={{ gap: spacing.xs }} testID="dev-picker-folder">
        <Text style={[typography.caption, { color: colors.textMuted }]}>{folderText(folder)}</Text>
        {lastDelete && <Text style={[typography.caption, { color: colors.textMuted }]}>{lastDelete}</Text>}
      </View>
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
