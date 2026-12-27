import { useEffect, useRef } from 'react'

// A fixed seed keeps the same landscape when the connection page is reopened.
function paint(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d')!
  const w = 440,
    h = 440,
    shore = 287
  let seed = 2017
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const round = Math.round
  function dot(x: number, y: number, color: string, width = 1, height = 1) {
    ctx.fillStyle = color
    ctx.fillRect(round(x), round(y), round(width), round(height))
  }
  function line(x: number, y: number, dx: number, dy: number, c: string, b = 1) {
    const n = Math.max(1, Math.abs(dx), Math.abs(dy))
    for (let i = 0; i <= n; i++) dot(x + (dx * i) / n, y + (dy * i) / n, c, b, b)
  }
  function sky(top: number, bottom: number, stops: string[]) {
    const g = ctx.createLinearGradient(0, top, 0, bottom)
    stops.forEach((color, i) => g.addColorStop(i / (stops.length - 1), color))
    ctx.fillStyle = g
    ctx.fillRect(0, top, w, bottom - top)
  }
  sky(0, shore, ['#0f162e', '#1b2c58', '#3f5599', '#8988ce', '#f5ac9b', '#ffd698'])
  for (let i = 0; i < 420; i++) {
    const x = random() * w,
      y = random() * 196
    ctx.globalAlpha = (0.1 + random() * 0.84) * (1 - y / 245)
    dot(x, y, '#d0e4ff')
  }
  ctx.globalAlpha = 1
  for (const [x, y] of [
    [53, 95],
    [258, 64],
    [180, 132],
    [310, 102],
    [135, 30],
    [394, 45],
    [86, 153],
  ]) {
    dot(x - 1, y, '#93a9e0', 3)
    dot(x, y - 1, '#93a9e0', 1, 3)
    dot(x, y, '#ffffff')
  }
  for (let i = 0; i < 52; i++) {
    ctx.globalAlpha = (1 - i / 52) ** 2
    dot(212 + i, 108 - i * 0.6, '#d9e7ff')
  }
  ctx.globalAlpha = 1
  const glow = ctx.createRadialGradient(117, 103, 8, 117, 103, 72)
  glow.addColorStop(0, '#fff3ce38')
  glow.addColorStop(1, '#ffeac600')
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, w, 220)
  for (let x = -20; x <= 20; x++)
    for (let y = -20; y <= 20; y++)
      if (x * x + y * y <= 380 && (x - 8) ** 2 + (y + 7) ** 2 > 330) dot(x + 117, y + 103, '#fff1c9')
  // Long cloud banks lit at the lower edge.
  for (let j = 0; j < 35; j++) {
    const y = 134 + random() * 101,
      x = random() * 510 - 35
    const tint = y < 166 ? '#8e94d1' : y < 197 ? '#d3a9cb' : '#ffcdab'
    const size = random() * 90 + 14
    ctx.globalAlpha = 0.14 + random() * 0.4
    for (let i = 0; i < 14; i++) {
      const d = random(),
        wide = size * (0.1 + random() * 0.47)
      dot(
        x + d * size,
        y - Math.sin(d * Math.PI) * random() * size * 0.08,
        tint,
        wide,
        1 + random() * 1.9,
      )
    }
    dot(x + size * 0.25, y + 5, '#ffd3bb', size * 0.82)
  }
  ctx.globalAlpha = 1
  function fir(x: number, bottom: number, size: number, color: string) {
    const height = round(size)
    dot(x, bottom - height, color, Math.max(1, height / 36), height)
    for (let i = 2; i < height * 0.92; i += 1) {
      const r = (0.09 + random() * 0.09) * i
      for (const dir of [-1, 1]) {
        const length = round(r * (0.5 + random() * 0.6))
        line(x, bottom - height + i, length * dir, round(length * 0.48), color)
        if (length > 4)
          dot(x + length * dir, bottom - height + i + length * 0.48, color, 1, random() * 3)
      }
    }
  }
  function ridge(points: number[][], color: string, base: number, trees = 0, light = '') {
    let jitter = 0
    for (let i = 1; i < points.length; i++) {
      const [x, y] = points[i - 1],
        [xe, ye] = points[i]
      for (let k = x; k < xe; k++) {
        jitter = jitter * 0.82 + (random() - 0.5) * 2.3
        const top = round(y + ((ye - y) * (k - x)) / (xe - x) + jitter)
        if (top >= base) continue
        dot(k, top, color, 1, base - top)
        if (light && y > ye && random() < 0.72) {
          const t = round((0.5 + random() * 0.5) * Math.min(20, (k - x) * 0.6, (ye + 42 - top) * 0.44))
          if (t > 0) line(k, top, -round(t * 0.5), t, light)
        }
        if (trees && random() < 0.46) fir(k, top + 2, random() * trees + 2, color)
      }
    }
  }
  ridge(
    [
      [0, 199],
      [40, 214],
      [72, 201],
      [84, 205],
      [115, 179],
      [122, 188],
      [129, 185],
      [155, 208],
      [172, 197],
      [205, 231],
      [222, 222],
      [241, 227],
      [259, 204],
      [280, 212],
      [325, 170],
      [360, 213],
      [390, 196],
      [440, 206],
    ],
    '#7975a7',
    shore,
    0,
    '#ada0c3',
  )
  ridge(
    [
      [0, 180],
      [51, 213],
      [91, 237],
      [126, 225],
      [163, 252],
      [230, 241],
      [264, 219],
      [313, 228],
      [390, 174],
      [440, 160],
    ],
    '#50588b',
    shore,
    0,
    '#696a9d',
  )
  ridge(
    [
      [0, 212],
      [72, 248],
      [98, 247],
      [144, 266],
      [176, 261],
      [214, 273],
      [299, 236],
      [374, 226],
      [440, 204],
    ],
    '#364675',
    shore,
    5,
  )
  sky(251, shore, ['#e5a8a000', '#e9b0aa66'])
  ridge(
    [
      [0, 230],
      [49, 259],
      [81, 259],
      [138, 281],
      [201, 287],
      [280, 270],
      [342, 234],
      [440, 206],
    ],
    '#25355b',
    shore,
    8,
  )
  for (let i = 0; i < 62; i++) dot(random() * 230, shore - random() * 3, '#ffc486', random() * 2 + 1)
  sky(shore, 395, ['#e69b8e', '#7776a8', '#334f83', '#1d315c', '#15223e'])
  for (let y = shore; y < 389; y++) {
    ctx.globalAlpha = 0.58 - (y - shore) * 0.004
    ctx.drawImage(canvas, 0, shore - (y - shore) - 1, w, 1, (random() - 0.5) * 8, y, w, 1)
  }
  ctx.globalAlpha = 1
  for (let i = 0; i < 830; i++) {
    const y = shore + random() * 98,
      x = random() * w
    ctx.globalAlpha = random() * 0.45
    dot(x, y, Math.abs(x - 172) < random() * 65 ? '#ffceb0' : '#a4a8df', random() * 17 + 1)
  }
  ctx.globalAlpha = 1
  ridge(
    [
      [0, 250],
      [37, 292],
      [112, 311],
      [152, 318],
    ],
    '#172747',
    319,
    13,
  )
  ridge(
    [
      [110, 372],
      [183, 346],
      [223, 302],
      [257, 286],
      [291, 270],
      [320, 268],
      [359, 258],
      [397, 231],
      [440, 224],
    ],
    '#162241',
    h,
    12,
  )
  const ink = '#0c152d',
    light = '#ffc381'
  // A lit signal station on the near ridge.
  for (let i = 0; i < 3; i++) {
    const y = 216 + 20 * i
    line(282 - i, y, 30 + 2 * i, 20, ink, 2)
    line(312 + i, y, -30 - 2 * i, 20, ink, 2)
    dot(281 - i, y, ink, 34 + 2 * i, 2)
  }
  line(282, 216, -3, 63, ink, 3)
  line(312, 216, 3, 63, ink, 3)
  dot(277, 194, ink, 43, 20)
  dot(270, 213, ink, 56, 4)
  for (let j = 0; j < 10; j++) dot(273 + j * 2, 194 - j, '#141b34', 51 - j * 4)
  dot(272, 194, ink, 54, 2)
  for (let x = 280; x < 319; x += 6) {
    dot(x, 197, '#b96950', 5, 11)
    dot(x, 198, light, 5, 7)
    dot(x, 199, '#fff0ae', 5, 3)
    dot(x, 205, '#844949', 5, 1)
  }
  for (let x = 271; x < 327; x += 5) dot(x, 208, ink, 1, 6)
  dot(270, 208, ink, 57, 1)
  line(274, 217, -17, 30, ink, 2)
  line(258, 247, 22, 18, ink, 2)
  dot(254, 247, ink, 24, 2)
  dot(311, 148, ink, 1, 44)
  dot(311, 147, '#ff946a', 2, 2)
  dot(309, 157, ink, 5)
  dot(306, 165, ink, 11)
  dot(284, 175, ink, 2, 18)
  for (let x = 0; x < 120; x++)
    dot(311 + x, 166 + Math.sin((x / 120) * Math.PI) * 20 + x * 0.49, '#11192f')
  ridge(
    [
      [0, 322],
      [74, 353],
      [110, 369],
      [156, 345],
      [220, 322],
      [260, 283],
      [314, 271],
      [375, 260],
      [440, 245],
    ],
    ink,
    h,
    20,
  )
  for (const [x, y, size] of [
    [12, 354, 133],
    [44, 353, 93],
    [81, 367, 51],
    [198, 345, 68],
    [234, 317, 44],
    [344, 282, 70],
    [370, 263, 56],
    [397, 269, 146],
    [429, 269, 97],
  ])
    fir(x, y, size, ink)
  ridge(
    [
      [0, 335],
      [53, 375],
      [122, 392],
      [211, 350],
      [309, 315],
      [440, 298],
    ],
    '#090f21',
    h,
    39,
  )
  for (let i = 0; i < 24; i++) fir(random() * 440, 459, random() * 108 + 48, '#080d1b')
}
export function Landscape() {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    paint(ref.current!)
  }, [])
  return (
    <div className="landscape" aria-hidden="true">
      <canvas ref={ref} width="440" height="440" />
    </div>
  )
}
