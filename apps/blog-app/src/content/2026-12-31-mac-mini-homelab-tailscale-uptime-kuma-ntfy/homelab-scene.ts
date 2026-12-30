// 3D scene shared by the three widgets in part 2: a phone on cellular, a cell
// tower, the internet, and the home (router, Mac mini, Pi-hole container).
// Each widget plays its own story in it: where the DNS query goes, how SNAT
// changes the source address, and whether an alert reaches the phone.
// Browser-only: three.js is loaded with a dynamic import, so it never reaches
// SSR or other pages. Style ported from part 1's dns-scene.ts.

import type {
  BufferAttribute,
  BufferGeometry,
  CatmullRomCurve3,
  Material,
  Mesh,
  MeshBasicMaterial,
  MeshToonMaterial,
  Object3D,
  Vector3,
} from 'three'

export type RouteKey = 'tailscale-ip' | 'no-route' | 'route'
export type FailKey = 'pihole' | 'internet' | 'router' | 'server'

export interface Outcome {
  screen: string
  tone: 'ok' | 'bad' | 'alert' | 'idle'
}

export interface HomelabScene {
  route(key: RouteKey, done: (o: Outcome) => void): void
  snat(on: boolean, done: (o: Outcome) => void): void
  failure(key: FailKey, done: (o: Outcome) => void): void
  setFailure(key: FailKey | null): void
  reset(): void
  dispose(): void
}

export async function createHomelabScene(stage: HTMLElement, label: string): Promise<HomelabScene> {
  const THREE = await import('three')
  const { LineSegments2 } = await import('three/addons/lines/LineSegments2.js')
  const { LineSegmentsGeometry } = await import('three/addons/lines/LineSegmentsGeometry.js')
  const { LineMaterial } = await import('three/addons/lines/LineMaterial.js')
  const { mergeVertices } = await import('three/addons/utils/BufferGeometryUtils.js')
  type V3 = Vector3
  type Obj = Object3D

  const INK = 0x14213a
  const C = {
    white: 0xf7f7f2, grey: 0xb9c0c6, silver: 0xd5dade, dark: 0x39445a,
    orange: 0xff6a2b, yellow: 0xffc62e, blue: 0x2457d6, red: 0xe23d3d, green: 0x25b36b,
    sea: 0x4aa3df, docker: 0x2496ed, off: 0x5b6577, dead: 0x8a929c, home: 0xe4edf4,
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

  function roundRect(w: number, d: number, r: number) {
    const s = new THREE.Shape(), a = w / 2, b = d / 2
    r = Math.min(r, a * 0.9, b * 0.9)
    s.moveTo(-a + r, -b).lineTo(a - r, -b).quadraticCurveTo(a, -b, a, -b + r).lineTo(a, b - r)
      .quadraticCurveTo(a, b, a - r, b).lineTo(-a + r, b).quadraticCurveTo(-a, b, -a, b - r)
      .lineTo(-a, -b + r).quadraticCurveTo(-a, -b, -a + r, -b)
    return s
  }
  // Box with rounded vertical corners. y is the bottom.
  function box(w: number, h: number, d: number, color: number, x = 0, y = 0, z = 0, r = 0.14) {
    const g = new THREE.ExtrudeGeometry(roundRect(w, d, r), { depth: h, bevelEnabled: false, curveSegments: 5 })
    g.rotateX(-Math.PI / 2)
    return at(inked(g, color), x, y, z)
  }
  const rod = (r: number, h: number, color: number, x: number, y: number, z: number, top = r) =>
    at(inked(new THREE.CylinderGeometry(top, r, h, 24), color), x, y + h / 2, z)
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

  // Home: a flat floor under the router, the Mac mini and Pi-hole.
  const floor = flat(new THREE.Mesh(keep(new THREE.ShapeGeometry(roundRect(7.4, 6.2, 0.5))), keep(new THREE.MeshBasicMaterial({ color: C.home }))))
  at(floor, -2.5, 0.005, 1.5)
  world.add(floor, at(flat(word(1.6, 0.42, 'HOME', '#6b7a8c')), -5.3, 0.01, -1.15))

  const router = new THREE.Group()
  const routerBody = box(2.7, 0.6, 1.6, C.white, 0, 0.08)
  router.add(routerBody, box(2.5, 0.1, 1.4, C.dark))
  for (const x of [-1.05, 1.05]) {
    const a = rod(0.07, 1.7, C.dark, x, 0.68, -0.6)
    a.rotation.z = -x * 0.14
    router.add(a)
  }
  router.add(at(flat(word(1.3, 0.34, 'ROUTER')), 0, 0.69, -0.05))
  at(router, -1.1, 0, -0.3)
  const routerPorts: Record<'front' | 'right', Port> = {
    front: { p: [-0.5, 0.35, 0.8], n: [0, 0, 1] },
    right: { p: [1.35, 0.35, -0.2], n: [1, 0, 0] },
  }

  // The 2012 Mac mini: a flat, square aluminium box. Runs Tailscale and Uptime Kuma.
  const mini = new THREE.Group()
  const miniBody = box(2.3, 0.42, 2.3, C.silver, 0, 0.06, 0, 0.45)
  mini.add(miniBody, box(2.1, 0.08, 2.1, C.dark, 0, 0, 0, 0.4))
  const miniLed = plate(0.14, 0.06, C.off, 0.85, 0.22, 1.16)
  mini.add(miniLed, at(flat(word(1.9, 0.4, 'MAC MINI')), 0, 0.49, 0.05))
  at(mini, -1.6, 0, 2.9)
  const miniPorts: Record<'back' | 'left', Port> = {
    back: { p: [0, 0.25, -1.16], n: [0, 0, -1] },
    left: { p: [-1.16, 0.25, 0.2], n: [-1, 0, 0] },
  }

  // Pi-hole runs in a Docker container on the Mac mini.
  const pihole = new THREE.Group()
  const piholeBody = box(1.5, 0.8, 1.3, C.docker, 0, 0, 0, 0.12)
  pihole.add(piholeBody, at(flat(word(1.4, 0.36, 'PI-HOLE', '#ffffff')), 0, 0.81, 0.05))
  at(pihole, -4.7, 0, 3.1)
  const piholePort: Port = { p: [0.75, 0.3, 0], n: [1, 0, 0] }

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
  at(globe, 2.9, 0, -1.2)
  const globePorts: Record<'left' | 'right', Port> = {
    left: { p: [-0.85, 0.15, 0], n: [-1, 0, 0] },
    right: { p: [0.85, 0.15, 0], n: [1, 0, 0] },
  }

  // Cell tower: a tapered mast with three antenna panels.
  const tower = new THREE.Group()
  tower.add(rod(0.5, 0.2, C.dark, 0, 0, 0), rod(0.24, 2.7, C.grey, 0, 0.2, 0, 0.08))
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2
    tower.add(box(0.16, 0.6, 0.26, C.white, Math.cos(a) * 0.2, 2.3, Math.sin(a) * 0.2, 0.04))
  }
  at(tower, 6.0, 0, 0.2)
  const towerPorts: Record<'left' | 'front', Port> = {
    left: { p: [-0.5, 0.1, 0], n: [-1, 0, 0] },
    front: { p: [0, 0.1, 0.5], n: [0, 0, 1] },
  }
  const towerTop = new THREE.Vector3(6.0, 2.75, 0.2)

  // A stranger on the cellular network that happens to have the same private address.
  const stranger = new THREE.Group()
  stranger.add(box(1.7, 0.55, 1.2, C.grey, 0, 0, 0, 0.12), at(flat(word(1.6, 0.3, '192.168.1.50 ?')), 0, 0.56, 0.05))
  at(stranger, 3.4, 0, 2.7)
  const strangerPort: Port = { p: [0.85, 0.25, 0], n: [1, 0, 0] }

  // The phone leans back so its screen faces the camera.
  const phone = new THREE.Group()
  phone.add(box(1.5, 2.6, 0.18, C.dark, 0, 0, 0, 0.16))
  const screen = textPlane(1.3, 2.3, (x, W, H, text, tone) => {
    x.fillStyle = ({ ok: '#25b36b', bad: '#e23d3d', alert: '#ffc62e', idle: '#dfeaf2' } as Record<string, string>)[tone]
    x.fillRect(0, 0, W, H)
    x.fillStyle = tone === 'idle' || tone === 'alert' ? '#14213a' : '#fff'
    x.textAlign = 'center'
    x.textBaseline = 'middle'
    const lines = text.split('\n')
    lines.forEach((l, i) => {
      x.font = `${i ? 600 : 800} ${i ? 60 : 76}px ${FONT}`
      x.fillText(l, W / 2, H / 2 + (i - (lines.length - 1) / 2) * 96, W - 30)
    })
  })
  screen.mesh.position.set(0, 1.3, 0.095)
  phone.add(screen.mesh)
  at(phone, 8.0, 0, 2.6)
  phone.rotation.set(-0.75, -0.2, 0, 'YXZ')
  phone.updateMatrixWorld(true)
  const phoneTop = phone.localToWorld(new THREE.Vector3(0, 2.6, 0))

  world.add(router, mini, pihole, globe, tower, stranger, phone)

  // --- Cables ---------------------------------------------------------------
  const end = (g: Obj, port: Port) => ({ p: new THREE.Vector3(...port.p).add(g.position), n: new THREE.Vector3(...port.n) })
  type End = ReturnType<typeof end>
  const cableMeshes: Record<string, Mesh> = {}
  function cable(name: string, a: End, b: End, color: number) {
    const y = 0.09
    const out = (e: End, d: number, h?: number) => {
      const v = e.p.clone().addScaledVector(e.n, d)
      v.y = h ?? v.y
      return v
    }
    const curve = new THREE.CatmullRomCurve3([a.p, out(a, 0.4), out(a, 0.85, y), out(b, 0.85, y), out(b, 0.4), b.p], false, 'catmullrom', 0.3)
    const m = inked(new THREE.TubeGeometry(curve, 90, 0.085, 10), color, false, 0.03)
    cableMeshes[name] = m
    world.add(m)
    return curve
  }
  // Every curve runs in the direction of a DNS query from the phone.
  const cables = {
    cell: cable('cell', end(tower, towerPorts.left), end(globe, globePorts.right), C.white),
    wan: cable('wan', end(globe, globePorts.left), end(router, routerPorts.right), C.white),
    lan: cable('lan', end(router, routerPorts.front), end(mini, miniPorts.back), C.yellow),
    docker: cable('docker', end(mini, miniPorts.left), end(pihole, piholePort), C.docker),
    stray: cable('stray', end(tower, towerPorts.front), end(stranger, strangerPort), C.white),
  }
  // Radio: a dotted arc from the phone to the tower top.
  const radio = new THREE.CatmullRomCurve3([phoneTop, new THREE.Vector3(7.3, 3.7, 0.9), towerTop])
  const dotGeo = keep(new THREE.SphereGeometry(0.06, 8, 6))
  const dotMat = keep(new THREE.MeshBasicMaterial({ color: INK }))
  for (let i = 1; i < 12; i++) world.add(at(new THREE.Mesh(dotGeo, dotMat), ...(radio.getPointAt(i / 12) as V3).toArray()))

  // --- Renderer, camera, light -------------------------------------------------
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
  const canvas = renderer.domElement
  canvas.setAttribute('role', 'img')
  canvas.setAttribute('aria-label', label)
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
  packet.visible = false
  scene.add(packet)

  // A tag that rides above the packet and shows its source address (SNAT story).
  const tag = textPlane(3.0, 0.62, (x, W, H, text, color) => {
    x.fillStyle = color
    x.beginPath()
    x.roundRect(4, 4, W - 8, H - 8, 18)
    x.fill()
    x.lineWidth = 6
    x.strokeStyle = '#14213a'
    x.stroke()
    x.fillStyle = '#fff'
    x.font = `800 ${H * 0.46}px ui-monospace, SFMono-Regular, Menlo, monospace`
    x.textAlign = 'center'
    x.textBaseline = 'middle'
    x.fillText(text, W / 2, H / 2 + 2, W - 30)
  })
  tag.mesh.visible = false
  scene.add(tag.mesh)

  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200)
  const view = new THREE.Vector3(0.3, 0.75, 1).normalize()
  const center = new THREE.Vector3(1.6, 1.3, 1.4)
  camera.position.copy(center).addScaledVector(view, 40)
  camera.lookAt(center)
  tag.mesh.quaternion.copy(camera.quaternion)

  function fit() {
    const w = stage.clientWidth, h = stage.clientHeight
    if (!w || !h) return
    renderer.setSize(w, h, false)
    lineMat.resolution.set(w, h)
    const halfW = 7.6, halfH = Math.max(3.9, (halfW * h) / w)
    const hw = (halfH * w) / h
    Object.assign(camera, { left: -hw, right: hw, top: halfH, bottom: -halfH })
    camera.updateProjectionMatrix()
    dirty = true
  }

  // --- Animation ---------------------------------------------------------------
  // A leg moves the packet along a curve from u=from to u=to.
  type Leg = { curve: CatmullRomCurve3; from?: number; to?: number; ms?: number; color: number; tag?: [string, string]; onEnd?: () => void }
  const fwd = (curve: CatmullRomCurve3, color: number, extra: Partial<Leg> = {}): Leg => ({ curve, color, ...extra })
  const back = (curve: CatmullRomCurve3, color: number, extra: Partial<Leg> = {}): Leg => ({ curve, color, from: 1, to: 0, ...extra })
  const LEG_MS = 520
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  let legs: Leg[] = [], legStart = 0, finish: (() => void) | undefined
  let dirty = true, visible = true, raf = 0, last = 0

  const setLed = (color: number) => (miniLed.material as MeshBasicMaterial).color.set(color)
  const flash = (color: number) => () => setLed(color)

  function frame(now: number) {
    raf = requestAnimationFrame(frame)
    if (!visible) return
    const dt = last ? now - last : 0
    last = now
    if (!reduced && !broken.has('internet')) {
      ball.rotation.y += dt * 0.00025
      dirty = true
    }
    if (legs.length) {
      const leg = legs[0]
      const t = Math.max(0, Math.min(1, (now - legStart) / (leg.ms ?? LEG_MS)))
      const from = leg.from ?? 0, to = leg.to ?? 1
      packet.position.copy(leg.curve.getPointAt(from + (to - from) * t) as V3)
      packet.position.y += 0.3
      packet.material = paint(leg.color)
      packet.visible = true
      if (leg.tag) {
        tag.mesh.position.copy(packet.position)
        tag.mesh.position.y += 0.75
        tag.mesh.visible = true
      }
      if (t >= 1) {
        legs.shift()
        leg.onEnd?.()
        legStart = now
        if (legs[0]?.tag) tag.redraw(...legs[0].tag)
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

  // --- Broken parts (failure story) ---------------------------------------------
  const broken = new Set<FailKey>()
  function setFailure(key: FailKey | null) {
    broken.clear()
    if (key) broken.add(key)
    piholeBody.material = paint(key === 'pihole' || key === 'server' ? C.dead : C.docker)
    miniBody.material = paint(key === 'server' ? C.dead : C.silver)
    routerBody.material = paint(key === 'router' ? C.dead : C.white)
    ball.material = paint(key === 'internet' ? C.dead : C.sea)
    cableMeshes['wan'].material = paint(key === 'internet' ? C.red : C.white)
    setLed(key === 'server' ? 0x2a2f38 : C.off)
    dirty = true
  }

  function run(next: Leg[], out: Outcome, done: (o: Outcome) => void, start = 'Ready') {
    legs = next
    tag.mesh.visible = false
    if (legs[0]?.tag) tag.redraw(...legs[0].tag)
    screen.redraw(start, 'idle')
    finish = () => {
      tag.mesh.visible = false
      screen.redraw(out.screen, out.tone)
      dirty = true
      done(out)
    }
    if (reduced || !legs.length) {
      // No travel: run each leg's side effect, then show the result.
      legs.forEach((l) => l.onEnd?.())
      legs = []
      finish()
    }
    legStart = performance.now()
    dirty = true
  }

  const io = new IntersectionObserver(([e]) => (visible = e.isIntersecting))
  io.observe(stage)
  const ro = new ResizeObserver(fit)
  ro.observe(stage)
  screen.redraw('Ready', 'idle')
  setLed(C.off)
  fit()
  raf = requestAnimationFrame(frame)

  const ask = C.orange, reply = C.green, refuse = C.red, tunnel = C.blue, alarm = C.yellow
  const tunnelIn = [fwd(radio, tunnel), fwd(cables.cell, tunnel), fwd(cables.wan, tunnel), fwd(cables.lan, tunnel)]
  const tunnelOut = [back(cables.lan, tunnel), back(cables.wan, tunnel), back(cables.cell, tunnel), back(radio, tunnel)]

  return {
    reset() {
      legs = []
      packet.visible = false
      tag.mesh.visible = false
      setFailure(null)
      screen.redraw('Ready', 'idle')
    },
    setFailure,

    route(key, done) {
      setFailure(null)
      if (key === 'no-route') {
        // Tailscale does not know the address, so it leaves over plain cellular.
        run([fwd(radio, ask), fwd(cables.stray, ask)],
          { screen: 'No answer\nnames fail', tone: 'bad' }, done, 'github.com?')
      } else if (key === 'tailscale-ip') {
        // Reaches the server, but Pi-hole listens on 192.168.1.50 only.
        run([...tunnelIn.slice(0, 3), fwd(cables.lan, tunnel, { onEnd: flash(C.red) }), back(cables.lan, refuse), back(cables.wan, refuse), back(cables.cell, refuse), back(radio, refuse)],
          { screen: 'No answer\nnames fail', tone: 'bad' }, done, 'github.com?')
      } else {
        run([...tunnelIn, fwd(cables.docker, ask, { onEnd: flash(C.green) }), back(cables.docker, reply), ...tunnelOut.map((l) => ({ ...l, color: reply }))],
          { screen: 'Answered\nby Pi-hole', tone: 'ok' }, done, 'github.com?')
      }
    },

    snat(on, done) {
      setFailure(null)
      const phoneIp: [string, string] = ['from 100.99.x.x', '#2457d6']
      const serverIp: [string, string] = ['from 192.168.1.50', '#e2622d']
      const dockerIp: [string, string] = ['from 172.18.0.1', '#e2622d']
      const client = on ? '172.18.0.1' : '100.99.x.x'
      run([
        fwd(radio, tunnel, { tag: phoneIp }),
        fwd(cables.cell, tunnel, { tag: phoneIp }),
        fwd(cables.wan, tunnel, { tag: phoneIp }),
        fwd(cables.lan, tunnel, { tag: phoneIp, onEnd: flash(on ? C.orange : C.green) }),
        // Tailscale on the server rewrites the source (SNAT)...
        fwd(cables.docker, ask, { tag: on ? serverIp : phoneIp, to: 0.5, ms: 1100 }),
        // ...then Docker passes it into the container from its gateway.
        fwd(cables.docker, ask, { tag: on ? dockerIp : phoneIp, from: 0.5, ms: 1100 }),
      ], { screen: `Log client\n${client}`, tone: on ? 'bad' : 'ok' }, done, 'github.com?')
    },

    failure(key, done) {
      setFailure(key)
      if (key === 'server') {
        // Uptime Kuma is off with the server. Nothing moves.
        run([], { screen: 'No alert\nall quiet', tone: 'bad' }, done)
        return
      }
      const alertOut = [back(cables.lan, alarm), back(cables.wan, alarm), back(cables.cell, alarm), back(radio, alarm)]
      if (key === 'pihole') {
        run([fwd(cables.docker, ask), back(cables.docker, refuse, { onEnd: flash(C.red) }), ...alertOut],
          { screen: 'ntfy alert\nPi-hole is DOWN', tone: 'alert' }, done)
      } else if (key === 'internet') {
        run([back(cables.lan, alarm, { onEnd: flash(C.red) }), back(cables.wan, alarm, { to: 0.5 }), fwd(cables.wan, refuse, { from: 0.5, to: 0.75 })],
          { screen: 'No alert\nuntil it is back', tone: 'bad' }, done)
      } else {
        run([back(cables.lan, alarm, { to: 0.2, onEnd: flash(C.red) }), fwd(cables.lan, refuse, { from: 0.2, to: 0.45 })],
          { screen: 'No alert\nuntil it is back', tone: 'bad' }, done)
      }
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
