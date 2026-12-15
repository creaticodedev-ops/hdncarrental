import { useEffect, useRef } from 'react'

/**
 * Lightweight canvas snowfall. Transform/opacity only — paused when reduced-motion
 * is preferred, the tab is hidden, or the component unmounts.
 */
export default function Snowfall({ density = 'desktop' }) {
  const canvasRef = useRef(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return undefined

    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduce) return undefined

    const ctx = canvas.getContext('2d', { alpha: true })
    if (!ctx) return undefined

    let raf = 0
    let running = true
    let flakes = []

    const count = density === 'mobile' ? 28 : density === 'tablet' ? 42 : 64

    const resize = () => {
      const parent = canvas.parentElement
      if (!parent) return
      const { width, height } = parent.getBoundingClientRect()
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      canvas.width = Math.max(1, Math.floor(width * dpr))
      canvas.height = Math.max(1, Math.floor(height * dpr))
      canvas.style.width = `${width}px`
      canvas.style.height = `${height}px`
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      flakes = Array.from({ length: count }, () => spawn(width, height, true))
    }

    const spawn = (w, h, randomY = false) => {
      const size = 1.1 + Math.random() * (density === 'mobile' ? 2.2 : 3.2)
      return {
        x: Math.random() * w,
        y: randomY ? Math.random() * h : -8 - Math.random() * 40,
        r: size,
        vy: 0.35 + Math.random() * 0.85 + size * 0.12,
        vx: -0.25 + Math.random() * 0.5,
        phase: Math.random() * Math.PI * 2,
        opacity: 0.25 + Math.random() * 0.55,
      }
    }

    const draw = () => {
      if (!running) return
      const w = canvas.clientWidth
      const h = canvas.clientHeight
      ctx.clearRect(0, 0, w, h)
      for (const flake of flakes) {
        flake.phase += 0.01 + flake.r * 0.002
        flake.x += flake.vx + Math.sin(flake.phase) * 0.22
        flake.y += flake.vy
        if (flake.y > h + 10 || flake.x < -20 || flake.x > w + 20) {
          Object.assign(flake, spawn(w, h, false))
        }
        ctx.beginPath()
        ctx.fillStyle = `rgba(255,252,245,${flake.opacity})`
        ctx.arc(flake.x, flake.y, flake.r, 0, Math.PI * 2)
        ctx.fill()
      }
      raf = window.requestAnimationFrame(draw)
    }

    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        running = false
        window.cancelAnimationFrame(raf)
        return
      }
      if (!running) {
        running = true
        raf = window.requestAnimationFrame(draw)
      }
    }

    resize()
    raf = window.requestAnimationFrame(draw)
    window.addEventListener('resize', resize)
    document.addEventListener('visibilitychange', onVisibility)

    return () => {
      running = false
      window.cancelAnimationFrame(raf)
      window.removeEventListener('resize', resize)
      document.removeEventListener('visibilitychange', onVisibility)
      ctx.clearRect(0, 0, canvas.width, canvas.height)
    }
  }, [density])

  return <canvas ref={canvasRef} className="ny27-snow" aria-hidden="true" />
}
