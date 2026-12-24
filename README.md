Screenshots and proofs for the pull request "feat(mobile): send the marked-up screenshot with the feedback message". Demo data only: the local Firebase emulators (project `demo-gauges`), a user who continued without an account, the example feedback service of `mobile/scripts/feedback-server.ts`, and a made-up screenshot of demo gauges.

Each file is named `<width>x<height>-<light|dark>-<step>.png`, at a device scale of 2. On the web build, the step "Preparing your screenshot…" is held on screen by delaying the decode of the image in the test browser; the failed merge makes that decode fail; "too large" makes the canvas give a file over the limit at each try. The app code is not changed for this.

`g3-proofs.txt` lists each rule broken on purpose, and the tests that then fail.
