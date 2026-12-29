import { useEffect, useRef, type RefObject } from "react";

export type Sprite = { src: string; frames: number; columns: number; width: number; height: number };
/** Tashqaridan (GSAP) boshqariladi: `frame` ni o'zgartirib, `draw()` chaqiriladi. */
export type SpriteHandle = { frame: number; draw: () => void };

/** Videodan olingan kadrlar bitta rasmda turadi: skroll va barmoq bilan ikki tomonga ravon aylanadi (videoni orqaga aylantirish sekin). */
export function SpriteCanvas({ sprite, handle, label, className }: { sprite: Sprite; handle: RefObject<SpriteHandle>; label: string; className?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const image = new Image(), context = canvas.current?.getContext("2d"), { width, height, columns, frames } = sprite;
    let last = -1;
    const draw = () => {
      const frame = Math.max(0, Math.min(frames - 1, Math.round(handle.current.frame)));
      if (!context || !image.complete || !image.naturalWidth || frame === last) return;
      last = frame;
      context.clearRect(0, 0, width, height);
      context.drawImage(image, (frame % columns) * width, Math.floor(frame / columns) * height, width, height, 0, 0, width, height);
    };
    handle.current.draw = draw;
    image.onload = draw;
    image.src = sprite.src;
    return () => { image.onload = null; handle.current.draw = () => {}; };
  }, [sprite, handle]);
  return <canvas ref={canvas} width={sprite.width} height={sprite.height} role="img" aria-label={label} className={className} />;
}
