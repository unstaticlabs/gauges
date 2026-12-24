import * as Clipboard from 'expo-clipboard';
import Constants from 'expo-constants';
import { randomUUID } from 'expo-crypto';
import { Redirect, useNavigation, usePreventRemove, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { DataError, FEEDBACK_URL, getRepository } from '@/data';
import { errorMessage, t } from '@/i18n';
import { useToast } from '@/state';
import { Button, Icon, SwitchRow, TextField, TOUCH_TARGET } from '@/ui/components';
import { confirm, useAndroidKeyboardHeight } from '@/ui/platform';
import { useTheme } from '@/ui/theme';

import { Section } from '../Section';
import { canSend, editDraft, finishSending, type FormState, type FormStatus, openForm, startSending } from './draft';
import {
  buildFeedbackRequest,
  EMAIL_MAX_LENGTH,
  FEEDBACK_KINDS,
  type FeedbackContext,
  type FeedbackDraft,
  type FeedbackKind,
  hasMessage,
  leavesYourPhone,
  MESSAGE_MAX_LENGTH,
} from './request';
import { sendFeedback, type SendOutcome } from './send';

const MAX_WIDTH = 640;

/** The text of the line above Send after a send that did not reach "Sent". */
const STATUS_TEXT: Partial<Record<FormStatus, string>> = {
  failed: t.feedback.failed,
  offline: t.feedback.offline,
  rateLimited: t.feedback.rateLimited,
};

/** What the app adds to each message. It does not change while the app runs. */
const FEEDBACK_CONTEXT: FeedbackContext = {
  appVersion: Constants.expoConfig?.version ?? 'unknown',
  platform: Platform.OS === 'ios' || Platform.OS === 'android' ? Platform.OS : 'web',
};

/**
 * The feedback form. Settings opens it, and only when the address of the
 * feedback endpoint is set. The draft lives in this screen only: it is
 * never written to the device, and it goes when the screen closes.
 */
export function FeedbackScreen() {
  if (!FEEDBACK_URL) return <Redirect href="/settings" />;
  return <FeedbackForm url={FEEDBACK_URL} />;
}

function FeedbackForm({ url }: { url: string }) {
  const { colors, spacing } = useTheme();
  const insets = useSafeAreaInsets();
  const keyboardHeight = useAndroidKeyboardHeight();
  const [form, setForm] = useState<FormState>(() => openForm(randomUUID));
  const context = FEEDBACK_CONTEXT;
  const sending = useRef(false);
  const mounted = useRef(true);
  useEffect(
    () => () => {
      mounted.current = false;
    },
    [],
  );

  const { leave } = useDiscardPrompt(hasMessage(form.draft) && form.status !== 'sent');
  useAnnounce(form.status);

  const edit = (patch: Partial<FeedbackDraft>) => setForm((current) => editDraft(current, patch, randomUUID));

  const send = async () => {
    // One request for each tap, also on a fast double tap.
    if (sending.current) return;
    const next = startSending(form, context);
    if (next === form || !next.prepared) return;
    sending.current = true;
    setForm(next);
    let outcome: SendOutcome;
    try {
      // The proof goes to the configured address only, and stays in this function.
      const proof = await getRepository().signInProof();
      outcome = await sendFeedback({ url, proof, request: next.prepared, fetch: (input, init) => fetch(input, init) });
    } catch (error) {
      outcome = error instanceof DataError && error.code === 'unavailable' ? 'offline' : 'failed';
    }
    sending.current = false;
    if (mounted.current) setForm((current) => finishSending(current, outcome, randomUUID));
  };

  return (
    <ScrollView
      style={[styles.flex, { backgroundColor: colors.background }]}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'none'}
      automaticallyAdjustKeyboardInsets
      contentContainerStyle={[
        styles.content,
        {
          paddingTop: spacing.md,
          paddingBottom: insets.bottom + spacing.xxxl * 2 + keyboardHeight,
          paddingLeft: insets.left + spacing.page,
          paddingRight: insets.right + spacing.page,
        },
      ]}
    >
      <View style={[styles.column, { gap: spacing.xl }]}>
        {form.status === 'sent' && form.sentReference ? (
          <SentPanel reference={form.sentReference} onClose={leave} />
        ) : (
          <FormFields form={form} context={context} onEdit={edit} onSend={send} />
        )}
      </View>
    </ScrollView>
  );
}

function FormFields({
  form,
  context,
  onEdit,
  onSend,
}: {
  form: FormState;
  context: FeedbackContext;
  onEdit: (patch: Partial<FeedbackDraft>) => void;
  onSend: () => void;
}) {
  const { colors, spacing, typography } = useTheme();
  const { draft, status } = form;
  const busy = status === 'sending';
  // The list shows the request that Send sends: the prepared one after a
  // first try, else the one that the draft makes now.
  const request = form.prepared ?? buildFeedbackRequest(draft, context, form.reference);
  const items = leavesYourPhone(request);
  const statusText = STATUS_TEXT[status];
  const retry = status === 'failed' || status === 'offline' || status === 'rateLimited';

  return (
    <>
      <View style={{ gap: spacing.sm }}>
        <Text style={[typography.section, { color: colors.text }]} aria-hidden>
          {t.feedback.kind}
        </Text>
        <KindPicker value={draft.kind} onChange={(kind) => onEdit({ kind })} disabled={busy} />
      </View>

      <TextField
        label={t.feedback.message}
        value={draft.message}
        onChangeText={(message) => onEdit({ message })}
        placeholder={t.feedback.messagePlaceholder}
        help={t.feedback.messageCount(draft.message.length, MESSAGE_MAX_LENGTH)}
        multiline
        textAlignVertical="top"
        maxLength={MESSAGE_MAX_LENGTH}
        editable={!busy}
        inputStyle={styles.message}
        testID="feedback-message"
      />

      <TextField
        label={t.feedback.email}
        value={draft.email}
        onChangeText={(email) => onEdit({ email })}
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        inputMode="email"
        maxLength={EMAIL_MAX_LENGTH}
        editable={!busy}
        testID="feedback-email"
      />

      <SwitchRow
        label={t.feedback.supportCode}
        help={t.feedback.supportCodeHelp}
        value={draft.includeSupportCode}
        onValueChange={(includeSupportCode) => onEdit({ includeSupportCode })}
        disabled={busy}
        testID="feedback-support-code"
      />

      <Section title={t.feedback.leaves}>
        <View style={{ gap: spacing.xs }} testID="feedback-leaves">
          {items.map((item) => (
            <View key={item.key} style={[styles.item, { gap: spacing.sm }]}>
              <Text style={[typography.callout, { color: colors.textMuted }]} aria-hidden>
                •
              </Text>
              <Text style={[typography.callout, styles.flex, { color: colors.text }]}>{item.text}</Text>
            </View>
          ))}
          <Text style={[typography.callout, { color: colors.textMuted }]}>{t.feedback.leavesNothingElse}</Text>
        </View>
      </Section>

      <View style={{ gap: spacing.sm }}>
        {statusText ? (
          <Text
            style={[typography.callout, { color: colors.danger }]}
            accessibilityLiveRegion="polite"
            aria-live="polite"
            testID="feedback-status"
          >
            {statusText}
          </Text>
        ) : null}
        <Button
          label={busy ? t.feedback.sending : retry ? t.common.retry : t.feedback.send}
          onPress={onSend}
          disabled={!canSend(form)}
          busy={busy}
          testID="feedback-send"
        />
      </View>
    </>
  );
}

/**
 * The three kinds, as one choice. The options wrap to a second line on a
 * narrow screen, so that each name stays whole.
 */
function KindPicker({
  value,
  onChange,
  disabled,
}: {
  value: FeedbackKind;
  onChange: (kind: FeedbackKind) => void;
  disabled: boolean;
}) {
  const { colors, radius, spacing, typography } = useTheme();
  return (
    <View style={[styles.kinds, { gap: spacing.sm }]} accessibilityRole="radiogroup" accessibilityLabel={t.feedback.kind}>
      {FEEDBACK_KINDS.map((kind) => {
        const selected = kind === value;
        return (
          <Pressable
            key={kind}
            accessibilityRole="radio"
            accessibilityState={{ checked: selected, disabled }}
            onPress={() => onChange(kind)}
            disabled={disabled}
            testID={`feedback-kind-${kind}`}
            style={({ pressed }) => [
              styles.kind,
              {
                borderRadius: radius.full,
                paddingHorizontal: spacing.lg,
                backgroundColor: selected ? colors.accentSoft : colors.field,
                borderColor: selected ? colors.accent : 'transparent',
                opacity: pressed ? 0.6 : 1,
              },
            ]}
          >
            <Text style={[selected ? typography.bodyStrong : typography.body, { color: selected ? colors.accent : colors.text }]}>
              {t.feedback.kinds[kind]}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** "Sent", with the reference of the message, which the user can copy. */
function SentPanel({ reference, onClose }: { reference: string; onClose: () => void }) {
  const { colors, radius, spacing, typography } = useTheme();
  const showToast = useToast();

  const copy = () => {
    Clipboard.setStringAsync(reference)
      .then(() => showToast({ message: t.feedback.referenceCopied, durationMs: 2500 }))
      .catch((error) => showToast({ message: errorMessage(error, t), tone: 'error' }));
  };

  return (
    <View style={{ gap: spacing.lg }} testID="feedback-sent">
      <View style={[styles.item, { gap: spacing.sm }]}>
        <Icon name="check" color={colors.accent} size={24} />
        <Text style={[typography.heading, styles.flex, { color: colors.text }]} accessibilityRole="header">
          {t.feedback.sent}
        </Text>
      </View>
      <View style={[{ gap: spacing.xs, padding: spacing.md, borderRadius: radius.md, backgroundColor: colors.field }]}>
        <Text style={[typography.captionStrong, { color: colors.textMuted }]}>{t.feedback.reference}</Text>
        <Text selectable style={[typography.callout, { color: colors.text }]} testID="feedback-reference">
          {reference}
        </Text>
      </View>
      <View style={[styles.actions, { gap: spacing.sm }]}>
        <Button label={t.feedback.copyReference} icon="copy" variant="secondary" onPress={copy} testID="feedback-copy" />
        <Button label={t.common.close} onPress={onClose} testID="feedback-close" />
      </View>
    </View>
  );
}

/** Screen readers hear the result of a send, also on iOS, where a live region does not speak. */
function useAnnounce(status: FormStatus) {
  useEffect(() => {
    const text = status === 'sent' ? t.feedback.sent : STATUS_TEXT[status];
    if (text && Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(text);
  }, [status]);
}

/** Asks before the user leaves a form with a message that was not sent. */
function useDiscardPrompt(unsent: boolean): { leave: () => void } {
  const navigation = useNavigation();
  const router = useRouter();
  const [leaving, setLeaving] = useState(false);

  usePreventRemove(unsent && !leaving, ({ data }) => {
    void confirm({
      title: t.feedback.unsavedTitle,
      message: t.feedback.unsavedBody,
      confirmLabel: t.gauge.discard,
      cancelLabel: t.gauge.keepEditing,
      destructive: true,
    }).then((ok) => {
      if (ok) navigation.dispatch(data.action);
    });
  });

  useEffect(() => {
    if (leaving) router.back();
  }, [leaving, router]);

  return { leave: () => setLeaving(true) };
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  content: {
    alignItems: 'center',
  },
  column: {
    width: '100%',
    maxWidth: MAX_WIDTH,
  },
  message: {
    minHeight: 140,
  },
  kinds: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  kind: {
    minHeight: TOUCH_TARGET,
    justifyContent: 'center',
    borderWidth: 1.5,
  },
  item: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
});
