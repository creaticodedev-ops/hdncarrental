import { useEffect, useRef } from 'react'

/**
 * Multi-depth canvas snowfall. Far flakes are small/slow; near flakes are larger.
 * Pauses on reduced-motion / hidden tab; cleans up RAF on unmount.
 */
export default function Snowfall({ density = 'desktop', layer = 'near' }) {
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

    const profiles = {
      far: {
        mobile: 36,
        tablet: 52,
        desktop: 70,
        size: [0.6, 1.6],
        speed: [0.25, 0.7],
        opacity: [0.18, 0.4],
        sway: 0.14,
      },
      near: {
        mobile: 22,
        tablet: 34,
        desktop: 48,
        size: [1.8, 4.2],
        speed: [0.7, 1.7],
        opacity: [0.45, 0.85],
        sway: 0.35,
      },
    }
    const profile = profiles[layer] || profiles.near
    const count = profile[density] || profile.desktop

    const spawn = (w, h, randomY = false) => {
      const [minS, maxS] = profile.size
      const [minV, maxV] = profile.speed
      const [minO, maxO] = profile.opacity
      const size = minS + Math.random() * (maxS - minS)
      return {
        x: Math.random() * w,
        y: randomY ? Math.random() * h : -12 - Math.random() * 50,
        r: size,
        vy: minV + Math.random() * (maxV - minV) + size * 0.08,
        vx: -0.35 + Math.random() * 0.7,
        phase: Math.random() * Math.PI * 2,
        opacity: minO + Math.random() * (maxO - minO),
      }
    }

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

    const draw = () => {
      if (!running) return
      const w = canvas.clientWidth
      const h = canvas.clientHeight
      ctx.clearRect(0, 0, w, h)
      for (const flake of flakes) {
        flake.phase += 0.012 + flake.r * 0.0025
        flake.x += flake.vx + Math.sin(flake.phase) * profile.sway
        flake.y += flake.vy
        if (flake.y > h + 12 || flake.x < -24 || flake.x > w + 24) {
          Object.assign(flake, spawn(w, h, false))
        }
        ctx.beginPath()
        ctx.fillStyle = `rgba(255,252,248,${flake.opacity})`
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
  }, [density, layer])

  return (
    <canvas
      ref={canvasRef}
      className={`ny27-snow ny27-snow--${layer}`}
      aria-hidden="true"
    />
  )
}
