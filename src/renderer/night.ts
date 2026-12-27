export function night(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d')!
  let seed = 67
  function rand() {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
  function rect(x: number, y: number, w: number, h: number, color: string) {
    ctx.fillStyle = color
    ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h))
  }
  function line(x: number, y: number, xx: number, yy: number, c: string) {
    const n = Math.max(Math.abs(x - xx), Math.abs(y - yy))
    for (let i = 0; i <= n; i++) rect(x + ((xx - x) * i) / n, y + ((yy - y) * i) / n, 1, 1, c)
  }
  function pine(x: number, y: number, h: number, c: string) {
    rect(x, y - h, 1, h, c)
    for (let t = 2; t < h * 0.92; t++) {
      const w = Math.floor(t * (0.1 + rand() * 0.15) * (1 - 0.12 * (t % 4)))
      rect(x - w, y - h + t, 2 * w + 1, 1, c)
    }
  }
  for (let y = 32; y < 162; y++) {
    const a = Math.pow((y - 32) / 130, 2)
    rect(0, y, 420, 1, 'rgba(98,102,152,' + a * 0.52 + ')')
  }
  for (let j = 0; j < 61; j++) {
    const x = 100 + rand() * 319,
      y = 7 + rand() * 113
    rect(x, y, 1, 1, 'rgba(189,196,227,' + (rand() * 0.32 + 0.08) + ')')
  }
  for (const [x, y] of [
    [395, 45],
    [329, 89],
    [288, 64],
  ]) {
    rect(x - 1, y, 3, 1, '#565978')
    rect(x, y - 1, 1, 3, '#565978')
    rect(x, y, 1, 1, '#b2aec9')
  }
  for (let y = -12; y <= 12; y++)
    for (let x = -12; x <= 12; x++) {
      if (x * x + y * y <= 140 && (x - 5) ** 2 + (y + 4) ** 2 > 129)
        rect(361 + x, 68 + y, 1, 1, '#bbb9c7')
    }
  for (let i = 0; i < 50; i++) {
    const x = rand() * 420,
      y = 95 + rand() * 46
    rect(x, y, rand() * 25, 1, '#60638844')
  }
  function ridge(ys: number[][], c: string, trees: number) {
    let n = 0
    for (let i = 1; i < ys.length; i++) {
      const [a, ya] = ys[i - 1],
        [b, yb] = ys[i]
      for (let x = a; x < b; x++) {
        n = n * 0.82 + (rand() - 0.5) * 2
        const y = ya + ((yb - ya) * (x - a)) / (b - a) + n
        rect(x, y, 1, 200 - y, c)
        if (trees && rand() < 0.32) pine(x, y + 2, trees * (0.3 + rand() * 0.7), c)
      }
    }
  }
  ridge(
    [
      [0, 170],
      [55, 158],
      [95, 146],
      [163, 139],
      [217, 152],
      [275, 125],
      [305, 135],
      [333, 110],
      [344, 119],
      [355, 113],
      [369, 126],
      [406, 99],
      [420, 110],
    ],
    '#454963',
    0,
  )
  ridge(
    [
      [0, 183],
      [97, 141],
      [138, 152],
      [187, 148],
      [242, 171],
      [296, 145],
      [314, 154],
      [340, 135],
      [360, 141],
      [403, 119],
      [420, 123],
    ],
    '#373b56',
    4,
  )
  ridge(
    [
      [0, 162],
      [77, 178],
      [137, 158],
      [189, 166],
      [218, 185],
      [270, 158],
      [298, 177],
      [343, 152],
      [364, 155],
      [381, 146],
      [420, 141],
    ],
    '#2b3048',
    9,
  )
  const dark = '#151824',
    roof = '#202336'
  ridge(
    [
      [0, 191],
      [59, 171],
      [110, 188],
      [180, 180],
      [225, 195],
      [320, 199],
      [355, 181],
      [376, 171],
      [395, 172],
      [420, 157],
    ],
    dark,
    7,
  )
  for (const x of [317, 330, 342, 348, 354, 359, 399, 407, 416, 420])
    pine(x, 190 - (x - 320) * 0.16, 11 + rand() * 28, dark)
  rect(369, 134, 2, 45, dark)
  rect(386, 134, 2, 40, dark)
  for (let i = 0; i < 2; i++) {
    const y = 137 + i * 18
    line(370, y, 387, y + 17, dark)
    line(387, y, 370, y + 17, dark)
    rect(369, y + 16, 18, 2, dark)
  }
  rect(365, 122, 27, 13, dark)
  rect(362, 133, 33, 3, dark)
  rect(367, 124, 23, 6, '#805f53')
  for (let x = 367; x < 389; x += 4) {
    rect(x, 124, 3, 5, '#ebb77c')
    rect(x, 126, 3, 2, '#f6d49c')
  }
  for (let j = 0; j < 7; j++) rect(362 + j * 2, 122 - j, 33 - j * 4, 1, roof)
  rect(361, 122, 35, 1, dark)
  rect(385, 108, 1, 10, dark)
  rect(385, 107, 1, 1, '#fe907b')
  rect(372, 113, 2, 6, dark)
  for (let x = 363; x < 395; x += 5) rect(x, 130, 1, 4, dark)
  rect(362, 130, 33, 1, dark)
  for (const x of [306, 314, 339, 366, 390, 400, 411, 419]) pine(x, 200, 15 + rand() * 36, '#11141e')
}
