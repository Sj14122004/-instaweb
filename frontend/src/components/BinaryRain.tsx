import { useEffect, useRef } from 'react'
import './BinaryRain.css'

const FONT = 16 // px per character
const COLORS = ['#60a5fa', '#a78bfa', '#38bdf8']

/** Full-screen animation of falling 0s and 1s, shown while the inputs upload. */
export default function BinaryRain({ text }: { text: string }) {
  const canvas = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const el = canvas.current
    const ctx = el?.getContext('2d')
    if (!el || !ctx) return

    let drops: number[] = []
    function resize() {
      el!.width = window.innerWidth
      el!.height = window.innerHeight
      drops = Array.from({ length: Math.ceil(el!.width / FONT) }, () => Math.random() * -50)
    }
    resize()
    window.addEventListener('resize', resize)

    let frame = 0
    let last = 0
    function draw(t: number) {
      frame = requestAnimationFrame(draw)
      if (t - last < 50) return // ~20 steps a second
      last = t

      // Fade the previous frame so each column leaves a trail.
      ctx!.fillStyle = 'rgba(2, 6, 23, 0.18)'
      ctx!.fillRect(0, 0, el!.width, el!.height)
      ctx!.font = `${FONT}px ui-monospace, Consolas, monospace`

      drops.forEach((y, i) => {
        const ch = Math.random() < 0.5 ? '0' : '1'
        ctx!.fillStyle = Math.random() < 0.06 ? '#e0f2fe' : COLORS[i % COLORS.length]
        ctx!.fillText(ch, i * FONT, y * FONT)
        drops[i] = y * FONT > el!.height && Math.random() > 0.975 ? 0 : y + 1
      })
    }
    frame = requestAnimationFrame(draw)

    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('resize', resize)
    }
  }, [])

  return (
    <div className="binary-rain" role="status">
      <canvas ref={canvas} aria-hidden="true" />
      <p className="binary-text">{text}</p>
    </div>
  )
}
