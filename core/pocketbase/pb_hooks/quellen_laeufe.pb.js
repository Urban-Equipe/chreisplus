cronAdd("quellen-laeufe-prune", "0 3 * * *", () => {
  const cutoff = new Date();
  cutoff.setUTCDate(cutoff.getUTCDate() - 90);
  const cutoffIso = cutoff.toISOString();
  const records = $app.findRecordsByFilter(
    "quellen_laeufe",
    "gelaufen_am < {:cutoff}",
    "",
    500,
    0,
    { cutoff: cutoffIso },
  );
  records.forEach((record) => {
    $app.delete(record);
  });
});
