// PocketBase JSVM does not close file-level vars into onRecord* callbacks.
// Keep the status check and $http.send inside each callback.

onRecordAfterCreateSuccess((e) => {
  const status = e.record.getString("status");
  e.next();
  if (status !== "fixiert" && status !== "gesperrt") {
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
        reason: "hervorhebungen.status",
        entity_id: e.record.getString("entity_id"),
        entity_typ: e.record.getString("entity_typ"),
        instance: e.record.getString("instance"),
        status: status,
      }),
      timeout: 30,
    });
  } catch (err) {
    // Fire-and-forget: the row is already saved.
  }
}, "hervorhebungen");

onRecordAfterUpdateSuccess((e) => {
  const original =
    typeof e.record.original === "function" ? e.record.original() : null;
  const previous = original ? original.getString("status") : "";
  const next = e.record.getString("status");
  const changed =
    original &&
    previous !== next &&
    (previous === "fixiert" ||
      previous === "gesperrt" ||
      next === "fixiert" ||
      next === "gesperrt");
  e.next();
  if (!changed) {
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
        reason: "hervorhebungen.status",
        entity_id: e.record.getString("entity_id"),
        entity_typ: e.record.getString("entity_typ"),
        instance: e.record.getString("instance"),
        status: next,
      }),
      timeout: 30,
    });
  } catch (err) {
    // Fire-and-forget: the status is already saved.
  }
}, "hervorhebungen");
