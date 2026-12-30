// 3D scene for part 3: the Mac mini with Uptime Kuma, the home router, the
// internet, a Backblaze B2 bucket and a phone. It plays one nightly backup run:
// copy the Kuma database, send encrypted data to B2, push "OK" to Kuma, or
// fail and let Kuma send an alert. It can also play a restore.
// Browser-only: three.js is loaded with a dynamic import, so it never reaches
// SSR or other pages. Style ported from part 2's homelab-scene.ts.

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

export type RunKey = 'ok' | 'fail' | 'restore'

export interface Outcome {
  screen: string
  tone: 'ok' | 'bad' | 'alert' | 'idle'
}

export interface BackupScene {
  play(key: RunKey, done: (o: Outcome) => void): void
  reset(): void
  dispose(): void
}

export async function createBackupScene(stage: HTMLElement, label: string): Promise<BackupScene> {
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
    sea: 0x4aa3df, docker: 0x2496ed, off: 0x5b6577, home: 0xe4edf4, bucket: 0xd8533b,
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
    at(inked(new THREE.CylinderGeometry(top, r, h, 28), color), x, y + h / 2, z)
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
  // A rounded label that always faces the camera.
  const badge = (w: number, h: number) =>
    textPlane(w, h, (x, W, H, text, color) => {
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

  // --- Parts --------------------------------------------------------------
  type Port = { p: [number, number, number]; n: [number, number, number] }
  const world = new THREE.Group()

  // Home: a flat floor under Uptime Kuma, the Mac mini and the router.
  const floor = flat(new THREE.Mesh(keep(new THREE.ShapeGeometry(roundRect(7.8, 5.6, 0.5))), keep(new THREE.MeshBasicMaterial({ color: C.home }))))
  at(floor, -3.3, 0.005, 1.15)
  world.add(floor, at(flat(word(1.6, 0.42, 'HOME', '#6b7a8c')), -6.2, 0.01, -1.05))

  // Uptime Kuma runs in a Docker container on the Mac mini.
  const kuma = new THREE.Group()
  const kumaBody = box(1.5, 0.8, 1.3, C.docker, 0, 0, 0, 0.12)
  const kumaLed = plate(0.16, 0.08, C.off, 0.5, 0.4, 0.66)
  kuma.add(kumaBody, kumaLed, at(flat(word(1.4, 0.36, 'KUMA', '#ffffff')), 0, 0.81, 0.05))
  at(kuma, -6.1, 0, 2.6)
  const kumaPort: Port = { p: [0.75, 0.3, 0], n: [1, 0, 0] }

  // The 2012 Mac mini: runs restic from a systemd timer.
  const mini = new THREE.Group()
  const miniBody = box(2.3, 0.42, 2.3, C.silver, 0, 0.06, 0, 0.45)
  const miniLed = plate(0.14, 0.06, C.off, 0.85, 0.22, 1.16)
  mini.add(miniBody, box(2.1, 0.08, 2.1, C.dark, 0, 0, 0, 0.4), miniLed, at(flat(word(1.9, 0.4, 'MAC MINI')), 0, 0.49, 0.05))
  at(mini, -3.2, 0, 2.6)
  const miniPorts: Record<'back' | 'left', Port> = {
    back: { p: [0, 0.25, -1.16], n: [0, 0, -1] },
    left: { p: [-1.16, 0.25, 0], n: [-1, 0, 0] },
  }

  const router = new THREE.Group()
  router.add(box(2.7, 0.6, 1.6, C.white, 0, 0.08), box(2.5, 0.1, 1.4, C.dark))
  for (const x of [-1.05, 1.05]) {
    const a = rod(0.07, 1.7, C.dark, x, 0.68, -0.6)
    a.rotation.z = -x * 0.14
    router.add(a)
  }
  router.add(at(flat(word(1.3, 0.34, 'ROUTER')), 0, 0.69, -0.05))
  at(router, -1.4, 0, -0.5)
  const routerPorts: Record<'front' | 'right', Port> = {
    front: { p: [-0.6, 0.35, 0.8], n: [0, 0, 1] },
    right: { p: [1.35, 0.35, -0.2], n: [1, 0, 0] },
  }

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
  at(globe, 2.4, 0, -1.3)
  const globePorts: Record<'left' | 'right', Port> = {
    left: { p: [-0.85, 0.15, 0], n: [-1, 0, 0] },
    right: { p: [0.85, 0.15, 0], n: [1, 0, 0] },
  }
  const globeTop = new THREE.Vector3(2.4, 3.15, -1.3)

  // The B2 bucket: a tapered pail with a count of snapshots floating above it.
  const bucket = new THREE.Group()
  const pail = rod(0.8, 1.5, C.bucket, 0, 0, 0, 1.05)
  bucket.add(pail, at(flat(word(1.9, 0.42, 'B2 BUCKET', '#6b7a8c')), 0, 0.01, 1.55))
  at(bucket, 6.3, 0, -0.1)
  const bucketPort: Port = { p: [-0.85, 0.3, 0], n: [-1, 0, 0] }
  const count = badge(2.6, 0.56)
  count.mesh.position.set(6.3, 2.95, -0.1)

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
  at(phone, 4.3, 0, 3.8)
  phone.rotation.set(-0.75, -0.2, 0, 'YXZ')
  phone.updateMatrixWorld(true)
  const phoneTop = phone.localToWorld(new THREE.Vector3(0, 2.6, 0))

  world.add(kuma, mini, router, globe, bucket, phone)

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
  // Every curve runs in the direction of a backup: from the data to the bucket.
  const cables = {
    docker: cable('docker', end(kuma, kumaPort), end(mini, miniPorts.left), C.docker),
    lan: cable('lan', end(mini, miniPorts.back), end(router, routerPorts.front), C.yellow),
    wan: cable('wan', end(router, routerPorts.right), end(globe, globePorts.left), C.white),
    b2: cable('b2', end(globe, globePorts.right), end(bucket, bucketPort), C.white),
  }
  // ntfy push: a dotted arc from the internet to the phone.
  const radio = new THREE.CatmullRomCurve3([globeTop, new THREE.Vector3(4.0, 4.1, 0.9), phoneTop])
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
  scene.add(grid, world, count.mesh)

  const packet = inked(new THREE.BoxGeometry(0.46, 0.34, 0.46), C.orange)
  packet.visible = false
  scene.add(packet)

  // A tag that rides above the packet and says what it carries.
  const tag = badge(3.0, 0.62)
  tag.mesh.visible = false
  scene.add(tag.mesh)

  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200)
  const view = new THREE.Vector3(0.3, 0.75, 1).normalize()
  const center = new THREE.Vector3(-0.1, 1.3, 1.1)
  camera.position.copy(center).addScaledVector(view, 40)
  camera.lookAt(center)
  tag.mesh.quaternion.copy(camera.quaternion)
  count.mesh.quaternion.copy(camera.quaternion)

  function fit() {
    const w = stage.clientWidth, h = stage.clientHeight
    if (!w || !h) return
    renderer.setSize(w, h, false)
    lineMat.resolution.set(w, h)
    const halfW = 7.9, halfH = Math.max(3.9, (halfW * h) / w)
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
  const LEG_MS = 560
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  let legs: Leg[] = [], legStart = 0, finish: (() => void) | undefined
  let dirty = true, visible = true, raf = 0, last = 0

  const setLed = (led: Mesh, color: number) => ((led.material as MeshBasicMaterial).color.set(color), (dirty = true))
  let snapshots = 2
  const showCount = () => count.redraw(`${snapshots} snapshots`, '#14213a')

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
      } else {
        tag.mesh.visible = false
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

  function setB2(down: boolean) {
    cableMeshes['b2'].material = paint(down ? C.red : C.white)
    pail.material = paint(down ? 0x8a929c : C.bucket)
    dirty = true
  }

  function run(next: Leg[], out: Outcome, done: (o: Outcome) => void, start: string) {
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
    if (reduced) {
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
  showCount()
  fit()
  raf = requestAnimationFrame(frame)

  const DB: [string, string] = ['kuma.db copy', '#c08a00']
  const ENC: [string, string] = ['encrypted', '#2457d6']
  const PUSH: [string, string] = ['push: OK', '#25b36b']
  const LATE: [string, string] = ['25 h, no push', '#e2622d']
  const ALERT: [string, string] = ['ntfy alert', '#c08a00']
  const PLAIN: [string, string] = ['decrypted', '#25b36b']
  const toB2 = [fwd(cables.lan, C.blue, { tag: ENC }), fwd(cables.wan, C.blue, { tag: ENC })]
  const copyDb = fwd(cables.docker, C.yellow, { tag: DB, ms: 900, onEnd: () => setLed(miniLed, C.yellow) })

  return {
    reset() {
      legs = []
      packet.visible = false
      tag.mesh.visible = false
      setB2(false)
      setLed(kumaLed, C.off)
      setLed(miniLed, C.off)
      screen.redraw('Ready', 'idle')
    },

    play(key, done) {
      setB2(key === 'fail')
      setLed(kumaLed, C.off)
      setLed(miniLed, C.off)
      if (key === 'ok') {
        run([
          copyDb,
          ...toB2,
          fwd(cables.b2, C.blue, { tag: ENC, onEnd: () => (snapshots++, showCount()) }),
          back(cables.docker, C.green, { tag: PUSH, ms: 900, onEnd: () => setLed(kumaLed, C.green) }),
        ], { screen: 'Kuma: Up\nbackup OK', tone: 'ok' }, done, '03:00')
      } else if (key === 'fail') {
        run([
          copyDb,
          ...toB2,
          fwd(cables.b2, C.blue, { tag: ENC, to: 0.45 }),
          back(cables.b2, C.red, { tag: ['B2 unreachable', '#e23d3d'], from: 0.45, onEnd: () => setLed(miniLed, C.red) }),
          back(cables.wan, C.red),
          // No push. 25 hours after the last good push, Kuma marks it down and calls ntfy.
          back(cables.lan, C.red, { onEnd: () => setLed(kumaLed, C.red) }),
          fwd(cables.docker, C.yellow, { tag: LATE, ms: 1200 }),
          fwd(cables.lan, C.yellow, { tag: ALERT }),
          fwd(cables.wan, C.yellow, { tag: ALERT }),
          fwd(radio, C.yellow, { tag: ALERT }),
        ], { screen: 'ntfy alert\nbackup is DOWN', tone: 'alert' }, done, '03:00')
      } else {
        run([
          back(cables.b2, C.blue, { tag: ENC }),
          back(cables.wan, C.blue, { tag: ENC }),
          back(cables.lan, C.green, { tag: PLAIN, onEnd: () => setLed(miniLed, C.green) }),
        ], { screen: 'Restored\nfiles match', tone: 'ok' }, done, 'restore')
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
