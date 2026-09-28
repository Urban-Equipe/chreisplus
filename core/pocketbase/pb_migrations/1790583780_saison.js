migrate(
  (app) => {
    const collection = new Collection({
      type: "base",
      name: "saison",
      listRule: null,
      viewRule: null,
      createRule: null,
      updateRule: null,
      deleteRule: null,
      fields: [
        {
          name: "hinweis",
          type: "text",
          max: 500,
        },
        {
          name: "instance",
          type: "text",
          required: true,
        },
        {
          name: "saison",
          type: "select",
          required: true,
          maxSelect: 1,
          values: ["fruehling", "sommer", "herbst", "winter"],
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
        "CREATE UNIQUE INDEX idx_saison_instance ON saison (instance)",
      ],
    });
    app.save(collection);
  },
  (app) => {
    const collection = app.findCollectionByNameOrId("saison");
    app.delete(collection);
  },
);
