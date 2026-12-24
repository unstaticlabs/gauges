# Gauges mobile app

This folder holds the Gauges app. It uses Expo, Expo Router, and TypeScript in strict mode. The same code builds for iOS, Android, and the web.

## Folder layout

| Folder | What goes here |
|---|---|
| `app/` | Routes only. Each route file renders one screen from `src/screens/`. `_layout.tsx` holds the providers and the navigator. `+html.tsx` is the root HTML of each page of the web app: the title, the description, the theme color, and the icons. |
| `src/screens/` | The screens and their parts, one folder for each screen. See `src/screens/README.md`. |
| `src/state/` | React context for the session, the live lists, the shared clock, the reminders, the toast, the member names, and the home view. Values that stay on the device (`storage.ts`, `inviteStore.ts`). |
| `src/i18n/` | All user-visible text, and the formatters for times and errors. |
| `src/domain/` | Pure TypeScript rules for gauges. No React and no Firebase. |
| `src/reminders/` | The daily reminder: the scheduler for each platform and the sync. See `src/reminders/README.md`. |
| `src/data/` | Data access behind one interface, with a native and a web implementation. See `src/data/README.md`. |
| `src/ui/` | Shared controls, platform helpers, and the theme (`src/ui/theme`). |
| `public/` | The static pages of the website, and the app-link files in `public/.well-known/`. |
| `plugins/` | Config plugins for the native projects. |
| `scripts/` | The release builds and the website build. |

Import code from `src/` with the `@/` prefix, for example `@/ui/theme`.

## Install

You need Node.js and npm. Run the commands in this folder.

```sh
npm ci
```

## Config

The settings of a deployment stay out of git. Each file has a committed
example:

| File | Example | What it holds |
|---|---|---|
| `.env.local` | `.env.example` | The Firebase web config, the Google web client ID, the website URL, the optional address of the feedback endpoint, the Apple team ID for the iOS build, an optional App Store Connect API key, and an optional Google Play service account (see "Release builds"). |
| `GoogleService-Info.plist` | `GoogleService-Info.plist.example` | The Firebase config of the iOS app. |
| `google-services.json` | `google-services.json.example` | The Firebase config of the Android app. |
| `.firebaserc` | `.firebaserc.example` | The Firebase project for the website deploy. |
| `keystore.properties` | `keystore.properties.example` | The upload key for the Android release build. |

With no `.env.local`, the app runs in demo mode. It uses the demo project
`demo-gauges` and the local emulators, so it can never reach a live
project. `app.config.js` uses the real native files when they exist, and
the example files of the demo project otherwise.

The release builds and the website build refuse to run in demo mode.

## Use the local emulator

1. Start the emulator in `backend/` (see `backend/README.md`):

   ```sh
   cd ../backend && npm run emulators
   ```

2. Start the app:

   ```sh
   npx expo start
   ```

In demo mode, the app always uses the emulator on `127.0.0.1`. With a real
config, set `EXPO_PUBLIC_FIREBASE_EMULATOR_HOST=127.0.0.1` to use the
emulator. Expo puts the variable into the bundle at build time. Restart
the server with `--clear` after you change it.

On Android, React Native Firebase changes `127.0.0.1` and `localhost` to
`10.0.2.2`, the address of your computer from the Android emulator. From a
real device, use the IP address of your computer.

The native app uses the project ID of its Firebase config file in the
emulator. The Auth emulator keeps all users under `demo-gauges`, because
the emulator runs in single project mode.

The Android emulator needs at least 4 CPU cores and 4 GB of memory for
this app. With less, the sign-in can take more than 15 seconds, and the app
shows "Could not sign in".

## Run the app

### Web

```sh
npm run web
```

The website needs a login (Google or Apple). It never makes an anonymous
user. With the emulator, the login screen also shows "Continue without an
account", so that you can test the account link and the merge in a
browser. A website with a real config never shows it.

To build the website into `dist/`, run:

```sh
npx expo export --platform web
```

### iOS and Android: development build

The app uses React Native Firebase, which has native code. Expo Go does
not contain it, so you need a development build. You build it one time,
and again after each change to native packages or to the Expo config.

```sh
npx expo run:ios       # needs Xcode 26.2 or later
npx expo run:android   # needs the Android SDK and JDK 17 or later
```

After the first build, start the development server with `npm start`. The
development build connects to it. On the first start, the native app signs
in anonymously. Login is optional on the phone: the user links Google or
Apple in Settings.

If an old development build without Firebase is on the device, remove it
first. Else the app shows the error `RNFBAppModule not found`.

## Test the login

Google and Apple login need setup in the Firebase console, the Google
Cloud console, and the Apple Developer account of your project. The SHA-1
fingerprint of each Android signing key must be in the Firebase project.

With the emulator, the website opens the test login page of the Auth
emulator in a popup: click "Add new account", enter an email, and sign in.
The same email on two browser windows is the same account. A real Google
or Apple login does not work with the emulator, also on the phone: the
native SDKs talk to Google and Apple directly.

The tests of the account code (link, switch, merge, delete) run against the
emulator with fake ID tokens. Run `npm test` in `backend/`.

## Invite links and the camera

An invite link has the form
`<website>/invite?label=<labelId>&code=<code>`, where `<website>` is
`EXPO_PUBLIC_WEBSITE_URL`. The QR code holds the same link. Expo Router
sends the link to `app/invite.tsx`.

- On a phone with the app, the system opens the app for the link (iOS
  universal links and Android app links, see `ios.associatedDomains` and
  `android.intentFilters` in `app.json`). This works only when the website
  serves the files in `public/.well-known/`.
- On a phone without the app, and on a computer, the link opens the
  website. The website asks for a Google or Apple login, then shows the
  join screen for the same link.
- The app also reads links of the form `gauges://invite?...`, and a pasted
  link of either form on the join screen.

The join screen scans a QR code with `expo-camera` on iOS and Android. The
camera permission text is in the `expo-camera` plugin entry of `app.json`.
The app does not ask for the microphone. The simulator has no camera, so
test the scan on a device, or paste the link.

## The screenshot picker

The screenshot of a feedback message uses `expo-image-picker`: the photo
picker of the system on iOS and Android, and the file dialog of the browser
on the web. The app gets the picked image only. It never asks for access to
the photo library: the plugin entry in `app.json` sets
`photosPermission: false` (no photo library text on iOS) and
`microphonePermission: false`. The camera text stays the one of the QR
scanner. On Android, the picker adds no permission that `blockedPermissions`
does not already remove. The feedback form shows the picked image, with
its marks, between the message and the email (see "Feedback" below). The picker copies the
picked image into the cache of the app; the app deletes that copy with
`expo-file-system` when the screenshot leaves the form, and empties that
folder of the cache at three moments: when the app starts, when the
feedback form opens, and when the development preview opens. The merge of
the marks uses `react-native-view-shot` on the phone and a canvas on the
web. See `src/screens/feedback/README.md`.

## Reminders

The phone shows one notification a day at a time that the user picks (18:00
by default), only on days when a gauge is red. Reminders are on by default.
The app asks for the permission the first time the user has a gauge. The
phone schedules it itself, with `expo-notifications`. The website has no
reminders: Settings shows one line that says that they are in the phone
app. See `src/reminders/README.md`, also for a test on the simulator with
no tap.

## Feedback

With `EXPO_PUBLIC_FEEDBACK_URL` set, Settings shows "Help and feedback".
Its row "Send feedback" opens a form: the kind (a problem, an idea, or
something else), the message (4,000 characters at most), an optional
screenshot with its marks (see `src/screens/feedback/README.md`), an
optional email, and the support code, which is on by default. A
screenshot never leaves without a message. Above Send, the list
"What leaves your phone" ("What leaves your device" on the web) names each
field that the request carries, and the sign-in proof: each login, each
address, and each other piece of data that the proof holds. Before the
app could read the proof (offline with an old proof), the line names all
that each login can share, so that it never names less than the proof
that leaves at Send. The
app builds the list and the request from the same object
(`src/screens/feedback/request.ts`).

Without the setting, Settings shows no feedback section. The address is a
setting of the deployment, never a value in the code. It must use https,
because each request carries the sign-in proof of the user. The app
accepts plain http only to this computer (`localhost`, `127.x.x.x`,
`[::1]`), for tests, and only in a development build (`npx expo start`).
The release builds refuse a feedback address that is not https: the app
then shows no feedback section, whatever env file sets the address.
`npm run build:ios`, `npm run build:android`, and `npm run deploy:web`
read the address as Expo reads it for the build, and stop before the
build when it is not https.

The draft stays in the open form only. The app never writes it to the
device, and it goes when the form closes. The merged image stays in
memory too. The picker writes a copy of the picked image to the cache of
the app; the app deletes it (see "The copy of the picked image" in
`src/screens/feedback/README.md`).

### The contract of the feedback endpoint

| Part | Form |
|---|---|
| Request | One `POST` to `EXPO_PUBLIC_FEEDBACK_URL`, with `Authorization: Bearer <Firebase ID token>` and `Content-Type: application/json`. No cookie, no redirect. The body is JSON in UTF-8, 2,000,000 bytes at most. |
| Fields | `reference`: a random UUID version 4, in lowercase. `kind`: `problem`, `idea`, or `other`. `message`: 1 to 4,000 characters. `app_version`. `platform`: `ios`, `android`, or `web`. `email`: optional, 254 characters at most. `include_account_id`: `true` when the user keeps the support code; the endpoint then reads the user ID in the ID token, never in the body. The app leaves out `email` when the user types none, and `include_account_id` when the user removes the support code, so that the list above Send names each field of the body: the endpoint reads a missing `email` as no email, and a missing `include_account_id` as `false`. `image_jpeg_base64`: the screenshot with its marks, a JPEG of 1,000,000 bytes at most before the encoding, 1,600 pixels at most on the long side, in base64; only when the user adds a screenshot. The contract also has `error_text` (optional, 1,000 characters at most), which this version of the app never sends. |
| Answers | `201` with `{"status":"created","reference":"…"}`, or `200` with `{"status":"duplicate","reference":"…"}`: the app shows "Sent" only when the reference is its own. `429`: too many messages. Any other answer, a redirect (the app never follows it), an answer that the app cannot read, or no answer in time: "Could not send". The time is 30 seconds for a message with no screenshot, and 60 seconds with one; it counts from the read of the ID token to the answer. With a screenshot, the merge of the marks comes first, with its own limit, and does not count in the 60 seconds. No answer from the network, also when the app cannot read the ID token for lack of network: "Could not reach Gauges". In a browser, a redirect gives "Could not send" only when it answers the `POST` with the CORS headers of the website. When it answers the preflight, or comes without those headers, the browser gives a network error, and the app shows "Could not reach Gauges". The browser never follows the redirect, so the ID token never leaves for its target. |
| Browser | The website calls the endpoint from another origin, so the endpoint answers the preflight (`OPTIONS`) and allows the origin of the website, the method `POST`, and the headers `authorization` and `content-type`. `npm run deploy:web` adds the origin of the endpoint to the Content-Security-Policy. |

The app makes the reference when the form opens, and builds the body one
time, at the first Send of a content. With a screenshot, that first Send
merges the marks into the image, one time. "Try again" sends the same
bytes with the same reference, and never merges again: a new merge of the
same marks can give another file. So the endpoint gets the same file,
byte for byte, and can keep one message when the first answer was lost.
A change of the content makes a new reference. The content is the text
fields, the picked image, and its marks. When the content becomes again
one that the form sent without "Sent" (an edit, then its undo), the form
takes that request back, with its reference and its bytes. A request with
an image holds it twice in memory, in base64 (in its fields and in its
body): about 2.8 MB. So the form keeps at most 3 of them, and
forgets a request as soon as its image leaves the form ("Remove", or
another image): the content of a forgotten request gets a new reference
if it comes back.
After "Sent", the form shows the reference, so that the user can name
the message later. The app never tries again by itself.

The app sends with one `fetch`, which refuses a redirect, so it cannot
know how many bytes left. While a message with a screenshot leaves, a
text names the step ("Preparing your screenshot…", then the send) and a
bar shows that it runs, with no percentage.

### The example feedback service

`scripts/feedback-server.ts` is a small feedback service that follows the
contract, for tests by hand and for the automatic tests. It keeps the
messages in memory and never prints the sign-in proof.

```sh
npm run feedback-server                           # http://127.0.0.1:8787/feedback
npm run feedback-server -- --mode drop-first      # see the modes below
```

Then start the app with the address, for example
`EXPO_PUBLIC_FEEDBACK_URL=http://127.0.0.1:8787/feedback npx expo start --web --clear`.
While the service runs, type a mode and press Enter to change it:

| Mode | What it does with a valid request |
|---|---|
| `created` | Keeps it and answers `created`. The same reference with the same bytes gets `duplicate`; with other bytes, 409 `conflict`. |
| `drop-first` | Keeps the first new message, then closes the connection with no answer. Then as `created`. |
| `rate-limited` | Answers 429. |
| `unavailable` | Answers 503, as an endpoint that is turned off. |
| `slow` | Keeps it, and answers after 35 seconds (`--slow-ms` changes it). |

On the Android emulator, run `adb reverse tcp:8787 tcp:8787` and use
`http://localhost:8787/feedback`. A real phone needs an https address.

The tests in `src/screens/feedback/__tests__/` start the service on a free
port and send real requests to it, with the `fetch` of Node.js. Nothing
mocks the network.

## Check the code

```sh
npm run lint        # ESLint with the Expo config
npm run typecheck   # TypeScript, no output files
npm test            # Jest with the jest-expo preset, then the script tests
```

Run all three before you commit. The tests that need the Firebase emulator
are in `backend/`. Run them with `npm test` in that folder.

## Release builds

The release builds need the config of your deployment (see "Config").

| Command | What it does |
|---|---|
| `npm run deploy:web` | Builds the website into `dist/` and checks it: no emulator host, the config of `.env.local`, the Content-Security-Policy hashes, and no HTML comment in the static pages. It refuses to build while a page in `public/` holds a mark of a fact to give before publication, such as `[HOST NAME AND COUNTRY: TO BE GIVEN BEFORE PUBLICATION]`. It prints the deploy command. With `-- --deploy`, it also deploys to Firebase Hosting. |
| `npm run build:android` | A clean prebuild, then a signed Android App Bundle in `build/`. Add `-- --apk` for an APK too. Add `-- --upload` to upload the bundle to a Google Play track after the build (it needs the service account below). |
| `npm run build:ios` | A clean prebuild, then a signed `.ipa` in `build/`. Add `-- --unsigned` for a compile check without signing. Add `-- --upload` to upload the `.ipa` to App Store Connect after the export (it needs the API key below). |

The iOS build signs with the Apple account that is logged in to Xcode
(Xcode > Settings > Accounts). It can sign with an App Store Connect API
key instead. Then the Mac needs no logged-in account. Create a key in App
Store Connect (Users and Access > Integrations) with the role Admin, keep
the `AuthKey_<key id>.p8` file outside the repository, and set all three
values in `.env.local`:

```sh
ASC_KEY_ID=ABC123DEFG
ASC_ISSUER_ID=00000000-0000-0000-0000-000000000000
ASC_KEY_PATH=/path/to/AuthKey_ABC123DEFG.p8
```

With the key, the archive and the export pass it to `xcodebuild`
(`-authenticationKeyPath`, `-authenticationKeyID`, and
`-authenticationKeyIssuerID`, with `-allowProvisioningUpdates`).
`--upload` then sends the `.ipa` with `xcrun altool --upload-package` and
the same key, and prints `UPLOAD OK` or stops with an error and a
non-zero exit. The upload output goes to `build/upload-<version>-<build>.log`.
`--upload` without the three values stops before the build. The script
never prints the key.

The role App Manager is not enough for the key. The export then stops
with `Cloud signing permission error`.

The version is `expo.version` in `app.json`. The build number is
`expo.ios.buildNumber` and `expo.android.versionCode`. Each store needs a
new build number for each upload.

`firebase.json` has the placeholder `${FIREBASE_AUTH_DOMAIN}` in the
Content-Security-Policy. `npm run deploy:web` writes `firebase.deploy.json`
with your auth domain, and the deploy uses that file.

### Upload to Google Play

`npm run build:android -- --upload` builds the signed bundle, then uploads
it with the Google Play Developer API (`scripts/upload-android.mjs`). The
upload does these steps:

1. It gets an access token for the service account.
2. It creates an edit and uploads the bundle into it.
3. It sets one release on the track, with the name
   `<version> (<version code>)` and the status `completed`.
4. It commits the edit. Then Google Play rolls out the release to the
   testers of the track.

The package name is `expo.android.package` in `app.json`. The upload needs
a service account with access to the app. Do these steps one time:

1. In a Google Cloud project, enable the "Google Play Android Developer
   API".
2. In the same project, create a service account and a JSON key for it.
   Keep the key file outside the repository.
3. In Play Console, go to **Users and permissions** and invite the email
   of the service account. Give it access to the app, with the permission
   to release apps to testing tracks.

Then set the path of the key file in `.env.local`. `PLAY_TRACK` is
optional. The default is `internal`.

```sh
PLAY_SERVICE_ACCOUNT_PATH=~/keys/play-service-account.json
PLAY_TRACK=internal
```

`--upload` stops before the build if `keystore.properties` is missing, if
`PLAY_SERVICE_ACCOUNT_PATH` has no value, or if the key file is not
readable, is not a service account key, or is inside the repository. It
refuses a bundle with the debug key. The script prints the email of the
service account, but never the key or the token. It prints `UPLOAD OK` or
stops with the HTTP status, the error message of Google, and a non-zero
exit. For the common errors, it also gives a hint. If a step fails, the script does not commit the edit, so
nothing changes in Google Play. The API output goes to
`build/upload-android-<version>-<build>.log`.

To test the access without a release, do a dry run with a bundle that you
built before:

```sh
node scripts/upload-android.mjs --dry-run build/gauges-<version>-<build>.aab
```

The dry run does all the steps, but it validates the edit
(`edits.validate`) in place of the commit, and then deletes the edit.
Google Play refuses a version code that it already has, also in a dry
run. To upload a bundle that you built before, run the same command
without `--dry-run`.

## Add a package

Use `npx expo install <package>`, not `npm install`. The Expo command picks the version that matches the Expo SDK.

## Firebase override

`package.json` has an `overrides` entry that makes
`@react-native-firebase/app` use the same `firebase` package as the app:

```json
"overrides": {
  "@react-native-firebase/app": { "firebase": "$firebase" }
}
```

`@react-native-firebase/app` pins an exact `firebase` version for its web
fallback. Up to 27.2.0, that version is below 13.5.0, and it brings a
second copy of Firebase with `@grpc/grpc-js` 1.9.x, which has known
advisories (GHSA-m9gg-hp2v-232j, GHSA-f596-whhp-79r4). The override
removes that copy. The app itself does not use the web fallback: the
website uses `firebase` directly, and iOS and Android use the native SDKs.

npm applies a change of the override only when it resolves the package
again. To update the lock file after you change the override, name the
package and its current version:

```sh
npm install @react-native-firebase/app@<version> --package-lock-only --ignore-scripts
```

Remove the override when `@react-native-firebase/app` pins `firebase`
13.5.0 or later. The test `scripts/__tests__/lockfile.test.mjs` fails if an
old `@grpc/grpc-js` comes back into a lock file.
