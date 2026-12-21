import {
  AmbientLight, BoxGeometry, Color, DirectionalLight, GridHelper, Group, InstancedBufferAttribute,
  InstancedMesh, Matrix4, MeshStandardMaterial, PerspectiveCamera, SRGBColorSpace, Scene, WebGLRenderer,
} from 'three'
import {OrbitControls} from 'three/examples/jsm/controls/OrbitControls.js'
import {parseHistory, parseVxa} from 'biovox-vxa'
import {
  colorMap, frameAtTime, frameColors, frameCount, gridColors, gridInstances, historyBounds, legendRows,
  maxFrameCount, positionBounds, recordMatrix, signalRange,
} from './instances.js'

const $ = (id) => document.getElementById(id)
const view = $('view')

const renderer = new WebGLRenderer({antialias: true, preserveDrawingBuffer: true})
renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
view.prepend(renderer.domElement)
const scene = new Scene()
scene.background = new Color(0x20242a)
scene.add(new AmbientLight(0xffffff, 1.2))
const sun = new DirectionalLight(0xffffff, 2.2)
sun.position.set(3, 5, 4)
scene.add(sun)
const camera = new PerspectiveCamera(40, 1, 0.01, 100)
camera.position.set(2.2, 1.6, 2.6)
// The sim is z-up, three.js is y-up. Everything from a file lives in `root`,
// in the sim's own frame and metres; turning root by -90 degrees about x maps
// sim z to screen up (and sim y to -z), and root.scale/position then fit the
// object to a unit-ish size at the origin, whatever its real scale (mm).
const root = new Group()
root.rotation.x = -Math.PI / 2
scene.add(root)
const ground = new GridHelper(40, 40, 0x667, 0x445)
scene.add(ground)

const controls = new OrbitControls(camera, renderer.domElement)
// No damping: with render on demand, damping would need a frame loop.
controls.enableDamping = false

let needsRender = true
let rafPending = false
function requestRender() {
  needsRender = true
  if (!rafPending) {
    rafPending = true
    requestAnimationFrame(tick)
  }
}
controls.addEventListener('change', requestRender)

function resize() {
  const w = view.clientWidth
  const h = view.clientHeight
  renderer.setSize(w, h, false)
  camera.aspect = w / h
  camera.updateProjectionMatrix()
  requestRender()
}
new ResizeObserver(resize).observe(view)

// State
const state = {
  grid: null, inst: null, history: null, mesh: null,
  mode: 'static', // what the mesh shows: 'static' design or 'playback'
  colorMode: 'material', frameIdx: 0, t: 0, playing: false, sigRange: null,
}
const scratch = new Color()
const mat4 = new Matrix4()
let lastTick = 0

function tick(now) {
  rafPending = false
  if (state.playing) {
    const h = state.history
    const last = h.frames[h.frames.length - 1].time
    const dt = lastTick ? (now - lastTick) / 1000 : 0
    state.t += dt * Number($('speed').value)
    if (state.t >= last) {
      state.t = last
      setPlaying(false)
    }
    showFrame(frameAtTime(h.frames, state.t))
  }
  lastTick = now
  if (needsRender) {
    needsRender = false
    renderer.render(scene, camera)
  }
  if (state.playing) {
    rafPending = true
    requestAnimationFrame(tick)
  }
}

function setColor(mesh, i, rgb) {
  // File colours are sRGB display values; Color's working space is linear.
  scratch.setRGB(rgb[0], rgb[1], rgb[2], SRGBColorSpace)
  mesh.setColorAt(i, scratch)
}

function newMesh(capacity) {
  if (state.mesh) {
    root.remove(state.mesh)
    state.mesh.dispose()
  }
  const mesh = new InstancedMesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial({roughness: 0.7}), Math.max(1, capacity))
  mesh.instanceColor = new InstancedBufferAttribute(new Float32Array(Math.max(1, capacity) * 3), 3)
  // The geometry's bounds know nothing of instance placement.
  mesh.frustumCulled = false
  mesh.count = 0
  root.add(mesh)
  state.mesh = mesh
  return mesh
}

/** Scale and centre `root` so a sim-frame box fits the unit-ish view. */
function fit(b) {
  const c = [(b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2]
  const r = Math.max(Math.hypot(b[3] - b[0], b[4] - b[1], b[5] - b[2]) / 2, 1e-9)
  root.scale.setScalar(1 / r)
  // rotation maps sim (x, y, z) to scene (x, z, -y)
  root.position.set(-c[0] / r, -c[2] / r, c[1] / r)
  ground.position.y = (b[2] - c[2]) / r
  controls.target.set(0, 0, 0)
  camera.position.set(2.7, 2.1, 3.6)
  camera.near = 0.01
  camera.far = 100
  camera.updateProjectionMatrix()
  controls.update()
}

function showProblem(msg) {
  $('problem').hidden = !msg
  $('problem').textContent = msg || ''
}

function fillModes(options, current) {
  const sel = $('color-mode')
  sel.replaceChildren()
  for (const [value, label, enabled] of options) {
    const o = new Option(label, value)
    o.disabled = !enabled
    sel.append(o)
  }
  sel.value = current
}

function setRamp(range, label) {
  $('ramp-box').hidden = !range
  if (range) {
    const stops = [0, 0.25, 0.5, 0.75, 1].map((t) => {
      const [r, g, b] = colorMap(t, [0, 1])
      return `rgb(${Math.round(r * 255)}, ${Math.round(g * 255)}, ${Math.round(b * 255)})`
    })
    $('ramp').style.background = `linear-gradient(to right, ${stops.join(', ')})`
    $('ramp-lo').textContent = `${label} ${range[0].toPrecision(3)}`
    $('ramp-hi').textContent = range[1].toPrecision(3)
  }
}

function setLegend(rows) {
  const ul = $('legend')
  ul.replaceChildren()
  for (const r of rows) {
    const li = document.createElement('li')
    const sw = document.createElement('span')
    sw.className = 'swatch'
    sw.style.background = `rgb(${r.color.map((c) => Math.round(c * 255)).join(',')})`
    li.append(sw, `${r.name}${r.type ? `: ${r.type}` : ''}${r.cells == null ? '' : ` (${r.cells})`}`)
    ul.append(li)
  }
}

function setPlaying(on) {
  state.playing = on
  $('play').textContent = on ? 'Pause' : 'Play'
  lastTick = 0
  if (on) {
    requestRender()
  }
}

// --- static design ---------------------------------------------------------

function loadDesign(grid) {
  setPlaying(false)
  state.grid = grid
  state.history = null
  state.mode = 'static'
  $('playback').hidden = true
  const inst = gridInstances(grid)
  state.inst = inst
  const mesh = newMesh(inst.count)
  const [px, py, pz] = inst.pitch
  for (let n = 0; n < inst.count; n++) {
    mat4.makeScale(px, py, pz).setPosition(inst.positions[n * 3], inst.positions[n * 3 + 1], inst.positions[n * 3 + 2])
    mesh.setMatrixAt(n, mat4)
  }
  mesh.count = inst.count
  mesh.instanceMatrix.needsUpdate = true
  const b = positionBounds(inst.positions, inst.count)
  fit([b[0] - px / 2, b[1] - py / 2, b[2] - pz / 2, b[3] + px / 2, b[4] + py / 2, b[5] + pz / 2])
  const hasPhase = (grid.scalars || []).some((s) => s.name === 'phaseOffset')
  state.colorMode = 'material'
  fillModes([['material', 'Material', true], ['phaseOffset', 'Phase offset', hasPhase]], 'material')
  setLegend(legendRows(grid))
  $('count').textContent = `${inst.count} voxels`
  recolorStatic()
}

function recolorStatic() {
  const {colors, range} = gridColors(state.inst, state.grid, state.colorMode)
  for (let n = 0; n < state.inst.count; n++) {
    setColor(state.mesh, n, [colors[n * 3], colors[n * 3 + 1], colors[n * 3 + 2]])
  }
  state.mesh.instanceColor.needsUpdate = true
  setRamp(range, 'phase offset')
  requestRender()
}

// --- playback --------------------------------------------------------------

function loadHistory(h) {
  setPlaying(false)
  const {frames, settings} = h.instanceTrack ? {frames: h.instanceTrack.frames, settings: h.settings} : h
  if (!frames.length) {
    throw new Error('this history has no frames')
  }
  state.history = {frames, settings}
  state.mode = 'playback'
  state.sigRange = signalRange(frames)
  const voxelSize = settings.voxelSize
  const mesh = newMesh(maxFrameCount(frames))
  state.inst = null
  // The first frame, so the robot fills the view; a walker leaves it, and
  // 'Fit whole path' frames every frame's bounds instead.
  fit(historyBounds(frames.slice(0, 1), voxelSize))
  state.colorMode = 'material'
  fillModes([['material', 'Material', true], ['signal', 'Local signal', !!state.sigRange]], 'material')
  setLegend(Object.entries(settings.matColors).map(([id, c]) => ({id, name: `material ${id}`, color: c.slice(0, 3), type: ''})))
  $('playback').hidden = false
  $('scrub').max = String(frames.length - 1)
  state.t = frames[0].time
  showFrame(0)
  return mesh
}

let colorBuf
function showFrame(i) {
  const {frames, settings} = state.history
  const f = frames[i]
  state.frameIdx = i
  const n = frameCount(f)
  const mesh = state.mesh
  for (let r = 0; r < n; r++) {
    recordMatrix(f, r, settings.voxelSize, mesh.instanceMatrix.array, r * 16)
  }
  colorBuf = frameColors(f, settings, state.colorMode, state.sigRange, colorBuf)
  const arr = mesh.instanceColor.array
  for (let r = 0; r < n; r++) {
    scratch.setRGB(colorBuf[r * 3], colorBuf[r * 3 + 1], colorBuf[r * 3 + 2], SRGBColorSpace)
    arr[r * 3] = scratch.r
    arr[r * 3 + 1] = scratch.g
    arr[r * 3 + 2] = scratch.b
  }
  mesh.count = n
  mesh.instanceMatrix.needsUpdate = true
  mesh.instanceColor.needsUpdate = true
  $('count').textContent = `${n} voxels`
  $('scrub').value = String(i)
  $('frame-label').textContent = `Frame ${i + 1} / ${frames.length} \u00b7 t = ${f.time.toPrecision(4)} s`
  setRamp(state.colorMode === 'signal' ? state.sigRange : null, 'signal')
  requestRender()
}

// --- files -----------------------------------------------------------------

async function loadText(name, text) {
  showProblem('')
  try {
    // By extension, else by content: a VXA is XML.
    const isVxa = /\.vxa$/i.test(name) || (!/\.history$/i.test(name) && text.trimStart().startsWith('<'))
    if (isVxa) {
      loadDesign(parseVxa(text))
    } else {
      loadHistory(parseHistory(text))
    }
    $('status').textContent = `Loaded ${name}`
    $('drop').hidden = true
  } catch (e) {
    showProblem(`${name}: ${e.message}`)
  }
}

async function loadFiles(files) {
  // A design first, so a dropped pair ends up in playback.
  const sorted = [...files].sort((a, b) => Number(/\.history$/i.test(a.name)) - Number(/\.history$/i.test(b.name)))
  for (const file of sorted) {
    await loadText(file.name, await file.text())
  }
}

$('vxa-file').addEventListener('change', (e) => loadFiles(e.target.files))
$('history-file').addEventListener('change', (e) => loadFiles(e.target.files))
for (const type of ['dragenter', 'dragover']) {
  view.addEventListener(type, (e) => {
    e.preventDefault()
    document.body.classList.add('dragging')
  })
}
view.addEventListener('dragleave', () => document.body.classList.remove('dragging'))
view.addEventListener('drop', (e) => {
  e.preventDefault()
  document.body.classList.remove('dragging')
  loadFiles(e.dataTransfer.files)
})

$('color-mode').addEventListener('change', (e) => {
  state.colorMode = e.target.value
  if (state.mode === 'static') {
    recolorStatic()
  } else {
    showFrame(state.frameIdx)
  }
})
$('play').addEventListener('click', () => {
  const {frames} = state.history
  if (!state.playing) {
    if (state.t >= frames[frames.length - 1].time) {
      state.t = frames[0].time
    }
    lastTick = 0
  }
  setPlaying(!state.playing)
})
$('fit-path').addEventListener('click', () => {
  const {frames, settings} = state.history
  fit(historyBounds(frames, settings.voxelSize))
  requestRender()
})
$('scrub').addEventListener('input', (e) => {
  const i = Number(e.target.value)
  state.t = state.history.frames[i].time
  showFrame(i)
})

// ?vxa=<url>&history=<url>: files by URL, for a shareable demo link.
// The host has to allow it (CORS); raw.githubusercontent.com does.
const params = new URLSearchParams(location.search)
for (const key of ['vxa', 'history']) {
  const url = params.get(key)
  if (url) {
    fetch(url)
      .then((r) => (r.ok ? r.text() : Promise.reject(new Error(`${r.status} ${r.statusText}`))))
      .then((text) => loadText(`${key} ${url.split('/').pop()}`, text))
      .catch((e) => showProblem(`Could not fetch ${url}: ${e.message}`))
  }
}
resize()
