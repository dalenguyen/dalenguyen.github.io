// 3D scene for the dns-reach widget: laptop, router, Mac mini (Pi-hole) and
// internet, drawn in the style of "Homelab, Hands On". A packet follows the
// path a DNS query takes for each setup. Browser-only: three.js is loaded
// with a dynamic import, so it never reaches SSR or other pages.

import type {
  BufferAttribute,
  BufferGeometry,
  CatmullRomCurve3,
  Material,
  MeshBasicMaterial,
  MeshToonMaterial,
  Object3D,
  Vector3,
} from 'three'

export type SetupKey = 'normal' | 'vpn' | 'doh' | 'security'

export interface Outcome {
  screen: string
  tone: 'ok' | 'bad' | 'idle'
}

export interface DnsScene {
  play(setup: SetupKey, ad: boolean, done: (o: Outcome) => void): void
  setSetup(setup: SetupKey): void
  dispose(): void
}

export async function createDnsScene(stage: HTMLElement): Promise<DnsScene> {
  const THREE = await import('three')
  const { LineSegments2 } = await import('three/addons/lines/LineSegments2.js')
  const { LineSegmentsGeometry } = await import('three/addons/lines/LineSegmentsGeometry.js')
  const { LineMaterial } = await import('three/addons/lines/LineMaterial.js')
  const { mergeVertices } = await import('three/addons/utils/BufferGeometryUtils.js')
  type V3 = Vector3
  type Obj = Object3D

  const INK = 0x14213a
  const C = {
    white: 0xf7f7f2, grey: 0xb9c0c6, silver: 0xd5dade, dark: 0x39445a, black: 0x1f2a40,
    orange: 0xff6a2b, yellow: 0xffc62e, blue: 0x2457d6, red: 0xe23d3d, green: 0x25b36b,
    sea: 0x4aa3df, off: 0x5b6577,
  }
  const disposables: { dispose(): void }[] = []
  const keep = <T extends { dispose(): void }>(x: T) => (disposables.push(x), x)

  const ramp = keep(new THREE.DataTexture(new Uint8Array([150, 205, 255]), 3, 1, THREE.RedFormat))
  ramp.needsUpdate = true
  const paints = new Map<number, MeshToonMaterial>()
  const paint = (color: number) => {
    if (!paints.has(color)) paints.set(color, keep(new THREE.MeshToonMaterial({ color, gradientMap: ramp })))
    return paints.get(color)!
  }
  const lineMat = keep(new LineMaterial({ color: INK, linewidth: 2 }))
  const hullMat = keep(new THREE.MeshBasicMaterial({ color: INK, side: THREE.BackSide }))

  // A shape with ink lines: hard edges as lines, the silhouette as a larger shell behind it.
  function inked(geo: BufferGeometry, color: number, edges = true, shell = 0.035) {
    keep(geo)
    const mesh = new THREE.Mesh(geo, paint(color))
    let hull: BufferGeometry = geo.clone()
    hull.deleteAttribute('normal')
    hull.deleteAttribute('uv')
    hull = keep(mergeVertices(hull, 1e-3))
    hull.computeVertexNormals()
    const p = hull.attributes['position'] as BufferAttribute, n = hull.attributes['normal'] as BufferAttribute
    for (let i = 0; i < p.count; i++) {
      p.setXYZ(i, p.getX(i) + n.getX(i) * shell, p.getY(i) + n.getY(i) * shell, p.getZ(i) + n.getZ(i) * shell)
    }
    mesh.add(new THREE.Mesh(hull, hullMat))
    if (edges) {
      const eg = keep(new LineSegmentsGeometry().fromEdgesGeometry(keep(new THREE.EdgesGeometry(geo, 35))))
      mesh.add(new LineSegments2(eg, lineMat))
    }
    return mesh
  }
  const at = <T extends Obj>(o: T, x: number, y: number, z: number) => (o.position.set(x, y, z), o)

  // Box with rounded vertical corners. y is the bottom.
  function box(w: number, h: number, d: number, color: number, x = 0, y = 0, z = 0, r = 0.14) {
    const s = new THREE.Shape(), a = w / 2, b = d / 2
    r = Math.min(r, a * 0.9, b * 0.9)
    s.moveTo(-a + r, -b).lineTo(a - r, -b).quadraticCurveTo(a, -b, a, -b + r).lineTo(a, b - r)
      .quadraticCurveTo(a, b, a - r, b).lineTo(-a + r, b).quadraticCurveTo(-a, b, -a, b - r)
      .lineTo(-a, -b + r).quadraticCurveTo(-a, -b, -a + r, -b)
    const g = new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: false, curveSegments: 5 })
    g.rotateX(-Math.PI / 2)
    return at(inked(g, color), x, y, z)
  }
  const rod = (r: number, h: number, color: number, x: number, y: number, z: number) =>
    at(inked(new THREE.CylinderGeometry(r, r, h, 24), color), x, y + h / 2, z)
  const plate = (w: number, h: number, color: number, x: number, y: number, z: number) =>
    at(new THREE.Mesh(keep(new THREE.PlaneGeometry(w, h)), keep(new THREE.MeshBasicMaterial({ color }))), x, y, z)
  const flat = <T extends Obj>(o: T) => ((o.rotation.x = -Math.PI / 2), o)

  function textPlane(w: number, h: number, draw: (x: CanvasRenderingContext2D, W: number, H: number, ...a: string[]) => void) {
    const c = document.createElement('canvas')
    c.width = 512
    c.height = Math.round((512 * h) / w)
    const tex = keep(new THREE.CanvasTexture(c))
    tex.colorSpace = THREE.SRGBColorSpace
    tex.anisotropy = 8
    const m = new THREE.Mesh(keep(new THREE.PlaneGeometry(w, h)), keep(new THREE.MeshBasicMaterial({ map: tex, transparent: true })))
    const redraw = (...a: string[]) => {
      const x = c.getContext('2d')!
      x.clearRect(0, 0, c.width, c.height)
      draw(x, c.width, c.height, ...a)
      tex.needsUpdate = true
    }
    return { mesh: m, redraw }
  }
  const FONT = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
  const word = (w: number, h: number, text: string, color = '#14213a') => {
    const t = textPlane(w, h, (x, W, H) => {
      x.fillStyle = color
      x.font = `800 ${H * 0.72}px ${FONT}`
      x.textAlign = 'center'
      x.textBaseline = 'middle'
      x.fillText(text, W / 2, H / 2, W)
    })
    t.redraw()
    return t.mesh
  }

  // --- Parts --------------------------------------------------------------
  type Port = { p: [number, number, number]; n: [number, number, number] }
  const world = new THREE.Group()

  const laptop = new THREE.Group()
  laptop.add(box(2.9, 0.18, 1.9, C.grey, 0, 0.02, 0))
  for (let r = 0; r < 4; r++) for (let c = 0; c < 10; c++) laptop.add(flat(plate(0.19, 0.15, C.dark, -1.08 + c * 0.24, 0.205, -0.55 + r * 0.22)))
  laptop.add(flat(plate(0.8, 0.45, C.white, 0, 0.205, 0.62)))
  const lid = new THREE.Group()
  lid.add(box(2.9, 1.9, 0.12, C.dark, 0, 0, 0, 0.05))
  const screen = textPlane(2.66, 1.66, (x, W, H, text, tone) => {
    x.fillStyle = ({ ok: '#25b36b', bad: '#e23d3d', idle: '#dfeaf2' } as Record<string, string>)[tone]
    x.fillRect(0, 0, W, H)
    x.fillStyle = tone === 'idle' ? '#14213a' : '#fff'
    x.textAlign = 'center'
    x.textBaseline = 'middle'
    const lines = text.split('\n')
    lines.forEach((l, i) => {
      x.font = `${i ? 600 : 800} ${i ? 44 : 58}px ${FONT}`
      x.fillText(l, W / 2, H / 2 + (i - (lines.length - 1) / 2) * 70, W - 40)
    })
  })
  screen.mesh.position.set(0, 0.95, 0.07)
  lid.add(screen.mesh)
  lid.position.set(0, 0.2, -0.9)
  lid.rotation.x = -0.22
  laptop.add(lid)
  at(laptop, -5.2, 0, 0.4)
  const laptopPort: Port = { p: [1.45, 0.12, 0.2], n: [1, 0, 0] }

  const router = new THREE.Group()
  router.add(box(2.7, 0.6, 1.6, C.white, 0, 0.08), box(2.5, 0.1, 1.4, C.dark))
  for (const x of [-1.05, 1.05]) {
    const a = rod(0.07, 1.7, C.dark, x, 0.68, -0.6)
    a.rotation.z = -x * 0.14
    router.add(a)
  }
  router.add(at(flat(word(1.3, 0.34, 'ROUTER')), 0, 0.69, -0.05))
  at(router, -1, 0, 0)
  const routerPorts: Record<'left' | 'front' | 'right', Port> = {
    left: { p: [-1.35, 0.35, 0.2], n: [-1, 0, 0] },
    front: { p: [0.4, 0.35, 0.8], n: [0, 0, 1] },
    right: { p: [1.35, 0.35, -0.2], n: [1, 0, 0] },
  }

  // The 2012 Mac mini: a flat, square aluminium box.
  const mini = new THREE.Group()
  mini.add(box(2.3, 0.42, 2.3, C.silver, 0, 0.06, 0, 0.45), box(2.1, 0.08, 2.1, C.dark, 0, 0, 0, 0.4))
  const miniLed = plate(0.14, 0.06, C.off, 0.85, 0.22, 1.16)
  mini.add(miniLed, at(flat(word(1.7, 0.4, 'PI-HOLE')), 0, 0.49, 0.05))
  at(mini, 0.6, 0, 3.9)
  const miniPort: Port = { p: [0, 0.25, -1.16], n: [0, 0, -1] }

  const globe = new THREE.Group()
  globe.add(rod(0.85, 0.3, C.dark, 0, 0, 0), rod(0.13, 0.6, C.grey, 0, 0.3, 0))
  const ball = at(inked(new THREE.SphereGeometry(1.15, 32, 20), C.sea, false), 0, 1.95, 0)
  const ringGeo = keep(new THREE.TorusGeometry(1.16, 0.022, 6, 48))
  const ringMat = keep(new THREE.MeshBasicMaterial({ color: INK }))
  for (const r of [0, Math.PI / 3, -Math.PI / 3, Math.PI / 2]) {
    const t = new THREE.Mesh(ringGeo, ringMat)
    t.rotation.set(r === Math.PI / 2 ? r : 0, r === Math.PI / 2 ? 0 : r, 0)
    ball.add(t)
  }
  globe.add(ball)
  at(globe, 4.6, 0, -0.6)
  const globePort: Port = { p: [-0.85, 0.15, 0], n: [-1, 0, 0] }

  world.add(laptop, router, mini, globe)

  // --- Cables ---------------------------------------------------------------
  const end = (g: Obj, port: Port) => ({ p: new THREE.Vector3(...port.p).add(g.position), n: new THREE.Vector3(...port.n) })
  function cable(a: ReturnType<typeof end>, b: ReturnType<typeof end>, color: number) {
    const y = 0.09
    const out = (e: typeof a, d: number, h?: number) => {
      const v = e.p.clone().addScaledVector(e.n, d)
      v.y = h ?? v.y
      return v
    }
    const curve = new THREE.CatmullRomCurve3([a.p, out(a, 0.4), out(a, 0.85, y), out(b, 0.85, y), out(b, 0.4), b.p], false, 'catmullrom', 0.3)
    world.add(inked(new THREE.TubeGeometry(curve, 90, 0.085, 10), color, false, 0.03))
    return curve
  }
  const cables = {
    lan: cable(end(laptop, laptopPort), end(router, routerPorts.left), C.blue),
    pihole: cable(end(router, routerPorts.front), end(mini, miniPort), C.yellow),
    wan: cable(end(router, routerPorts.right), end(globe, globePort), C.white),
  }

  // Security software: a wall on the laptop's own cable. Shown only for that setup.
  const SHIELD_AT = 0.5
  const shield = new THREE.Group()
  shield.add(box(0.22, 1.0, 1.3, C.red, 0, 0, 0, 0.08), at(flat(word(1.9, 0.44, 'SECURITY', '#e23d3d')), 0.1, 0.03, 1.35))
  shield.position.copy(cables.lan.getPointAt(SHIELD_AT) as V3)
  shield.position.y = 0
  shield.visible = false
  world.add(shield)

  // --- Renderer, camera, light -------------------------------------------------
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
  const canvas = renderer.domElement
  canvas.setAttribute('role', 'img')
  canvas.setAttribute('aria-label', '3D view: laptop, router, Mac mini running Pi-hole, and the internet. A packet shows where the DNS query goes.')
  stage.prepend(canvas)

  const scene = new THREE.Scene()
  scene.add(new THREE.HemisphereLight(0xffffff, 0xcfe0ee, 1.7))
  const sun = new THREE.DirectionalLight(0xffffff, 2.2)
  sun.position.set(-7, 14, 9)
  scene.add(sun)
  const grid = new THREE.GridHelper(40, 40, 0xffffff, 0xffffff)
  const gridMat = grid.material as Material
  gridMat.transparent = true
  gridMat.opacity = 0.35
  grid.position.y = -0.01
  keep(grid.geometry)
  keep(gridMat)
  scene.add(grid, world)

  const packet = inked(new THREE.BoxGeometry(0.46, 0.34, 0.46), C.orange)
  packet.material = paint(C.orange)
  packet.visible = false
  scene.add(packet)

  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200)
  const view = new THREE.Vector3(0.42, 0.72, 1).normalize()
  const center = new THREE.Vector3(-0.2, 1.9, 1.5)
  camera.position.copy(center).addScaledVector(view, 40)
  camera.lookAt(center)

  function fit() {
    const w = stage.clientWidth, h = stage.clientHeight
    if (!w || !h) return
    renderer.setSize(w, h, false)
    lineMat.resolution.set(w, h)
    const halfW = 7.4, halfH = Math.max(3.6, (halfW * h) / w)
    const hw = (halfH * w) / h
    Object.assign(camera, { left: -hw, right: hw, top: halfH, bottom: -halfH })
    camera.updateProjectionMatrix()
    dirty = true
  }

  // --- Animation ---------------------------------------------------------------
  type Leg = { curve: CatmullRomCurve3; back?: boolean; to?: number; color: number; onEnd?: () => void }
  const LEG_MS = 750
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  let legs: Leg[] = [], legStart = 0, finish: (() => void) | undefined
  let dirty = true, visible = true, raf = 0, last = 0

  function setLed(color: number) {
    ;(miniLed.material as MeshBasicMaterial).color.set(color)
  }

  function frame(now: number) {
    raf = requestAnimationFrame(frame)
    if (!visible) return
    const dt = last ? now - last : 0
    last = now
    if (!reduced) {
      ball.rotation.y += dt * 0.00025
      dirty = true
    }
    if (legs.length) {
      const leg = legs[0]
      const t = Math.max(0, Math.min(1, (now - legStart) / LEG_MS))
      const u = (leg.back ? 1 - t : t) * (leg.to ?? 1)
      packet.position.copy(leg.curve.getPointAt(u) as V3)
      packet.position.y += 0.3
      packet.material = paint(leg.color)
      packet.visible = true
      if (t >= 1) {
        legs.shift()
        leg.onEnd?.()
        legStart = now
        if (!legs.length) {
          packet.visible = false
          finish?.()
        }
      }
      dirty = true
    }
    if (dirty) {
      renderer.render(scene, camera)
      dirty = false
    }
  }

  const io = new IntersectionObserver(([e]) => (visible = e.isIntersecting))
  io.observe(stage)
  const ro = new ResizeObserver(fit)
  ro.observe(stage)
  screen.redraw('Ready', 'idle')
  setLed(C.off)
  fit()
  raf = requestAnimationFrame(frame)

  return {
    setSetup(setup) {
      shield.visible = setup === 'security'
      screen.redraw('Ready', 'idle')
      setLed(C.off)
      dirty = true
    },
    play(setup, ad, done) {
      shield.visible = setup === 'security'
      const domain = ad ? 'doubleclick.net' : 'github.com'
      const ask = C.orange, reply = C.green, refuse = C.red, tunnel = C.blue
      screen.redraw(`${domain}?`, 'idle')
      setLed(C.off)
      let out: Outcome
      const flash = (c: number) => () => setLed(c)
      if (setup === 'normal' && ad) {
        legs = [
          { curve: cables.lan, color: ask },
          { curve: cables.pihole, color: ask, onEnd: flash(C.red) },
          { curve: cables.pihole, back: true, color: refuse },
          { curve: cables.lan, back: true, color: refuse },
        ]
        out = { screen: '0.0.0.0\nblocked by Pi-hole', tone: 'ok' }
      } else if (setup === 'normal') {
        legs = [
          { curve: cables.lan, color: ask },
          { curve: cables.pihole, color: ask, onEnd: flash(C.green) },
          { curve: cables.pihole, back: true, color: ask },
          { curve: cables.wan, color: ask },
          { curve: cables.wan, back: true, color: reply },
          { curve: cables.pihole, color: reply },
          { curve: cables.pihole, back: true, color: reply },
          { curve: cables.lan, back: true, color: reply },
        ]
        out = { screen: '140.82.112.4\nanswered by Pi-hole', tone: 'ok' }
      } else if (setup === 'security') {
        legs = [
          { curve: cables.lan, to: SHIELD_AT, color: ask },
          { curve: cables.lan, to: SHIELD_AT, back: true, color: refuse },
        ]
        out = { screen: 'Answered locally\nPi-hole never asked', tone: 'bad' }
      } else {
        legs = [
          { curve: cables.lan, color: tunnel },
          { curve: cables.wan, color: tunnel },
          { curve: cables.wan, back: true, color: tunnel },
          { curve: cables.lan, back: true, color: tunnel },
        ]
        out = ad
          ? { screen: 'Ad loaded\nPi-hole skipped', tone: 'bad' }
          : { screen: '140.82.112.4\nPi-hole skipped', tone: 'bad' }
      }
      finish = () => {
        screen.redraw(out.screen, out.tone)
        dirty = true
        done(out)
      }
      if (reduced) {
        // No travel: run each leg's side effect, then show the result.
        legs.forEach((l) => l.onEnd?.())
        legs = []
        finish()
      }
      legStart = performance.now()
      dirty = true
    },
    dispose() {
      cancelAnimationFrame(raf)
      io.disconnect()
      ro.disconnect()
      disposables.forEach((d) => d.dispose())
      renderer.dispose()
      canvas.remove()
    },
  }
}
