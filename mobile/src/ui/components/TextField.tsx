import { useId } from 'react';
import { Platform, type StyleProp, StyleSheet, Text, TextInput, type TextStyle, View, type TextInputProps } from 'react-native';

import { useTheme } from '../theme';
import { TOUCH_TARGET } from './Button';

export interface TextFieldProps extends Omit<TextInputProps, 'style' | 'ref'> {
  label?: string;
  help?: string;
  error?: string | null;
  /** Extra style of the input, for example a taller box for a multiline field. */
  inputStyle?: StyleProp<TextStyle>;
  /**
   * `false` when the screen announces the error itself, so that a screen
   * reader hears it once. By default the error is a live region (Android).
   */
  announceError?: boolean;
}

/**
 * A text input with an optional label, help text, and error text. When the
 * focus comes to the input, a screen reader reads its name, its value, then
 * the error.
 */
export function TextField({ label, help, error, accessibilityLabel, inputStyle, announceError = true, ...input }: TextFieldProps) {
  const { colors, radius, spacing, typography } = useTheme();
  const errorId = `field-error-${useId().replace(/:/g, '')}`;
  // The web links the error to the input; iOS and Android read it as the hint.
  const describedByError = error
    ? Platform.OS === 'web'
      ? { 'aria-describedby': errorId, 'aria-invalid': true }
      : { accessibilityHint: error }
    : {};
  return (
    <View style={{ gap: spacing.xs }}>
      {label ? (
        <Text style={[typography.section, { color: colors.text }]} aria-hidden>
          {label}
        </Text>
      ) : null}
      <TextInput
        accessibilityLabel={accessibilityLabel ?? label}
        {...describedByError}
        placeholderTextColor={colors.textMuted}
        style={[
          typography.body,
          styles.input,
          {
            color: colors.text,
            backgroundColor: colors.field,
            borderRadius: radius.md,
            paddingHorizontal: spacing.md,
            borderColor: error ? colors.danger : 'transparent',
          },
          inputStyle,
        ]}
        {...input}
      />
      {error ? (
        <Text
          id={errorId}
          style={[typography.caption, { color: colors.danger }]}
          accessibilityLiveRegion={announceError ? 'polite' : 'none'}
        >
          {error}
        </Text>
      ) : help ? (
        <Text style={[typography.caption, { color: colors.textMuted }]}>{help}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  input: {
    minHeight: TOUCH_TARGET,
    paddingVertical: 10,
    borderWidth: 1.5,
  },
});
