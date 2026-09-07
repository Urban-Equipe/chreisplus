migrate(
  (app) => {
    const collection = new Collection({
      type: "base",
      name: "meldungen",
      listRule: null,
      viewRule: null,
      createRule: null,
      updateRule: null,
      deleteRule: null,
      fields: [
        {
          name: "typ",
          type: "select",
          required: true,
          maxSelect: 1,
          values: ["korrektur", "quelle", "einzelerfassung"],
        },
        {
          name: "eintrag_id",
          type: "text",
          max: 500,
        },
        {
          name: "eintrag_titel",
          type: "text",
          max: 500,
        },
        {
          name: "eintrag_source",
          type: "text",
          max: 500,
        },
        {
          name: "eintrag_stand",
          type: "text",
          max: 500,
        },
        {
          name: "kategorie",
          type: "select",
          maxSelect: 1,
          values: [
            "nicht_mehr",
            "zeit",
            "ort",
            "kategorie",
            "unvollstaendig",
            "anderes",
          ],
        },
        {
          name: "freitext",
          type: "text",
          max: 2000,
        },
        {
          name: "quelle_url",
          type: "url",
        },
        {
          name: "kontakt",
          type: "email",
        },
        {
          name: "status",
          type: "select",
          required: true,
          maxSelect: 1,
          values: ["eingereicht", "bestaetigt", "abgelehnt", "erledigt"],
        },
        {
          name: "priorisiert",
          type: "bool",
          // PocketBase BoolField.required means "must be true". Bool fields
          // are non-null and already default to false, which is our contract.
        },
        {
          name: "eingegangen_am",
          type: "date",
          required: true,
        },
      ],
    });

    app.save(collection);
  },
  (app) => {
    const collection = app.findCollectionByNameOrId("meldungen");
    app.delete(collection);
  },
);
