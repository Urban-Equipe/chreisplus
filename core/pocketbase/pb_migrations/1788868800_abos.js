migrate(
  (app) => {
    const collection = new Collection({
      type: "base",
      name: "abos",
      listRule: null,
      viewRule: null,
      createRule: null,
      updateRule: null,
      deleteRule: null,
      fields: [
        {
          name: "email",
          type: "email",
          required: true,
        },
        {
          name: "filter_pfad",
          type: "text",
          required: true,
        },
        {
          name: "filter_version",
          type: "number",
          required: true,
          onlyInt: true,
          min: 1,
          max: 1,
        },
        {
          name: "frequenz",
          type: "select",
          required: true,
          maxSelect: 1,
          values: ["woechentlich", "monatlich"],
        },
        {
          name: "bestaetigt_am",
          type: "date",
        },
        {
          name: "letzte_pruefung_am",
          type: "date",
        },
        {
          name: "letzter_versand_am",
          type: "date",
        },
        {
          name: "naechster_lauf_am",
          type: "date",
        },
        {
          name: "hard_bounces",
          type: "number",
          onlyInt: true,
          min: 0,
        },
        {
          name: "letzter_versand_schluessel",
          type: "text",
        },
        {
          name: "letzter_hard_bounce_schluessel",
          type: "text",
        },
        {
          name: "versand_lease_token",
          type: "text",
        },
        {
          name: "versand_lease_bis",
          type: "date",
        },
        {
          name: "ersetzt_abo_id",
          type: "text",
        },
        {
          name: "created",
          type: "autodate",
          system: true,
          onCreate: true,
          onUpdate: false,
        },
        {
          name: "updated",
          type: "autodate",
          system: true,
          onCreate: true,
          onUpdate: true,
        },
      ],
      indexes: [
        "CREATE UNIQUE INDEX idx_abos_exact ON abos (lower(email), filter_version, filter_pfad, frequenz)",
        "CREATE INDEX idx_abos_pending ON abos (bestaetigt_am, created)",
        "CREATE INDEX idx_abos_due ON abos (bestaetigt_am, naechster_lauf_am)",
      ],
    });

    app.save(collection);
  },
  (app) => {
    const collection = app.findCollectionByNameOrId("abos");
    app.delete(collection);
  },
);
