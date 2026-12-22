import * as THREE from 'three'
import { mulberry32 } from './timeline'

/**
 * Soft cinematic winter snow bokeh sprite with a delicate misty ice-star core.
 * Replaces stiff cartoon six-spoke stickers with realistic optical winter snowfall.
 */
export function snowCrystalTexture() {
  const size = 128
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#000'
  ctx.fillRect(0, 0, size, size)

  const c = size / 2

  // Silky optical bokeh glow halo
  const outer = ctx.createRadialGradient(c, c, 0, c, c, size * 0.46)
  outer.addColorStop(0, 'rgba(255,255,255,0.98)')
  outer.addColorStop(0.28, 'rgba(240,248,255,0.68)')
  outer.addColorStop(0.62, 'rgba(205,228,255,0.22)')
  outer.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = outer
  ctx.beginPath()
  ctx.arc(c, c, size * 0.46, 0, Math.PI * 2)
  ctx.fill()

  // Ultra-delicate gossamer 6-point ice shimmer inside the soft bokeh disc
  ctx.save()
  ctx.translate(c, c)
  ctx.strokeStyle = 'rgba(255,255,255,0.42)'
  ctx.lineCap = 'round'
  for (let i = 0; i < 6; i += 1) {
    ctx.rotate(Math.PI / 3)
    ctx.lineWidth = 1.6
    ctx.beginPath()
    ctx.moveTo(0, 0)
    ctx.lineTo(size * 0.28, 0)
    ctx.stroke()
  }
  ctx.restore()

  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.NoColorSpace
  texture.generateMipmaps = true
  texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.magFilter = THREE.LinearFilter
  return texture
}

/**
 * Velvety feathered radial fir-tuft alpha/shading sprite for V5 layered particle foliage.
 * Eliminates harsh alphaTest aliasing while preserving needle strand texture.
 */
export function softPineTuftTexture() {
  const size = 128
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')!
  ctx.clearRect(0, 0, size, size)

  const cx = size / 2
  const cy = size / 2
  const random = mulberry32(0x91e5ef)

  const coreGrad = ctx.createRadialGradient(cx, cy, 1, cx, cy, size * 0.34)
  coreGrad.addColorStop(0, 'rgba(165, 165, 165, 0.94)')
  coreGrad.addColorStop(0.52, 'rgba(140, 140, 140, 0.65)')
  coreGrad.addColorStop(1, 'rgba(110, 110, 110, 0)')
  ctx.fillStyle = coreGrad
  ctx.beginPath()
  ctx.arc(cx, cy, size * 0.34, 0, Math.PI * 2)
  ctx.fill()

  ctx.lineCap = 'round'
  const needleCount = 44
  for (let i = 0; i < needleCount; i += 1) {
    const angle = (i / needleCount) * Math.PI * 2 + (random() - 0.5) * 0.14
    const startR = size * (0.03 + random() * 0.06)
    const endR = size * (0.28 + random() * 0.2)
    const x0 = cx + Math.cos(angle) * startR
    const y0 = cy + Math.sin(angle) * startR
    const x1 = cx + Math.cos(angle) * endR
    const y1 = cy + Math.sin(angle) * endR

    const baseShade = Math.floor(145 + random() * 45)
    const tipShade = Math.floor(220 + random() * 35)
    const grad = ctx.createLinearGradient(x0, y0, x1, y1)
    grad.addColorStop(0, `rgba(${baseShade}, ${baseShade}, ${baseShade}, 0.9)`)
    grad.addColorStop(0.65, `rgba(${tipShade}, ${tipShade}, ${tipShade}, 0.72)`)
    grad.addColorStop(1, `rgba(${tipShade}, ${tipShade}, ${tipShade}, 0)`)

    ctx.strokeStyle = grad
    ctx.lineWidth = 2.2 + random() * 1.9
    ctx.beginPath()
    ctx.moveTo(x0, y0)
    ctx.lineTo(x1, y1)
    ctx.stroke()
  }

  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.NoColorSpace
  texture.generateMipmaps = true
  texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.magFilter = THREE.LinearFilter
  return texture
}

/**
 * High-resolution 512x512 Nordmann fir sprig texture (albedo + bump map).
 * Uses lush, thicker layered needle clusters with soft core fill so mipmaps stay
 * silky and botanical without alphaTest jaggedness or shimmering.
 */
export function realisticFirSprigTextures(snowy = false) {
  const size = 512
  const colorCanvas = document.createElement('canvas')
  colorCanvas.width = size
  colorCanvas.height = size
  const cCtx = colorCanvas.getContext('2d')!
  cCtx.clearRect(0, 0, size, size)

  const bumpCanvas = document.createElement('canvas')
  bumpCanvas.width = size
  bumpCanvas.height = size
  const bCtx = bumpCanvas.getContext('2d')!
  bCtx.fillStyle = '#000000'
  bCtx.fillRect(0, 0, size, size)

  const random = mulberry32(snowy ? 0x50fa11 : 0xf12b0b)
  const cx = size / 2
  const baseY = size * 0.94
  const tipY = size * 0.08

  cCtx.lineCap = 'round'
  bCtx.lineCap = 'round'

  // Soft dense evergreen/snow under-plume along sprig spine so mipmaps never thin out into jagged dots
  for (let i = 0; i < 18; i += 1) {
    const t = i / 17
    const y = baseY - t * (baseY - tipY - 30)
    const env = Math.sin(Math.pow(t, 0.72) * Math.PI * 0.94 + 0.14)
    const rx = 18 + env * (snowy ? 68 : 62)
    const ry = 18 + env * 22
    const underGrad = cCtx.createRadialGradient(cx, y, 2, cx, y, rx)
    if (snowy) {
      underGrad.addColorStop(0, 'rgba(232, 240, 250, 0.9)')
      underGrad.addColorStop(0.65, 'rgba(220, 232, 246, 0.52)')
      underGrad.addColorStop(1, 'rgba(210, 224, 242, 0)')
    } else {
      underGrad.addColorStop(0, 'rgba(155, 170, 160, 0.9)')
      underGrad.addColorStop(0.65, 'rgba(140, 158, 146, 0.45)')
      underGrad.addColorStop(1, 'rgba(130, 150, 138, 0)')
    }
    cCtx.fillStyle = underGrad
    cCtx.beginPath()
    cCtx.ellipse(cx, y, rx, ry, 0, 0, Math.PI * 2)
    cCtx.fill()
  }

  // Central woody twig stem
  cCtx.strokeStyle = snowy ? '#9fb2c4' : '#59452e'
  cCtx.lineWidth = 10
  cCtx.beginPath()
  cCtx.moveTo(cx, baseY)
  cCtx.lineTo(cx, tipY + 32)
  cCtx.stroke()

  bCtx.strokeStyle = '#909090'
  bCtx.lineWidth = 10
  bCtx.beginPath()
  bCtx.moveTo(cx, baseY)
  bCtx.lineTo(cx, tipY + 32)
  bCtx.stroke()

  // Dense lush layered oblique fir needles (smooth gradients & generous stroke width)
  const pairs = 34
  for (let p = 0; p < pairs; p += 1) {
    const t = p / (pairs - 1)
    const y = baseY - t * (baseY - tipY - 22)
    const envelope = Math.sin(Math.pow(t, 0.72) * Math.PI * 0.94 + 0.14)
    const baseLen = (52 + envelope * 156) * (0.88 + random() * 0.24)

    for (const side of [-1, 1]) {
      for (let layer = 0; layer < 2; layer += 1) {
        const spread = (0.44 + (1 - t) * 0.4 + (layer === 0 ? 0.12 : -0.1)) + (random() - 0.5) * 0.12
        const len = baseLen * (layer === 0 ? 1.0 : 0.76)
        const angle = -Math.PI / 2 + side * spread
        const x0 = cx + side * (2 + random() * 4)
        const y0 = y + (random() - 0.5) * 6
        const x1 = x0 + Math.cos(angle) * len
        const y1 = y0 + Math.sin(angle) * len

        const grad = cCtx.createLinearGradient(x0, y0, x1, y1)
        if (snowy) {
          const baseLight = Math.floor(196 + random() * 20)
          const tipLight = Math.floor(240 + random() * 15)
          grad.addColorStop(0, `rgba(${baseLight - 10}, ${baseLight}, ${baseLight + 10}, 0.98)`)
          grad.addColorStop(0.65, `rgba(${tipLight - 4}, ${tipLight}, 255, 0.96)`)
          grad.addColorStop(1, `rgba(250, 253, 255, 0.85)`)
        } else {
          const bVal = Math.floor((layer === 0 ? 156 : 192) + random() * 22)
          const tVal = Math.floor((layer === 0 ? 226 : 246) + random() * 9)
          grad.addColorStop(0, `rgba(${Math.floor(bVal * 0.93)}, ${bVal}, ${Math.floor(bVal * 0.95)}, 0.98)`)
          grad.addColorStop(0.76, `rgba(${Math.floor(tVal * 0.95)}, ${tVal}, ${Math.floor(tVal * 0.96)}, 0.96)`)
          grad.addColorStop(1, `rgba(242, 249, 244, 0.82)`)
        }

        cCtx.strokeStyle = grad
        cCtx.lineWidth = snowy ? (layer === 0 ? 11.5 : 8.5) : (layer === 0 ? 9.2 : 6.8)
        cCtx.beginPath()
        cCtx.moveTo(x0, y0)
        cCtx.lineTo(x1, y1)
        cCtx.stroke()

        const bShade = Math.floor((layer === 0 ? 170 : 228) + random() * 24)
        bCtx.strokeStyle = `rgb(${bShade}, ${bShade}, ${bShade})`
        bCtx.lineWidth = layer === 0 ? 8.0 : 5.6
        bCtx.beginPath()
        bCtx.moveTo(x0, y0)
        bCtx.lineTo(x1, y1)
        bCtx.stroke()
      }
    }
  }

  // Crown tuft needles at tip
  for (let k = -2; k <= 2; k += 1) {
    const angle = -Math.PI / 2 + k * 0.24
    const len = 54 + (2 - Math.abs(k)) * 14
    const x1 = cx + Math.cos(angle) * len
    const y1 = tipY + 26 + Math.sin(angle) * len
    cCtx.strokeStyle = snowy ? 'rgba(246, 250, 255, 0.96)' : 'rgba(232, 242, 236, 0.95)'
    cCtx.lineWidth = snowy ? 10 : 7.8
    cCtx.beginPath()
    cCtx.moveTo(cx, tipY + 30)
    cCtx.lineTo(x1, y1)
    cCtx.stroke()
  }

  // Soft continuous snow cushions on snowy bough tips
  if (snowy) {
    for (let i = 0; i < 24; i += 1) {
      const t = 0.14 + random() * 0.78
      const y = baseY - t * (baseY - tipY - 28)
      const env = Math.sin(Math.pow(t, 0.72) * Math.PI * 0.94 + 0.14)
      const x = cx + (random() - 0.5) * env * 230
      const rx = 20 + random() * 28
      const ry = 12 + random() * 18
      const g = cCtx.createRadialGradient(x, y, 2, x, y, rx)
      g.addColorStop(0, 'rgba(252, 253, 255, 0.96)')
      g.addColorStop(0.62, 'rgba(236, 243, 252, 0.8)')
      g.addColorStop(1, 'rgba(224, 235, 248, 0)')
      cCtx.fillStyle = g
      cCtx.beginPath()
      cCtx.ellipse(x, y, rx, ry, (random() - 0.5) * 0.45, 0, Math.PI * 2)
      cCtx.fill()
    }
  }

  const map = new THREE.CanvasTexture(colorCanvas)
  map.colorSpace = THREE.SRGBColorSpace
  map.generateMipmaps = true
  map.minFilter = THREE.LinearMipmapLinearFilter
  map.magFilter = THREE.LinearFilter
  map.anisotropy = 4

  const bumpMap = new THREE.CanvasTexture(bumpCanvas)
  bumpMap.colorSpace = THREE.NoColorSpace
  bumpMap.generateMipmaps = true
  bumpMap.minFilter = THREE.LinearMipmapLinearFilter
  bumpMap.magFilter = THREE.LinearFilter

  return { map, bumpMap }
}

/**
 * Rich burgundy silk-velvet ribbon with 24K gold trim borders and calibrated PBR maps.
 * Designed for material roughness: 1.0 & metalness: 1.0 so maps encode exact values:
 * - velvet body: roughness 0.58, metalness 0.12
 * - gold trim edges: roughness 0.22, metalness 0.85
 */
export function velvetRibbonTextures() {
  const size = 256
  const albedoCanvas = document.createElement('canvas')
  albedoCanvas.width = size
  albedoCanvas.height = size
  const aCtx = albedoCanvas.getContext('2d')!

  const roughCanvas = document.createElement('canvas')
  roughCanvas.width = size
  roughCanvas.height = size
  const rCtx = roughCanvas.getContext('2d')!

  const metalCanvas = document.createElement('canvas')
  metalCanvas.width = size
  metalCanvas.height = size
  const mCtx = metalCanvas.getContext('2d')!

  const emissiveCanvas = document.createElement('canvas')
  emissiveCanvas.width = size
  emissiveCanvas.height = size
  const eCtx = emissiveCanvas.getContext('2d')!

  // Luscious ruby-burgundy velvet gradient body
  const bodyGrad = aCtx.createLinearGradient(0, 0, 0, size)
  bodyGrad.addColorStop(0, '#8a1420')
  bodyGrad.addColorStop(0.5, '#ba222f')
  bodyGrad.addColorStop(1, '#7d111c')
  aCtx.fillStyle = bodyGrad
  aCtx.fillRect(0, 0, size, size)

  // Subtle dark-burgundy velvet glow so backlit ribbon stays velvety rather than dark gray
  eCtx.fillStyle = '#3a080e'
  eCtx.fillRect(0, 0, size, size)

  // Exact velvet PBR values (roughness 0.58 -> 148, metalness 0.12 -> 31)
  rCtx.fillStyle = 'rgb(148, 148, 148)'
  rCtx.fillRect(0, 0, size, size)
  mCtx.fillStyle = 'rgb(31, 31, 31)'
  mCtx.fillRect(0, 0, size, size)

  // Fine horizontal satin sheen weave
  const random = mulberry32(0x7e17e7)
  for (let y = 28; y < size - 28; y += 2) {
    const shade = random() > 0.5 ? 'rgba(255, 200, 205, 0.06)' : 'rgba(30, 0, 8, 0.08)'
    aCtx.fillStyle = shade
    aCtx.fillRect(0, y, size, 1)
  }

  // Delicate golden damask motif along centerline
  aCtx.strokeStyle = 'rgba(255, 224, 140, 0.34)'
  aCtx.lineWidth = 2.4
  mCtx.strokeStyle = 'rgb(175, 175, 175)'
  mCtx.lineWidth = 2.4
  rCtx.strokeStyle = 'rgb(80, 80, 80)'
  rCtx.lineWidth = 2.4
  eCtx.strokeStyle = 'rgba(130, 86, 22, 0.55)'
  eCtx.lineWidth = 2.4
  for (let x = 0; x < size; x += 32) {
    for (const ctx of [aCtx, mCtx, rCtx, eCtx]) {
      ctx.beginPath()
      ctx.moveTo(x, size / 2)
      ctx.lineTo(x + 16, size / 2 - 20)
      ctx.lineTo(x + 32, size / 2)
      ctx.lineTo(x + 16, size / 2 + 20)
      ctx.closePath()
      ctx.stroke()
    }
  }

  // Top & bottom 24K braided metallic gold trim edges (roughness 0.22 -> 56, metalness 0.85 -> 217)
  const borderH = Math.round(size * 0.13)
  for (const yStart of [0, size - borderH]) {
    const goldGrad = aCtx.createLinearGradient(0, yStart, 0, yStart + borderH)
    goldGrad.addColorStop(0, '#d89f30')
    goldGrad.addColorStop(0.5, '#ffea9c')
    goldGrad.addColorStop(1, '#c88c22')
    aCtx.fillStyle = goldGrad
    aCtx.fillRect(0, yStart, size, borderH)

    eCtx.fillStyle = '#755312'
    eCtx.fillRect(0, yStart, size, borderH)
    rCtx.fillStyle = 'rgb(56, 56, 56)'
    rCtx.fillRect(0, yStart, size, borderH)
    mCtx.fillStyle = 'rgb(217, 217, 217)'
    mCtx.fillRect(0, yStart, size, borderH)
  }

  const configure = (canvas: HTMLCanvasElement, srgb: boolean) => {
    const tex = new THREE.CanvasTexture(canvas)
    tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace
    tex.wrapS = THREE.RepeatWrapping
    tex.wrapT = THREE.ClampToEdgeWrapping
    tex.repeat.set(11, 1)
    tex.anisotropy = 4
    return tex
  }

  return {
    map: configure(albedoCanvas, true),
    roughnessMap: configure(roughCanvas, false),
    metalnessMap: configure(metalCanvas, false),
    emissiveMap: configure(emissiveCanvas, true),
  }
}

/** Procedural bark albedo & bump maps for the fir trunk and main branches. */
export function barkTextures() {
  const width = 256
  const height = 512
  const colorCanvas = document.createElement('canvas')
  colorCanvas.width = width
  colorCanvas.height = height
  const cCtx = colorCanvas.getContext('2d')!

  const bumpCanvas = document.createElement('canvas')
  bumpCanvas.width = width
  bumpCanvas.height = height
  const bCtx = bumpCanvas.getContext('2d')!

  cCtx.fillStyle = '#2b1d15'
  cCtx.fillRect(0, 0, width, height)
  bCtx.fillStyle = '#555555'
  bCtx.fillRect(0, 0, width, height)

  const random = mulberry32(0xb412c)
  for (let i = 0; i < 420; i += 1) {
    const x = random() * width
    const y = random() * height
    const w = 2 + random() * 6
    const h = 24 + random() * 90
    const dark = random() < 0.55
    cCtx.fillStyle = dark ? 'rgba(18, 11, 8, 0.55)' : 'rgba(72, 50, 36, 0.35)'
    cCtx.fillRect(x, y, w, h)
    bCtx.fillStyle = dark ? 'rgba(30, 30, 30, 0.5)' : 'rgba(215, 215, 215, 0.4)'
    bCtx.fillRect(x, y, w, h)
  }

  const map = new THREE.CanvasTexture(colorCanvas)
  map.colorSpace = THREE.SRGBColorSpace
  map.wrapS = THREE.RepeatWrapping
  map.wrapT = THREE.RepeatWrapping
  map.repeat.set(2, 4)

  const bumpMap = new THREE.CanvasTexture(bumpCanvas)
  bumpMap.colorSpace = THREE.NoColorSpace
  bumpMap.wrapS = THREE.RepeatWrapping
  bumpMap.wrapT = THREE.RepeatWrapping
  bumpMap.repeat.set(2, 4)

  return { map, bumpMap }
}

/** Seamless tileable procedural frost & hairline-ice roughness map for the frozen lake. */
export function iceRoughnessTexture() {
  const size = 512
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')!

  ctx.fillStyle = '#9c9c9c'
  ctx.fillRect(0, 0, size, size)

  const random = mulberry32(0x1ce500)
  // Toroidal 3x3 wrap so repeating tiles never show hard grid seams
  for (let i = 0; i < 110; i += 1) {
    const x = random() * size
    const y = random() * size
    const r = 24 + random() * 68
    const shade = Math.floor(118 + random() * 88)
    for (let ox = -1; ox <= 1; ox += 1) {
      for (let oy = -1; oy <= 1; oy += 1) {
        const cx = x + ox * size
        const cy = y + oy * size
        if (cx + r < 0 || cx - r > size || cy + r < 0 || cy - r > size) continue
        const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, r)
        grad.addColorStop(0, `rgba(${shade}, ${shade}, ${shade}, 0.16)`)
        grad.addColorStop(1, `rgba(${shade}, ${shade}, ${shade}, 0)`)
        ctx.fillStyle = grad
        ctx.beginPath()
        ctx.arc(cx, cy, r, 0, Math.PI * 2)
        ctx.fill()
      }
    }
  }

  ctx.lineCap = 'round'
  for (let i = 0; i < 140; i += 1) {
    const x = random() * size
    const y = random() * size
    const angle = random() * Math.PI * 2
    const len = 18 + random() * 64
    const shade = random() > 0.5 ? 205 : 108
    const dx = Math.cos(angle) * len
    const dy = Math.sin(angle) * len
    ctx.strokeStyle = `rgba(${shade}, ${shade}, ${shade}, ${0.045 + random() * 0.06})`
    ctx.lineWidth = 0.6 + random() * 1.1
    for (let ox = -1; ox <= 1; ox += 1) {
      for (let oy = -1; oy <= 1; oy += 1) {
        ctx.beginPath()
        ctx.moveTo(x + ox * size, y + oy * size)
        ctx.lineTo(x + ox * size + dx, y + oy * size + dy)
        ctx.stroke()
      }
    }
  }

  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.NoColorSpace
  texture.wrapS = THREE.RepeatWrapping
  texture.wrapT = THREE.RepeatWrapping
  texture.repeat.set(4, 4)
  return texture
}

/**
 * Draws luminous, airy moonlight-champagne-gold lettering onto a 2D canvas without heavy
 * dark extrusion outlines: Great Vibes / Cormorant Garamond + Ma Shan Zheng calligraphy.
 */
export function paintGreetingCanvas(canvas: HTMLCanvasElement, text: string, signature?: string) {
  const width = canvas.width
  const height = canvas.height
  const ctx = canvas.getContext('2d')!
  ctx.clearRect(0, 0, width, height)
  ctx.textBaseline = 'middle'

  const mainFontFamily = "'Great Vibes', 'Cormorant Garamond', 'Snell Roundhand', 'Apple Chancery', Georgia, serif"
  const toFontFamily = "'Cormorant Garamond', 'Palatino Linotype', Georgia, serif"
  const cjkFontFamily = "'Ma Shan Zheng', 'LXGW WenKai TC', 'STKaiti', 'KaiTi', Georgia, serif"

  let fontSize = signature ? 248 : 284
  do {
    ctx.font = `400 ${fontSize}px ${mainFontFamily}`
    fontSize -= 10
  } while (ctx.measureText(text).width > width * 0.86 && fontSize > 84)

  const mainY = signature ? height * 0.33 : height / 2 + 8

  const drawMoonlightChampagne = (
    str: string,
    font: string,
    x: number,
    y: number,
    align: CanvasTextAlign,
    bandHalfH: number,
  ) => {
    ctx.font = font
    ctx.textAlign = align

    const grad = ctx.createLinearGradient(0, y - bandHalfH, 0, y + bandHalfH)
    grad.addColorStop(0, '#fffef9')
    grad.addColorStop(0.54, '#fae8ba')
    grad.addColorStop(1, '#dfba63')

    ctx.fillStyle = grad
    // Outer soft champagne radiance + crisp inner glow
    ctx.shadowColor = 'rgba(255, 224, 148, 0.72)'
    ctx.shadowBlur = 28
    ctx.fillText(str, x, y)

    ctx.shadowColor = 'rgba(255, 244, 210, 0.85)'
    ctx.shadowBlur = 8
    ctx.fillText(str, x, y)

    // Ultra-delicate highlight edge
    ctx.shadowBlur = 0
    ctx.lineWidth = 1.15
    ctx.strokeStyle = 'rgba(255, 254, 246, 0.52)'
    ctx.strokeText(str, x, y)
  }

  ctx.font = `400 ${fontSize}px ${mainFontFamily}`
  const mainWidth = ctx.measureText(text).width
  drawMoonlightChampagne(text, `400 ${fontSize}px ${mainFontFamily}`, width / 2, mainY, 'center', fontSize * 0.44)

  if (signature) {
    const match = signature.match(/^([A-Za-z:\s]+)(.*)$/)
    const prefix = match ? match[1].trim() : ''
    const recipient = match ? match[2].trim() : signature
    const sigY = height * 0.73

    let toSize = 104
    let cjkSize = 118
    const targetMaxWidth = mainWidth * 0.56

    const measureRow = (tSize: number, cSize: number) => {
      ctx.font = `italic 500 ${tSize}px ${toFontFamily}`
      const pw = prefix ? ctx.measureText(prefix).width : 0
      ctx.font = `400 ${cSize}px ${cjkFontFamily}`
      let cw = 0
      for (const ch of recipient) cw += ctx.measureText(ch).width + 10
      if (recipient.length > 0) cw -= 10
      const g = prefix && recipient ? 26 : 0
      return { pw, cw, g, total: pw + g + cw }
    }

    let metrics = measureRow(toSize, cjkSize)
    while (metrics.total > targetMaxWidth && cjkSize > 68) {
      toSize -= 4
      cjkSize -= 5
      metrics = measureRow(toSize, cjkSize)
    }

    const startX = (width - metrics.total) / 2
    if (prefix) {
      drawMoonlightChampagne(prefix, `italic 500 ${toSize}px ${toFontFamily}`, startX, sigY + 2, 'left', toSize * 0.45)
    }

    if (recipient) {
      let cursorX = startX + metrics.pw + metrics.g
      ctx.font = `400 ${cjkSize}px ${cjkFontFamily}`
      for (const ch of recipient) {
        drawMoonlightChampagne(ch, `400 ${cjkSize}px ${cjkFontFamily}`, cursorX, sigY - 2, 'left', cjkSize * 0.48)
        cursorX += ctx.measureText(ch).width + 10
      }
    }

    // Two delicate champagne four-point sparkles flanking the signature
    const drawFourPointStar = (cx: number, cy: number, r: number) => {
      ctx.save()
      ctx.translate(cx, cy)
      ctx.fillStyle = 'rgba(255, 244, 206, 0.85)'
      ctx.shadowColor = 'rgba(255, 224, 148, 0.85)'
      ctx.shadowBlur = 12
      ctx.beginPath()
      for (let i = 0; i < 8; i += 1) {
        const ang = (i * Math.PI) / 4
        const rad = i % 2 === 0 ? r : r * 0.24
        const px = Math.cos(ang) * rad
        const py = Math.sin(ang) * rad
        if (i === 0) ctx.moveTo(px, py)
        else ctx.lineTo(px, py)
      }
      ctx.closePath()
      ctx.fill()
      ctx.restore()
    }

    const starPad = 48
    drawFourPointStar(startX - starPad, sigY, 13)
    drawFourPointStar(startX + metrics.total + starPad, sigY, 13)
  }
}

/** Airy moonlight-champagne-gold greeting texture; supports live redraw when webfonts arrive. */
export function greetingTexture(text: string, signature?: string) {
  const canvas = document.createElement('canvas')
  canvas.width = 2048
  canvas.height = signature ? 768 : 512
  paintGreetingCanvas(canvas, text, signature)

  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 4
  return texture
}

export type PaintingIntroAssets = {
  /** Opaque cleaned trees.jpg texture (legacy upper-left text seamlessly removed) for keepsake card. */
  cardTexture: THREE.CanvasTexture
  /** Transparent-background cutout trees.jpg texture for floating 2D intro draw-in. */
  cutoutTexture: THREE.CanvasTexture
  /** Sequential hand-draw order map (R channel 0..1: star -> canopy -> trunk -> ornaments). */
  revealMap: THREE.CanvasTexture
  /** Cleaned JPEG data URL for the optional keepsake inspection modal. */
  cleanedDataUrl: string
}

/**
 * Loads src/assets/trees.jpg onto an offscreen 1024x1024 canvas and produces:
 * 1. Seamless removal of legacy upper-left handwriting using mirrored right-edge pine strokes;
 * 2. Soft foreground alpha cutout so the hand-painted tree floats directly against the 3D starry sky;
 * 3. Layered sequential revealMap (top star -> canopy top-down -> trunk -> ornaments).
 */
export async function preparePaintingIntroAssets(imageUrl: string): Promise<PaintingIntroAssets> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image()
    el.crossOrigin = 'anonymous'
    el.onload = () => resolve(el)
    el.onerror = (err) => reject(err)
    el.src = imageUrl
  })

  const size = 1024
  const cleanCanvas = document.createElement('canvas')
  cleanCanvas.width = size
  cleanCanvas.height = size
  const ctx = cleanCanvas.getContext('2d', { willReadFrequently: true })!
  ctx.drawImage(img, 0, 0, size, size)

  // Step 1: Seamlessly cover legacy upper-left handwriting (x: 0..0.33, y: 0..0.368)
  const patchW = Math.round(size * 0.33)
  const patchH = Math.round(size * 0.368)
  const patchCanvas = document.createElement('canvas')
  patchCanvas.width = patchW
  patchCanvas.height = patchH
  const pCtx = patchCanvas.getContext('2d')!

  const srcX = Math.round(size * 0.74)
  const srcW = size - srcX
  pCtx.save()
  pCtx.translate(patchW, 0)
  pCtx.scale(-1, 1)
  pCtx.drawImage(cleanCanvas, srcX, 0, srcW, patchH, 0, 0, patchW, patchH)
  pCtx.restore()

  pCtx.globalCompositeOperation = 'destination-in'
  const maskX = pCtx.createLinearGradient(0, 0, patchW, 0)
  maskX.addColorStop(0, 'rgba(255,255,255,1)')
  maskX.addColorStop(0.84, 'rgba(255,255,255,1)')
  maskX.addColorStop(1, 'rgba(255,255,255,0)')
  pCtx.fillStyle = maskX
  pCtx.fillRect(0, 0, patchW, patchH)

  const maskY = pCtx.createLinearGradient(0, 0, 0, patchH)
  maskY.addColorStop(0, 'rgba(255,255,255,1)')
  maskY.addColorStop(0.86, 'rgba(255,255,255,1)')
  maskY.addColorStop(1, 'rgba(255,255,255,0)')
  pCtx.fillStyle = maskY
  pCtx.fillRect(0, 0, patchW, patchH)

  ctx.drawImage(patchCanvas, 0, 0)

  const random = mulberry32(0x72ee99)
  const strokePalette = ['#092512', '#0d2f18', '#11381d', '#143d1f', '#0b2b15']
  ctx.lineCap = 'round'
  for (let i = 0; i < 46; i += 1) {
    const y = random() * patchH * 0.96
    const x0 = -16 + random() * patchW * 0.45
    const len = patchW * (0.4 + random() * 0.52)
    const tilt = (random() - 0.5) * 10
    ctx.strokeStyle = strokePalette[Math.floor(random() * strokePalette.length)]
    ctx.globalAlpha = 0.14 + random() * 0.24
    ctx.lineWidth = 6 + random() * 14
    ctx.beginPath()
    ctx.moveTo(x0, y)
    ctx.lineTo(Math.min(patchW * 0.96, x0 + len), y + tilt)
    ctx.stroke()
  }
  ctx.globalAlpha = 1

  const cleanedDataUrl = cleanCanvas.toDataURL('image/jpeg', 0.92)
  const cardTexture = new THREE.CanvasTexture(cleanCanvas)
  cardTexture.colorSpace = THREE.SRGBColorSpace
  cardTexture.anisotropy = 4

  // Step 2 & 3: Build transparent cutout canvas + sequential hand-draw revealMap
  const srcData = ctx.getImageData(0, 0, size, size)
  const cutoutCanvas = document.createElement('canvas')
  cutoutCanvas.width = size
  cutoutCanvas.height = size
  const cutoutCtx = cutoutCanvas.getContext('2d')!
  const cutoutImg = cutoutCtx.createImageData(size, size)

  const revealCanvas = document.createElement('canvas')
  revealCanvas.width = size
  revealCanvas.height = size
  const revealCtx = revealCanvas.getContext('2d')!
  const revealImg = revealCtx.createImageData(size, size)

  const smoothstep = (e0: number, e1: number, x: number) => {
    const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)))
    return t * t * (3 - 2 * t)
  }

  for (let py = 0; py < size; py += 1) {
    const v = 1 - py / (size - 1) // 0 = bottom, 1 = top
    for (let px = 0; px < size; px += 1) {
      const u = px / (size - 1)
      const i = (py * size + px) * 4

      const r = srcData.data[i] / 255
      const g = srcData.data[i + 1] / 255
      const b = srcData.data[i + 2] / 255
      const luma = 0.299 * r + 0.587 * g + 0.114 * b

      // Reference dark emerald canvas background color ~(0.04, 0.19, 0.05)
      const bgDist = Math.hypot((r - 0.045) * 1.45, (g - 0.195) * 0.9, (b - 0.055) * 1.35)

      // Classify special painting features
      const isYellowStarArea = v > 0.77 && Math.abs(u - 0.505) < 0.2 && r > 0.36 && g > 0.36 && (r + g) > b * 2.5
      const isWarmOrnament = (r > 0.42 && r > g * 1.2) || (r > 0.58 && g > 0.54 && b < 0.42 && v <= 0.77)
      const isCobaltShadow = b > 0.2 && b > r * 1.05
      const isSageFoliage = luma > 0.21 || (b > 0.15 && g > 0.24)
      const isTrunkArea = v < 0.17 && v > 0.025 && Math.abs(u - 0.51) < 0.23 && bgDist > 0.095

      // Spatial tree-cone prior keeps deep shadow boughs inside the silhouette solid
      const coneHalfW = v > 0.1 && v < 0.84 ? 0.08 + (1 - (v - 0.1) / 0.74) * 0.37 : 0
      const inCone = coneHalfW > 0 && Math.abs(u - 0.5) < coneHalfW

      let alpha = 0
      if (isYellowStarArea || isWarmOrnament || isCobaltShadow || isSageFoliage) {
        alpha = smoothstep(0.08, 0.22, bgDist)
      } else if (isTrunkArea) {
        alpha = smoothstep(0.07, 0.18, bgDist)
      } else if (inCone) {
        // Keep dark spruce shadows inside the canopy while removing pure flat background outside
        alpha = smoothstep(0.095, 0.21, bgDist)
      } else {
        alpha = smoothstep(0.17, 0.32, bgDist)
      }

      // Softly fade very edges of the square image so zero rectangular seam can appear
      const borderFade =
        smoothstep(0.0, 0.04, u) *
        smoothstep(0.0, 0.04, 1 - u) *
        smoothstep(0.0, 0.025, v) *
        smoothstep(0.0, 0.025, 1 - v)
      alpha *= borderFade

      cutoutImg.data[i] = srcData.data[i]
      cutoutImg.data[i + 1] = srcData.data[i + 1]
      cutoutImg.data[i + 2] = srcData.data[i + 2]
      cutoutImg.data[i + 3] = Math.round(alpha * 255)

      // Compute layered sequential draw order [0.0 .. 1.0]
      let order = 0.5
      if (isYellowStarArea) {
        const starDist = Math.hypot(u - 0.505, v - 0.885)
        order = 0.02 + Math.min(0.15, starDist * 0.82)
      } else if (isWarmOrnament) {
        // Group ornaments into local spatial cells so each painted bauble pops on cleanly as a whole
        const cellX = Math.floor(u * 14)
        const cellY = Math.floor(v * 14)
        const hash = Math.sin(cellX * 127.1 + cellY * 311.7) * 43758.5453
        const cellRand = hash - Math.floor(hash)
        order = 0.78 + (1 - v) * 0.11 + cellRand * 0.09
      } else if (v < 0.14) {
        order = 0.68 + (0.14 - v) * 0.65
      } else {
        // Top-to-bottom painterly tier sweep with gentle horizontal brushstroke wave
        const topDown = Math.max(0, Math.min(1, (0.82 - v) / 0.7))
        const brushWave = (Math.sin(u * 18 + v * 26) * 0.5 + 0.5) * 0.045
        const sweepX = (Math.sin(v * 42) > 0 ? u : 1 - u) * 0.045
        order = 0.18 + Math.min(0.49, topDown * 0.44 + brushWave + sweepX)
      }

      const rv = Math.round(Math.max(0, Math.min(1, order)) * 255)
      revealImg.data[i] = rv
      revealImg.data[i + 1] = rv
      revealImg.data[i + 2] = rv
      revealImg.data[i + 3] = 255
    }
  }

  cutoutCtx.putImageData(cutoutImg, 0, 0)
  revealCtx.putImageData(revealImg, 0, 0)

  const cutoutTexture = new THREE.CanvasTexture(cutoutCanvas)
  cutoutTexture.colorSpace = THREE.SRGBColorSpace
  cutoutTexture.anisotropy = 4

  const revealMap = new THREE.CanvasTexture(revealCanvas)
  revealMap.colorSpace = THREE.NoColorSpace
  revealMap.generateMipmaps = true
  revealMap.minFilter = THREE.LinearMipmapLinearFilter
  revealMap.magFilter = THREE.LinearFilter

  return {
    cardTexture,
    cutoutTexture,
    revealMap,
    cleanedDataUrl,
  }
}
