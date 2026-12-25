import { useEffect, useState } from 'react';

export function useHeroSlideshow(count: number) {
  const [activeSlide, setActiveSlide] = useState(0);
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    setPlaying(!preference.matches);
    const onChange = () => setPlaying(!preference.matches);
    preference.addEventListener('change', onChange);
    return () => preference.removeEventListener('change', onChange);
  }, []);
  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) setActiveSlide(current => (current + 1) % count);
    }, 6500);
    return () => window.clearInterval(timer);
  }, [playing, count]);
  function selectSlide(index: number) {
    setPlaying(false);
    setActiveSlide((index + count) % count);
  }
  return { activeSlide, playing, selectSlide, togglePlaying: () => setPlaying(current => !current) };
}