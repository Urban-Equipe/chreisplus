// Frozen Admin caution. DRIFT GUARD: keep in sync with
// core/web/test/quellen-migration.test.ts HINWEIS.
// The caution string is inlined: PocketBase's JSVM does not close file-level
// vars into onRecord* callbacks (QUELLEN_HINWEIS would be a ReferenceError).
onRecordCreate((e) => {
  e.record.set(
    "hinweis",
    "Vorsicht: Das Umschalten von «aktiv» startet einen Neuaufbau der gesamten Website. Das kann einige Minuten dauern. Bis der neue Stand live ist, bleibt die bisherige Version sichtbar.",
  );

  e.next();
}, "quellen");

onRecordUpdate((e) => {
  e.record.set(
    "hinweis",
    "Vorsicht: Das Umschalten von «aktiv» startet einen Neuaufbau der gesamten Website. Das kann einige Minuten dauern. Bis der neue Stand live ist, bleibt die bisherige Version sichtbar.",
  );

  e.next();
}, "quellen");

onRecordAfterCreateError((e) => {
  try {
    $app.logger().error("quellen create failed", "error", String(e.error));
  } catch (err) {
    // Logger must not mask the original create error.
  }
  e.next();
}, "quellen");

onRecordAfterUpdateSuccess((e) => {
  const original =
    typeof e.record.original === "function" ? e.record.original() : null;
  const aktivChanged =
    original && original.getBool("aktiv") !== e.record.getBool("aktiv");
  e.next();
  if (!aktivChanged) {
    return;
  }
  const url = $os.getenv("QUELLEN_REBUILD_URL");
  if (!url) {
    return;
  }
  const headers = { "Content-Type": "application/json" };
  const token = $os.getenv("QUELLEN_REBUILD_TOKEN");
  if (token) {
    headers.Authorization = "Bearer " + token;
  }
  try {
    $http.send({
      url: url,
      method: "POST",
      headers: headers,
      body: JSON.stringify({
        reason: "quellen.aktiv",
        source_id: e.record.getString("source_id"),
        instance: e.record.getString("instance"),
      }),
      timeout: 30,
    });
  } catch (err) {
    // Fire-and-forget: the toggle is already saved.
  }
}, "quellen");
