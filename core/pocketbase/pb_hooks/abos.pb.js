// Collection-boundary email normalization and transactional digest leases.
// DRIFT GUARD: keep in sync with core/web/test/abo-hook-parity.test.ts.

function normalizeStoredEmail(record) {
  const email = record.getString("email");
  if (!email) {
    return;
  }
  record.set("email", email.trim().toLowerCase());
}

onRecordCreate((e) => {
  normalizeStoredEmail(e.record);
  e.next();
}, "abos");

onRecordUpdate((e) => {
  normalizeStoredEmail(e.record);
  e.next();
}, "abos");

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

    throw new BadRequestError("Invalid lease action.");
  });

  return result;
}

routerAdd(
  "POST",
  "/api/chreisplus/abos/{id}/lease",
  (e) => {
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
