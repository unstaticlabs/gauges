import * as Clipboard from 'expo-clipboard';
import Constants from 'expo-constants';
import { randomUUID } from 'expo-crypto';
import { Redirect, useNavigation, usePreventRemove, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, type HostInstance, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { FEEDBACK_URL, getRepository } from '@/data';
import { errorMessage, t } from '@/i18n';
import { useSession, useToast } from '@/state';
import { Button, Icon, TextField, TOUCH_TARGET } from '@/ui/components';
import { confirm, useAndroidKeyboardHeight } from '@/ui/platform';
import { fonts, useTheme } from '@/ui/theme';

import { Section } from '../Section';
import { sendAnnouncement, STATUS_TEXT, supportCodeAnnouncement } from './announce';
import { canSend, editDraft, finishSending, type FormState, type FormStatus, openForm, startSending } from './draft';
import { type ProofContents, readProof, shownProof } from './proof';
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
import { useAnnouncer } from './useAnnouncer';

const MAX_WIDTH = 640;

/** On the web, the app runs on a computer too: the texts say "device", not "phone". */
const ON_WEB = Platform.OS === 'web';

/**
 * The web can focus a text only when it has a tab index; -1 keeps it out of
 * the Tab order. React Native Web reads `tabIndex`, which the types of
 * React Native do not have.
 */
const FOCUSABLE_ON_WEB = (ON_WEB ? { tabIndex: -1 } : {}) as object;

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

/**
 * The contents of the sign-in proof, read from the token. Only this summary
 * stays, never the token. Before the token is read, the line is the
 * estimate of the session, which names all that each login can share. Once
 * read (when the form opens, or at Send), the line names the token, and it
 * never goes back to the estimate.
 */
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
        // Offline with an old token: the line stays the estimate until Send reads the token.
      });
    return () => {
      live = false;
    };
  }, [user?.uid]);
  return [shownProof(read, user), take];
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
  const { announce, region } = useAnnouncer('feedback-live');
  useSendAnnouncement(form.status, announce);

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
          <SentPanel reference={form.sentReference} email={form.sentEmail} onClose={leave} />
        ) : (
          <FormFields form={form} proof={proof} onEdit={edit} onSend={send} announce={announce} />
        )}
      </View>
      {region}
    </ScrollView>
  );
}

function FormFields({
  form,
  proof,
  onEdit,
  onSend,
  announce,
}: {
  form: FormState;
  proof: ProofContents;
  onEdit: (patch: Partial<FeedbackDraft>) => void;
  onSend: () => void;
  announce: (text: string) => void;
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
  const leaveEmail = () => {
    setEmailTouched(true);
    // Heard when the user leaves the field with a wrong address.
    if (!isEmailValid(draft.email)) announce(t.feedback.emailInvalid);
  };
  const toggleSupportCode = () => {
    const included = !draft.includeSupportCode;
    onEdit({ includeSupportCode: included });
    announce(supportCodeAnnouncement(included));
  };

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
        onBlur={leaveEmail}
        help={t.feedback.emailHelp}
        error={emailError}
        announceError={false}
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        inputMode="email"
        maxLength={EMAIL_MAX_LENGTH}
        editable={!busy}
        testID="feedback-email"
      />

      <Section title={ON_WEB ? t.feedback.leavesWeb : t.feedback.leaves}>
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
                    onPress={toggleSupportCode}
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
        {/* Screen readers hear this text through the announcer of the screen, once. */}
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
            // React Native Web drops `accessibilityState`; this gives the
            // web the same "checked" state as iOS and Android.
            aria-checked={selected}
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
function SentPanel({ reference, email, onClose }: { reference: string; email: string | null; onClose: () => void }) {
  const { colors, radius, spacing, typography } = useTheme();
  const showToast = useToast();
  const [copied, setCopied] = useState(false);
  const { announce, region } = useAnnouncer('feedback-sent-live');
  const title = useFocusOnMount();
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
        <Text
          ref={title}
          style={[typography.heading, styles.flex, { color: colors.text }]}
          accessibilityRole="header"
          {...FOCUSABLE_ON_WEB}
          testID="feedback-sent-title"
        >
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
        {/* "Copied" keeps the width of "Copy reference", so "Close" never moves. */}
        <Button
          label={copied ? t.feedback.referenceCopiedShort : t.feedback.copyReference}
          accessibilityLabel={copied ? t.feedback.referenceCopied : t.feedback.copyReference}
          widthLabel={t.feedback.copyReference}
          icon={copied ? 'check' : 'copy'}
          variant="secondary"
          onPress={copy}
          testID="feedback-copy"
        />
        <Button label={t.common.close} onPress={onClose} testID="feedback-close" />
      </View>
      {region}
    </View>
  );
}

/** Screen readers hear the error of a send once, when the send ends. "Sent" moves the focus instead. */
function useSendAnnouncement(status: FormStatus, announce: (text: string) => void) {
  const previous = useRef<FormStatus>(status);
  useEffect(() => {
    const text = sendAnnouncement(previous.current, status);
    previous.current = status;
    if (text) announce(text);
  }, [status, announce]);
}

/**
 * Moves the focus of the screen reader (and of the keyboard, on the web) to
 * an element when it appears. The button that had the focus is gone.
 */
function useFocusOnMount() {
  const ref = useRef<HostInstance>(null);
  useEffect(() => {
    // After the first layout, so that the element can take the focus.
    const timer = setTimeout(() => {
      const element = ref.current;
      if (!element) return;
      if (ON_WEB) (element as unknown as { focus?: () => void }).focus?.();
      else AccessibilityInfo.sendAccessibilityEvent(element, 'focus');
    }, 100);
    return () => clearTimeout(timer);
  }, []);
  return ref;
}

/** Asks before the user leaves a form with a text that was not sent: the form keeps nothing. */
function useDiscardPrompt(unsent: boolean): { leave: () => void } {
  const navigation = useNavigation();
  const router = useRouter();
  const [leaving, setLeaving] = useState(false);

  usePreventRemove(unsent && !leaving, ({ data }) => {
    void confirm({
      title: t.feedback.unsavedTitle,
      message: ON_WEB ? t.feedback.unsavedBodyWeb : t.feedback.unsavedBody,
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
});
