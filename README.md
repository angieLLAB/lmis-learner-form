# kind-moore-cggcyv
Created with CodeSandbox

## Class check-in page (`public/checkin.html`)
A separate, unlinked page: learners enter the class code, ID number and surname. It posts to the LMIS function
`https://llab-lmis.netlify.app/.netlify/functions/learner-checkin`, which stays switched off (503, "not available right now") until `CHECKIN_ENABLED=true`
is set on the LMIS Netlify site. No third-party requests, cookies or browser storage; a strict content-security policy (`checkin.html`) and `_headers` (no framing, no referrer, no caching).
Its own privacy notice carries a version label (`NOTICE_VERSION` in `checkin.js`, shown on the page). Change the wording => change the label.
Tests (real browser, service simulated): `node --test tests/checkin-page.test.mjs` (needs Playwright; set `PLAYWRIGHT_PATH` if it is not in node_modules).
