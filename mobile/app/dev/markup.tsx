import { Redirect, Stack } from 'expo-router';
import type { ComponentType } from 'react';

/**
 * Development only: a preview of the screenshot mark-up, which no screen
 * of the app shows yet. A release build sends this route to home, and its
 * bundle does not contain the preview: `__DEV__` is `false` there, so the
 * bundler drops the `require`.
 */
const MarkupPreview: ComponentType | null = __DEV__
  ? // eslint-disable-next-line @typescript-eslint/no-require-imports
    (require('@/screens/feedback/MarkupPreview') as typeof import('@/screens/feedback/MarkupPreview')).MarkupPreview
  : null;

export default function MarkupPreviewRoute() {
  if (!MarkupPreview) return <Redirect href="/" />;
  return (
    <>
      <Stack.Screen options={{ title: 'Screenshot (preview)' }} />
      <MarkupPreview />
    </>
  );
}
