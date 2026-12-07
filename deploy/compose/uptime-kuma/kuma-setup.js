// Uptime Kuma setup helper – runs inside the Kuma container.
//
// Reads JSON on stdin:
//   { url, username, password, monitors?: [], notification?: {} }
//   { url, probe: true }
//
// Creates the admin before anyone can open the setup page, then creates or converges missing
// monitors and an optional notification. Existing monitors with the same name are updated when
// their target or interval changed, so re-running the apply repairs broken monitor URLs. This is
// what makes the apply truly convergent instead of create-only. There is no REST API for this;
// these are the same socket.io calls the UI uses.
const { io } = require(require.resolve("socket.io-client", { paths: ["/app"] }));

const MONITOR_DEFAULTS = {
  type: "http",
  method: "GET",
  interval: 60,
  retryInterval: 60,
  resendInterval: 0,
  maxretries: 2,
  timeout: 48,
  maxredirects: 10,
  accepted_statuscodes: ["200-299"],
  notificationIDList: {},
  ignoreTls: false,
  upsideDown: false,
  expiryNotification: false,
  active: true,
  kafkaProducerBrokers: [],
  kafkaProducerSaslOptions: { mechanism: "None" },
  rabbitmqNodes: [],
  conditions: [],
};

const emit = (socket, event, ...args) =>
  new Promise((resolve) => socket.emit(event, ...args, resolve));
const fail = (message) => {
  console.error(message);
  process.exit(1);
};

setTimeout(() => fail("timeout: Uptime Kuma did not answer within 60 s"), 60000);

let input = "";
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", async () => {
  const config = JSON.parse(input);
  const socket = io(config.url, {
    transports: ["websocket"],
    reconnection: false,
    timeout: 10000,
  });
  socket.on("connect_error", (error) => fail(`cannot connect to Uptime Kuma: ${error.message}`));

  const monitorList = new Promise((resolve) => socket.on("monitorList", resolve));
  const notificationList = new Promise((resolve) => socket.on("notificationList", resolve));

  // Kuma sends "info" on connect and only then registers its event handlers.
  await new Promise((resolve) => socket.once("info", resolve));

  if (config.probe) {
    console.log(String(await emit(socket, "needSetup")));
    process.exit(0);
  }

  if (await emit(socket, "needSetup")) {
    const result = await emit(socket, "setup", config.username, config.password);
    if (!result.ok) fail(`setup failed: ${result.msg}`);
    console.log(`admin '${config.username}' created`);
  } else {
    console.log("admin already exists");
  }

  const login = await emit(socket, "login", {
    username: config.username,
    password: config.password,
    token: "",
  });
  if (!login.ok) fail(`login failed: ${login.msg} (wrong KUMA_ADMIN_PASSWORD?)`);

  let notificationIDList = {};
  if (config.notification) {
    const existing = (await notificationList).find((item) => item.name === config.notification.name);
    if (existing) {
      // Compare only the fields the desired state owns. Notification.save() stores the complete
      // object as JSON, so keep the existing settings (templates, DKIM, additional headers, ...).
      const owned = [
        "name",
        "type",
        "smtpHost",
        "smtpPort",
        "smtpSecure",
        "smtpIgnoreTLSError",
        "smtpIgnoreSTARTTLS",
        "smtpUsername",
        "smtpPassword",
        "smtpFrom",
        "smtpTo",
      ];
      const same = owned.every(
        (field) => String(existing[field] ?? "") === String(config.notification[field] ?? ""),
      );
      if (same) {
        console.log(`notification unchanged: ${existing.name}`);
      } else {
        const result = await emit(
          socket,
          "addNotification",
          { ...existing, ...config.notification, id: existing.id, applyExisting: true },
          existing.id,
        );
        if (!result.ok) fail(`update notification failed: ${result.msg}`);
        console.log(`notification updated: ${config.notification.name}`);
      }
      notificationIDList = { [existing.id]: true };
    } else {
      const result = await emit(
        socket,
        "addNotification",
        { isDefault: true, applyExisting: true, ...config.notification },
        null,
      );
      if (!result.ok) fail(`add notification failed: ${result.msg}`);
      console.log(`notification added: ${config.notification.name}`);
      notificationIDList = { [result.id]: true };
    }
  }

  // Compare only the fields the desired state owns. The rest of the existing monitor (id,
  // notifications, retries, accepted status codes, ...) must be preserved on update.
  const targetFields = ["type", "url", "hostname", "port", "interval", "retryInterval"];
  const sameTarget = (existing, desired) =>
    targetFields.every((field) => String(existing[field] ?? "") === String(desired[field] ?? ""));

  const existingByName = new Map(
    Object.values(await monitorList).map((monitor) => [monitor.name, monitor]),
  );
  for (const monitor of config.monitors ?? []) {
    const existing = existingByName.get(monitor.name);
    if (!existing) {
      const result = await emit(socket, "add", {
        ...MONITOR_DEFAULTS,
        notificationIDList,
        ...monitor,
      });
      if (!result.ok) fail(`add monitor '${monitor.name}' failed: ${result.msg}`);
      console.log(`monitor added: ${monitor.name}`);
      continue;
    }
    if (sameTarget(existing, monitor)) {
      console.log(`monitor unchanged: ${monitor.name}`);
      continue;
    }
    // Keep the existing object (id and unmanaged settings) and overwrite the managed fields.
    const result = await emit(socket, "editMonitor", {
      ...existing,
      ...monitor,
      id: existing.id,
    });
    if (!result.ok) fail(`update monitor '${monitor.name}' failed: ${result.msg}`);
    console.log(`monitor updated: ${monitor.name}`);
  }

  socket.close();
  process.exit(0);
});
