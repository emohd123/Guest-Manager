import React, { useEffect, useMemo, useRef, useState } from "react";
import { AppState, Platform, Pressable, StyleSheet, View } from "react-native";
import Feather from "@expo/vector-icons/Feather";

/**
 * A see-through page with only the video on it. The video stays invisible until it really plays,
 * so the cover picture behind it shows while it loads, or when the phone can't play it.
 */
function page(url: string) {
  const src = url.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
  return `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1"><style>html,body{margin:0;height:100%;background:transparent;overflow:hidden}video{display:block;width:100%;height:100%;object-fit:cover;opacity:0;transition:opacity .5s}</style></head><body><video src="${src}" muted loop playsinline webkit-playsinline disablepictureinpicture preload="auto"></video><script>
var v=document.querySelector("video");
function tell(m){if(window.ReactNativeWebView)window.ReactNativeWebView.postMessage(m);else if(window.parent!==window)window.parent.postMessage("cover-video:"+m,"*")}
function play(){v.play().catch(function(){tell("paused")})}
v.muted=true;
v.addEventListener("playing",function(){if(!v.videoWidth){v.pause();v.removeAttribute("src");tell("failed");return}v.style.opacity=1;tell("playing")});
v.addEventListener("pause",function(){tell("paused")});
v.addEventListener("error",function(){tell("failed")});
window.coverVideo=function(c){if(c==="play")play();else if(c==="pause")v.pause();else v.muted=c==="mute"};
if(!matchMedia("(prefers-reduced-motion: reduce)").matches)play();
</script></body></html>`;
}

/**
 * The event's cover video: silent, over and over, filling the box it is placed in, on top of the cover picture.
 * It uses the WebView that is already in the app, so it needs no new app build.
 */
export function CoverVideo({ url, active = true, controls = false, ar = false, side = 0 }: { url: string; active?: boolean; controls?: boolean; ar?: boolean; /** Empty space left and right of an upright video. The buttons stand there, off the picture. */ side?: number }) {
  const web = useRef<{ injectJavaScript: (script: string) => void }>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(true);
  const [failed, setFailed] = useState(false);
  // Stopped by the person, so it must not start again by itself.
  const stopped = useRef(false);
  // The same object every time: a new one would load the video again.
  const source = useMemo(() => ({ html: page(url), baseUrl: "https://www.iticket.info" }), [url]);

  const send = (command: "play" | "pause" | "mute" | "unmute") => {
    if (Platform.OS === "web") (frame.current?.contentWindow as unknown as { coverVideo?: (value: string) => void } | null)?.coverVideo?.(command);
    else web.current?.injectJavaScript(`window.coverVideo&&window.coverVideo("${command}");true;`);
  };
  const receive = (message: string) => {
    if (message === "failed") setFailed(true);
    else setPlaying(message === "playing");
  };

  const wasActive = useRef(active);
  useEffect(() => {
    if (wasActive.current === active) return;
    wasActive.current = active;
    if (!active) send("pause");
    else if (!stopped.current) send("play");
  }, [active]);

  // Android keeps web pages running, with their sound, when the person leaves the app.
  const resume = useRef(false);
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "background") { resume.current = playing; send("pause"); }
      else if (state === "active" && resume.current) { resume.current = false; send("play"); }
    });
    return () => subscription.remove();
  }, [playing]);

  useEffect(() => {
    if (Platform.OS !== "web") return;
    const listen = (event: MessageEvent) => {
      if (event.source === frame.current?.contentWindow && String(event.data).startsWith("cover-video:")) receive(String(event.data).slice(12));
    };
    window.addEventListener("message", listen);
    return () => window.removeEventListener("message", listen);
  }, []);

  if (failed) return null;

  const button = (icon: React.ComponentProps<typeof Feather>["name"], label: string, onPress: () => void) => <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={{ width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: "#0F172A99", borderWidth: 1, borderColor: "#FFFFFF40" }}><Feather name={icon} size={18} color="white" /></Pressable>;
  return <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[StyleSheet.absoluteFill, { left: side, right: side }]}>
      {Platform.OS === "web" ? React.createElement("iframe", { ref: frame, srcDoc: source.html, title: "", allow: "autoplay", style: { border: 0, width: "100%", height: "100%", display: "block" } }) : <PhonePage ref={web} source={source} onMessage={receive} />}
    </View>
    {controls ? <View style={{ position: "absolute", bottom: 12, [ar ? "left" : "right"]: 12, flexDirection: side ? "column" : ar ? "row-reverse" : "row", gap: 8 }}>
      {button(playing ? "pause" : "play", playing ? (ar ? "إيقاف الفيديو" : "Pause video") : ar ? "تشغيل الفيديو" : "Play video", () => { stopped.current = playing; send(playing ? "pause" : "play"); })}
      {button(muted ? "volume-x" : "volume-2", muted ? (ar ? "تشغيل الصوت" : "Turn sound on") : ar ? "كتم الصوت" : "Turn sound off", () => { send(muted ? "unmute" : "mute"); setMuted(!muted); })}
    </View> : null}
  </View>;
}

const PhonePage = React.forwardRef<{ injectJavaScript: (script: string) => void }, { source: { html: string; baseUrl: string }; onMessage: (message: string) => void }>(function PhonePage({ source, onMessage }, ref) {
  // Loaded only on phones; the web preview has no WebView.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { WebView } = require("react-native-webview") as typeof import("react-native-webview");
  return <WebView
    ref={ref as never}
    originWhitelist={["*"]}
    source={source}
    allowsInlineMediaPlayback
    mediaPlaybackRequiresUserAction={false}
    scrollEnabled={false}
    bounces={false}
    overScrollMode="never"
    onMessage={(event) => onMessage(event.nativeEvent.data)}
    style={{ flex: 1, backgroundColor: "transparent" }}
  />;
});
