# The screenshot of a feedback message

This folder holds the screenshot that a user can add to a feedback message:
the pick, the mark-up screen, and the merge of the marks into a new image.
No screen of the app shows it yet. In a development build, the route
`/dev/markup` shows it alone (`MarkupPreview.tsx`). A release build sends
that route to the home screen.

| File | What it holds |
|---|---|
| `markup.ts` | The marks: pure functions, no React. A mark keeps its points as fractions of the image, so it stays on the same place at any screen size. |
| `imageSize.ts` | The size of the file: 1,600 pixels at most on the long side, the ratio kept, never larger than the source, and 1,000,000 bytes at most. Pure functions. |
| `pickImage.ts` | Opens the photo picker of the system, or the file dialog of the browser. |
| `MarkLayer.tsx` | Draws the marks over the image, with `react-native-svg`. |
| `MarkupCanvas.tsx` | The image to mark up, and the touch layer that draws. |
| `MarkupScreen.tsx` | The mark-up screen: "Draw", "Hide", "Undo", "Remove", and "Done". |
| `ScreenshotField.tsx` | "Add a screenshot", then the preview, "Edit the marks", and "Remove". |
| `mergeImage.tsx` | The merge on the phone: a view off the screen, and a snapshot with `react-native-view-shot`. |
| `mergeImage.web.tsx` | The merge on the web: a canvas in memory. |

## The rules

- Nothing is picked without a press of the user. The app never asks for
  access to the photo library:
  - Android: the system photo picker needs no permission. The app keeps
    `READ_EXTERNAL_STORAGE` and `WRITE_EXTERNAL_STORAGE` in
    `blockedPermissions` (`app.json`), and the image picker adds no other
    permission.
  - iOS: with no editing, the picker is the system picker (`PHPicker`),
    which needs no permission. The plugin entry of `expo-image-picker` in
    `app.json` sets `photosPermission: false`, so the app has no
    `NSPhotoLibraryUsageDescription` and cannot ask.
  - Web: the browser opens its file dialog, for images only.
- The marks stay apart from the image until the merge. "Undo" removes the
  last mark only. "Remove" asks first, then removes the image and all its
  marks.
- The merge draws a new image: the picked image, then the marks in the
  order of the user. A mask is opaque black, and it grows to whole pixels,
  so nothing under it is in the file. The file is a new JPEG: it has none of
  the metadata of the picked file (no date, no device, no location). The
  web adds only the standard sRGB color profile.
- If the file is larger than 1,000,000 bytes, the merge tries a lower
  quality, then a smaller size (`ENCODE_STEPS`).

## Check the produced file

The tests cover the pure functions. They cannot run the merge, which needs
a browser or a phone. To check a produced file:

1. Start the emulator and the app (see `mobile/README.md`), sign in, and
   open `/dev/markup`.
2. Add a demo image that has metadata and a part to hide. For example, add
   a date, a device, and a location to a demo image with
   `exiftool -DateTimeOriginal='2026:01:01 10:00:00' -Make=Demo -Model=Demo -GPSLatitude=41.38 -GPSLatitudeRef=N -GPSLongitude=2.17 -GPSLongitudeRef=E demo.jpg`,
   and draw a block of pure green (`#00FF00`) on it.
3. Draw a line, hide the green block, and press "Check the merge". The page
   shows the size in pixels and in bytes.
4. Get the file:
   - Web: save the merged image from the page.
   - Phone: the development build prints the file to the Metro log, on one
     line `[markup check] <width>x<height> <bytes> BEGIN <base64> END`. Copy
     the base64 between `BEGIN` and `END` into `merged.b64`, then run
     `base64 -d -i merged.b64 -o merged.jpg`.
5. Check the file:
   - `exiftool -a -G1 merged.jpg` shows no date, no make or model, and no
     GPS tag. (On the web, the `ICC` tags belong to the sRGB color profile,
     not to the photo.)
   - The long side is 1,600 pixels or less, the ratio is the ratio of the
     source, and the file has 1,000,000 bytes or less.
   - No pixel of the green block is in the file, and the masked area is
     black.
