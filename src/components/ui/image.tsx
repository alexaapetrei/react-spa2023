import { useEffect, useState } from "react";
import { cn } from "../../lib/utils";

type ImageProps = {
  src: string | Blob;
  alt: string;
  className?: string;
  containerClassName?: string;
};

function useBlobSource(blob: Blob | undefined): string | undefined {
  const [source, setSource] = useState<string>();

  useEffect(() => {
    if (blob === undefined) {
      setSource(undefined);
      return;
    }
    const url = URL.createObjectURL(blob);
    setSource(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [blob]);

  return source;
}

export default function Image({ src, alt, className, containerClassName }: ImageProps) {
  const [loaded, setLoaded] = useState(false);
  const blobSource = useBlobSource(typeof src === "string" ? undefined : src);
  const resolvedSource = typeof src === "string" ? src : blobSource;

  return (
    <div className={cn("relative", containerClassName)}>
      {!loaded && <div className="absolute inset-0 bg-muted rounded-lg animate-pulse" />}
      <img
        src={resolvedSource}
        alt={alt}
        className={cn(
          "max-w-full rounded-lg shadow-md transition-opacity duration-300",
          loaded ? "opacity-100" : "opacity-0",
          className,
        )}
        onLoad={() => setLoaded(true)}
      />
    </div>
  );
}
