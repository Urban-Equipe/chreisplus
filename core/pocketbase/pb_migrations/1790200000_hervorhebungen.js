migrate(
  (app) => {
    const collection = new Collection({
      type: "base",
      name: "hervorhebungen",
      listRule: null,
      viewRule: null,
      createRule: null,
      updateRule: null,
      deleteRule: null,
      fields: [
        {
          name: "instance",
          type: "text",
          required: true,
          max: 200,
        },
        {
          name: "entity_id",
          type: "text",
          required: true,
          max: 500,
        },
        {
          name: "entity_typ",
          type: "select",
          required: true,
          maxSelect: 1,
          values: ["treffpunkt", "aktivitaet", "ressource"],
        },
        {
          name: "status",
          type: "select",
          required: true,
          maxSelect: 1,
          values: ["tipp", "fixiert", "gesperrt"],
        },
        {
          name: "sichtbar_ab",
          type: "date",
        },
        {
          name: "gueltig_bis",
          type: "date",
        },
        {
          name: "letzter_tipp_am",
          type: "date",
        },
        {
          name: "anzahl_tipps",
          type: "number",
          onlyInt: true,
          min: 0,
        },
        {
          name: "notiz",
          type: "text",
          max: 2000,
        },
      ],
      indexes: [
        "CREATE UNIQUE INDEX idx_hervorhebungen_eintrag ON hervorhebungen (instance, entity_typ, entity_id)",
      ],
    });

    app.save(collection);
  },
  (app) => {
    const collection = app.findCollectionByNameOrId("hervorhebungen");
    app.delete(collection);
  },
);
