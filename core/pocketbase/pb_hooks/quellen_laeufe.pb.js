cronAdd("quellen-laeufe-prune", "0 3 * * *", () => {
  const cutoff = new Date();
  cutoff.setUTCDate(cutoff.getUTCDate() - 90);
  const cutoffIso = cutoff.toISOString();
  for (let batch = 0; batch < 20; batch++) {
    const records = $app.findRecordsByFilter(
      "quellen_laeufe",
      "gelaufen_am < {:cutoff}",
      "",
      500,
      0,
      { cutoff: cutoffIso },
    );
    if (!records.length) {
      break;
    }
    records.forEach((record) => {
      $app.delete(record);
    });
  }
});
