migrate(
  (app) => {
    const collection = app.findCollectionByNameOrId("quellen");
    if (!collection.fields.getByName("hinweis")) {
      collection.fields.add(
        new TextField({
          name: "hinweis",
          max: 500,
        }),
      );
    }
    app.save(collection);
  },
  (app) => {
    const collection = app.findCollectionByNameOrId("quellen");
    app.save(collection);
  },
);
