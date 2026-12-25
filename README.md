Screenshots and proofs for the pull request "feat(mobile): send the marked-up screenshot with the feedback message". Demo data only: the local Firebase emulators (project `demo-gauges`), a user who continued without an account, the example feedback service of `mobile/scripts/feedback-server.ts`, and a made-up screenshot of demo gauges.

Each file is named `<width>x<height>-<light|dark>-<step>.png`, at a device scale of 2. On the web build, the step "Preparing your screenshot…" is held on screen by delaying the decode of the image in the test browser; the failed merge makes that decode fail; "too large" makes the canvas give a file over the limit at each try. The app code is not changed for this.

`g3-proofs.txt` lists each rule broken on purpose, and the tests that then fail.

## The rework after the first review (`d20741e`)

`<size>-<scheme>-10-picking-add.png` and `-11-picking-send.png`: the moment after a tap on "Add a screenshot", while the image is not yet in the form. "Add a screenshot" shows its busy state, and Send is off. On the web build, the moment is held by leaving the file dialog unanswered in the test browser. A cancel of the dialog then gave Send back, and a picked image gave Send back after the mark-up screen. `g3-rework-proofs.txt` lists each new rule broken on purpose, and the tests that then fail.

## The third pass (`ab27f8c`)

- `<size>-<scheme>-08-too-large.png`: the error, "Remove the screenshot" under it, and Send, off, in one frame.
- `<size>-<scheme>-12-removed-send-on.png`: after "Remove the screenshot" and "OK": the error and the button are gone, the screenshot line left the list, and Send is on.
- `<size>-<scheme>-02-form-screenshot.png` (also `1440x900-light`): the demo mask now goes about 30 pixels beyond the green block on each side. The earlier one stopped about 4 pixels short on the right, and the file showed that line too.
- `<size>-<scheme>-13-markup-mask.png`: the mark-up screen with the mask.

Images 01 and 03 to 07, 09 to 11 still show the earlier demo mask. `g3-third-pass-proofs.txt` has the measure of the file, the byte check, and each rule broken on purpose.

## The end of the wait on the web, the question when leaving, and a tight mask (`d6c6ffa`)

- `390x844-light-scale<1|2|3>-mask-<old|tight>-<form|markup>.png`: the form preview and the mark-up screen at device scales 1, 2 and 3. "old" is the earlier demo mask (its right edge stops short of the block); "tight" is a mask drawn as close to the green block as the pointer allows.
- `g3-web-wait-proofs.txt`: each new rule broken on purpose, what the test browser showed for the file dialog left unanswered and for the question when leaving, and the tint next to each edge of both masks, on screen and in the file.
