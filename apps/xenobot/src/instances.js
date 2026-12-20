// Pure data code for the xenobot viewer: no three.js, no DOM, so Bun can
// unit-test it and a Node script can run it over real files.
import {indexToParent, materialColor, pitch} from '@bldrs-ai/voxgrid'

/**
 * One instance per non-empty cell of a voxgrid grid. Positions are cell
 * centres in the grid's parent frame (the sim frame: metres, z up), from
 * the grid placement.
 * @param {import('@bldrs-ai/voxgrid').Grid} grid
 * @return {{count: number, positions: Float32Array, materials: Uint16Array,
 *   cells: Uint32Array, pitch: number[]}}
 */
export function gridInstances(grid) {
  const [n0, n1, n2] = grid.dims
  const {matrix} = grid.placement
  let count = 0
  for (let c = 0; c < grid.cells.length; c++) {
    if (grid.cells[c] !== 0) {
      count++
    }
  }
  const positions = new Float32Array(count * 3)
  const materials = new Uint16Array(count)
  const cells = new Uint32Array(count)
  let n = 0
  for (let i = 0; i < n0; i++) {
    for (let j = 0; j < n1; j++) {
      for (let k = 0; k < n2; k++) {
        const c = (i * n1 + j) * n2 + k
        if (grid.cells[c] !== 0) {
          positions.set(indexToParent(matrix, [i, j, k]), n * 3)
          materials[n] = grid.cells[c]
          cells[n] = c
          n++
        }
      }
    }
  }
  return {count, positions, materials, cells, pitch: pitch(matrix)}
}

/**
 * Legend rows for a grid's materials. A cell type is derived from the
 * biology fields biovox-vxa keeps: contractile when CTE is non-zero,
 * ciliated when Cilia is non-zero. A material can be both.
 * @param {import('@bldrs-ai/voxgrid').Grid} grid
 */
export function legendRows(grid) {
  const used = new Map()
  for (let c = 0; c < grid.cells.length; c++) {
    const m = grid.cells[c]
    if (m !== 0) {
      used.set(m, (used.get(m) || 0) + 1)
    }
  }
  return grid.materials.map((m) => {
    const bio = m.bio || {}
    const types = []
    if (bio.cte) {
      types.push('contractile')
    }
    if (bio.cilia) {
      types.push('ciliated')
    }
    return {
      id: m.id,
      name: m.name || `material ${m.id}`,
      color: materialColor(m).slice(0, 3),
      type: types.length ? types.join(', ') : 'passive',
      cells: used.get(m.id) || 0,
    }
  })
}

// Viridis-like ramp, 5 stops, sRGB 0..1.
const RAMP = [
  [0.267, 0.005, 0.329], [0.231, 0.322, 0.546], [0.128, 0.567, 0.551],
  [0.369, 0.789, 0.383], [0.993, 0.906, 0.144],
]

/**
 * Colour map for a scalar. Returns sRGB [r, g, b]; a flat range maps to the
 * low end.
 * @param {number} v
 * @param {[number, number]} range
 */
export function colorMap(v, range) {
  const [lo, hi] = range
  const t = hi > lo ? Math.min(1, Math.max(0, (v - lo) / (hi - lo))) : 0
  const x = t * (RAMP.length - 1)
  const a = Math.min(RAMP.length - 2, Math.floor(x))
  const f = x - a
  return RAMP[a].map((c, i) => c + (RAMP[a + 1][i] - c) * f)
}

/**
 * Per-instance sRGB colours (3 floats each) of a grid by a mode.
 * @param {ReturnType<typeof gridInstances>} inst
 * @param {import('@bldrs-ai/voxgrid').Grid} grid
 * @param {'material'|'phaseOffset'} mode
 * @return {{colors: Float32Array, range?: [number, number]}}
 */
export function gridColors(inst, grid, mode) {
  const colors = new Float32Array(inst.count * 3)
  if (mode === 'phaseOffset') {
    const s = (grid.scalars || []).find((x) => x.name === 'phaseOffset')
    if (!s) {
      throw new Error('this design has no phase offset')
    }
    for (let n = 0; n < inst.count; n++) {
      colors.set(colorMap(s.values[inst.cells[n]], s.range), n * 3)
    }
    return {colors, range: s.range}
  }
  const byId = new Map(grid.materials.map((m) => [m.id, materialColor(m)]))
  for (let n = 0; n < inst.count; n++) {
    colors.set((byId.get(inst.materials[n]) || [1, 0, 1]).slice(0, 3), n * 3)
  }
  return {colors}
}

/**
 * Column-major 4x4 for one history record: translate * rotate(quat) *
 * scale, where the scale is the record's per-axis factor times the voxel
 * size, so a unit cube becomes the voxel's box. Written into `out` at
 * `offset`.
 * @param {object} frame a biovox-vxa history frame
 * @param {number} n record index
 * @param {number} voxelSize metres
 * @param {Float32Array|number[]} out
 * @param {number} offset
 */
export function recordMatrix(frame, n, voxelSize, out, offset) {
  const p = n * 3
  const q = n * 4
  const x = frame.rotation[q]
  const y = frame.rotation[q + 1]
  const z = frame.rotation[q + 2]
  const w = frame.rotation[q + 3]
  const sx = frame.scale[p] * voxelSize
  const sy = frame.scale[p + 1] * voxelSize
  const sz = frame.scale[p + 2] * voxelSize
  const xx = x * x
  const yy = y * y
  const zz = z * z
  out[offset] = (1 - 2 * (yy + zz)) * sx
  out[offset + 1] = 2 * (x * y + z * w) * sx
  out[offset + 2] = 2 * (x * z - y * w) * sx
  out[offset + 3] = 0
  out[offset + 4] = 2 * (x * y - z * w) * sy
  out[offset + 5] = (1 - 2 * (xx + zz)) * sy
  out[offset + 6] = 2 * (y * z + x * w) * sy
  out[offset + 7] = 0
  out[offset + 8] = 2 * (x * z + y * w) * sz
  out[offset + 9] = 2 * (y * z - x * w) * sz
  out[offset + 10] = (1 - 2 * (xx + yy)) * sz
  out[offset + 11] = 0
  out[offset + 12] = frame.position[p]
  out[offset + 13] = frame.position[p + 1]
  out[offset + 14] = frame.position[p + 2]
  out[offset + 15] = 1
}

/** @param {object} frame */
export function frameCount(frame) {
  return frame.materials.length
}

/**
 * Colours for a history frame. 'material' uses the history's own matColors
 * (falling back to the grid's palette when given, then magenta); 'signal'
 * is a heat map of the record's local signal, when the frames carry one.
 * @param {object} frame
 * @param {{matColors: Record<number, number[]>}} settings
 * @param {'material'|'signal'} mode
 * @param {[number, number]} [signalRange]
 * @param {Float32Array} [out] reused when large enough
 */
export function frameColors(frame, settings, mode, signalRange, out) {
  const n = frameCount(frame)
  const colors = out && out.length >= n * 3 ? out : new Float32Array(n * 3)
  for (let i = 0; i < n; i++) {
    let c
    if (mode === 'signal' && frame.signal) {
      c = colorMap(frame.signal[i], signalRange || [0, 1])
    } else {
      c = settings.matColors[frame.materials[i]] || [1, 0, 1]
    }
    colors[i * 3] = c[0]
    colors[i * 3 + 1] = c[1]
    colors[i * 3 + 2] = c[2]
  }
  return colors
}

/** Range of the local signal over all frames, or null if frames have none. */
export function signalRange(frames) {
  let lo = Infinity
  let hi = -Infinity
  for (const f of frames) {
    if (f.signal) {
      for (let i = 0; i < f.signal.length; i++) {
        lo = Math.min(lo, f.signal[i])
        hi = Math.max(hi, f.signal[i])
      }
    }
  }
  return lo <= hi ? [lo, hi] : null
}

/**
 * Index of the last frame whose Time is <= t (0 if t is before the first).
 * @param {{time: number}[]} frames sorted by time
 * @param {number} t
 */
export function frameAtTime(frames, t) {
  let lo = 0
  let hi = frames.length - 1
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1
    if (frames[mid].time <= t) {
      lo = mid
    } else {
      hi = mid - 1
    }
  }
  return lo
}

/**
 * Axis-aligned bounds [minX,minY,minZ,maxX,maxY,maxZ] of voxel centres
 * (positions only, a half voxel of margin is added by the caller).
 * @param {Float32Array} positions
 * @param {number} count
 */
export function positionBounds(positions, count) {
  const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]
  for (let n = 0; n < count; n++) {
    for (let a = 0; a < 3; a++) {
      const v = positions[n * 3 + a]
      b[a] = Math.min(b[a], v)
      b[a + 3] = Math.max(b[a + 3], v)
    }
  }
  return b
}

/**
 * Bounds over a set of history frames, margin of half a voxel per side.
 * @param {object[]} frames
 * @param {number} voxelSize
 */
export function historyBounds(frames, voxelSize) {
  const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]
  for (const f of frames) {
    const fb = positionBounds(f.position, frameCount(f))
    for (let a = 0; a < 3; a++) {
      b[a] = Math.min(b[a], fb[a])
      b[a + 3] = Math.max(b[a + 3], fb[a + 3])
    }
  }
  const m = voxelSize / 2
  return b.map((v, i) => (i < 3 ? v - m : v + m))
}

/** Most instances in any frame (the InstancedMesh capacity). */
export function maxFrameCount(frames) {
  let m = 0
  for (const f of frames) {
    m = Math.max(m, frameCount(f))
  }
  return m
}
