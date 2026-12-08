const fs = require("node:fs");
const path = require("node:path");
const app = require("../mobile/app.json").expo;
const file = path.resolve(__dirname, "../mobile/google-services.json");
let firebaseReady = false;
if (fs.existsSync(file)) {
  const firebase = JSON.parse(fs.readFileSync(file, "utf8"));
  firebaseReady =
    !!firebase.project_info?.project_number &&
    firebase.client?.some(
      (client) =>
        client.client_info?.android_client_info?.package_name ===
          app.android.package && client.client_info?.mobilesdk_app_id,
    );
}
console.log(
  JSON.stringify(
    {
      package: app.android.package,
      expoProjectConfigured: !!app.extra?.eas?.projectId,
      androidFirebaseConfigured: firebaseReady,
      note: "FCM v1 credentials must also be configured for this Expo project. No APK or AAB was built.",
    },
    null,
    2,
  ),
);
if (!firebaseReady) process.exitCode = 1;
