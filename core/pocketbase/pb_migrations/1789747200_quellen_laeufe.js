migrate(
  (app) => {
    const collection = new Collection({
      type: "base",
      name: "quellen_laeufe",
      listRule: null,
      viewRule: null,
      createRule: null,
      updateRule: null,
      deleteRule: null,
      fields: [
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
          name: "gelaufen_am",
          type: "date",
          required: true,
        },
        {
          name: "status",
          type: "select",
          required: true,
          maxSelect: 1,
          values: ["ok", "failed", "skipped"],
        },
        {
          name: "health",
          type: "select",
          required: true,
          maxSelect: 1,
          values: ["ok", "warn", "fail"],
        },
        {
          name: "item_count",
          type: "number",
          onlyInt: true,
          min: 0,
        },
        {
          name: "previous_item_count",
          type: "number",
          onlyInt: true,
          min: 0,
        },
        {
          name: "error_message",
          type: "text",
          max: 2000,
        },
        {
          name: "alerts",
          type: "json",
          maxSize: 2000000,
        },
        {
          name: "source_url",
          type: "text",
          max: 2000,
        },
        {
          name: "mail_sent",
          type: "bool",
        },
        {
          name: "mail_kind",
          type: "select",
          maxSelect: 1,
          values: ["failure", "recovery"],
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
        "CREATE INDEX idx_quellen_laeufe_source ON quellen_laeufe (instance, source_id, gelaufen_am)",
      ],
    });

    app.save(collection);
  },
  (app) => {
    const collection = app.findCollectionByNameOrId("quellen_laeufe");
    app.delete(collection);
  },
);
