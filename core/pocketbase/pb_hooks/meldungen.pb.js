// PocketBase select fields have no schema-level custom default. Keep the
// collection contract's default here for every create path.
onRecordCreate((e) => {
  if (!e.record.getString("status")) {
    e.record.set("status", "eingereicht");
  }

  e.next();
}, "meldungen");

onRecordUpdate((e) => {
  // DRIFT GUARD: this logic is a deliberate JSVM duplicate of
  // core/web/src/lib/meldung/kontakt.ts::shouldClearKontakt.
  // Contract: clear kontakt only when status is exactly "erledigt" or
  // "abgelehnt". Keep in sync with test/meldung-hook-parity.test.ts.
  const status = e.record.getString("status");
  const shouldClearKontakt =
    status === "erledigt" || status === "abgelehnt";

  if (shouldClearKontakt && e.record.getString("kontakt")) {
    e.record.set("kontakt", "");
  }

  e.next();
}, "meldungen");

onRecordAfterUpdateSuccess((e) => {
  const original = e.record.original();
  const statusChanged =
    original.getString("status") !== e.record.getString("status");
  const kategorieChanged =
    original.getString("kategorie") !== e.record.getString("kategorie");
  const eintragId = e.record.getString("eintrag_id");

  e.next();

  if ((!statusChanged && !kategorieChanged) || !eintragId) {
    return;
  }

  const records = $app.findAllRecords(
    "meldungen",
    $dbx.hashExp({ eintrag_id: eintragId }),
  );
  const activeNichtMehr = records.filter(
    (record) =>
      record.getString("kategorie") === "nicht_mehr" &&
      record.getString("status") !== "abgelehnt",
  );

  // DRIFT GUARD: this logic is a deliberate JSVM duplicate of
  // core/web/src/lib/meldung/priority.ts::shouldPrioritize.
  // Contract: priorisiert when activeNichtMehr.length >= 3 (threshold 3).
  // Keep in sync with test/meldung-hook-parity.test.ts.
  const shouldPrioritize = activeNichtMehr.length >= 3;
  const activeIds = new Set(activeNichtMehr.map((record) => record.id));

  records.forEach((record) => {
    const nextPriorisiert = shouldPrioritize && activeIds.has(record.id);
    if (record.getBool("priorisiert") !== nextPriorisiert) {
      record.set("priorisiert", nextPriorisiert);
      $app.save(record);
    }
  });
}, "meldungen");
