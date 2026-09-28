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
  const original =
    typeof e.record.original === "function" ? e.record.original() : null;
  const saisonChanged =
    original &&
    original.getString("saison") !== e.record.getString("saison");
  e.next();
  if (!saisonChanged) {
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
        reason: "saison",
        instance: e.record.getString("instance"),
        saison: e.record.getString("saison"),
      }),
      timeout: 30,
    });
  } catch (err) {
    // Fire-and-forget: the season is already saved.
  }
}, "saison");
