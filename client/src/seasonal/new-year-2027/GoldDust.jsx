import { useEffect, useRef } from 'react'

/** Soft floating gold sparks around décor — GPU canvas, paused on reduced-motion. */
export default function GoldDust({ density = 'desktop' }) {
  const canvasRef = useRef(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return undefined
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined

    const ctx = canvas.getContext('2d', { alpha: true })
    if (!ctx) return undefined

    let raf = 0
    let running = true
    let sparks = []
    const count = density === 'mobile' ? 14 : density === 'tablet' ? 22 : 32

    const spawn = (w, h, random = false) => ({
      x: Math.random() * w,
      y: random ? Math.random() * h : h + Math.random() * 40,
      r: 0.6 + Math.random() * 1.8,
      vy: -(0.15 + Math.random() * 0.35),
      vx: -0.2 + Math.random() * 0.4,
      phase: Math.random() * Math.PI * 2,
      life: 0.35 + Math.random() * 0.65,
      pulse: Math.random() * Math.PI * 2,
    })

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
      sparks = Array.from({ length: count }, () => spawn(width, height, true))
    }

    const draw = () => {
      if (!running) return
      const w = canvas.clientWidth
      const h = canvas.clientHeight
      ctx.clearRect(0, 0, w, h)
      for (const spark of sparks) {
        spark.phase += 0.02
        spark.pulse += 0.04
        spark.x += spark.vx + Math.sin(spark.phase) * 0.2
        spark.y += spark.vy
        if (spark.y < -10 || spark.x < -10 || spark.x > w + 10) {
          Object.assign(spark, spawn(w, h, false))
        }
        const alpha = spark.life * (0.45 + 0.55 * Math.abs(Math.sin(spark.pulse)))
        ctx.beginPath()
        ctx.fillStyle = `rgba(240, 210, 120, ${alpha})`
        ctx.arc(spark.x, spark.y, spark.r, 0, Math.PI * 2)
        ctx.fill()
        // Tiny cross sparkle
        if (spark.r > 1.4) {
          ctx.strokeStyle = `rgba(255, 245, 200, ${alpha * 0.8})`
          ctx.lineWidth = 0.6
          ctx.beginPath()
          ctx.moveTo(spark.x - spark.r * 1.6, spark.y)
          ctx.lineTo(spark.x + spark.r * 1.6, spark.y)
          ctx.moveTo(spark.x, spark.y - spark.r * 1.6)
          ctx.lineTo(spark.x, spark.y + spark.r * 1.6)
          ctx.stroke()
        }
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
    }
  }, [density])

  return <canvas ref={canvasRef} className="ny27-golddust" aria-hidden="true" />
}
