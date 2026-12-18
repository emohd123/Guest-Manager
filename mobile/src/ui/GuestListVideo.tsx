import React, { useState } from "react";
import { Platform, View } from "react-native";

/** Player page for the WebView: the phone's own video player, with the picture as its cover. */
function playerHtml(src: string, poster?: string | null) {
  const q = (value: string) => value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
  return `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1"><style>html,body{margin:0;height:100%;background:#000;overflow:hidden}video{width:100%;height:100%;object-fit:contain;background:#000}</style></head><body><video src="${q(src)}"${poster ? ` poster="${q(poster)}"` : ""} controls playsinline webkit-playsinline preload="metadata"></video><script>var v=document.querySelector("video");v.addEventListener("loadedmetadata",function(){if(window.ReactNativeWebView&&v.videoWidth)window.ReactNativeWebView.postMessage(String(v.videoHeight/v.videoWidth))});</script></body></html>`;
}

/**
 * The host's guest list video. Uses a small web page inside the app, so it needs
 * no new app build (react-native-webview is already in the app).
 */
export function GuestListVideo({ src, poster, radius = 20 }: { src: string; poster?: string | null; radius?: number }) {
  const [ratio, setRatio] = useState(9 / 16);
  const [width, setWidth] = useState(0);
  // Tall phone videos are capped so the page still scrolls comfortably.
  const height = width ? Math.min(Math.max(width * ratio, 180), 520) : 220;
  if (Platform.OS === "web") {
    return <View style={{ borderRadius: radius, overflow: "hidden", backgroundColor: "#000" }}>
      {React.createElement("video", { src, poster: poster ?? undefined, controls: true, playsInline: true, preload: "metadata", style: { width: "100%", maxHeight: 520, display: "block", background: "#000" } })}
    </View>;
  }
  // Loaded only on phones; the web preview has no WebView.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { WebView } = require("react-native-webview") as typeof import("react-native-webview");
  return <View onLayout={(event) => setWidth(event.nativeEvent.layout.width)} style={{ height, borderRadius: radius, overflow: "hidden", backgroundColor: "#000" }}>
    <WebView
      originWhitelist={["*"]}
      source={{ html: playerHtml(src, poster), baseUrl: "https://www.iticket.info" }}
      allowsInlineMediaPlayback
      allowsFullscreenVideo
      mediaPlaybackRequiresUserAction
      scrollEnabled={false}
      bounces={false}
      onMessage={(event) => { const value = Number(event.nativeEvent.data); if (value > 0.2 && value < 3) setRatio(value); }}
      style={{ flex: 1, backgroundColor: "#000" }}
    />
  </View>;
}
