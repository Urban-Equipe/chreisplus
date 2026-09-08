// Collection-boundary email normalization and transactional digest leases.
// DRIFT GUARD: keep in sync with core/web/test/abo-hook-parity.test.ts.
// PocketBase 0.40.2 JSVM: helper calls must stay inside hook/router callbacks.

function normalizeStoredEmail(record) {
  const email = record.getString("email");
  if (!email) {
    return;
  }
  const normalized = email.trim().toLowerCase();
  if (normalized === email) {
    return;
  }
  record.set("email", normalized);
}

onRecordCreate((e) => {
  const email = e.record.getString("email");
  if (email) {
    const normalized = email.trim().toLowerCase();
    if (normalized !== email) {
      e.record.set("email", normalized);
    }
  }
  e.next();
}, "abos");

onRecordUpdate((e) => {
  const email = e.record.getString("email");
  if (email) {
    const normalized = email.trim().toLowerCase();
    if (normalized !== email) {
      e.record.set("email", normalized);
    }
  }
  e.next();
}, "abos");

routerAdd(
  "POST",
  "/api/chreisplus/abos/{id}/lease",
  (e) => {
    const LEASE_MS = 5 * 60 * 1000;

    function leaseExpired(record, now) {
      const token = record.getString("versand_lease_token");
      const until = record.getString("versand_lease_bis");
      if (!token) {
        return true;
      }
      if (!until) {
        return true;
      }
      const expiryMs = new Date(until).getTime();
      if (Number.isNaN(expiryMs)) {
        return true;
      }
      return expiryMs <= now.getTime();
    }

    function handleLeaseAction(app, id, action, token) {
      let result = null;

      app.runInTransaction((txApp) => {
        const record = txApp.findRecordById("abos", id);
        const now = new Date();

        if (action === "acquire") {
          if (!leaseExpired(record, now)) {
            result = { acquired: false };
            return;
          }

          record.set("versand_lease_token", token);
          record.set(
            "versand_lease_bis",
            new Date(now.getTime() + LEASE_MS).toISOString(),
          );
          txApp.save(record);
          result = { acquired: true };
          return;
        }

        if (action === "release") {
          if (record.getString("versand_lease_token") !== token) {
            result = { released: false };
            return;
          }

          record.set("versand_lease_token", "");
          record.set("versand_lease_bis", "");
          txApp.save(record);
          result = { released: true };
          return;
        }

        if (action === "renew") {
          if (record.getString("versand_lease_token") !== token) {
            result = { renewed: false };
            return;
          }
          if (leaseExpired(record, now)) {
            result = { renewed: false };
            return;
          }

          record.set(
            "versand_lease_bis",
            new Date(now.getTime() + LEASE_MS).toISOString(),
          );
          txApp.save(record);
          result = { renewed: true };
          return;
        }

        throw new BadRequestError("Invalid lease action.");
      });

      return result;
    }

    const body = new DynamicModel({
      action: "",
      token: "",
    });
    e.bindBody(body);

    const action = body.action;
    const token = body.token;
    if (!action || !token) {
      throw new BadRequestError("Missing lease action or token.");
    }

    const id = e.request.pathValue("id");
    const result = handleLeaseAction(e.app, id, action, token);
    return e.json(200, result);
  },
  $apis.requireSuperuserAuth(),
);

routerAdd(
  "POST",
  "/api/chreisplus/abos/{id}/confirm",
  (e) => {
    function confirmStatus(record) {
      const ersetzt = record.getString("ersetzt_abo_id");
      return {
        activated: false,
        bestaetigt_am: record.getString("bestaetigt_am"),
        letzte_pruefung_am: record.getString("letzte_pruefung_am"),
        naechster_lauf_am: record.getString("naechster_lauf_am"),
        ersetzt_abo_id: ersetzt ? ersetzt : null,
        frequenz: record.getString("frequenz"),
      };
    }

    function handleConfirmAction(app, id, body) {
      let result = null;

      app.runInTransaction((txApp) => {
        const record = txApp.findRecordById("abos", id);
        const existing = record.getString("bestaetigt_am");

        if (existing) {
          result = confirmStatus(record);
          return;
        }

        if (
          !body.bestaetigt_am ||
          !body.letzte_pruefung_am ||
          !body.naechster_lauf_am
        ) {
          throw new BadRequestError("Missing confirmation timestamps.");
        }

        record.set("bestaetigt_am", body.bestaetigt_am);
        record.set("letzte_pruefung_am", body.letzte_pruefung_am);
        record.set("naechster_lauf_am", body.naechster_lauf_am);
        txApp.save(record);

        const ersetzt = record.getString("ersetzt_abo_id");
        result = {
          activated: true,
          bestaetigt_am: record.getString("bestaetigt_am"),
          letzte_pruefung_am: record.getString("letzte_pruefung_am"),
          naechster_lauf_am: record.getString("naechster_lauf_am"),
          ersetzt_abo_id: ersetzt ? ersetzt : null,
          frequenz: record.getString("frequenz"),
        };
      });

      return result;
    }

    const body = new DynamicModel({
      bestaetigt_am: "",
      letzte_pruefung_am: "",
      naechster_lauf_am: "",
    });
    e.bindBody(body);

    const id = e.request.pathValue("id");
    const result = handleConfirmAction(e.app, id, body);
    return e.json(200, result);
  },
  $apis.requireSuperuserAuth(),
);

routerAdd(
  "POST",
  "/api/chreisplus/abos/{id}/bounce",
  (e) => {
    function handleBounceAction(app, id, body) {
      let result = null;

      app.runInTransaction((txApp) => {
        const record = txApp.findRecordById("abos", id);
        const deliveryKey = body.delivery_key;

        if (!deliveryKey) {
          throw new BadRequestError("Missing delivery_key.");
        }

        const currentDelivery = record.getString("letzter_versand_schluessel");
        const lastHard = record.getString("letzter_hard_bounce_schluessel");

        if (deliveryKey !== currentDelivery) {
          result = { action: "rejected" };
          return;
        }

        if (deliveryKey === lastHard) {
          result = { action: "duplicate" };
          return;
        }

        const nextCount = record.getInt("hard_bounces") + 1;
        if (nextCount >= 3) {
          txApp.delete(record);
          result = { action: "deleted_abo" };
          return;
        }

        record.set("hard_bounces", nextCount);
        record.set("letzter_hard_bounce_schluessel", deliveryKey);
        txApp.save(record);
        result = { action: "incremented" };
      });

      return result;
    }

    const body = new DynamicModel({
      delivery_key: "",
    });
    e.bindBody(body);

    const id = e.request.pathValue("id");
    const result = handleBounceAction(e.app, id, body);
    return e.json(200, result);
  },
  $apis.requireSuperuserAuth(),
);

routerAdd(
  "POST",
  "/api/chreisplus/abos/{id}/bounce-reset",
  (e) => {
    const BOUNCE_GRACE_MS = 4 * 24 * 60 * 60 * 1000;

    function handleBounceResetAction(app, id, body) {
      let result = null;

      app.runInTransaction((txApp) => {
        const record = txApp.findRecordById("abos", id);
        const nowIso = body.now;
        if (!nowIso) {
          throw new BadRequestError("Missing now.");
        }

        const now = new Date(nowIso);
        if (Number.isNaN(now.getTime())) {
          throw new BadRequestError("Invalid now.");
        }

        const hardBounces = record.getInt("hard_bounces");
        const letzterVersandAm = record.getString("letzter_versand_am");
        const currentDelivery = record.getString("letzter_versand_schluessel");
        const lastHard = record.getString("letzter_hard_bounce_schluessel");

        if (hardBounces === 0 || !letzterVersandAm) {
          result = { reset: false };
          return;
        }

        const sendAge = now.getTime() - new Date(letzterVersandAm).getTime();
        if (sendAge < BOUNCE_GRACE_MS) {
          result = { reset: false };
          return;
        }

        if (currentDelivery === lastHard) {
          result = { reset: false };
          return;
        }

        record.set("hard_bounces", 0);
        txApp.save(record);
        result = { reset: true };
      });

      return result;
    }

    const body = new DynamicModel({
      now: "",
    });
    e.bindBody(body);

    const id = e.request.pathValue("id");
    const result = handleBounceResetAction(e.app, id, body);
    return e.json(200, result);
  },
  $apis.requireSuperuserAuth(),
);
