/**
 * The repository has no renderer for components, so these tests call the
 * button as a function and read the elements that it gives.
 */
import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Button } from '../Button';

jest.mock('../../theme', () => ({
  useTheme: () => ({
    colors: { accent: '#00f', field: '#eee', text: '#000', textOnAccent: '#fff', textOnGreen: '#000', textMuted: '#777', danger: '#f00', gauge: { green: '#0f0' } },
    radius: { md: 12 },
    spacing: { sm: 8, lg: 16 },
    typography: { bodyStrong: {} },
  }),
}));

type Props = { children?: ReactNode; style?: unknown; [key: string]: unknown };

/** Each element under `node`, depth first. */
function elements(node: ReactNode): ReactElement<Props>[] {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (!isValidElement<Props>(node)) return [];
  return [node, ...elements(node.props.children)];
}

const textOf = (element: ReactElement<Props>) => elements(element).filter((e) => e.type === Text).map((e) => e.props.children);
const styleOf = (element: ReactElement<Props>) => StyleSheet.flatten(element.props.style as never) ?? {};

describe('a button that keeps the width of a longer label', () => {
  const pressable = Button({
    label: 'Copied',
    accessibilityLabel: 'Reference copied',
    widthLabel: 'Copy reference',
    icon: 'check',
    variant: 'secondary',
    onPress: () => undefined,
  });

  it('shows the short label, and screen readers hear their own name', () => {
    expect(pressable.props.accessibilityLabel).toBe('Reference copied');
    const views = elements(pressable.props.children).filter((e) => e.type === View);
    const shown = views.filter((view) => textOf(view).includes('Copied') && !textOf(view).includes('Copy reference'));
    expect(shown.length).toBeGreaterThan(0);
  });

  it('holds the longer label, with the icon, in an invisible row that screen readers skip', () => {
    const views = elements(pressable.props.children).filter((e) => e.type === View);
    const hidden = views.find((view) => textOf(view).join() === 'Copy reference');
    expect(hidden).toBeDefined();
    expect(styleOf(hidden!).opacity).toBe(0);
    expect(hidden!.props['aria-hidden']).toBe(true);
    expect(hidden!.props.importantForAccessibility).toBe('no-hide-descendants');
    expect(hidden!.props.accessibilityElementsHidden).toBe(true);
    // The icon is in the row too, so the width is that of the icon and the text.
    expect(elements(hidden!).length).toBeGreaterThan(2);
  });

  it('lays the shown label over the invisible row, so the button keeps its size', () => {
    const views = elements(pressable.props.children).filter((e) => e.type === View);
    const shown = views.find((view) => textOf(view).join() === 'Copied');
    expect(styleOf(shown!)).toMatchObject({ position: 'absolute', left: 0, right: 0, justifyContent: 'center' });
  });
});

describe('a button without a longer label', () => {
  it('shows its label once, and screen readers hear it', () => {
    const pressable = Button({ label: 'Close', onPress: () => undefined });
    expect(pressable.props.accessibilityLabel).toBe('Close');
    expect(elements(pressable.props.children).filter((e) => e.type === Text).map((e) => e.props.children)).toEqual(['Close']);
  });
});
