# Contributing to TossFox

For a bug, include both browsers and operating systems, the route shown under **Devices**, approximate file size, and the first step that failed. Use sample files. Follow [the security policy](SECURITY.md) for anything involving unauthorized access or disclosure.

## Before a pull request

1. Follow the [quick start](README.md#run-it-locally). Use two browser profiles to keep device identities separate.
2. Run `node --test cloud/guards.test.js` and `npm run check`. Neither publishes a Worker.
3. For browser changes, install Chrome and unzip. Keep `npm start` running in another terminal and run `npm test`. Set `LARGE_RELAY=1` for the extended relay test. Allow space for temporary 205 MiB files.
4. For Worker changes, use the [local edge tests](DEPLOYMENT.md#local-verification). Use loopback fixtures for relay tests. Avoid running load tests against the public preview.

Keep changes focused. Describe the problem, the behavior you changed and the tests you ran. For interface changes, include desktop and narrow-screen screenshots with private details removed. For protocol changes, include a regression test that exercises both ends of a transfer.

Use the existing single-quote, no-semicolon JavaScript style. Keep generated bundles, browser profiles, credentials and test downloads out of Git.
