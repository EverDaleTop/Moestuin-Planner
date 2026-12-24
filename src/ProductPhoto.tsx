import { useLayoutEffect, useRef, useState } from "react";
import { getPhoto, loadPhoto } from "./photoCache";

/**
 * Productfoto die zonder inladen verschijnt als hij al is voorgeladen: de
 * kleine versie wordt getekend vóór het eerste beeld. Lukt verkleinen niet,
 * dan toont de browser gewoon het origineel.
 */
export function ProductPhoto({ src }: { src: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  useLayoutEffect(() => {
    let alive = true;
    const draw = (bmp: ImageBitmap) => {
      const canvas = ref.current;
      if (!alive || !canvas) return;
      canvas.width = bmp.width;
      canvas.height = bmp.height;
      canvas.getContext("2d")?.drawImage(bmp, 0, 0);
    };
    const ready = getPhoto(src);
    if (ready) {
      draw(ready);
    } else {
      // Nog niet klaar: nooit de vorige foto laten staan.
      if (ref.current) ref.current.width = ref.current.height = 1;
      loadPhoto(src).then((bmp) => {
        draw(bmp);
        // Alleen een nieuwe foto komt later binnen: zacht in plaats van plots.
        if (alive) ref.current?.animate([{ opacity: 0 }, { opacity: 1 }], 200);
      }, () => {
        if (alive) setFailedSrc(src);
      });
    }
    return () => {
      alive = false;
    };
  }, [src]);

  if (failedSrc === src) return <img src={src} alt="" />;
  return <canvas ref={ref} width={1} height={1} aria-hidden="true" />;
}
