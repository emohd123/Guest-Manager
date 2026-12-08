const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
function load(relative, overrides = {}) {
  const js = ts.transpileModule(
    fs.readFileSync(path.resolve(__dirname, "..", relative), "utf8"),
    {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        jsx: ts.JsxEmit.ReactJSX,
        esModuleInterop: true,
      },
    },
  ).outputText;
  const module = { exports: {} };
  new Function("require", "module", "exports", js)(
    (id) => (Object.hasOwn(overrides, id) ? overrides[id] : require(id)),
    module,
    module.exports,
  );
  return module.exports;
}
const routing = load("mobile/src/features/notificationRouting.ts");
const base = "https://www.iticket.info/";
const settle = () => new Promise((resolve) => setImmediate(resolve));

test("notification taps accept only trusted iTicket destinations", () => {
  for (const url of [
    "/account/notifications",
    "/private-event/access/demo",
    "/e/demo/show",
    "/search?q=music",
  ]) {
    assert.equal(
      routing.notificationDestination({ url }, base),
      new URL(url, base).href,
    );
  }
  for (const url of [
    "https://evil.example/account",
    "//evil.example/account",
    "javascript:alert(1)",
    "/api/notifications/device",
    "/dashboard",
    "https://user:pass@www.iticket.info/account",
    "https://www.iticket.info.evil.example/account",
  ]) {
    assert.equal(routing.notificationDestination({ url }, base), null);
  }
});

test("Expo push sender deduplicates, batches at 100, and disables rejected tokens", async () => {
  const original = global.fetch;
  const batches = [];
  try {
    global.fetch = async (_url, options) => {
      const messages = JSON.parse(options.body);
      batches.push(messages);
      return Response.json({
        data: messages.map((message) =>
          message.to === "ExpoPushToken[test-0]"
            ? { status: "error", details: { error: "DeviceNotRegistered" } }
            : { status: "ok", id: "receipt-test" },
        ),
      });
    };
    const { sendExpoPush } = load("src/server/services/expo-push.ts", {
      "@/lib/push-notifications": routing,
    });
    const messages = Array.from({ length: 205 }, (_, i) => ({
      to: `ExpoPushToken[test-${i}]`,
      title: "Demo",
      body: "Test",
      data: { url: "/account" },
    }));
    const result = await sendExpoPush([
      ...messages,
      messages[0],
      { ...messages[0], to: "invalid-token" },
    ]);
    assert.deepEqual(
      batches.map((batch) => batch.length),
      [100, 100, 5],
    );
    assert.equal(result.accepted, 204);
    assert.equal(result.failed, 1);
    assert.deepEqual(result.invalidTokens, ["ExpoPushToken[test-0]"]);
    assert.equal(batches[0][0].channelId, "general");
  } finally {
    global.fetch = original;
  }
});

test("gateway errors never count as successful notification delivery", async () => {
  const original = global.fetch;
  const originalError = console.error;
  try {
    console.error = () => {};
    global.fetch = async () => new Response("unavailable", { status: 503 });
    const { sendExpoPush } = load("src/server/services/expo-push.ts", {
      "@/lib/push-notifications": routing,
    });
    const result = await sendExpoPush([
      { to: "ExpoPushToken[test]", title: "Demo", body: "Test", data: {} },
    ]);
    assert.equal(result.accepted, 0);
    assert.equal(result.failed, 1);
  } finally {
    global.fetch = original;
    console.error = originalError;
  }
});

function database(tables) {
  return {
    from(table) {
      const filters = [];
      let update = null;
      const query = {
        select() {
          return this;
        },
        eq(key, value) {
          filters.push((row) => row[key] === value);
          return this;
        },
        is(key, value) {
          filters.push((row) => (row[key] ?? null) === value);
          return this;
        },
        not(key, _operator, value) {
          filters.push((row) => row[key] !== value);
          return this;
        },
        gt(key, value) {
          filters.push((row) => row[key] > value);
          return this;
        },
        in(key, values) {
          filters.push((row) => values.includes(row[key]));
          return this;
        },
        update(value) {
          update = value;
          return this;
        },
        insert(value) {
          const rows = Array.isArray(value) ? value : [value];
          tables[table].push(...rows);
          return this;
        },
        run() {
          const rows = tables[table].filter((row) =>
            filters.every((filter) => filter(row)),
          );
          if (update) rows.forEach((row) => Object.assign(row, update));
          return { data: rows, error: null };
        },
        async maybeSingle() {
          const result = this.run();
          return { ...result, data: result.data[0] ?? null };
        },
        async single() {
          return this.maybeSingle();
        },
        then(resolve, reject) {
          return Promise.resolve(this.run()).then(resolve, reject);
        },
      };
      return query;
    },
  };
}
process.env.PRIVATE_EVENT_ACCESS_SECRET = "test-notification-cookie-secret";
const now = new Date().toISOString();
const future = new Date(Date.now() + 86400000).toISOString();
const past = new Date(Date.now() - 86400000).toISOString();
function registry(tables, sent) {
  return load("src/server/services/notification-devices.ts", {
    "next/server": {},
    "@/server/supabase/admin": {
      createSupabaseAdminClient: () => database(tables),
    },
    "./expo-push": {
      sendExpoPush: async (messages) => {
        sent.push(...messages);
        return { accepted: messages.length, failed: 0, invalidTokens: [] };
      },
    },
  });
}

test("conference broadcasts exclude other events, expired access and opted-out phones", async () => {
  const device = {
    enabled: true,
    event_updates: true,
    updated_at: now,
    recipient_email: null,
    conference_event_id: "event-a",
    conference_role: "attendee",
    conference_expires_at: future,
  };
  const tables = {
    events: [
      {
        id: "event-a",
        status: "published",
        event_type: "conference",
        ends_at: future,
        settings: {},
      },
    ],
    notification_devices: [
      { ...device, id: "ok", token: "ExpoPushToken[ok]" },
      {
        ...device,
        id: "other",
        token: "ExpoPushToken[other]",
        conference_event_id: "event-b",
      },
      {
        ...device,
        id: "expired",
        token: "ExpoPushToken[expired]",
        conference_expires_at: past,
      },
      { ...device, id: "off", token: "ExpoPushToken[off]", enabled: false },
    ],
  };
  const sent = [];
  const service = registry(tables, sent);
  await service.pushEventNotification({
    eventId: "event-a",
    title: "Notice",
    body: "Demo",
    type: "event_update",
    emails: [],
  });
  assert.deepEqual(
    sent.map((message) => message.to),
    ["ExpoPushToken[ok]"],
  );
  assert.equal(sent[0].data.url, "/private-event/access/event-a");
  sent.length = 0;
  tables.events[0].status = "draft";
  await service.pushEventNotification({
    eventId: "event-a",
    title: "Notice",
    body: "Demo",
    type: "event_update",
    emails: [],
  });
  assert.equal(sent.length, 0);
});

test("a personal reply never broadcasts to the other conference attendees", async () => {
  const common = {
    enabled: true,
    event_updates: true,
    updated_at: now,
    conference_event_id: "event-a",
    conference_expires_at: future,
  };
  const tables = {
    events: [{ id: "event-a", status: "published", settings: {} }],
    notification_devices: [
      {
        ...common,
        token: "ExpoPushToken[mine]",
        recipient_email: "mine@example.test",
      },
      {
        ...common,
        token: "ExpoPushToken[other]",
        recipient_email: "other@example.test",
      },
    ],
  };
  const sent = [];
  await registry(tables, sent).pushEventNotification({
    eventId: "event-a",
    title: "Reply",
    body: "Private",
    type: "message_reply",
    emails: ["MINE@example.test"],
    recipientOnly: true,
  });
  assert.deepEqual(
    sent.map((message) => message.to),
    ["ExpoPushToken[mine]"],
  );
  assert.equal(sent[0].data.url, "/account/notifications#notifications");
});

test("forged device cookies cannot disconnect a phone and real signout clears only its identity", async () => {
  const tables = {
    notification_devices: [
      {
        id: "device-a",
        user_id: "user-a",
        recipient_email: "mine@example.test",
        conference_event_id: "event-a",
      },
    ],
  };
  const service = registry(tables, []);
  const request = (value) => ({ cookies: { get: () => ({ value }) } });
  assert.equal(
    service.verifiedCookieDevice(request("device-a." + "0".repeat(64))),
    null,
  );
  await service.clearNotificationIdentity(
    request(service.signDeviceCookie("device-a")),
    "account",
  );
  assert.equal(tables.notification_devices[0].recipient_email, null);
  assert.equal(tables.notification_devices[0].conference_event_id, "event-a");
});

test("device registration derives identities from verified sessions and rejects a stolen device id", async () => {
  const tables = { notification_devices: [] };
  const service = registry(tables, []);
  const route = load("src/app/api/notifications/device/route.ts", {
    "next/server": {
      NextResponse: {
        json: (body, options = {}) => ({
          body,
          status: options.status ?? 200,
          cookies: { set() {} },
        }),
      },
    },
    "@/lib/push-notifications": routing,
    "@/lib/supabase/server": {
      createClient: async () => ({
        auth: {
          getUser: async () => ({
            data: {
              user: { id: "verified-user", email: "Verified@example.test" },
            },
            error: null,
          }),
        },
      }),
    },
    "@/server/supabase/admin": {
      createSupabaseAdminClient: () => database(tables),
    },
    "@/server/services/private-event-access": {
      privateEventAccessCookie: { name: "conference" },
    },
    "@/server/services/verified-private-event-access": {
      readVerifiedPrivateEventAccess: async () => null,
    },
    "@/server/services/notification-devices": service,
  });
  const input = {
    id: "00000000-0000-4000-8000-000000000015",
    secret: "a".repeat(64),
    token: "ExpoPushToken[test]",
    platform: "android",
    newEvents: false,
  };
  const request = (body) => ({
    headers: new Headers({ origin: "https://www.iticket.info" }),
    nextUrl: new URL("https://www.iticket.info/api/notifications/device"),
    cookies: { get() {} },
    json: async () => body,
  });
  assert.equal(
    (
      await route.POST(
        request({ ...input, recipient_email: "forged@example.test" }),
      )
    ).status,
    400,
  );
  const foreign = request(input);
  foreign.headers.set("origin", "https://evil.example");
  assert.equal((await route.POST(foreign)).status, 403);
  assert.equal((await route.POST(request(input))).status, 200);
  assert.equal(
    tables.notification_devices[0].recipient_email,
    "verified@example.test",
  );
  assert.notEqual(tables.notification_devices[0].secret_hash, input.secret);
  assert.equal(
    (await route.POST(request({ ...input, secret: "b".repeat(64) }))).status,
    403,
  );
});

function nativeHarness(permissionGranted = true, lastResponse = null, configured = true) {
  const effects = [];
  const storage = new Map();
  const scripts = [];
  const calls = [];
  const opened = [];
  let responseListener;
  const notifications = {
    AndroidImportance: { DEFAULT: 3 },
    setNotificationHandler() {},
    async setNotificationChannelAsync() {
      calls.push("channel");
    },
    async getPermissionsAsync() {
      calls.push("get-permission");
      return { granted: permissionGranted };
    },
    async requestPermissionsAsync() {
      calls.push("request-permission");
      return { granted: permissionGranted };
    },
    async getExpoPushTokenAsync() {
      calls.push("token");
      return { data: "ExpoPushToken[native-test]" };
    },
    addNotificationResponseReceivedListener(listener) {
      responseListener = listener;
      return { remove() {} };
    },
    addPushTokenListener() {
      return { remove() {} };
    },
    addNotificationReceivedListener() {
      return { remove() {} };
    },
    async getLastNotificationResponseAsync() {
      return lastResponse;
    },
  };
  const { useWebsiteNotifications } = load(
    "mobile/src/features/nativeNotifications.ts",
    {
      react: {
        useCallback: (fn) => fn,
        useEffect: (fn) => effects.push(fn),
        useRef: (value) => ({ current: value }),
      },
      "react-native": {
        Platform: { OS: "android" },
        AppState: { addEventListener: () => ({ remove() {} }) },
      },
      "expo-constants": {
        __esModule: true,
        default: { easConfig: { projectId: "test-project" } },
      },
      "expo-crypto": {
        randomUUID: () => "00000000-0000-4000-8000-000000000015",
        getRandomBytesAsync: async () => new Uint8Array(32).fill(15),
      },
      "expo-secure-store": {
        getItemAsync: async (key) => storage.get(key) ?? null,
        setItemAsync: async (key, value) => {
          storage.set(key, value);
        },
      },
      "expo-notifications": notifications,
      "../config": { isPushConfigured: () => configured },
      "./notificationRouting": routing,
    },
  );
  const hook = useWebsiteNotifications({
    websiteUrl: base,
    webView: {
      current: { injectJavaScript: (script) => scripts.push(script) },
    },
    onOpenUrl: (url) => opened.push(url),
  });
  effects.forEach((fn) => fn());
  return {
    hook,
    calls,
    scripts,
    opened,
    respond: (response) => responseListener(response),
    message(action, url = base) {
      hook.onMessage({
        nativeEvent: {
          url,
          data: JSON.stringify({ type: "iticket:notifications", action }),
        },
      });
    },
  };
}

test("the app never prompts automatically or trusts an external WebView page", async () => {
  const app = nativeHarness();
  app.hook.onLoad();
  await settle();
  assert.equal(app.calls.includes("request-permission"), false);
  app.message("enable", "https://evil.example/");
  await settle();
  assert.equal(app.calls.includes("request-permission"), false);
  app.message("enable");
  await settle();
  assert.ok(
    app.calls.indexOf("channel") < app.calls.indexOf("request-permission"),
  );
  assert.ok(app.calls.includes("token"));
  assert.ok(app.scripts.at(-1).includes('"status":"enabled"'));
});

test("denied notification permission never registers a token", async () => {
  const app = nativeHarness(false);
  app.message("enable");
  await settle();
  assert.equal(app.calls.includes("token"), false);
  assert.ok(app.scripts.at(-1).includes("permission_denied"));
});

test("disabled test build cannot enable push through hosted pages", async () => {
  const app = nativeHarness(true, null, false);
  app.message("enable");
  await settle();
  assert.equal(app.calls.length, 0);
  assert.ok(app.scripts.at(-1).includes("unavailable"));
});

test("notification taps work on cold start and are handled only once", async () => {
  const response = {
    notification: {
      request: {
        identifier: "push-1",
        content: { data: { url: "/private-event/access/demo" } },
      },
    },
  };
  const app = nativeHarness(true, response);
  await settle();
  app.respond(response);
  await settle();
  assert.deepEqual(app.opened, [
    "https://www.iticket.info/private-event/access/demo",
  ]);
  app.respond({
    notification: {
      request: {
        identifier: "push-2",
        content: { data: { url: "https://evil.example/account" } },
      },
    },
  });
  await settle();
  assert.equal(app.opened.length, 1);
});

test("a phone can opt out using its device proof after browser cookies are cleared", async () => {
  const tables = {
    notification_devices: [
      {
        id: "device-a",
        secret_hash: require("node:crypto")
          .createHash("sha256")
          .update("a".repeat(64))
          .digest("hex"),
        enabled: true,
        recipient_email: "mine@example.test",
      },
    ],
  };
  const service = registry(tables, []);
  const request = { cookies: { get() {} } };
  await service.clearNotificationIdentity(request, "all", {
    id: "device-a",
    secret: "b".repeat(64),
  });
  assert.equal(tables.notification_devices[0].enabled, true);
  await service.clearNotificationIdentity(request, "all", {
    id: "device-a",
    secret: "a".repeat(64),
  });
  assert.equal(tables.notification_devices[0].enabled, false);
  assert.equal(tables.notification_devices[0].recipient_email, null);
});

test("saving unchanged conference notices never sends duplicate announcements", () => {
  const { changedAnnouncements } = load("src/lib/push-notifications.ts", {
    "../../mobile/src/features/notificationRouting": routing,
  });
  const old = [{ title: "Welcome", body: "Doors open at nine", id: "old" }];
  assert.deepEqual(
    changedAnnouncements(old, [{ ...old[0], id: "new", createdAt: "changed" }]),
    [],
  );
  const added = { title: "Room change", body: "Go to room B" };
  assert.deepEqual(changedAnnouncements(old, [...old, added, added]), [added]);
});

test("announcements reach ticket holders as well as imported conference guests", async () => {
  const tables = {
    guests: [{ event_id: "event-a", email: "guest@example.test" }],
    tickets: [{ event_id: "event-a", attendee_email: "buyer@example.test" }],
    visitor_notifications: [],
  };
  let recipients;
  const { createEventNotifications } = load(
    "src/server/actions/createEventNotifications.ts",
    {
      "server-only": {},
      "@/server/supabase/admin": {
        createSupabaseAdminClient: () => database(tables),
      },
      "@/server/services/notification-devices": {
        pushEventNotification: async (input) => {
          recipients = input.emails;
          return { accepted: 2, failed: 0 };
        },
      },
    },
  );
  const result = await createEventNotifications({
    eventId: "event-a",
    title: "Demo",
    body: "Notice",
    type: "event_update",
  });
  assert.deepEqual(recipients.sort(), [
    "buyer@example.test",
    "guest@example.test",
  ]);
  assert.equal(result.stored, 2);
});

test("new-event alerts require separate opt-in and never advertise private conferences", async () => {
  const common = { enabled: true, updated_at: now };
  const tables = {
    events: [
      {
        id: "conference",
        status: "published",
        event_type: "conference",
        slug: "private",
        companies: { slug: "demo" },
      },
      {
        id: "public",
        status: "published",
        event_type: "concert",
        slug: "music",
        companies: { slug: "demo" },
      },
    ],
    notification_devices: [
      { ...common, token: "ExpoPushToken[yes]", new_events: true },
      { ...common, token: "ExpoPushToken[no]", new_events: false },
      {
        ...common,
        token: "ExpoPushToken[off]",
        new_events: true,
        enabled: false,
      },
    ],
  };
  const sent = [];
  const { broadcastNewEventPush } = load(
    "src/server/services/discover-push.ts",
    {
      "@/server/supabase/admin": {
        createSupabaseAdminClient: () => database(tables),
      },
      "@/server/ai/marketplace-ai": { generateEventTagline: async () => null },
      "./expo-push": {
        sendExpoPush: async (messages) => {
          sent.push(...messages);
          return { accepted: messages.length, failed: 0, invalidTokens: [] };
        },
      },
    },
  );
  await broadcastNewEventPush({ id: "conference", title: "Private" });
  assert.equal(sent.length, 0);
  await broadcastNewEventPush({ id: "public", title: "Public" });
  assert.deepEqual(
    sent.map((message) => message.to),
    ["ExpoPushToken[yes]"],
  );
  assert.equal(sent[0].data.url, "/e/demo/music");
});
