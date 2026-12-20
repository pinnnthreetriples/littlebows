// The first script of the page (tools/boot-page.ts writes it into <head>): it keeps the errors that happen before the
// error reports start (src/services/errors.ts loads Sentry only once the home rests). At most 10 are kept; the reports
// take them over with window.__lbErr.q and call stop(). Plain old JavaScript, like the loading screen's script.
(function () {
  var q = [];
  function keep(e) {
    // a picture or a script that did not load (an Event, not an ErrorEvent) is not kept: it would crowd the code's errors out
    if (q.length < 10 && (e.type !== "error" || e instanceof ErrorEvent)) q.push(e);
  }
  // the capture phase also sees webglcontextlost, which the canvas does not pass up
  addEventListener("error", keep, true);
  addEventListener("unhandledrejection", keep);
  addEventListener("webglcontextlost", keep, true);
  window.__lbErr = {
    q: q,
    stop: function () {
      removeEventListener("error", keep, true);
      removeEventListener("unhandledrejection", keep);
      removeEventListener("webglcontextlost", keep, true);
    },
  };
})();
