onRecordCreate((e) => {
  e.record.set(
    "hinweis",
    "Vorsicht: Das Ändern der Saison startet einen Neuaufbau der gesamten Website. Das kann einige Minuten dauern. Bis der neue Stand live ist, bleibt die bisherige Version sichtbar.",
  );

  e.next();
}, "saison");

onRecordUpdate((e) => {
  e.record.set(
    "hinweis",
    "Vorsicht: Das Ändern der Saison startet einen Neuaufbau der gesamten Website. Das kann einige Minuten dauern. Bis der neue Stand live ist, bleibt die bisherige Version sichtbar.",
  );

  e.next();
}, "saison");

onRecordAfterUpdateSuccess((e) => {
  const rebuildGuardKey = "saison-rebuild:" + e.record.id;
  if ($app.store().get(rebuildGuardKey)) {
    e.next();
    return;
  }

  const original =
    typeof e.record.original === "function" ? e.record.original() : null;
  const saisonChanged =
    original &&
    original.getString("saison") !== e.record.getString("saison");
  e.next();
  if (!saisonChanged) {
    return;
  }

  const started =
    "Neuaufbau wurde angefordert. Bis der neue Stand live ist, bleibt die bisherige Version sichtbar.";
  const urlMissing =
    "Neuaufbau nicht gestartet: QUELLEN_REBUILD_URL ist nicht gesetzt.";

  function clip(detail) {
    const text = "Neuaufbau nicht gestartet: " + detail;
    return text.length > 500 ? text.slice(0, 500) : text;
  }

  function recordOutcome(status, hinweis) {
    const postedSaison = e.record.getString("saison");
    let current = null;
    try {
      current = e.app.findRecordById("saison", e.record.id);
    } catch (findErr) {
      try {
        $app.logger().error(
          "saison rebuild status save failed",
          "error",
          String(findErr),
        );
      } catch (logErr) {
        // Logger must not mask the saved season.
      }
      return;
    }
    if (current.getString("saison") !== postedSaison) {
      try {
        $app.logger().error(
          "saison rebuild status skipped",
          "error",
          "season changed again",
        );
      } catch (logErr) {
        // Logger must not mask the saved season.
      }
      return;
    }
    current.set("rebuild_status", status);
    current.set("rebuild_hinweis", hinweis);
    $app.store().set(rebuildGuardKey, true);
    try {
      e.app.save(current);
    } catch (saveErr) {
      try {
        $app.logger().error(
          "saison rebuild status save failed",
          "error",
          String(saveErr),
        );
      } catch (logErr) {
        // Logger must not mask the saved season.
      }
    } finally {
      $app.store().remove(rebuildGuardKey);
    }
  }

  function recordFailure(detail) {
    const hinweis =
      detail === "QUELLEN_REBUILD_URL ist nicht gesetzt."
        ? urlMissing
        : clip(detail);
    try {
      $app.logger().error("saison rebuild failed", "error", hinweis);
    } catch (logErr) {
      // Logger must not mask the saved season.
    }
    recordOutcome("fehlgeschlagen", hinweis);
  }

  const url = ($os.getenv("QUELLEN_REBUILD_URL") || "").trim();
  if (!url) {
    recordFailure("QUELLEN_REBUILD_URL ist nicht gesetzt.");
    return;
  }

  const headers = { "Content-Type": "application/json" };
  const token = ($os.getenv("QUELLEN_REBUILD_TOKEN") || "").trim();
  if (token) {
    headers.Authorization = "Bearer " + token;
  }

  try {
    const res = $http.send({
      url: url,
      method: "POST",
      headers: headers,
      body: JSON.stringify({
        reason: "saison",
        instance: e.record.getString("instance"),
        saison: e.record.getString("saison"),
      }),
      timeout: 30,
    });
    if (res.statusCode >= 200 && res.statusCode <= 299) {
      recordOutcome("gestartet", started);
      return;
    }
    recordFailure("HTTP " + res.statusCode);
  } catch (err) {
    recordFailure(String(err));
  }
}, "saison");
