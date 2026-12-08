import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  BackHandler,
  Linking,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { WebView, type WebViewMessageEvent } from "react-native-webview";
import * as WebBrowser from "expo-web-browser";
import Constants from "expo-constants";
import type { VisitorSession } from "../types";

const deployedUrl = "https://www.iticket.info/";

/**
 * Google and Facebook refuse to show their sign-in pages inside an embedded
 * WebView. The website therefore asks the app (through postMessage) to open
 * the provider page in a secure Chrome Custom Tab. When the provider is done,
 * Supabase sends the tab to this deep link with a one-time `code`, and the app
 * hands that code back to the website's /auth/callback inside the WebView,
 * where the PKCE verifier cookie lives.
 */
const OAUTH_RETURN_URL = "eventshub://auth";
const APP_USER_AGENT_TAG = `iTicketApp/${String(Constants.expoConfig?.version ?? "0")}`;

function getWebsiteUrl() {
  const configured = process.env.EXPO_PUBLIC_WEB_URL?.trim();
  if (configured) return configured.endsWith("/") ? configured : `${configured}/`;
  const extra = (Constants.expoConfig?.extra ?? {}) as Record<string, unknown>;
  const appUrl = typeof extra.appUrl === "string" ? extra.appUrl.trim() : "";
  // The installed app mirrors the customer website. For local Android testing,
  // set EXPO_PUBLIC_WEB_URL to a reachable LAN URL (or http://10.0.2.2:3002/ in
  // the Android emulator).
  const base = appUrl || deployedUrl;
  const normalized = base.endsWith("/") ? base : `${base}/`;
  return `${normalized}?mobile_app=1`;
}

function getWebsiteOrigin() {
  try {
    const url = new URL(getWebsiteUrl());
    return `${url.protocol}//${url.host}`;
  } catch {
    return deployedUrl.replace(/\/$/, "");
  }
}

function readParam(url: string, name: string) {
  // Supabase may put values in the query string or (for errors) the fragment.
  const match = url.match(new RegExp(`[?&#]${name}=([^&#]*)`));
  return match ? decodeURIComponent(match[1].replace(/\+/g, " ")) : null;
}

function safeNextPath(value: unknown) {
  if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//")) {
    return "/account";
  }
  return value;
}

type PublicWebsiteScreenProps = {
  session: VisitorSession | null;
  onSignIn: () => void;
  onSignOut: () => void;
};

export function PublicWebsiteScreen({}: PublicWebsiteScreenProps) {
  const source = useMemo(() => ({ uri: getWebsiteUrl() }), []);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [canGoBack, setCanGoBack] = useState(false);
  const webViewRef = useRef<React.ElementRef<typeof WebView>>(null);
  const pendingNextRef = useRef("/account");
  const handledCodesRef = useRef(new Set<string>());

  useEffect(() => {
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      if (!canGoBack) return false;
      webViewRef.current?.goBack();
      return true;
    });
    return () => subscription.remove();
  }, [canGoBack]);

  const openInWebView = useCallback((url: string) => {
    webViewRef.current?.injectJavaScript(
      `window.location.replace(${JSON.stringify(url)}); true;`
    );
  }, []);

  const finishOAuth = useCallback(
    (returnUrl: string) => {
      if (!returnUrl.startsWith(OAUTH_RETURN_URL)) return;
      const origin = getWebsiteOrigin();
      const next = pendingNextRef.current;
      const code = readParam(returnUrl, "code");
      if (code) {
        if (handledCodesRef.current.has(code)) return;
        handledCodesRef.current.add(code);
        openInWebView(
          `${origin}/auth/callback?code=${encodeURIComponent(code)}&redirectTo=${encodeURIComponent(next)}`
        );
        return;
      }
      const error = readParam(returnUrl, "error_description") ?? readParam(returnUrl, "error");
      if (error) {
        openInWebView(
          `${origin}/account/login?redirectTo=${encodeURIComponent(next)}&oauth_error=${encodeURIComponent(error)}`
        );
      }
    },
    [openInWebView]
  );

  // Fallback for when Android delivers the deep link to the activity instead
  // of resolving the auth session (for example after the app was restarted).
  useEffect(() => {
    const subscription = Linking.addEventListener("url", ({ url }) => finishOAuth(url));
    Linking.getInitialURL()
      .then((url) => {
        if (url) finishOAuth(url);
      })
      .catch(() => undefined);
    return () => subscription.remove();
  }, [finishOAuth]);

  const handleMessage = useCallback(
    async (event: WebViewMessageEvent) => {
      let message: { type?: string; url?: unknown; next?: unknown } | null = null;
      try {
        message = JSON.parse(event.nativeEvent.data);
      } catch {
        return;
      }
      if (message?.type !== "iticket:oauth" || typeof message.url !== "string") return;
      // Only open real HTTPS sign-in pages.
      if (!message.url.startsWith("https://")) return;
      pendingNextRef.current = safeNextPath(message.next);
      try {
        const result = await WebBrowser.openAuthSessionAsync(message.url, OAUTH_RETURN_URL, {
          showInRecents: true,
        });
        if (result.type === "success" && result.url) {
          finishOAuth(result.url);
        } else {
          // Cancelled: let the login page re-enable its buttons.
          webViewRef.current?.injectJavaScript(
            `window.dispatchEvent(new CustomEvent("iticket:oauth-cancelled")); true;`
          );
        }
      } catch {
        webViewRef.current?.injectJavaScript(
          `window.dispatchEvent(new CustomEvent("iticket:oauth-cancelled")); true;`
        );
      }
    },
    [finishOAuth]
  );

  const retry = useCallback(() => {
    setFailed(false);
    setLoading(true);
    webViewRef.current?.reload();
  }, []);

  return (
    <View style={styles.root}>
      <WebView
        ref={webViewRef}
        source={source}
        style={styles.webview}
        startInLoadingState
        javaScriptEnabled
        domStorageEnabled
        sharedCookiesEnabled
        thirdPartyCookiesEnabled
        applicationNameForUserAgent={APP_USER_AGENT_TAG}
        allowsBackForwardNavigationGestures
        setSupportMultipleWindows={false}
        mediaPlaybackRequiresUserAction={false}
        allowsInlineMediaPlayback
        onMessage={handleMessage}
        onNavigationStateChange={(navigation) => setCanGoBack(navigation.canGoBack)}
        onLoadEnd={() => setLoading(false)}
        onError={() => {
          setLoading(false);
          setFailed(true);
        }}
        onHttpError={(event) => {
          // Only treat a failure of the main page as fatal; ignore sub-resources.
          if (event.nativeEvent.statusCode >= 500 && !event.nativeEvent.canGoBack) {
            setFailed(true);
          }
        }}
        onRenderProcessGone={() => {
          // Android killed the web renderer (low memory). Reload instead of crashing.
          retry();
          return true;
        }}
      />
      {loading && !failed ? (
        <View style={styles.overlay}>
          <ActivityIndicator color="#06B6D4" size="large" />
          <Text style={styles.loadingText}>Loading iTicket…</Text>
        </View>
      ) : null}
      {failed ? (
        <View style={styles.overlay}>
          <Text style={styles.errorTitle}>Can't reach iTicket</Text>
          <Text style={styles.errorBody}>Check your internet connection and try again.</Text>
          <Pressable style={styles.retryButton} onPress={retry} accessibilityRole="button">
            <Text style={styles.retryText}>Try again</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#FFFFFF" },
  webview: { flex: 1 },
  overlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#FFFFFF",
    gap: 12,
    padding: 24,
  },
  loadingText: { color: "#0E172F", fontWeight: "800" },
  errorTitle: { color: "#0E172F", fontSize: 20, fontWeight: "900" },
  errorBody: { color: "#475569", textAlign: "center" },
  retryButton: {
    marginTop: 8,
    borderRadius: 999,
    backgroundColor: "#0891B2",
    paddingHorizontal: 24,
    paddingVertical: 12,
  },
  retryText: { color: "#FFFFFF", fontWeight: "800" },
});
