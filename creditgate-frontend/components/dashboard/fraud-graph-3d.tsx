'use client'

import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { CSS2DObject, CSS2DRenderer } from 'three/examples/jsm/renderers/CSS2DRenderer.js'
import type { FraudEdge, FraudNode, FraudRing } from '@/lib/types'

const COLORS: Record<FraudNode['role'], number> = { NORMAL: 0x5b8fa5, RING_MEMBER: 0xee7468, SHELL_HUB: 0xf0b24a, HUB_SPOKE: 0xe0884a }
const RADIUS: Record<FraudNode['role'], number> = { NORMAL: 5, RING_MEMBER: 8, SHELL_HUB: 14, HUB_SPOKE: 7 }
const BASE_HEIGHT: Record<FraudNode['role'], number> = { NORMAL: 10, HUB_SPOKE: 38, RING_MEMBER: 64, SHELL_HUB: 96 }
const SPAN_X = 1000, SPAN_Z = 600, CELL = 40
const BG = 0x0a0a0b

export interface FlyTo { id: string; nonce: number }

interface Props {
  nodes: FraudNode[]
  edges: FraudEdge[]
  rings: FraudRing[]
  onlySuspicious: boolean
  selected: string | null
  ringIdx: number | null
  matches: Set<string> | null          // non-null while the search box has text
  flyTo: FlyTo | null
  onSelect: (id: string | null) => void
}

type Handles = {
  restyle: () => void
  fly: (id: string) => void
  reset: () => void
  setAutoRotate: (on: boolean) => void
}

/** a real 3D scene: an endless grid floor, spheres for firms, arrows for payments, flowing dots on suspicious links */
export function FraudGraph3D(props: Props) {
  const host = useRef<HTMLDivElement>(null)
  const api = useRef<Handles | null>(null)
  const latest = useRef(props)
  latest.current = props
  const [auto, setAuto] = useState(false)
  const [hover, setHover] = useState<string | null>(null)

  // (re)build the scene when the data or the filter changes
  useEffect(() => {
    const el = host.current
    if (!el) return
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const { nodes: allNodes, edges: allEdges, onlySuspicious } = props

    const nodes = onlySuspicious ? allNodes.filter((n) => n.role !== 'NORMAL') : allNodes
    const ids = new Set(nodes.map((n) => n.gstin))
    const edges = allEdges.filter((e) => ids.has(e.from) && ids.has(e.to) && (!onlySuspicious || e.suspicious))

    const w0 = el.clientWidth, h0 = el.clientHeight
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false })
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    renderer.setSize(w0, h0)
    renderer.setClearColor(BG)
    el.appendChild(renderer.domElement)
    renderer.domElement.style.display = 'block'

    const labels = new CSS2DRenderer()
    labels.setSize(w0, h0)
    Object.assign(labels.domElement.style, { position: 'absolute', top: '0', left: '0', pointerEvents: 'none' })
    el.appendChild(labels.domElement)

    const scene = new THREE.Scene()
    scene.fog = new THREE.Fog(BG, 700, 2600) // the floor fades into the dark, which is what makes it read as endless
    const camera = new THREE.PerspectiveCamera(50, w0 / h0, 1, 9000)
    const HOME = { pos: new THREE.Vector3(0, 520, 820), target: new THREE.Vector3(0, 50, 0) }
    camera.position.copy(HOME.pos)

    const controls = new OrbitControls(camera, renderer.domElement)
    controls.target.copy(HOME.target)
    controls.enableDamping = true
    controls.dampingFactor = 0.08
    controls.screenSpacePanning = true
    controls.zoomToCursor = true
    controls.minDistance = 30
    controls.maxDistance = 4000
    controls.maxPolarAngle = Math.PI * 0.495 // never go under the floor
    controls.autoRotateSpeed = 0.7
    controls.update()

    scene.add(new THREE.AmbientLight(0xffffff, 0.7))
    const sun = new THREE.DirectionalLight(0xffffff, 1.2); sun.position.set(300, 700, 400); scene.add(sun)
    const rim = new THREE.PointLight(0x2cc4e9, 1.1, 2400); rim.position.set(-500, 300, -300); scene.add(rim)

    // endless floor: a big grid that follows the camera target in whole cells, so panning never reaches an edge
    const grid = new THREE.GridHelper(7000, 7000 / CELL, 0x2f4553, 0x1b2830)
    scene.add(grid)

    // ---- positions ------------------------------------------------------------------------------
    const pos = new Map<string, THREE.Vector3>()
    for (const n of nodes) pos.set(n.gstin, new THREE.Vector3((n.x - 0.5) * SPAN_X, BASE_HEIGHT[n.role] + n.pagerank * 500, (n.y - 0.5) * SPAN_Z))

    const disposables: { dispose: () => void }[] = []
    const track = <T extends { dispose: () => void }>(o: T) => { disposables.push(o); return o }

    // ---- nodes ----------------------------------------------------------------------------------
    const sphereGeo = track(new THREE.SphereGeometry(1, 32, 20))
    const nodeMeshes = new Map<string, THREE.Mesh>()
    const pickables: THREE.Mesh[] = []
    for (const n of nodes) {
      const color = new THREE.Color(COLORS[n.role])
      const mat = track(new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.28, roughness: 0.35, metalness: 0.1, transparent: true }))
      const m = new THREE.Mesh(sphereGeo, mat)
      m.scale.setScalar(RADIUS[n.role]); m.position.copy(pos.get(n.gstin)!); m.userData.id = n.gstin
      scene.add(m); nodeMeshes.set(n.gstin, m); pickables.push(m)
    }

    // plumb lines from every firm down to the floor, with a small ring where it lands: makes heights readable
    const drop: number[] = []
    for (const [, p] of pos) drop.push(p.x, p.y, p.z, p.x, 0, p.z)
    const dropGeo = track(new THREE.BufferGeometry()); dropGeo.setAttribute('position', new THREE.Float32BufferAttribute(drop, 3))
    scene.add(new THREE.LineSegments(dropGeo, track(new THREE.LineBasicMaterial({ color: 0x2f4553, transparent: true, opacity: 0.55 }))))
    const footGeo = track(new THREE.RingGeometry(3, 4.2, 20)); footGeo.rotateX(-Math.PI / 2)
    const footMat = track(new THREE.MeshBasicMaterial({ color: 0x3b5666, transparent: true, opacity: 0.7, side: THREE.DoubleSide }))
    const feet = new THREE.InstancedMesh(footGeo, footMat, pos.size); let fi = 0
    for (const [, p] of pos) { feet.setMatrixAt(fi++, new THREE.Matrix4().makeTranslation(p.x, 0.3, p.z)) }
    scene.add(feet)

    // ---- payments: thin lines for ordinary links, glowing tubes + arrowheads for suspicious ones ----
    const plain = edges.filter((e) => !e.suspicious), flagged = edges.filter((e) => e.suspicious)
    const lines: number[] = []
    const endShort = (a: THREE.Vector3, b: THREE.Vector3, back: number) => b.clone().sub(a).normalize().multiplyScalar(-back).add(b)
    for (const e of plain) { const a = pos.get(e.from)!, b = pos.get(e.to)!; const end = endShort(a, b, RADIUS[byRole(nodes, e.to)] + 3); lines.push(a.x, a.y, a.z, end.x, end.y, end.z) }
    const lineGeo = track(new THREE.BufferGeometry()); lineGeo.setAttribute('position', new THREE.Float32BufferAttribute(lines, 3))
    const lineMat = track(new THREE.LineBasicMaterial({ color: 0x6b7480, transparent: true, opacity: 0.4 }))
    scene.add(new THREE.LineSegments(lineGeo, lineMat))

    const up = new THREE.Vector3(0, 1, 0)
    const tubeGeo = track(new THREE.CylinderGeometry(0.9, 0.9, 1, 8, 1, true))
    const tubeMeshes: { mesh: THREE.Mesh; e: FraudEdge }[] = []
    for (const e of flagged) {
      const a = pos.get(e.from)!, b = pos.get(e.to)!, end = endShort(a, b, RADIUS[byRole(nodes, e.to)] + 3)
      const dir = end.clone().sub(a), len = dir.length()
      const mesh = new THREE.Mesh(tubeGeo, track(new THREE.MeshBasicMaterial({ color: 0xee7468, transparent: true, opacity: 0.85 })))
      mesh.position.copy(a).addScaledVector(dir, 0.5); mesh.scale.set(1, len, 1); mesh.quaternion.setFromUnitVectors(up, dir.normalize())
      scene.add(mesh); tubeMeshes.push({ mesh, e })
    }

    const coneGeo = track(new THREE.ConeGeometry(2.6, 8, 12))
    const arrows = new THREE.InstancedMesh(coneGeo, track(new THREE.MeshBasicMaterial({ color: 0xffffff })), edges.length)
    const tmp = new THREE.Object3D()
    edges.forEach((e, i) => {
      const a = pos.get(e.from)!, b = pos.get(e.to)!
      const dir = b.clone().sub(a).normalize()
      tmp.position.copy(b).addScaledVector(dir, -(RADIUS[byRole(nodes, e.to)] + 4.5))
      tmp.quaternion.setFromUnitVectors(up, dir); tmp.scale.setScalar(e.suspicious ? 1.1 : 0.8); tmp.updateMatrix()
      arrows.setMatrixAt(i, tmp.matrix); arrows.setColorAt(i, new THREE.Color(e.suspicious ? 0xee7468 : 0x6b7480))
    })
    scene.add(arrows)

    // money moving along suspicious links
    const DOTS = 3
    const dots = new THREE.InstancedMesh(track(new THREE.SphereGeometry(1.9, 10, 8)), track(new THREE.MeshBasicMaterial({ color: 0xffd9d4 })), Math.max(flagged.length * DOTS, 1))
    scene.add(dots)

    // ---- selection shell + labels ---------------------------------------------------------------
    const shell = new THREE.Mesh(track(new THREE.SphereGeometry(1, 16, 12)), track(new THREE.MeshBasicMaterial({ color: 0xffffff, wireframe: true, transparent: true, opacity: 0.55 })))
    shell.visible = false; scene.add(shell)
    const labelObjs = new Map<string, CSS2DObject>()
    for (const n of nodes) {
      const div = document.createElement('div')
      div.textContent = (n.name ?? n.gstin).replace(/’s .* business$/, '')
      Object.assign(div.style, { font: '600 13px var(--font-geist-sans), Arial, sans-serif', color: '#f1efe9', textShadow: '0 0 4px #0a0a0b, 0 0 4px #0a0a0b', whiteSpace: 'nowrap', transform: 'translateY(-4px)' })
      const o = new CSS2DObject(div); o.position.set(0, 1.9, 0)
      nodeMeshes.get(n.gstin)!.add(o); labelObjs.set(n.gstin, o)
    }

    // ---- styling that depends on props (selection, ring focus, search) ---------------------------
    const restyle = () => {
      const { selected, ringIdx, rings, matches } = latest.current
      const focus = ringIdx !== null ? new Set(rings[ringIdx]?.members ?? []) : null
      const dimmed = (id: string) => (focus ? !focus.has(id) : matches ? !matches.has(id) : false)
      for (const n of nodes) {
        const m = nodeMeshes.get(n.gstin)!, mat = m.material as THREE.MeshStandardMaterial
        const d = dimmed(n.gstin)
        mat.opacity = d ? 0.14 : 1; mat.emissiveIntensity = n.gstin === selected ? 0.9 : 0.28
        const showLabel = !d && (n.role !== 'NORMAL' || n.gstin === selected || (matches?.has(n.gstin) ?? false))
        labelObjs.get(n.gstin)!.visible = showLabel
      }
      const sel = selected ? nodeMeshes.get(selected) : null
      shell.visible = !!sel
      if (sel) { shell.position.copy(sel.position); shell.scale.setScalar(sel.scale.x * 1.7) }
      lineMat.opacity = focus || matches ? 0.07 : 0.4
      const ringEdge = new Set(focus ? [...focus].flatMap((m, i, arr) => [`${m}>${arr[(i + 1) % arr.length]}`]) : [])
      const ringList = ringIdx !== null ? rings[ringIdx]?.members ?? [] : []
      const inRing = new Set(ringList.map((m, i) => `${m}>${ringList[(i + 1) % ringList.length]}`))
      void ringEdge
      for (const { mesh, e } of tubeMeshes) (mesh.material as THREE.MeshBasicMaterial).opacity = focus ? (inRing.has(`${e.from}>${e.to}`) ? 1 : 0.1) : 0.85
    }
    restyle()

    // ---- interaction ----------------------------------------------------------------------------
    const ray = new THREE.Raycaster(), ndc = new THREE.Vector2()
    const pick = (ev: PointerEvent) => {
      const r = renderer.domElement.getBoundingClientRect()
      ndc.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1)
      ray.setFromCamera(ndc, camera)
      const hit = ray.intersectObjects(pickables, false).find((h) => (h.object as THREE.Mesh).visible)
      return hit ? (hit.object.userData.id as string) : null
    }
    let down: { x: number; y: number } | null = null
    const onDown = (ev: PointerEvent) => { down = { x: ev.clientX, y: ev.clientY } }
    const onUp = (ev: PointerEvent) => {
      if (!down) return
      const moved = Math.hypot(ev.clientX - down.x, ev.clientY - down.y); down = null
      if (moved > 5) return // it was a drag (rotate/pan), not a click
      const id = pick(ev); const cur = latest.current.selected
      latest.current.onSelect(id === cur ? null : id)
    }
    let hoverId: string | null = null
    const onMove = (ev: PointerEvent) => {
      if (ev.buttons) return
      const id = pick(ev)
      if (id !== hoverId) { hoverId = id; renderer.domElement.style.cursor = id ? 'pointer' : 'grab'; setHover(id) }
    }
    renderer.domElement.style.cursor = 'grab'
    renderer.domElement.addEventListener('pointerdown', onDown)
    renderer.domElement.addEventListener('pointerup', onUp)
    renderer.domElement.addEventListener('pointermove', onMove)

    // ---- camera moves ---------------------------------------------------------------------------
    let tween: { t0: number; dur: number; fromP: THREE.Vector3; toP: THREE.Vector3; fromT: THREE.Vector3; toT: THREE.Vector3 } | null = null
    const startTween = (toT: THREE.Vector3, toP: THREE.Vector3) => {
      tween = { t0: performance.now(), dur: reduced ? 1 : 900, fromP: camera.position.clone(), toP, fromT: controls.target.clone(), toT }
    }
    const fly = (id: string) => {
      const p = pos.get(id); if (!p) return
      const dir = camera.position.clone().sub(controls.target).setY(0); if (dir.lengthSq() < 1) dir.set(0, 0, 1)
      dir.normalize()
      startTween(p.clone(), p.clone().addScaledVector(dir, 170).add(new THREE.Vector3(0, 95, 0)))
    }
    const reset = () => startTween(HOME.target.clone(), HOME.pos.clone())
    const setAutoRotate = (on: boolean) => { controls.autoRotate = on && !reduced }
    api.current = { restyle, fly, reset, setAutoRotate }

    // ---- render loop ----------------------------------------------------------------------------
    let raf = 0
    const m4 = new THREE.Matrix4()
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame)
      if (tween) {
        const k = Math.min(1, (now - tween.t0) / tween.dur), e = 1 - Math.pow(1 - k, 3)
        camera.position.lerpVectors(tween.fromP, tween.toP, e); controls.target.lerpVectors(tween.fromT, tween.toT, e)
        if (k >= 1) tween = null
      }
      controls.update()
      // keep the floor under the camera in whole cells -> it never runs out
      grid.position.set(Math.round(controls.target.x / CELL) * CELL, 0, Math.round(controls.target.z / CELL) * CELL)
      let di = 0
      const time = reduced ? 0.5 : now / 1000
      flagged.forEach((e, ei) => {
        const a = pos.get(e.from)!, b = pos.get(e.to)!
        for (let k = 0; k < DOTS; k++) {
          const t = reduced ? (k + 1) / (DOTS + 1) : (time * 0.28 + k / DOTS + ei * 0.137) % 1
          m4.makeTranslation(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t); dots.setMatrixAt(di++, m4)
        }
      })
      dots.instanceMatrix.needsUpdate = true
      renderer.render(scene, camera); labels.render(scene, camera)
    }
    raf = requestAnimationFrame(frame)

    const ro = new ResizeObserver(() => {
      const w = el.clientWidth, h = el.clientHeight; if (!w || !h) return
      renderer.setSize(w, h); labels.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix()
    })
    ro.observe(el)

    return () => {
      cancelAnimationFrame(raf); ro.disconnect(); api.current = null
      renderer.domElement.removeEventListener('pointerdown', onDown); renderer.domElement.removeEventListener('pointerup', onUp); renderer.domElement.removeEventListener('pointermove', onMove)
      controls.dispose(); disposables.forEach((d) => d.dispose()); arrows.dispose(); dots.dispose(); feet.dispose(); renderer.dispose()
      el.removeChild(renderer.domElement); el.removeChild(labels.domElement)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.nodes, props.edges, props.onlySuspicious])

  // cheap updates that don't need a rebuild
  useEffect(() => { api.current?.restyle() }, [props.selected, props.ringIdx, props.matches, props.rings])
  useEffect(() => { if (props.flyTo) api.current?.fly(props.flyTo.id) }, [props.flyTo])
  useEffect(() => { api.current?.setAutoRotate(auto) }, [auto, props.onlySuspicious])

  const hoverNode = hover ? props.nodes.find((n) => n.gstin === hover) : null
  return (
    <div style={{ position: 'relative' }}>
      <div ref={host} role="img" aria-label={`3D payment network. Drag to rotate, scroll to zoom, right-drag to move. ${props.rings.length} circular-trading ring and the shell hub are listed in text below.`}
        style={{ width: '100%', height: 640, position: 'relative', overflow: 'hidden', touchAction: 'none' }} />
      <div style={{ position: 'absolute', top: 12, right: 12, display: 'flex', gap: 8 }}>
        <button type="button" className="ghost-button" aria-pressed={auto} onClick={() => setAuto((v) => !v)} style={{ background: 'rgba(15,15,16,.85)' }}>{auto ? 'Stop rotating' : 'Auto-rotate'}</button>
        <button type="button" className="ghost-button" onClick={() => api.current?.reset()} style={{ background: 'rgba(15,15,16,.85)' }}>Reset view</button>
      </div>
      <div style={{ position: 'absolute', left: 12, bottom: 12, fontSize: 13, color: 'var(--ink-secondary)', background: 'rgba(15,15,16,.8)', padding: '6px 10px', borderRadius: 8 }}>
        Drag to rotate · scroll to zoom · right-drag to move · click a firm for details
      </div>
      {hoverNode && (
        <div style={{ position: 'absolute', right: 12, bottom: 12, fontSize: 14, background: 'rgba(15,15,16,.92)', border: '1px solid var(--border-soft)', padding: '8px 12px', borderRadius: 10 }}>
          <strong>{hoverNode.name ?? hoverNode.gstin}</strong>
          <div style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>{hoverNode.gstin}</div>
        </div>
      )}
    </div>
  )
}

function byRole(nodes: FraudNode[], gstin: string): FraudNode['role'] {
  return nodes.find((n) => n.gstin === gstin)?.role ?? 'NORMAL'
}
