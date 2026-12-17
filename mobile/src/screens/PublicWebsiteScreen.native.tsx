import React, { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, BackHandler, Pressable, StyleSheet, Text, View } from "react-native";
import { WebView } from "react-native-webview";
import Constants from "expo-constants";
import type { VisitorSession } from "../types";
import { useWebsiteNotifications } from "../features/nativeNotifications";

const deployedUrl = "https://www.iticket.info/";
const initialLoadTimeoutMs = 20_000;

function getWebsiteUrl() {
  const configured = process.env.EXPO_PUBLIC_WEB_URL?.trim();
  if (configured) return configured.endsWith("/") ? configured : `${configured}/`;
  const extra = (Constants.expoConfig?.extra ?? {}) as Record<string, unknown>;
  const appUrl = typeof extra.appUrl === "string" ? extra.appUrl.trim() : "";
  // The installed app mirrors the customer website. For local Android testing,
  // set EXPO_PUBLIC_WEB_URL to a reachable LAN URL (or http://10.0.2.2:3002/ in
  // the Android emulator). The cache-busting marker prevents an old WebView
  // document from hiding newly published website changes.
  const base = appUrl || deployedUrl;
  const normalized = base.endsWith("/") ? base : `${base}/`;
  return `${normalized}?mobile_app=1`;
}

/** Runs only on iTicket pages (never on a payment provider page). */
function embedScript(siteUrl: string, embed: { theme: "dark" | "light"; token: string | null }) {
  let host = "";
  try { host = new URL(siteUrl).hostname; } catch { return "true;"; }
  const data = JSON.stringify({ embed: true, theme: embed.theme, token: embed.token });
  return `(function(){if(location.hostname.replace(/^www\./,"")!==${JSON.stringify(host.replace(/^www\./, ""))})return;window.__ITICKET_APP__=${data};try{localStorage.setItem("iticket-theme-v2",${JSON.stringify(embed.theme)});sessionStorage.setItem("iticket-app-embed","1");}catch(e){}})();true;`;
}

type PublicWebsiteScreenProps = {
  initialUrl?: string;
  onExit?: () => void;
  session: VisitorSession | null;
  onSignIn: () => void;
  onSignOut: () => void;
  /** Pages opened from the app: hide the website header, use the app's colours, and sign in as the app's customer. */
  embed?: { theme: "dark" | "light"; token: string | null };
};

export function PublicWebsiteScreen({ initialUrl, onExit, embed }: PublicWebsiteScreenProps) {
  const source = useMemo(() => ({ uri: initialUrl || getWebsiteUrl() }), [initialUrl]);
  const [loading, setLoading] = useState(true);
  const [canGoBack, setCanGoBack] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [webViewKey, setWebViewKey] = useState(0);
  const hasLoadedPageRef = useRef(false);
  const startupHandledRef = useRef(false);
  const lastUrlRef = useRef(source.uri);
  const [resumeUrl, setResumeUrl] = useState(source.uri);
  const webViewRef = useRef<React.ElementRef<typeof WebView>>(null);
  const notifications = useWebsiteNotifications({ websiteUrl: source.uri, webView: webViewRef, onOpenUrl: (url) => {
    if (webViewRef.current && !loading) webViewRef.current.injectJavaScript(`window.location.assign(${JSON.stringify(url)});true;`);
    else { setResumeUrl(url); setWebViewKey((value) => value + 1); setLoading(true); }
  } });

  const recover = () => {
    hasLoadedPageRef.current = false;
    startupHandledRef.current = false;
    setLoadError(null);
    setLoading(true);
    setCanGoBack(false);
    setResumeUrl(lastUrlRef.current);
    setWebViewKey((value) => value + 1);
  };

  useEffect(() => {
    const timeout = setTimeout(() => {
      if (hasLoadedPageRef.current || startupHandledRef.current) return;
      startupHandledRef.current = true;
      setLoading(false);
      setLoadError("iTicket is taking longer than expected to open. Check your connection, then try again.");
    }, initialLoadTimeoutMs);
    return () => clearTimeout(timeout);
  }, [webViewKey]);

  useEffect(() => {
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      if (!canGoBack) {
        if (onExit) { onExit(); return true; }
        return false;
      }
      webViewRef.current?.goBack();
      return true;
    });
    return () => subscription.remove();
  }, [canGoBack, onExit]);

  return (
    <View style={styles.root}>
      <WebView
        key={webViewKey}
        ref={webViewRef}
        source={{ uri: resumeUrl }}
        injectedJavaScriptBeforeContentLoaded={embed ? embedScript(source.uri, embed) : undefined}
        style={styles.webview}
        startInLoadingState
        javaScriptEnabled
        domStorageEnabled
        sharedCookiesEnabled
        cacheEnabled={false}
        cacheMode="LOAD_NO_CACHE"
        allowsBackForwardNavigationGestures
        setSupportMultipleWindows={false}
        mediaPlaybackRequiresUserAction={false}
        onNavigationStateChange={(navigation) => {
          setCanGoBack(navigation.canGoBack);
          if (/^https?:\/\//.test(navigation.url)) lastUrlRef.current = navigation.url;
        }}
        onLoadStart={() => {
          // Keep the startup watchdog anchored to the first load. Redirects and
          // repeated WebView navigations must not restart it indefinitely.
          if (hasLoadedPageRef.current) return;
          setLoading(true);
        }}
        onLoad={() => {
          hasLoadedPageRef.current = true;
          startupHandledRef.current = true;
          setLoadError(null);
          setLoading(false);
          notifications.onLoad();
        }}
        onMessage={notifications.onMessage}
        onLoadEnd={() => {
          // onLoadEnd also fires for failed navigations; only a successful
          // document load should mark startup as complete.
          if (hasLoadedPageRef.current) setLoading(false);
        }}
        onError={() => {
          startupHandledRef.current = true;
          setLoading(false);
          setLoadError("We couldn’t load this page. Check your internet connection and try again.");
        }}
        onHttpError={({ nativeEvent }) => {
          // Android also reports failing images/subresources here. Only replace
          // the screen when the main document itself fails.
          const documentUrl = lastUrlRef.current.split("#")[0];
          if (nativeEvent.url.split("#")[0] !== documentUrl) return;
          startupHandledRef.current = true;
          setLoading(false);
          setLoadError(nativeEvent.statusCode >= 500
            ? "iTicket is temporarily unavailable. Please try again shortly."
            : "This page is unavailable. Please try again.");
        }}
        onRenderProcessGone={() => {
          startupHandledRef.current = true;
          setLoading(false);
          setLoadError("This page was closed by your device. Tap Try again to reopen it.");
        }}
        onContentProcessDidTerminate={() => {
          startupHandledRef.current = true;
          setLoading(false);
          setLoadError("This page needs to reopen. Tap Try again to continue.");
        }}
      />
      {loadError ? (
        <View style={styles.loading} accessibilityLiveRegion="polite">
          <Text style={styles.errorTitle}>Let’s get you back to iTicket</Text>
          <Text style={styles.errorText}>{loadError}</Text>
          <Pressable accessibilityRole="button" onPress={recover} style={styles.retryButton}>
            <Text style={styles.retryText}>Try again</Text>
          </Pressable>
        </View>
      ) : loading ? (
        <View style={styles.loading}>
          <ActivityIndicator color="#06B6D4" size="large" />
          <Text style={styles.loadingText}>Loading iTicket…</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#FFFFFF" },
  webview: { flex: 1 },
  loading: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#FFFFFF",
    gap: 12,
  },
  loadingText: { color: "#0E172F", fontWeight: "800" },
  errorTitle: { color: "#0E172F", fontSize: 20, fontWeight: "700", textAlign: "center", paddingHorizontal: 24 },
  errorText: { color: "#475569", fontSize: 16, lineHeight: 24, textAlign: "center", paddingHorizontal: 24 },
  retryButton: { minHeight: 48, paddingHorizontal: 28, justifyContent: "center", borderRadius: 24, backgroundColor: "#036F83" },
  retryText: { color: "#FFFFFF", fontSize: 16, fontWeight: "700" },
});

