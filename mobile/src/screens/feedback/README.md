# The screenshot of a feedback message

This folder holds the feedback form (see "Feedback" in `mobile/README.md`)
and the screenshot that a user can add to a feedback message: the pick,
the mark-up screen, and the merge of the marks into a new image. The
form shows the screenshot field between the message and the email, and
sends the merged image with the message. In a development build, the
route `/dev/markup` also shows the field alone (`MarkupPreview.tsx`), to
check a merged file. A release build sends that route to the home
screen, and its bundle does not contain the preview.

| File | What it holds |
|---|---|
| `markup.ts` | The marks: pure functions, no React. A mark keeps its points as fractions of the image, so it stays on the same place at any screen size. |
| `imageSize.ts` | The size of the file: 1,600 pixels at most on the long side, the ratio kept, never larger than the source, and 1,000,000 bytes at most. Pure functions. |
| `mergeGuards.ts` | The guards of the phone merge: one merge at a time, a time limit, the exact size of the snapshot, and the size to ask for. Pure functions. |
| `phoneMerge.ts` | The order of the phone merge, without React: one view per try, the snapshot, and the guards. `mergeImage.tsx` gives it the screen. |
| `pickedCopy.ts` | The pure rules of the paths of the copies that the picker writes, so that the app never deletes another file. |
| `pickImage.ts` | Opens the photo picker of the system, or the file dialog of the browser. |
| `discardImage.ts`, `discardImage.web.ts` | Deletes the copy of the picked image, empties the folder of the picker, and counts its files (phone); frees the temporary address of the picked file (web). |
| `MarkLayer.tsx` | Draws the marks over the image, with `react-native-svg`. |
| `MarkupCanvas.tsx` | The image to mark up, and the touch layer that draws. |
| `MarkupScreen.tsx` | The mark-up screen: "Draw", "Hide", "Undo", "Remove", and "Done". |
| `ScreenshotField.tsx` | "Add a screenshot", then the preview, "Edit the marks", and "Remove". It also exports `discardScreenshot`. |
| `mergeImage.tsx` | The merge on the phone: a view off the screen, and a snapshot with `react-native-view-shot`. |
| `mergeImage.web.tsx` | The merge on the web: a canvas in memory. |
| `MarkupPreview.tsx` | Development only: the field alone, a check of the merge, and the state of the folder of the picker. The route `/dev/markup` shows it. |
| `pick.ts` | What one tap on "Add a screenshot" does, without React: Send waits for the end of the last pick, the image of any pick goes in the form when it can, and an image that comes when the form cannot take it changes nothing and loses its copy. |
| `pageAction.ts`, `watchPage.ts`, `watchPage.web.ts` | On the web only: the next press or key on the page ends the wait for a picked image. On iOS and Android, nothing listens. |
| `leavePrompt.ts` | The question asked when the user leaves the form, for the state of the form, without React. |
| `leaveGate.ts` | The question when leaving, as Send sees it: no request leaves while it shows, nor after "Discard". |
| `submit.ts` | What one tap on Send does, without React: the merge if the content has no request yet, the request built one time, the send, and the answer. One send at a time. |
| `cleanup.ts` | What the form deletes of a screenshot, and when. |
| `removeScreenshot.ts` | The one path of each "Remove", without React: the question, the delete of the copy, and the screenshot out of the form. |
| `ActivityBar.tsx` | The bar that shows that a send with a screenshot runs, with no percentage. |
| `index.ts` | What the rest of the app may use: `MarkupScreen`, `useImageMerger`, `ScreenshotField`, `discardScreenshot`, and `clearPickedImages`. |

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
    `NSPhotoLibraryUsageDescription` and cannot ask. The entry does not set
    `cameraPermission`: the camera text stays the one of the QR scanner
    (the `expo-camera` entry).
  - Web: the browser opens its file dialog, for images only.
- The marks stay apart from the image until the merge. "Undo" removes the
  last mark only. "Remove" asks first, then removes the image and all its
  marks. "Done" and the back button of Android keep the mark that is still
  under the finger (`finishMarkup`).
- The merge draws a new image: the picked image, then the marks in the
  order of the user. A mask is opaque black. In the file, it covers each
  pixel that it touches, even in part, and 2 more pixels on each side
  (`MASK_MARGIN`): the image is reduced before the mask is drawn, and the
  margin covers the blend of the reduction at the edge of the mask. On
  screen, in the form and in the mark-up screen, a mask hides what the file
  hides, never more: the drawn rectangle and the margin of the file at its
  first size, in pixels of the picked image (`toScreenMarks`). A smaller
  file hides a little more, never less. The
  file is a new JPEG: it has none of the metadata of the picked file (no
  date, no device, no location). The web adds only the standard sRGB color
  profile. On iOS, the file can hold a small technical block (the size and
  the orientation of the image); what counts is that it has no date, no
  device, and no location.
- If the file is larger than 1,000,000 bytes, the merge tries a lower
  quality, then a smaller size (`ENCODE_STEPS`).
- The phone merge fails clearly rather than give a doubtful file: a second
  merge while one runs is refused, and the running merge goes on and gives
  its file; a snapshot takes the view of its own try only; a merge fails
  when its screen closes, after 15 seconds with no snapshot, or when the
  snapshot is not exactly the size asked for.
- The phone merge asks `react-native-view-shot` for the size of the file
  (`snapshotTarget`): in pixels on Android, and in points on iOS, where the
  library makes its image at that size times the scale of the screen. The
  size in points is computed in double precision, so that it gives back
  exactly the pixels; the size of the view, which the layout keeps in
  single precision, can be a pixel off. On iOS, the size check therefore
  covers the size of the file asked from the library, and the scale of the
  screen; it no longer depends on the size of the view in the layout.

## The screenshot in the form

- At Send, the form merges the marks one time (`useImageMerger().merge`),
  builds the body one time, and keeps it. "Try again" sends those bytes
  and never merges again. The same text, the same picked image (the same
  address), and the same marks bring back a kept request, with no merge.
- A screenshot never leaves without a message. With a screenshot and no
  message, the form says so above Send.
- While the merge and the request run, Send, "Add a screenshot", "Edit
  the marks", and "Remove" are off. The preview stays.
- From the press on "Add a screenshot" until the image is in the form,
  Send is off, and "Add a screenshot" shows that it works. On an iPhone,
  the picker closes before the image is ready, so this can last a moment
  after the picker closed. A cancel, or an image that cannot be opened,
  gives Send back. On iOS and Android, only the answer of the picker ends
  this wait: the form can be touched while the image comes.
- On the web, the wait also ends at the next press or key on the page,
  whichever comes first. While the file dialog is open, the page gets no
  press and no key, and some browsers never say that the dialog closed
  with no file. The press that opened the dialog does not count, and
  neither do the focus coming back, a change of visibility, a move of the
  pointer, a scroll, a key let go, or a held key that repeats
  (`pageAction.ts`). The press or the key does what it always does: a key
  typed in a field is kept, and a press on "Add a screenshot" or Send
  works. The image of that pick can still come after: the form takes it
  if it can, as below. If the user sends before it comes, the message
  leaves without it, and its copy goes.
- Two picks can run at once on the web: a press ends the wait of the
  first pick before its dialog answers, a second pick starts, and the user
  picks in the first dialog. The image of any pick goes in the form when
  the form can take it, as below; the form takes one image only. The wait
  belongs to the last pick: a cancel, an error, or a refused image of an
  older pick does not end it.
- An image that comes when the form cannot take it (a send runs, the
  message is sent, the form closed, or a screenshot is in the form)
  changes nothing: after "Sent", the "Sent" screen and the reference stay.
  Its copy is deleted at once (`pick.ts`).
- Leaving the form asks first (`leavePrompt.ts`), for the form as it is
  then. With a text or a screenshot that was not sent: "Discard your
  message?" or "Discard your screenshot?", also while the screenshot is
  prepared; after "Discard", nothing leaves. While the request leaves:
  "Leave while it sends?", with a text that names the screenshot when the
  message has one; the message can still arrive, so "Leave" is not red,
  and "Stay" is the default answer. After "Sent", no question. The
  first "Leave" or "Discard" closes the form; after "Stay" or "Keep
  writing", the next try asks again.
- While the question shows, no request leaves, even when the screenshot
  is ready: on a phone, the question does not pause the app. The form
  stays on "Preparing your screenshot…" until the answer
  (`leaveGate.ts`). After "Discard", nothing leaves, also when the answer
  came before the end of the preparation and the screen is still there.
  After "Keep writing", or a box closed with no answer, the send goes on
  by itself, with one request. Two questions can be open at once (a tap
  on a reminder, or two quick presses on "back", asks again while the
  first shows; on Android the second box closes the first with no
  answer, on an iPhone they stack): nothing leaves while at least one is
  open, and "Discard" or "Leave" on either stops the send for good. A
  preparation that fails while the
  question shows writes its error at once, behind the question.
- The merge fails (the time limit, the screen closes, a merge refused):
  nothing leaves, and no request is kept; the text, the image, and the
  marks stay, and Send tries again. The image stays too large
  (`ImageTooLargeError`): nothing leaves, and Send stays off until the
  screenshot changes (removed, or new marks). Typing in the
  message or the email does not bring it back. In that state only, a
  "Remove the screenshot" button shows under the error, above Send: on a
  small screen, "Remove" in the field can be more than a screen higher. It
  asks and removes as "Remove" does (`removeScreenshot.ts`), then the
  focus goes to Send.

## The copy of the picked image

On iOS and Android, the photo picker copies the picked image, whole and
not masked, with its metadata, into the folder `ImagePicker` of the cache
of the app, under a name such as `0F6C1D2E-....jpeg`. The app uses the
picker for nothing else. It deletes that copy with `discardPickedImage`:

- when the user removes the screenshot ("Remove" in the field or on the
  mark-up screen, or "Remove the screenshot" under "too large"; one path,
  `removeScreenshot.ts`);
- when the picked file cannot be opened;
- when the picked image comes when the form cannot take it: a send runs,
  the message is sent, the form closed, or a screenshot is in the form
  (`pick.ts`);
- when the feedback form closes, and after the message is sent
  (`cleanup.ts`; the development preview deletes it when the page closes).

`discardPickedImage` answers `true` when no copy is left, and `false` when
the delete did not happen: a file of the device (`file:`) that is not a
copy of the picker, or a delete that failed.

A copy can stay when the app does not get the chance to delete it: the
system stops the app, the app crashes, or the user closes it while a
screenshot is in the form; or the development preview closes while the
picker is open.
`clearPickedImages` deletes each copy with a simple name in the folder
`<cache>/ImagePicker/`, and counts what is left (see below). The app
calls it when it starts, and the feedback form and the development
preview call it when they open.

Both functions delete only a file directly inside `<cache>/ImagePicker/`,
with a simple name: letters, digits, and dashes, one dot, and an extension
(`isPickerCopy`). Any other file stays, and the count shows it.
`clearPickedImages` deletes by the name of each listed file, at the address
that the app builds (`pickerCopyAddress`), not at the address that the
system returns: on an iPhone, `/var` is a link to `/private/var`, and a
listing can use either spelling. On the web,
the browser gives the picked file a temporary address (`blob:`) and writes
no copy; `discardPickedImage` frees that address. The merged file stays in
memory: it is never written to the device.

## Check the produced file

The tests cover the pure functions. They cannot run the merge, which needs
a browser or a phone. To check a produced file:

1. Start the emulator and the app (see `mobile/README.md`), sign in, and
   open `/dev/markup`.
2. Make demo images:
   - A screenshot with a block of a color that is nowhere else in the image,
     for example pure cyan (`#00FFFF`), and metadata: for example
     `exiftool -DateTimeOriginal='2026:01:01 10:00:00' -Make=Demo -Model=Demo -GPSLatitude=41.38 -GPSLatitudeRef=N -GPSLongitude=2.17 -GPSLongitudeRef=E demo.jpg`.
   - A photo stored on its side, with `exiftool -Orientation#=6`, so that
     it shows upright only when the orientation is applied.
   - A large photo full of detail, to test the 1,000,000-byte limit.
3. Draw a line, hide the colored block with a mask that stops exactly at
   its edges, and press "Check the merge". The page shows the size in
   pixels and in bytes. On a phone, it also shows the number of files in
   the folder of the picker, and the answer of the last delete: after
   "Remove", and when the page opens again, the folder has 0 files.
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
     image as shown (upright for the photo on its side), and the file has
     1,000,000 bytes or less.
   - The whole block is black, and no pixel of the file leans to the color
     of the block. Search with a tolerance, not for the exact color: JPEG
     changes colors a little. For cyan, `min(G, B) - R` above 48 is a
     trace of the block.
   - The mask is where it was drawn: on the photo on its side, over the
     block, not elsewhere.
