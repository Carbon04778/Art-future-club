import React, { useEffect, useRef, useState } from 'react';

/**
 * The "L-Frame": four corner brackets that frame an artwork while the mouse
 * is over its picture.
 *
 * It used to REPLACE the mouse pointer on every page (`body { cursor: none }`,
 * a 52-96 px bracket box following the mouse). Julie found it distracting: it
 * sat on top of text and buttons while reading and clicking (18/12/2026). Now
 * the normal pointer stays everywhere, and the frame only appears around the
 * picture under the mouse, inside anything marked `data-artwork`.
 *
 * Mounted ONCE in App.jsx, above <Routes>, so every page has it. Mouse only:
 * phones and tablets never see it (index.css hides it where there is no hover).
 */
const GAP = 6; // px between the picture and its brackets

/** The picture under the pointer inside an artwork, or null. Overlays on top
    of a picture still count: the box that contains the pointer wins. */
function pictureAt(target, x, y) {
  if (!(target instanceof Element)) return null;
  const art = target.closest('[data-artwork]');
  if (!art) return null;
  const imgs = target.tagName === 'IMG' ? [target] : [...art.querySelectorAll('img')];
  return imgs.find((img) => {
    const r = img.getBoundingClientRect();
    return r.width > 24 && r.height > 24 && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
  }) || null;
}

export default function LFrameCursor() {
  const [box, setBox] = useState(null);
  const current = useRef(null);
  const last = useRef({ x: -1, y: -1 });

  useEffect(() => {
    let raf = 0;
    const measure = () => {
      const img = current.current;
      if (!img || !img.isConnected) { current.current = null; setBox(null); raf = 0; return; }
      const r = img.getBoundingClientRect();
      const next = { left: r.left - GAP, top: r.top - GAP, width: r.width + GAP * 2, height: r.height + GAP * 2 };
      // Only re-render when it actually moved.
      setBox((b) => (b && b.left === next.left && b.top === next.top && b.width === next.width && b.height === next.height ? b : next));
      // Pictures fade and slide in as they scroll into view, so keep the
      // frame on them while one is framed. Stops as soon as nothing is.
      raf = requestAnimationFrame(measure);
    };
    const frame = (img) => {
      current.current = img;
      if (!img) { setBox(null); cancelAnimationFrame(raf); raf = 0; return; }
      if (!raf) measure();
    };
    const move = (e) => {
      if (e.pointerType && e.pointerType !== 'mouse') return;
      last.current = { x: e.clientX, y: e.clientY };
      // e.target is not always an Element (SVG text, the document): guarded
      // in pictureAt, so the listener can never throw and stop working.
      frame(pictureAt(e.target, e.clientX, e.clientY));
    };
    // Scrolling moves the picture under a still mouse: re-check what is there.
    const scroll = () => {
      if (!current.current) return;
      const { x, y } = last.current;
      frame(pictureAt(document.elementFromPoint(x, y), x, y));
    };
    // Leaving the window (devtools, another tab, an iframe) clears the frame.
    const leave = () => frame(null);

    window.addEventListener('pointermove', move, { passive: true });
    window.addEventListener('scroll', scroll, { passive: true, capture: true });
    window.addEventListener('resize', scroll);
    document.addEventListener('mouseleave', leave);
    window.addEventListener('blur', leave);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('scroll', scroll, { capture: true });
      window.removeEventListener('resize', scroll);
      document.removeEventListener('mouseleave', leave);
      window.removeEventListener('blur', leave);
    };
  }, []);

  if (!box) return null;
  return (
    <div
      className="l-frame-cursor pointer-events-none fixed z-40"
      style={box}
      aria-hidden="true"
      data-l-frame
    >
      {/* four corner L-brackets */}
      <span className="absolute top-0 left-0 h-4 w-4 border-t-2 border-l-2 border-foreground" />
      <span className="absolute top-0 right-0 h-4 w-4 border-t-2 border-r-2 border-foreground" />
      <span className="absolute bottom-0 left-0 h-4 w-4 border-b-2 border-l-2 border-foreground" />
      <span className="absolute bottom-0 right-0 h-4 w-4 border-b-2 border-r-2 border-foreground" />
    </div>
  );
}
