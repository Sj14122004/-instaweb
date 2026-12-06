import { useEffect, useRef } from 'react'

type P3 = { x: number; y: number; z: number }

/** Rotating 3D "neural network" sphere with signals travelling between nodes. */
export function NeuralSphere() {
  const ref = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = ref.current!
    const ctx = canvas.getContext('2d')!
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches

    // Points evenly spread on a unit sphere (Fibonacci lattice).
    const N = 220
    const pts: P3[] = []
    for (let i = 0; i < N; i++) {
      const y = 1 - (i / (N - 1)) * 2
      const r = Math.sqrt(1 - y * y)
      const t = i * Math.PI * (3 - Math.sqrt(5))
      pts.push({ x: Math.cos(t) * r, y, z: Math.sin(t) * r })
    }

    // Connect near neighbours.
    const edges: [number, number][] = []
    for (let i = 0; i < N; i++)
      for (let j = i + 1; j < N; j++) {
        const d = Math.hypot(pts[i].x - pts[j].x, pts[i].y - pts[j].y, pts[i].z - pts[j].z)
        if (d < 0.24) edges.push([i, j])
      }

    let pulses: { e: number; t: number; speed: number }[] = []
    let w = 0, h = 0, raf = 0
    let rotY = 0, rotX = -0.3
    const mouse = { x: 0, y: 0 }

    function resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      w = canvas.clientWidth
      h = canvas.clientHeight
      canvas.width = w * dpr
      canvas.height = h * dpr
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }

    function onMove(e: PointerEvent) {
      mouse.x = e.clientX / window.innerWidth - 0.5
      mouse.y = e.clientY / window.innerHeight - 0.5
    }

    function frame() {
      rotY += reduced ? 0.0008 : 0.0028 + mouse.x * 0.01
      rotX += (-0.3 + mouse.y * 0.6 - rotX) * 0.04

      const R = Math.min(w, h) * 0.36
      const cx = w / 2, cy = h / 2, fov = 3
      const cyR = Math.cos(rotY), syR = Math.sin(rotY)
      const cxR = Math.cos(rotX), sxR = Math.sin(rotX)

      // Rotate + project every node.
      const proj = pts.map((p) => {
        const x1 = p.x * cyR - p.z * syR
        const z1 = p.x * syR + p.z * cyR
        const y2 = p.y * cxR - z1 * sxR
        const z2 = p.y * sxR + z1 * cxR
        const s = fov / (fov + z2)
        return { x: cx + x1 * R * s, y: cy + y2 * R * s, depth: (1 - z2) / 2, s }
      })

      ctx.clearRect(0, 0, w, h)
      ctx.globalCompositeOperation = 'lighter'

      // Edges
      ctx.lineWidth = 1
      for (const [a, b] of edges) {
        const pa = proj[a], pb = proj[b]
        const alpha = ((pa.depth + pb.depth) / 2) ** 2 * 0.35
        ctx.strokeStyle = `rgba(110, 140, 255, ${alpha})`
        ctx.beginPath()
        ctx.moveTo(pa.x, pa.y)
        ctx.lineTo(pb.x, pb.y)
        ctx.stroke()
      }

      // Nodes
      for (const p of proj) {
        const r = 1.2 + p.depth * 2.2
        ctx.fillStyle = `rgba(170, 200, 255, ${0.25 + p.depth * 0.75})`
        ctx.beginPath()
        ctx.arc(p.x, p.y, r, 0, Math.PI * 2)
        ctx.fill()
      }

      // Signals ("thoughts") travelling along edges
      if (!reduced && pulses.length < 40 && Math.random() < 0.35)
        pulses.push({ e: (Math.random() * edges.length) | 0, t: 0, speed: 0.01 + Math.random() * 0.025 })
      pulses = pulses.filter((pl) => (pl.t += pl.speed) < 1)
      for (const pl of pulses) {
        const [a, b] = edges[pl.e]
        const pa = proj[a], pb = proj[b]
        const x = pa.x + (pb.x - pa.x) * pl.t
        const y = pa.y + (pb.y - pa.y) * pl.t
        const g = ctx.createRadialGradient(x, y, 0, x, y, 10)
        g.addColorStop(0, 'rgba(200, 120, 255, 0.9)')
        g.addColorStop(1, 'rgba(200, 120, 255, 0)')
        ctx.fillStyle = g
        ctx.beginPath()
        ctx.arc(x, y, 10, 0, Math.PI * 2)
        ctx.fill()
      }

      ctx.globalCompositeOperation = 'source-over'
      raf = requestAnimationFrame(frame)
    }

    resize()
    window.addEventListener('resize', resize)
    window.addEventListener('pointermove', onMove)
    raf = requestAnimationFrame(frame)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('resize', resize)
      window.removeEventListener('pointermove', onMove)
    }
  }, [])

  return <canvas ref={ref} className="sphere" aria-hidden="true" />
}

/** 3D background: starfield flying toward the viewer + a scrolling perspective grid floor. */
export function Background3D() {
  const ref = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = ref.current!
    const ctx = canvas.getContext('2d')!
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches

    const stars = Array.from({ length: 450 }, () => ({
      x: (Math.random() - 0.5) * 2,
      y: (Math.random() - 0.5) * 2,
      z: Math.random(),
    }))

    let w = 0, h = 0, raf = 0, gridOffset = 0
    const mouse = { x: 0, y: 0 }
    const cam = { x: 0, y: 0 } // eased camera offset for parallax

    function resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      w = canvas.clientWidth
      h = canvas.clientHeight
      canvas.width = w * dpr
      canvas.height = h * dpr
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }

    function onMove(e: PointerEvent) {
      mouse.x = e.clientX / window.innerWidth - 0.5
      mouse.y = e.clientY / window.innerHeight - 0.5
    }

    function drawStars() {
      const speed = reduced ? 0.0006 : 0.0035
      const f = Math.max(w, h) * 0.5
      const cx = w / 2 - cam.x * 60
      const cy = h / 2 - cam.y * 40
      for (const s of stars) {
        const prevZ = s.z
        s.z -= speed
        if (s.z <= 0.02) {
          s.x = (Math.random() - 0.5) * 2
          s.y = (Math.random() - 0.5) * 2
          s.z = 1
          continue
        }
        const sx = cx + (s.x / s.z) * f
        const sy = cy + (s.y / s.z) * f
        const px = cx + (s.x / prevZ) * f
        const py = cy + (s.y / prevZ) * f
        const a = Math.min(1, (1 - s.z) * 1.4)
        ctx.strokeStyle = `rgba(180, 200, 255, ${a})`
        ctx.lineWidth = (1 - s.z) * 2.2
        ctx.beginPath()
        ctx.moveTo(px, py)
        ctx.lineTo(sx, sy)
        ctx.stroke()
      }
    }

    function drawGrid() {
      const horizon = h * 0.66 - cam.y * 30
      const cx = w / 2 - cam.x * 120
      const camHeight = h * 0.35
      const depth = 24

      // Fade the floor in from the horizon.
      const fade = ctx.createLinearGradient(0, horizon, 0, h)
      fade.addColorStop(0, 'rgba(99, 102, 241, 0)')
      fade.addColorStop(1, 'rgba(99, 102, 241, 0.12)')
      ctx.fillStyle = fade
      ctx.fillRect(0, horizon, w, h - horizon)

      // Horizontal lines scrolling toward the viewer.
      gridOffset = (gridOffset + (reduced ? 0.002 : 0.012)) % 1
      for (let i = depth; i >= 1; i--) {
        const z = i - gridOffset
        const y = horizon + camHeight / z
        if (y > h) continue
        ctx.strokeStyle = `rgba(139, 92, 246, ${Math.min(0.55, 0.9 / z)})`
        ctx.lineWidth = 1
        ctx.beginPath()
        ctx.moveTo(0, y)
        ctx.lineTo(w, y)
        ctx.stroke()
      }

      // Lines running to the vanishing point.
      for (let i = -20; i <= 20; i++) {
        const xNear = cx + i * (w / 10)
        ctx.strokeStyle = `rgba(96, 165, 250, ${0.35 - Math.abs(i) * 0.012})`
        ctx.beginPath()
        ctx.moveTo(cx + i * 4, horizon)
        ctx.lineTo(xNear, h)
        ctx.stroke()
      }

      // Glowing horizon line.
      const hl = ctx.createLinearGradient(0, 0, w, 0)
      hl.addColorStop(0, 'rgba(244, 114, 182, 0)')
      hl.addColorStop(0.5, 'rgba(244, 114, 182, 0.8)')
      hl.addColorStop(1, 'rgba(244, 114, 182, 0)')
      ctx.strokeStyle = hl
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.moveTo(0, horizon)
      ctx.lineTo(w, horizon)
      ctx.stroke()
    }

    function frame() {
      cam.x += (mouse.x - cam.x) * 0.05
      cam.y += (mouse.y - cam.y) * 0.05
      ctx.clearRect(0, 0, w, h)
      drawStars()
      drawGrid()
      raf = requestAnimationFrame(frame)
    }

    resize()
    window.addEventListener('resize', resize)
    window.addEventListener('pointermove', onMove)
    raf = requestAnimationFrame(frame)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('resize', resize)
      window.removeEventListener('pointermove', onMove)
    }
  }, [])

  return <canvas ref={ref} className="layer" aria-hidden="true" />
}

