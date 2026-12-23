"use client";

import { useEffect, useRef, useState, type ComponentProps } from "react";
import { smallerPictures } from "@/lib/pictures";

/**
 * A picture that downloads only as large as it is shown. `sizes` says how wide it is on screen.
 * If the smaller copy can't be made, the original picture shows instead.
 */
export function Photo({ src, sizes, alt = "", loading = "lazy", ...rest }: Omit<ComponentProps<"img">, "src" | "srcSet"> & { src: string; sizes: string }) {
  const image = useRef<HTMLImageElement>(null);
  const [failed, setFailed] = useState<string>();
  const srcSet = failed === src ? undefined : smallerPictures(src);

  // A failure before React started doesn't reach onError.
  useEffect(() => {
    const element = image.current;
    if (element?.complete && !element.naturalWidth) setFailed(src);
  }, [src]);

  return <img ref={image} alt={alt} loading={loading} decoding="async" {...rest} sizes={srcSet ? sizes : undefined} srcSet={srcSet} src={src} onError={() => setFailed(src)} />;
}
