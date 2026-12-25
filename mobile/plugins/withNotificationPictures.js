const fs = require("node:fs");
const path = require("node:path");
const { withDangerousMod, withEntitlementsPlist, withInfoPlist } = require("expo/config-plugins");
const withServiceExtension = require("expo-notification-service-extension-plugin/app.plugin.js").default;

const TARGET = "NotificationServiceExtension";
const APP_GROUPS = "com.apple.security.application-groups";
const EMPTY_ENTITLEMENTS = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict/>
</plist>
`;

/**
 * Adds the iPhone extension that shows pictures in notifications.
 * The package also asks for an app group, but our extension only downloads a
 * picture and shares nothing with the app, so the group is removed again. That
 * keeps the app's existing signing profile valid. The background mode it adds is
 * removed too: the app does no work in the background.
 */
module.exports = function withNotificationPictures(config, props) {
  // Mods added first run last, so these clean up after the package.
  config = withEntitlementsPlist(config, (mod) => {
    const groups = (mod.modResults[APP_GROUPS] ?? []).filter((group) => !group.endsWith(".nse"));
    if (groups.length) mod.modResults[APP_GROUPS] = groups;
    else delete mod.modResults[APP_GROUPS];
    return mod;
  });
  config = withDangerousMod(config, ["ios", (mod) => {
    fs.writeFileSync(path.join(mod.modRequest.platformProjectRoot, TARGET, `${TARGET}.entitlements`), EMPTY_ENTITLEMENTS);
    return mod;
  }]);
  config = withInfoPlist(config, (mod) => {
    const modes = (mod.modResults.UIBackgroundModes ?? []).filter((mode) => mode !== "remote-notification");
    if (modes.length) mod.modResults.UIBackgroundModes = modes;
    else delete mod.modResults.UIBackgroundModes;
    return mod;
  });
  config = withServiceExtension(config, props);
  for (const extension of config.extra?.eas?.build?.experimental?.ios?.appExtensions ?? [])
    if (extension.targetName === TARGET) extension.entitlements = {};
  return config;
};
