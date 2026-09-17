migrate(
  (app) => {
    const collection = app.findCollectionByNameOrId("meldungen");
    const typField = collection.fields.getByName("typ");
    typField.values = [
      "korrektur",
      "quelle",
      "einzelerfassung",
      "organisation",
    ];

    collection.fields.add(
      new TextField({
        name: "organisation_name",
        max: 500,
      }),
    );
    collection.fields.add(
      new TextField({
        name: "kontakt_name",
        max: 200,
      }),
    );
    collection.fields.add(
      new BoolField({
        name: "einwilligung_erfassung",
      }),
    );
    collection.fields.add(
      new BoolField({
        name: "einwilligung_spielregeln",
      }),
    );

    app.save(collection);
  },
  (app) => {
    const collection = app.findCollectionByNameOrId("meldungen");
    const typField = collection.fields.getByName("typ");
    typField.values = ["korrektur", "quelle", "einzelerfassung"];
    collection.fields.removeByName("organisation_name");
    collection.fields.removeByName("kontakt_name");
    collection.fields.removeByName("einwilligung_erfassung");
    collection.fields.removeByName("einwilligung_spielregeln");
    app.save(collection);
  },
);
