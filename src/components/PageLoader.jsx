import { useEffect, useRef } from 'react'
import gsap from 'gsap'
import { reduceMotion } from '../lib/motion'
import { Background } from './Background'

export function PageLoader() {
  const root = useRef(null)

  useEffect(() => {
    if (reduceMotion()) return
    const ctx = gsap.context(() => {
      gsap.to('[data-bar]', {
        scaleY: (i) => [1.6, 0.6, 1.2][i],
        duration: 0.62,
        repeat: -1,
        yoyo: true,
        ease: 'sine.inOut',
        stagger: 0.12,
        transformOrigin: '50% 100%',
      })
      gsap.to('[data-loader-mark]', {
        rotation: 90,
        duration: 3.2,
        repeat: -1,
        yoyo: true,
        ease: 'power2.inOut',
      })
    }, root)
    return () => ctx.revert()
  }, [])

  return (
    <div ref={root} className="relative flex min-h-dvh items-center justify-center">
      <Background />
      <div className="flex flex-col items-center gap-4">
        <div
          data-loader-mark
          className="h-9 w-9 rounded-xl border-2 border-brand/25 border-t-brand"
        />
        <div className="flex h-6 items-end gap-1.5 text-brand">
          <span data-bar className="h-3 w-1.5 origin-bottom rounded-full bg-current" />
          <span data-bar className="h-5 w-1.5 origin-bottom rounded-full bg-current" />
          <span data-bar className="h-4 w-1.5 origin-bottom rounded-full bg-current" />
        </div>
      </div>
    </div>
  )
}
