import { useEffect, useRef } from 'react'
import gsap from 'gsap'
import { reduceMotion } from '../lib/motion'

export function Background() {
  const root = useRef(null)

  useEffect(() => {
    if (reduceMotion()) return
    const ctx = gsap.context(() => {
      gsap.to('[data-drift="a"]', {
        x: 34,
        y: -26,
        duration: 14,
        repeat: -1,
        yoyo: true,
        ease: 'sine.inOut',
      })
      gsap.to('[data-drift="b"]', {
        x: -28,
        y: 22,
        duration: 18,
        repeat: -1,
        yoyo: true,
        ease: 'sine.inOut',
      })
      gsap.to('[data-drift="c"]', {
        y: 30,
        duration: 11,
        repeat: -1,
        yoyo: true,
        ease: 'sine.inOut',
      })
      gsap.to('[data-drift="d"]', {
        rotation: 90,
        duration: 26,
        repeat: -1,
        yoyo: true,
        ease: 'sine.inOut',
      })
      gsap.to('[data-pulse]', {
        scale: 1.12,
        opacity: 0.5,
        duration: 6,
        repeat: -1,
        yoyo: true,
        stagger: 0.8,
        ease: 'sine.inOut',
      })
    }, root)
    return () => ctx.revert()
  }, [])

  return (
    <div ref={root} aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10 overflow-hidden bg-paper">
      <svg className="absolute inset-0 h-full w-full text-[#c6d2ea]" aria-hidden="true">
        <defs>
          <pattern id="bg-dots" width="26" height="26" patternUnits="userSpaceOnUse">
            <circle cx="1.5" cy="1.5" r="1.2" fill="currentColor" opacity="0.55" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#bg-dots)" />
      </svg>

      <div
        data-drift="a"
        className="absolute -right-20 -top-24 h-72 w-72 rounded-[2.5rem] border border-brand/20 bg-brand/[0.06]"
      />
      <div
        data-drift="b"
        className="absolute -left-24 top-1/3 h-56 w-56 rounded-full bg-brand/[0.05] ring-1 ring-brand/10"
      />
      <div
        data-drift="c"
        className="absolute bottom-10 right-[12%] h-32 w-32 rotate-12 rounded-3xl bg-accent/[0.09]"
      />
      <div
        data-drift="d"
        className="absolute left-[8%] top-[64%] h-24 w-24 rounded-xl border border-brand/25"
      />
      <span data-pulse className="absolute left-[18%] top-24 h-2.5 w-2.5 rounded-full bg-brand/40" />
      <span data-pulse className="absolute right-[26%] top-[22%] h-2 w-2 rounded-full bg-accent/60" />
      <span data-pulse className="absolute bottom-[28%] left-[46%] h-1.5 w-1.5 rounded-full bg-brand/50" />
    </div>
  )
}
