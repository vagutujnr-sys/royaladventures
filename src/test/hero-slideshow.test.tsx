import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useHeroSlideshow } from '@/hooks/use-hero-slideshow';

afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); });
describe('Opening slideshow', () => {
  it('automatically advances through the slides and loops', () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useHeroSlideshow(3));
    expect(result.current.playing).toBe(true);
    act(() => vi.advanceTimersByTime(6500));
    expect(result.current.activeSlide).toBe(1);
    act(() => vi.advanceTimersByTime(13000));
    expect(result.current.activeSlide).toBe(0);
  });
  it('stops on manual selection and resumes only when requested', () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useHeroSlideshow(3));
    act(() => result.current.selectSlide(2));
    act(() => vi.advanceTimersByTime(13000));
    expect(result.current.activeSlide).toBe(2);
    expect(result.current.playing).toBe(false);
    act(() => result.current.togglePlaying());
    act(() => vi.advanceTimersByTime(6500));
    expect(result.current.activeSlide).toBe(0);
  });
  it('does not autoplay when reduced motion is preferred', () => {
    vi.useFakeTimers();
    vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() } as unknown as MediaQueryList);
    const { result } = renderHook(() => useHeroSlideshow(3));
    act(() => vi.advanceTimersByTime(13000));
    expect(result.current.playing).toBe(false);
    expect(result.current.activeSlide).toBe(0);
    act(() => result.current.selectSlide(1));
    expect(result.current.activeSlide).toBe(1);
  });
});