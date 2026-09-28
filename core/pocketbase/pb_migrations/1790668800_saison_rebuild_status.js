migrate(
  (app) => {
    const collection = app.findCollectionByNameOrId("saison");
    const createdIndex = collection.fields
      .fieldNames()
      .indexOf("created");
    if (createdIndex < 0) {
      throw new Error("saison.created missing");
    }
    collection.fields.addAt(
      createdIndex,
      new SelectField({
        name: "rebuild_status",
        maxSelect: 1,
        values: ["gestartet", "fehlgeschlagen"],
      }),
      new TextField({
        name: "rebuild_hinweis",
        max: 500,
      }),
    );
    app.save(collection);
  },
  (app) => {
    const collection = app.findCollectionByNameOrId("saison");
    collection.fields.removeByName("rebuild_status");
    collection.fields.removeByName("rebuild_hinweis");
    app.save(collection);
  },
);
