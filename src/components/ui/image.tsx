import { useEffect, useRef, useState } from "react";

import { cn } from "../../lib/utils";

interface ImageProps {
  src: string | Blob;
  alt: string;
  className?: string;
  containerClassName?: string;
}

const Image = ({ src, alt, className, containerClassName }: ImageProps) => {
  const [loaded, setLoaded] = useState(false);
  const imageRef = useRef<HTMLImageElement>(null);

  useEffect(() => {
    const element = imageRef.current;
    if (element === null) {
      return;
    }
    if (typeof src === "string") {
      element.src = src;
      return;
    }
    const url = URL.createObjectURL(src);
    element.src = url;
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [src]);

  return (
    <div className={cn("relative", containerClassName)}>
      {!loaded && (
        <div className="bg-muted absolute inset-0 animate-pulse rounded-lg" />
      )}
      <img
        ref={imageRef}
        alt={alt}
        className={cn(
          "max-w-full rounded-lg shadow-md transition-opacity duration-300",
          loaded ? "opacity-100" : "opacity-0",
          className
        )}
        onLoad={() => setLoaded(true)}
      />
    </div>
  );
};

export default Image;
