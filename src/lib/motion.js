import { useEffect } from 'react'
import gsap from 'gsap'

export const reduceMotion = () =>
  typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

export function useReveal(ref, deps = []) {
  useEffect(() => {
    const el = ref.current
    if (!el || reduceMotion()) return
    const found = el.querySelectorAll('[data-reveal]')
    const targets = found.length ? found : [el]
    const tween = gsap.from(targets, {
      y: 12,
      opacity: 0,
      duration: 0.45,
      ease: 'power3.out',
      stagger: 0.06,
      overwrite: true,
      clearProps: 'transform,opacity',
    })
    return () => {
      tween.kill()
      gsap.set(targets, { clearProps: 'transform,opacity' })
    }
  }, deps)
}
