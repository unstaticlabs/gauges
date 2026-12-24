import { useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';

import { t } from '@/i18n';
import { Button } from '@/ui/components';
import { useTheme } from '@/ui/theme';

import { discardPickedImage } from './discardImage';
import { MarkLayer } from './MarkLayer';
import { confirmRemove, MarkupScreen } from './MarkupScreen';
import { fitContain, type ScreenshotDraft } from './markup';
import { pickImage } from './pickImage';

export interface ScreenshotFieldProps {
  value: ScreenshotDraft | null;
  onChange: (value: ScreenshotDraft | null) => void;
  /** Called with the answer of each delete of a copy: `true` when no copy is left. */
  onDiscard?: (deleted: boolean) => void;
}

const PREVIEW_HEIGHT = 160;

/**
 * Deletes what the device keeps of a screenshot: the copy of the picked
 * image (see `discardImage.ts`). The form calls it when it closes and after
 * the message is sent; the field calls it on "Remove".
 */
export function discardScreenshot(draft: ScreenshotDraft | null | undefined): Promise<boolean> {
  return discardPickedImage(draft?.image);
}

/**
 * The screenshot of a feedback message. With none, "Add a screenshot" opens
 * the photo picker; the mark-up screen opens on the picked image. With one,
 * a preview with its marks, "Edit the marks", and "Remove". Nothing is
 * picked without a press of the user.
 */
export function ScreenshotField({ value, onChange, onDiscard }: ScreenshotFieldProps) {
  const { colors, radius, spacing, typography } = useTheme();
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState(false);
  const [previewWidth, setPreviewWidth] = useState(0);

  // The image leaves the form: its copy leaves the device.
  const replace = (next: ScreenshotDraft | null) => {
    if (value && value.image.uri !== next?.image.uri) void discardScreenshot(value).then((deleted) => onDiscard?.(deleted));
    onChange(next);
  };

  const add = async () => {
    setError(false);
    try {
      const image = await pickImage();
      if (!image) return;
      replace({ image, marks: [] });
      setEditing(true);
    } catch {
      setError(true);
    }
  };

  const remove = () => {
    setEditing(false);
    replace(null);
  };

  if (!value) {
    return (
      <View style={{ gap: spacing.xs }}>
        <Button label={t.screenshot.add} icon="image" variant="secondary" onPress={() => void add()} testID="screenshot-add" />
        <Text style={[typography.caption, { color: colors.textMuted }]}>{t.screenshot.addHelp}</Text>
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
            <MarkLayer marks={value.marks} image={value.image} width={frame.width} height={frame.height} />
          </View>
        )}
      </View>
      <Text style={[typography.bodyStrong, { color: colors.text }]}>{t.screenshot.added}</Text>
      <View style={[styles.actions, { gap: spacing.sm }]}>
        <Button label={t.screenshot.editMarks} icon="edit" variant="secondary" onPress={() => setEditing(true)} testID="screenshot-edit" />
        <Button
          label={t.screenshot.remove}
          icon="trash"
          variant="danger"
          onPress={() => void confirmRemove().then((yes) => yes && remove())}
          testID="screenshot-remove"
        />
      </View>
      {editing && (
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
