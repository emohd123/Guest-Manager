import { useCallback, useEffect, useState } from "react";
import { AppState } from "react-native";
import * as Updates from "expo-updates";
import { REOPENED_AFTER } from "./requiredUpdate";

/**
 * Over-the-air updates. The phone looks for one and downloads it on every opening; `ready` turns true once
 * it is complete. `restart` closes the app and opens it again on the new version.
 */
export function useInternalUpdate() {
  const { isUpdatePending } = Updates.useUpdates();
  const [failed, setFailed] = useState(false);

  // Many people never fully close the app, so coming back after a while looks for an update too.
  useEffect(() => {
    if (!Updates.isEnabled) return;
    let leftAt = 0;
    const listener = AppState.addEventListener("change", (state) => {
      if (state === "background") leftAt = Date.now();
      else if (state === "active" && leftAt) {
        const away = Date.now() - leftAt;
        leftAt = 0;
        if (away >= REOPENED_AFTER) void Updates.checkForUpdateAsync().then((found) => found.isAvailable || found.isRollBackToEmbedded ? Updates.fetchUpdateAsync() : null).catch(() => undefined);
      }
    });
    return () => listener.remove();
  }, []);

  const restart = useCallback(async () => {
    // If the phone refuses, carry on: the update starts by itself the next time the app opens.
    try { await Updates.reloadAsync(); } catch { setFailed(true); }
  }, []);

  return { ready: isUpdatePending && !failed, restart };
}
