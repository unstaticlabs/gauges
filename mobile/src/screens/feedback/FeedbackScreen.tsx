import * as Clipboard from 'expo-clipboard';
import Constants from 'expo-constants';
import { randomUUID } from 'expo-crypto';
import { Redirect, usePreventRemove, useRouter } from 'expo-router';
import { type RefObject, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, type HostInstance, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { FEEDBACK_URL, getRepository } from '@/data';
import { errorMessage, t } from '@/i18n';
import { useSession, useToast } from '@/state';
import { Button, Icon, TextField, TOUCH_TARGET } from '@/ui/components';
import { confirm, type ConfirmOptions, useAndroidKeyboardHeight } from '@/ui/platform';
import { fonts, useTheme } from '@/ui/theme';

import { Section } from '../Section';
import { ActivityBar } from './ActivityBar';
import { formAnnouncement, statusText, supportCodeAnnouncement } from './announce';
import { screenshotCleanup } from './cleanup';
import { discardPickedImage } from './discardImage';
import { canSend, editDraft, editScreenshot, type FormState, type FormStatus, isBusy, openForm, showsRemoveUnderStatus } from './draft';
import { leavePrompt } from './leavePrompt';
import type { ScreenshotDraft } from './markup';
import { useImageMerger } from './mergeImage';
import { createPicker } from './pick';
import { pickImage } from './pickImage';
import { type ProofContents, readProof, shownProof } from './proof';
import {
  buildFeedbackRequest,
  EMAIL_MAX_LENGTH,
  FEEDBACK_KINDS,
  type FeedbackContext,
  type FeedbackDraft,
  type FeedbackKind,
  hasMessage,
  isEmailValid,
  leavesYourPhone,
  MESSAGE_MAX_LENGTH,
  MESSAGE_WARN_AT,
} from './request';
import { askToRemoveScreenshot } from './removeScreenshot';
import { ScreenshotField, screenshotRemoval } from './ScreenshotField';
import { sendFeedback } from './send';
import { createLeaveGate, type LeaveGate } from './leaveGate';
import { createSubmitter } from './submit';
import { useAnnouncer } from './useAnnouncer';
import { watchPage } from './watchPage';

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

/**
 * Deletes what the device keeps of a screenshot: the folder of the picker
 * is emptied when the form opens, and the copy of the picked image goes
 * when the form closes (see `cleanup.ts`). At the close, it reads the form
 * as it is then (`form`, the same reference as the picker reads), not as it was at the last render: an image that
 * the form took just before it closed goes too.
 */
function useScreenshotCleanup(form: RefObject<FormState>) {
  useEffect(() => {
    // The form as it is at the close: the ref is the form, not an element that React renders.
    const now = () => form.current;
    void screenshotCleanup.opened();
    return () => void screenshotCleanup.left(now().screenshot);
  }, [form]);
}

function FeedbackForm({ url }: { url: string }) {
  const { colors, spacing } = useTheme();
  const insets = useSafeAreaInsets();
  const keyboardHeight = useAndroidKeyboardHeight();
  const [form, setForm] = useState<FormState>(() => openForm(randomUUID));
  // The form as it is now, also before the next render. Each change goes
  // through `write`. The picker reads it again when its wait ends; the
  // submitter reads it once, at the tap on Send; the cleanup reads it at the close.
  const current = useRef(form);
  const write = (next: FormState) => {
    current.current = next;
    setForm(next);
  };
  const [proof, takeProof] = useProofContents();
  const merger = useImageMerger();
  const mounted = useRef(true);
  useEffect(
    () => () => {
      mounted.current = false;
    },
    [],
  );
  useScreenshotCleanup(current);

  // The question when leaving, as Send sees it: no request leaves while it shows, nor after "Discard".
  const [gate] = useState(createLeaveGate);
  const { leave } = useLeavePrompt(leavePrompt(form, ON_WEB) !== null, () => leavePrompt(current.current, ON_WEB), gate);
  const { announce, region } = useAnnouncer('feedback-live');
  useSendAnnouncement(form.status, form.screenshot !== null, announce);

  const edit = (patch: Partial<FeedbackDraft>) => write(editDraft(current.current, patch, randomUUID));
  const editShot = (screenshot: ScreenshotDraft | null) => write(editScreenshot(current.current, screenshot, randomUUID));

  // Send waits for the end of a pick, and an image that comes when the form cannot take it loses its copy at once.
  const picker = useRef<ReturnType<typeof createPicker> | null>(null);
  const addShot = async () => {
    picker.current ??= createPicker({
      pick: pickImage,
      read: () => current.current,
      write: (next) => {
        if (mounted.current) write(next);
      },
      isOpen: () => mounted.current,
      discard: discardPickedImage,
      newReference: randomUUID,
      watch: watchPage,
    });
    return (await picker.current.add()) === 'taken';
  };

  // One merge and one request for each tap, also on a fast double tap: the submitter runs one send at a time.
  // It is made at the first tap; what it calls does not change while the form is open.
  const submitter = useRef<ReturnType<typeof createSubmitter> | null>(null);
  const send = () => {
    submitter.current ??= createSubmitter({
      context: FEEDBACK_CONTEXT,
      merge: (screenshot) => merger.merge(screenshot),
      // The proof goes to the configured address only, and stays inside `sendFeedback`.
      send: (request, timeoutMs) =>
        sendFeedback({
          url,
          getProof: () => getRepository().signInProof(),
          onProof: takeProof,
          request,
          fetch: (input, init) => fetch(input, init),
          timeoutMs,
        }),
      newReference: randomUUID,
      onState: (next) => {
        if (mounted.current) write(next);
      },
      isOpen: () => mounted.current,
      leaving: gate.wait,
      // The screenshot left with the message: its copy leaves the device.
      onSent: (screenshot) => void screenshotCleanup.left(screenshot),
    });
    void submitter.current.submit(current.current);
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
          <FormFields
            form={form}
            proof={proof}
            onEdit={edit}
            onScreenshot={editShot}
            onAddScreenshot={addShot}
            onSend={send}
            announce={announce}
          />
        )}
      </View>
      {region}
      {merger.renderer}
    </ScrollView>
  );
}

function FormFields({
  form,
  proof,
  onEdit,
  onScreenshot,
  onAddScreenshot,
  onSend,
  announce,
}: {
  form: FormState;
  proof: ProofContents;
  onEdit: (patch: Partial<FeedbackDraft>) => void;
  onScreenshot: (screenshot: ScreenshotDraft | null) => void;
  onAddScreenshot: () => Promise<boolean>;
  onSend: () => void;
  announce: (text: string) => void;
}) {
  const { colors, spacing, typography } = useTheme();
  const { draft, status, screenshot } = form;
  const busy = isBusy(form);
  const [emailTouched, setEmailTouched] = useState(false);
  // The list shows the request that Send sends: the prepared one after a
  // first try, else the one that the draft makes now. A screenshot in the
  // form has its line from the start, before Send merges it.
  const request = form.prepared ?? buildFeedbackRequest(draft, FEEDBACK_CONTEXT, form.reference);
  const items = leavesYourPhone(request, proof, screenshot !== null);
  const error = statusText(status, screenshot !== null);
  // The area above Send shows one thing at a time: the error first, then the step of a send with a screenshot, then the hint.
  const phase =
    screenshot && status === 'preparing' ? t.feedback.preparing : screenshot && status === 'sending' ? t.feedback.sendingScreenshot : null;
  const hint = screenshot && !error && !phase && !hasMessage(draft) ? t.feedback.needMessage : null;
  // After "too many messages", an immediate new try would fail too: the button stays "Send".
  const retry = status === 'failed' || status === 'offline' || status === 'prepareFailed';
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
  // "Remove the screenshot" under "too large": the path of "Remove" in the field. Then the focus goes to Send.
  const [sendRef, focusSend] = useFocusOnDemand();
  const removeHere = () => void askToRemoveScreenshot(screenshot, screenshotRemoval(onScreenshot)).then((removed) => removed && focusSend());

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

      <ScreenshotField
        value={screenshot}
        onChange={onScreenshot}
        onAdd={onAddScreenshot}
        adding={form.picking}
        disabled={busy}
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
        {/* Screen readers hear the error and the step of the send through the announcer of the screen, once. */}
        {error ? (
          <Text style={[typography.callout, { color: colors.danger }]} testID="feedback-status">
            {error}
          </Text>
        ) : phase ? (
          <>
            <Text style={[typography.callout, { color: colors.text }]} testID="feedback-phase">
              {phase}
            </Text>
            <ActivityBar />
          </>
        ) : hint ? (
          <Text style={[typography.callout, { color: colors.textMuted }]} testID="feedback-hint">
            {hint}
          </Text>
        ) : null}
        {showsRemoveUnderStatus(form) ? (
          <Button
            label={t.feedback.removeScreenshot}
            icon="trash"
            variant="danger"
            onPress={removeHere}
            style={[styles.start, { marginLeft: -spacing.sm }]}
            testID="feedback-remove-screenshot"
          />
        ) : null}
        <Button
          ref={sendRef}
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

/**
 * Screen readers hear the error of a send once, when the send ends, and,
 * with a screenshot, the text of the request once, when it starts. "Sent"
 * moves the focus instead.
 */
function useSendAnnouncement(status: FormStatus, withScreenshot: boolean, announce: (text: string) => void) {
  const previous = useRef<FormStatus>(status);
  useEffect(() => {
    const text = formAnnouncement(previous.current, status, withScreenshot);
    previous.current = status;
    if (text) announce(text);
  }, [status, withScreenshot, announce]);
}

/**
 * Moves the focus of the screen reader (and of the keyboard, on the web) to
 * an element when it appears. The button that had the focus is gone.
 */
function useFocusOnMount() {
  const ref = useRef<HostInstance>(null);
  useEffect(() => {
    // After the first layout, so that the element can take the focus.
    const timer = setTimeout(() => moveFocus(ref.current), 100);
    return () => clearTimeout(timer);
  }, []);
  return ref;
}

/**
 * Moves the focus to an element that stays on screen, each time `focus`
 * is called: after the render that the call follows, for example when a
 * button that had the focus is gone and the element changed.
 */
function useFocusOnDemand() {
  const ref = useRef<HostInstance>(null);
  const [asked, setAsked] = useState(0);
  useEffect(() => {
    if (asked === 0) return;
    const timer = setTimeout(() => moveFocus(ref.current), 100);
    return () => clearTimeout(timer);
  }, [asked]);
  return [ref, () => setAsked((count) => count + 1)] as const;
}

/** The focus of the screen reader, and of the keyboard on the web. */
function moveFocus(element: HostInstance | null) {
  if (!element) return;
  if (ON_WEB) (element as unknown as { focus?: () => void }).focus?.();
  else AccessibilityInfo.sendAccessibilityEvent(element, 'focus');
}

/**
 * Asks before the user leaves the form (`leavePrompt`): with a text or a
 * screenshot that was not sent, the form keeps nothing; while the request
 * leaves, the message can still arrive. The question is chosen for the form
 * as it is when the user leaves (`ask`). A send that ends while the
 * question shows does not close it.
 *
 * The screen keeps refusing its removal while `preventRemove` is `true`,
 * even for the action it refused: so the way out lifts the protection and
 * calls `repeat`, which repeats the refused action once. `released` is not
 * `leaving`: it closes nothing by itself, so the form goes back once only.
 *
 * The question and its answer also go to `gate`: Send waits for the answer
 * before the request leaves, and sends nothing after "Discard" or "Leave".
 */
function useLeavePrompt(asks: boolean, ask: () => ConfirmOptions | null, gate: LeaveGate): { leave: () => void } {
  const router = useRouter();
  const [leaving, setLeaving] = useState(false);
  const [released, setReleased] = useState(false);

  usePreventRemove(asks && !leaving && !released, ({ repeat }) => {
    const go = () => {
      setReleased(true);
      repeat();
    };
    const question = ask();
    if (!question) {
      gate.left();
      go();
      return;
    }
    gate.asked();
    void confirm(question).then((ok) => {
      gate.answered(ok);
      if (ok) go();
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
