import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text } from 'react-native';

import { FEEDBACK_URL } from '@/data';
import { t } from '@/i18n';
import { Icon } from '@/ui/components/Icon';
import { useTheme } from '@/ui/theme';

import { Section } from '../Section';

/**
 * Settings → "Help and feedback", with the row that opens the feedback
 * form. Without the address of the feedback endpoint (`FEEDBACK_URL`), it
 * renders nothing, so Settings stays as it was.
 */
export function HelpSection({ url = FEEDBACK_URL }: { url?: string | null }) {
  return url ? <HelpSectionContent /> : null;
}

function HelpSectionContent() {
  const { colors, spacing, typography } = useTheme();
  const router = useRouter();
  return (
    <Section title={t.feedback.section}>
      <Pressable
        accessibilityRole="button"
        accessibilityHint={t.feedback.openHint}
        onPress={() => router.push('/feedback')}
        style={({ pressed }) => [styles.row, { gap: spacing.md, opacity: pressed ? 0.6 : 1 }]}
        testID="open-feedback"
      >
        <Text style={[typography.body, styles.grow, { color: colors.text }]}>{t.feedback.open}</Text>
        <Icon name="chevronRight" color={colors.textMuted} size={18} />
      </Pressable>
    </Section>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 48,
  },
  grow: {
    flex: 1,
  },
});
