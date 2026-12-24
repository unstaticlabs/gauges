import { useState } from 'react';
import { Modal, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { t } from '@/i18n';
import { Button, Segmented } from '@/ui/components';
import { confirm } from '@/ui/platform';
import { useTheme } from '@/ui/theme';

import { MarkupCanvas } from './MarkupCanvas';
import { finishMarkup, undoMark, type Mark, type MarkupState, type ScreenshotDraft, type Tool } from './markup';

export interface MarkupScreenProps {
  draft: ScreenshotDraft;
  /** "Done": the marks go back to the form. */
  onDone: (marks: Mark[]) => void;
  /** "Remove", after the confirmation: the screenshot and its marks leave the form. */
  onRemove: () => void;
}

/** Asks before "Remove": the screenshot and all its marks go away. */
export function confirmRemove(): Promise<boolean> {
  return confirm({
    title: t.screenshot.removeTitle,
    message: t.screenshot.removeMessage,
    confirmLabel: t.screenshot.remove,
    cancelLabel: t.common.cancel,
    destructive: true,
  });
}

/**
 * The mark-up screen, over the whole screen: a red pen, an opaque black
 * mask, "Undo" for the last mark, and "Remove" for the screenshot. The
 * marks stay apart from the image until the merge.
 */
export function MarkupScreen({ draft, onDone, onRemove }: MarkupScreenProps) {
  const { colors, spacing, typography } = useTheme();
  const insets = useSafeAreaInsets();
  const [tool, setTool] = useState<Tool>('pen');
  const [state, setState] = useState<MarkupState>({ marks: draft.marks, draft: null });

  const remove = async () => {
    if (await confirmRemove()) onRemove();
  };
  // "Done" and the back button keep the mark under the finger too.
  const done = () => onDone(finishMarkup(state));

  return (
    <Modal visible animationType="slide" onRequestClose={done}>
      <View
        testID="markup-screen"
        style={[
          styles.screen,
          {
            backgroundColor: colors.background,
            paddingTop: insets.top + spacing.sm,
            paddingBottom: insets.bottom + spacing.sm,
          },
        ]}
      >
        <View style={[styles.column, styles.header, { paddingHorizontal: spacing.page, gap: spacing.sm }]}>
          <View style={styles.titles}>
            <Text style={[typography.heading, { color: colors.text }]} accessibilityRole="header">
              {t.screenshot.markUp}
            </Text>
            <Text style={[typography.callout, { color: colors.textMuted }]}>{t.screenshot.markUpHelp}</Text>
          </View>
          <Button label={t.screenshot.done} variant="plain" onPress={done} testID="markup-done" />
        </View>

        <View style={[styles.canvas, { marginVertical: spacing.md }]}>
          <MarkupCanvas image={draft.image} state={state} tool={tool} update={setState} />
        </View>

        <View style={[styles.column, { paddingHorizontal: spacing.page, gap: spacing.sm }]}>
          <Segmented<Tool>
            accessibilityLabel={t.screenshot.tool}
            value={tool}
            onChange={setTool}
            options={[
              { value: 'pen', label: t.screenshot.draw, testID: 'markup-tool-pen' },
              { value: 'mask', label: t.screenshot.hide, testID: 'markup-tool-mask' },
            ]}
          />
          <View style={styles.actions}>
            <Button
              label={t.common.undo}
              icon="undo"
              variant="secondary"
              disabled={state.marks.length === 0}
              onPress={() => setState(undoMark)}
              testID="markup-undo"
            />
            <Button label={t.screenshot.remove} icon="trash" variant="danger" onPress={() => void remove()} testID="markup-remove" />
          </View>
        </View>
      </View>
    </Modal>
  );
}

// The controls keep the width of the other screens on a wide window; the image takes the whole middle.
const MAX_WIDTH = 640;

const styles = StyleSheet.create({
  screen: { flex: 1 },
  column: { width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center' },
  header: { flexDirection: 'row', alignItems: 'flex-start' },
  titles: { flex: 1 },
  canvas: { flex: 1 },
  actions: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
});
