// Learner self check-in page. No third-party requests, no cookies, no storage: nothing typed here is kept in the browser.
(function () {
  "use strict";
  var CHECKIN_URL = "https://llab-lmis.netlify.app/.netlify/functions/learner-checkin";
  var NOTICE_VERSION = "ci-v1.2-2026-12-30";            // version label of the privacy notice on this page
  var $ = function (id) { return document.getElementById(id); };
  var MSG = {
    code: "Enter the 6-character code your facilitator shows in class.",
    id: "Enter your 13-digit ID number.",
    surname: "Enter your surname.",
    consent: "Please tick the box to confirm you have read the privacy notice.",
    network: "We could not reach the check-in service. Check your connection and try again, or tell your facilitator.",
    unavailable: "Check-in is not available right now. Please tell your facilitator.",
    refused: "We could not check you in. Check the code, your ID number and your surname, or ask your facilitator to record you."
  };
  $("notice-version").textContent = "(" + NOTICE_VERSION + ")";
  var form = $("checkin-form"), err = $("error"), btn = $("submit"), sending = false;
  function show(msg) { err.textContent = msg; err.hidden = false; }
  function clear() { err.textContent = ""; err.hidden = true; }
  $("code").addEventListener("input", function (e) { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6); });
  $("id").addEventListener("input", function (e) { e.target.value = e.target.value.replace(/\D/g, "").slice(0, 13); });
  form.addEventListener("submit", function (ev) {
    ev.preventDefault();
    if (sending) return;
    clear();
    var code = $("code").value.trim().toUpperCase(), id = $("id").value.replace(/\s/g, ""), surname = $("surname").value.trim();
    if (!/^[A-Z0-9]{6}$/.test(code)) return show(MSG.code);
    if (!/^[0-9]{13}$/.test(id)) return show(MSG.id);
    if (!surname) return show(MSG.surname);
    if (!$("consent").checked) return show(MSG.consent);
    sending = true; btn.disabled = true; btn.textContent = "Checking in…";
    var done = function () { sending = false; btn.disabled = false; btn.textContent = "Check in"; };
    fetch(CHECKIN_URL, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code: code, idNumber: id, surname: surname }), cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer" })
      .then(function (res) { return res.json().catch(function () { return null; }).then(function (j) { return { status: res.status, json: j }; }); })
      .then(function (r) {
        if (r.status === 200 && r.json && r.json.ok === true) {
          $("id").value = ""; $("surname").value = ""; $("code").value = "";                 // do not leave the ID number on screen or in the form
          $("done-message").textContent = typeof r.json.message === "string" ? r.json.message : "Learnership Lab staff will confirm your attendance.";
          $("form-card").hidden = true; $("done-card").hidden = false; sending = false; return;
        }
        if (r.status === 200) { show(MSG.refused); return done(); }
        show(MSG.unavailable); done();
      })
      .catch(function () { show(MSG.network); done(); });
  });
})();
