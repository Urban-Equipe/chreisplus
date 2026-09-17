migrate(
  (app) => {
    const collection = new Collection({
      type: "base",
      name: "quellen",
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
          name: "source_id",
          type: "text",
          required: true,
        },
        {
          name: "instance",
          type: "text",
          required: true,
        },
        {
          name: "name",
          type: "text",
          required: true,
        },
        {
          name: "organisation",
          type: "text",
          required: true,
        },
        {
          name: "aktiv",
          type: "bool",
          // PocketBase BoolField.required means "must be true".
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
        "CREATE UNIQUE INDEX idx_quellen_source ON quellen (instance, source_id)",
      ],
    });
    app.save(collection);
  },
  (app) => {
    const collection = app.findCollectionByNameOrId("quellen");
    app.delete(collection);
  },
);
