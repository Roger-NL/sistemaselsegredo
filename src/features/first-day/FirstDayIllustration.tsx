"use client";

import Image, { type ImageProps } from "next/image";
import { useState, type ReactNode } from "react";

type Props = Omit<ImageProps, "src" | "onError" | "onLoad"> & { src: string; sources?: ReactNode };

export function FirstDayIllustration({ sources, ...image }: Props) {
  const [failedSource, setFailedSource] = useState<string>();
  const unavailable = failedSource === image.src;
  const illustration = <Image {...image} unoptimized
    data-fd-art-failed={unavailable || undefined}
    alt={unavailable ? "" : image.alt}
    aria-hidden={unavailable || undefined}
    onError={() => setFailedSource(image.src)}
    onLoad={() => setFailedSource(undefined)} />;

  return <>
    {sources ? <picture className="fd-art-picture">{sources}{illustration}</picture> : illustration}
    {unavailable && <div className="fd-art-fallback" role="status">
      <strong>Ilustração indisponível</strong>
      {image.alt && <span>{image.alt}</span>}
    </div>}
  </>;
}
