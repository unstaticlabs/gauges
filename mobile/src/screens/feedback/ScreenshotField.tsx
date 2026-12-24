import { useState } from 'react';
import { Image, Platform, StyleSheet, Text, View } from 'react-native';

import { t } from '@/i18n';
import { Button } from '@/ui/components';
import { useTheme } from '@/ui/theme';

import { discardPickedImage } from './discardImage';
import { MarkLayer } from './MarkLayer';
import { confirmRemove, MarkupScreen } from './MarkupScreen';
import { fitContain, toScreenMarks, type ScreenshotDraft } from './markup';
import { askToRemoveScreenshot, removeScreenshot, type ScreenshotRemoval } from './removeScreenshot';

export interface ScreenshotFieldProps {
  value: ScreenshotDraft | null;
  /** New marks, or none ("Remove"). The picked image comes through `onAdd`. */
  onChange: (value: ScreenshotDraft | null) => void;
  /**
   * "Add a screenshot": opens the photo picker, and puts the picked image in
   * `value`. Resolves `true` when the image is in `value`, then the mark-up
   * screen opens; `false` when there is none. Rejects when the picker
   * failed. Call it directly from the press: on the web, browsers open the
   * file dialog only for a user action.
   */
  onAdd: () => Promise<boolean>;
  /** From the press on "Add a screenshot" until the image is in `value`, or the pick ends: the button shows it works. */
  adding?: boolean;
  /** Called with the answer of each delete of a copy: `true` when no copy is left. */
  onDiscard?: (deleted: boolean) => void;
  /** While a send runs: "Add a screenshot", "Edit the marks", and "Remove" are off. The preview stays. */
  disabled?: boolean;
}

const PREVIEW_HEIGHT = 160;

/**
 * Deletes what the device keeps of a screenshot: the copy of the picked
 * image (see `discardImage.ts`). Each "Remove" calls it, through
 * `screenshotRemoval`; the development preview calls
 * it when the page closes. The feedback form deletes the copy itself:
 * `screenshotCleanup.left` when it closes and after the message is sent,
 * and `discardPickedImage` for an image that comes when it cannot take it
 * (`pick.ts`).
 */
export function discardScreenshot(draft: ScreenshotDraft | null | undefined): Promise<boolean> {
  return discardPickedImage(draft?.image);
}

/**
 * The removal of the screenshot, with its question and the delete of its
 * copy: "Remove" in the field and in the mark-up screen, and "Remove the
 * screenshot" under "too large" in the form, all take this one path.
 */
export function screenshotRemoval(change: (next: null) => void, onDiscard?: (deleted: boolean) => void): ScreenshotRemoval {
  return { confirm: confirmRemove, discard: discardScreenshot, change, onDiscard };
}

/**
 * The screenshot of a feedback message. With none, "Add a screenshot" opens
 * the photo picker; the mark-up screen opens on the picked image. With one,
 * a preview with its marks, "Edit the marks", and "Remove". Nothing is
 * picked without a press of the user.
 */
export function ScreenshotField({ value, onChange, onAdd, adding = false, onDiscard, disabled = false }: ScreenshotFieldProps) {
  const { colors, radius, spacing, typography } = useTheme();
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState(false);
  const [previewWidth, setPreviewWidth] = useState(0);

  // The image leaves the form: its copy leaves the device.
  const removal = screenshotRemoval(onChange, onDiscard);

  const add = async () => {
    setError(false);
    try {
      if (await onAdd()) setEditing(true);
    } catch {
      setError(true);
    }
  };

  // The mark-up screen asked already.
  const remove = () => {
    setEditing(false);
    if (value) removeScreenshot(value, removal);
  };

  if (!value) {
    return (
      <View style={{ gap: spacing.xs }}>
        <Button
          label={t.screenshot.add}
          icon="image"
          variant="secondary"
          onPress={() => void add()}
          disabled={disabled}
          busy={adding}
          testID="screenshot-add"
        />
        {/* On the web, the app runs on a computer too: the help does not name the buttons of a phone. */}
        <Text style={[typography.caption, { color: colors.textMuted }]}>
          {Platform.OS === 'web' ? t.screenshot.addHelpWeb : t.screenshot.addHelp}
        </Text>
        {error && (
          <Text style={[typography.caption, { color: colors.danger }]} accessibilityRole="alert">
            {t.screenshot.openError}
          </Text>
        )}
      </View>
    );
  }

  const frame = fitContain(value.image, { width: previewWidth, height: PREVIEW_HEIGHT });
  return (
    <View style={{ gap: spacing.sm }} testID="screenshot-added">
      <View
        style={[styles.preview, { backgroundColor: colors.field, borderRadius: radius.md }]}
        onLayout={(event) => setPreviewWidth(event.nativeEvent.layout.width)}
        accessible
        accessibilityRole="image"
        accessibilityLabel={t.screenshot.preview}
      >
        {frame.width > 0 && (
          <View style={{ position: 'absolute', left: frame.x, top: frame.y, width: frame.width, height: frame.height }}>
            <Image source={{ uri: value.image.uri }} style={StyleSheet.absoluteFill} resizeMode="stretch" />
            <MarkLayer shapes={toScreenMarks(value.marks, value.image)} image={value.image} width={frame.width} height={frame.height} />
          </View>
        )}
      </View>
      <Text style={[typography.bodyStrong, { color: colors.text }]}>{t.screenshot.added}</Text>
      <View style={[styles.actions, { gap: spacing.sm }]}>
        <Button
          label={t.screenshot.editMarks}
          icon="edit"
          variant="secondary"
          onPress={() => setEditing(true)}
          disabled={disabled}
          testID="screenshot-edit"
        />
        <Button
          label={t.screenshot.remove}
          icon="trash"
          variant="danger"
          onPress={() => void askToRemoveScreenshot(value, removal)}
          disabled={disabled}
          testID="screenshot-remove"
        />
      </View>
      {editing && !disabled && (
        <MarkupScreen
          draft={value}
          onDone={(marks) => {
            onChange({ ...value, marks });
            setEditing(false);
          }}
          onRemove={remove}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  preview: { height: PREVIEW_HEIGHT, overflow: 'hidden' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
});
