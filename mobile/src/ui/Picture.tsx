import React, { useState } from "react";
import { Image, PixelRatio, type ImageProps } from "react-native";
import { getApiBaseUrl } from "../config";

// The widths the website's picture resizer accepts.
const WIDTHS = [256, 384, 640, 750, 828, 1080, 1200, 1920];

/** The address of a copy of the picture at least `pixels` wide, or the picture itself when it can't be resized. */
export function resizedPicture(uri: string, pixels: number) {
  const width = WIDTHS.find((value) => value >= pixels);
  if (!width || /\.(svg|gif)(\?|$)/i.test(uri)) return uri;
  const site = getApiBaseUrl();
  const own = uri.startsWith(`${site}/`);
  if (!own && !/^https:\/\/[a-z0-9]+\.supabase\.co\/storage\/v1\/object\/public\//.test(uri)) return uri;
  return `${site}/_next/image?url=${encodeURIComponent(own ? uri.slice(site.length) : uri)}&w=${width}&q=75`;
}

/** A picture from the internet, downloaded at about the size it is shown. `width` is how wide the whole picture is on screen, before any cropping. */
export function Picture({ uri, width, ...props }: Omit<ImageProps, "source" | "width"> & { uri: string; width: number }) {
  const resized = resizedPicture(uri, width * PixelRatio.get());
  const [failed, setFailed] = useState("");
  // If the smaller copy can't be made, show the original.
  return <Image {...props} source={{ uri: failed === resized ? uri : resized }} onError={() => { if (resized !== uri) setFailed(resized); }} />;
}
