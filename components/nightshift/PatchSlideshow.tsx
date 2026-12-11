'use client';
import {useEffect, useRef, useState} from 'react';

/** How long each slide shows, in milliseconds. */
const slideMs = 6000;

/** The art behind the top of the patch notes box: the newest patch's banner, then the images in its Steam
    post, crossfading in turn. Each image loads only when it is next, since post images are large (about 2 MB).
    It pauses while the box is hovered, and doesn't advance for visitors who prefer reduced motion. */
export default function PatchSlideshow({images}: {images: string[]}) {
  const [index, setIndex] = useState(0);
  // The slides loaded so far: the current one and the next.
  const [loaded, setLoaded] = useState(1);
  const [paused, setPaused] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const box = root.current?.closest('.home-box');
    if (!box) return;
    const pause = () => setPaused(true), resume = () => setPaused(false);
    box.addEventListener('mouseenter', pause);
    box.addEventListener('mouseleave', resume);
    return () => { box.removeEventListener('mouseenter', pause); box.removeEventListener('mouseleave', resume); };
  }, []);

  useEffect(() => {
    if (images.length < 2) return;
    // Start loading the next slide now, so it is ready when its turn comes.
    setLoaded(count => Math.max(count, Math.min(images.length, index + 2)));
    if (paused || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const timer = setTimeout(() => setIndex(current => (current + 1) % images.length), slideMs);
    return () => clearTimeout(timer);
  }, [index, paused, images.length]);

  return <div ref={root} className="home-patch-slides">
    {images.slice(0, loaded).map((src, slide) =>
      <img key={src} className="home-box-backdrop" src={src} alt="" data-active={slide === index} decoding="async"/>)}
    {images.length > 1 && <div className="home-patch-dots" role="group" aria-label="Patch images">
      {images.map((src, slide) => <button key={src} type="button" aria-label={`Image ${slide + 1} of ${images.length}`}
        aria-current={slide === index} onClick={() => { setLoaded(count => Math.max(count, slide + 1)); setIndex(slide); }}/>)}
    </div>}
  </div>;
}
