import React from "react";
import { WebView, type WebViewProps } from "react-native-webview";

export type PaymentWebViewProps = WebViewProps;

export function PaymentWebView(props: PaymentWebViewProps) {
  return <WebView {...props} />;
}
