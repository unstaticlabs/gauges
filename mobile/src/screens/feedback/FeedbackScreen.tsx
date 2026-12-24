import * as Clipboard from 'expo-clipboard';
import Constants from 'expo-constants';
import { randomUUID } from 'expo-crypto';
import { Redirect, useNavigation, usePreventRemove, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { FEEDBACK_URL, getRepository } from '@/data';
import { errorMessage, t } from '@/i18n';
import { useSession, useToast } from '@/state';
import { Button, Icon, TextField, TOUCH_TARGET } from '@/ui/components';
import { confirm, useAndroidKeyboardHeight } from '@/ui/platform';
import { fonts, useTheme } from '@/ui/theme';

import { Section } from '../Section';
import { canSend, editDraft, finishSending, type FormState, type FormStatus, openForm, startSending } from './draft';
import { guessProof, type ProofContents, readProof } from './proof';
import {
  buildFeedbackRequest,
  EMAIL_MAX_LENGTH,
  FEEDBACK_KINDS,
  type FeedbackContext,
  type FeedbackDraft,
  type FeedbackKind,
  isEmailValid,
  leavesYourPhone,
  MESSAGE_MAX_LENGTH,
  MESSAGE_WARN_AT,
} from './request';
import { sendFeedback } from './send';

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

/** The contents of the sign-in proof, read from the token. Only this summary stays, never the token. */
function useProofContents(): [ProofContents, (token: string) => void] {
  const { user } = useSession();
  const [read, setRead] = useState<ProofContents | null>(null);
  const take = (token: string) => {
    const contents = readProof(token);
    if (contents) setRead(contents);
  };
  useEffect(() => {
    let live = true;
    getRepository()
      .signInProof()
      .then((token) => {
        const contents = readProof(token);
        if (live && contents) setRead(contents);
      })
      .catch(() => {
        // Offline with an old token: the line uses the session user until a send reads the token.
      });
    return () => {
      live = false;
    };
  }, [user?.uid]);
  return [read ?? guessProof(user), take];
}

function FeedbackForm({ url }: { url: string }) {
  const { colors, spacing } = useTheme();
  const insets = useSafeAreaInsets();
  const keyboardHeight = useAndroidKeyboardHeight();
  const [form, setForm] = useState<FormState>(() => openForm(randomUUID));
  const [proof, takeProof] = useProofContents();
  const sending = useRef(false);
  const mounted = useRef(true);
  useEffect(
    () => () => {
      mounted.current = false;
    },
    [],
  );

  const draftHasContent = form.draft.message.trim() !== '' || form.draft.email.trim() !== '';
  const { leave } = useDiscardPrompt(draftHasContent && form.status !== 'sent');
  const [announcement, announce] = useAnnouncer();

  const edit = (patch: Partial<FeedbackDraft>) => setForm((current) => editDraft(current, patch, randomUUID));

  const send = async () => {
    // One request for each tap, also on a fast double tap.
    if (sending.current) return;
    const next = startSending(form, FEEDBACK_CONTEXT);
    if (next === form || !next.prepared) return;
    sending.current = true;
    setForm(next);
    // The proof goes to the configured address only, and stays inside `sendFeedback`.
    const outcome = await sendFeedback({
      url,
      getProof: () => getRepository().signInProof(),
      onProof: takeProof,
      request: next.prepared,
      fetch: (input, init) => fetch(input, init),
    });
    sending.current = false;
    if (!mounted.current) return;
    setForm((current) => finishSending(current, outcome, randomUUID));
    announce(announcementOf(outcome));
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
        <WebLiveRegion text={announcement} />
        {form.status === 'sent' && form.sentReference ? (
          <SentPanel reference={form.sentReference} email={form.sentEmail} onClose={leave} announce={announce} />
        ) : (
          <FormFields form={form} proof={proof} onEdit={edit} onSend={send} />
        )}
      </View>
    </ScrollView>
  );
}

function FormFields({
  form,
  proof,
  onEdit,
  onSend,
}: {
  form: FormState;
  proof: ProofContents;
  onEdit: (patch: Partial<FeedbackDraft>) => void;
  onSend: () => void;
}) {
  const { colors, spacing, typography } = useTheme();
  const { draft, status } = form;
  const busy = status === 'sending';
  const [emailTouched, setEmailTouched] = useState(false);
  // The list shows the request that Send sends: the prepared one after a
  // first try, else the one that the draft makes now.
  const request = form.prepared ?? buildFeedbackRequest(draft, FEEDBACK_CONTEXT, form.reference);
  const items = leavesYourPhone(request, proof);
  const statusText = STATUS_TEXT[status];
  // After "too many messages", an immediate new try would fail too: the button stays "Send".
  const retry = status === 'failed' || status === 'offline';
  const left = MESSAGE_MAX_LENGTH - draft.message.length;
  const emailError = emailTouched && !isEmailValid(draft.email) ? t.feedback.emailInvalid : null;

  return (
    <>
      <View style={{ gap: spacing.sm }}>
        <Text style={[typography.section, { color: colors.text }]}>{t.feedback.kind}</Text>
        <KindPicker value={draft.kind} onChange={(kind) => onEdit({ kind })} disabled={busy} />
      </View>

      <TextField
        label={t.feedback.message}
        value={draft.message}
        onChangeText={(message) => onEdit({ message })}
        placeholder={t.feedback.messagePlaceholder}
        help={draft.message.length >= MESSAGE_WARN_AT ? t.feedback.charactersLeft(left) : undefined}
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
        onBlur={() => setEmailTouched(true)}
        help={t.feedback.emailHelp}
        error={emailError}
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        inputMode="email"
        maxLength={EMAIL_MAX_LENGTH}
        editable={!busy}
        testID="feedback-email"
      />

      <Section title={t.feedback.leaves}>
        <View style={{ gap: spacing.sm }} testID="feedback-leaves">
          {items.map((item) => (
            <View key={item.key} style={[styles.item, { gap: spacing.sm }]}>
              <Text style={[typography.callout, { color: colors.textMuted }]} aria-hidden>
                •
              </Text>
              <View style={[styles.flex, { gap: spacing.xxs }]}>
                {item.title ? <Text style={[typography.callout, styles.strong, { color: colors.text }]}>{item.title}</Text> : null}
                <Text style={[item.title ? typography.caption : typography.callout, { color: item.title ? colors.textMuted : colors.text }]}>
                  {item.text}
                </Text>
                {item.key === 'support_code' ? (
                  <Button
                    label={draft.includeSupportCode ? t.feedback.item.removeSupportCode : t.feedback.item.addSupportCode}
                    variant="plain"
                    onPress={() => onEdit({ includeSupportCode: !draft.includeSupportCode })}
                    disabled={busy}
                    style={[styles.start, { marginLeft: -spacing.sm }]}
                    testID="feedback-support-code"
                  />
                ) : null}
              </View>
            </View>
          ))}
          <Text style={[typography.callout, { color: colors.textMuted }]}>{t.feedback.leavesNothingElse}</Text>
        </View>
      </Section>

      <View style={{ gap: spacing.sm }}>
        {statusText ? (
          <Text style={[typography.callout, { color: colors.danger }]} testID="feedback-status">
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

/**
 * "Sent", with the reference of the message. The screen stays until the
 * user closes it. The reference is never cut: on a narrow screen it breaks
 * after its third hyphen, never inside a group.
 */
function SentPanel({
  reference,
  email,
  onClose,
  announce,
}: {
  reference: string;
  email: string | null;
  onClose: () => void;
  announce: (text: string) => void;
}) {
  const { colors, radius, spacing, typography } = useTheme();
  const showToast = useToast();
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);

  const copy = () => {
    Clipboard.setStringAsync(reference)
      .then(() => {
        setCopied(true);
        announce(t.feedback.referenceCopied);
      })
      .catch((error) => showToast({ message: errorMessage(error, t), tone: 'error' }));
  };

  const groups = reference.split('-');
  const head = `${groups.slice(0, 3).join('-')}-`;
  const tail = groups.slice(3).join('-');

  return (
    <View style={{ gap: spacing.lg }} testID="feedback-sent">
      <View style={[styles.item, { gap: spacing.sm }]}>
        <Icon name="check" color={colors.accent} size={24} />
        <Text style={[typography.heading, styles.flex, { color: colors.text }]} accessibilityRole="header">
          {t.feedback.sent}
        </Text>
      </View>
      <Text style={[typography.callout, { color: colors.text }]}>
        {email ? t.feedback.sentWithEmail(email) : t.feedback.sentWithoutEmail}
      </Text>
      <View style={{ gap: spacing.sm }}>
        <View
          style={{ gap: spacing.xs, padding: spacing.md, borderRadius: radius.md, backgroundColor: colors.field }}
          accessible
          accessibilityLabel={t.feedback.referenceLabel(reference)}
          testID="feedback-reference"
        >
          <Text style={[typography.captionStrong, { color: colors.textMuted }]}>{t.feedback.reference}</Text>
          <View style={styles.reference}>
            <Text selectable style={[typography.callout, { color: colors.text }]}>
              {head}
            </Text>
            <Text selectable style={[typography.callout, { color: colors.text }]}>
              {tail}
            </Text>
          </View>
        </View>
        <Text style={[typography.caption, { color: colors.textMuted }]}>{t.feedback.referenceHelp}</Text>
      </View>
      <View style={[styles.actions, { gap: spacing.sm }]}>
        <Button
          label={copied ? t.feedback.referenceCopied : t.feedback.copyReference}
          icon={copied ? 'check' : 'copy'}
          variant="secondary"
          onPress={copy}
          testID="feedback-copy"
        />
        <Button label={t.common.close} onPress={onClose} testID="feedback-close" />
      </View>
    </View>
  );
}

/** The text that screen readers hear for a status, or `null`. */
const announcementOf = (status: FormStatus) => (status === 'sent' ? t.feedback.sent : (STATUS_TEXT[status] ?? null));

/**
 * Screen readers hear the result of each send. iOS and Android get it from
 * the system. React Native Web does not implement the system call, so the
 * web gets it from a live region that stays on the screen (`WebLiveRegion`):
 * a live region that appears with its text is not read. Gives the text of
 * that region, and the function that announces. Two equal results in a row
 * differ by an invisible space, so that the second is read too.
 */
function useAnnouncer(): [string, (text: string | null) => void] {
  const [announcement, setAnnouncement] = useState('');
  const announce = (text: string | null) => {
    if (!text) return;
    if (Platform.OS === 'web') setAnnouncement((previous) => (previous === text ? `${text}\u00a0` : text));
    else AccessibilityInfo.announceForAccessibility(text);
  };
  return [announcement, announce];
}

/** A live region for screen readers on the web. It takes no space and shows nothing. */
function WebLiveRegion({ text }: { text: string }) {
  if (Platform.OS !== 'web') return null;
  return (
    <View role="status" aria-live="polite" style={styles.visuallyHidden} testID="feedback-live-region">
      <Text>{text}</Text>
    </View>
  );
}

/** Asks before the user leaves a form with a text that was not sent: the form keeps nothing. */
function useDiscardPrompt(unsent: boolean): { leave: () => void } {
  const navigation = useNavigation();
  const router = useRouter();
  const [leaving, setLeaving] = useState(false);

  usePreventRemove(unsent && !leaving, ({ data }) => {
    void confirm({
      title: t.feedback.unsavedTitle,
      message: t.feedback.unsavedBody,
      confirmLabel: t.feedback.discard,
      cancelLabel: t.feedback.keepWriting,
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
  strong: {
    fontFamily: fonts.semibold,
  },
  start: {
    alignSelf: 'flex-start',
  },
  reference: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  visuallyHidden: {
    position: 'absolute',
    width: 1,
    height: 1,
    overflow: 'hidden',
    opacity: 0,
  },
});
