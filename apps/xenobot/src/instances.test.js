import {describe, expect, test} from 'bun:test'
import {readFileSync} from 'node:fs'
import {parseHistory, parseVxa} from 'biovox-vxa'
import {
  colorMap, frameAtTime, frameColors, gridColors, gridInstances, historyBounds, legendRows, maxFrameCount,
  positionBounds, recordMatrix, signalRange,
} from './instances.js'

const fx = (name) => readFileSync(new URL(`../fixtures/${name}`, import.meta.url), 'utf8')
const grid = parseVxa(fx('tiny.vxa'))
const history = parseHistory(fx('tiny.history'))

describe('gridInstances', () => {
  const inst = gridInstances(grid)

  test('one instance per non-empty cell, at cell centres', () => {
    expect(inst.count).toBe(3)
    expect([...inst.materials]).toEqual([1, 2, 3])
    expect(inst.pitch).toEqual([0.5, 0.5, 0.5])
    // cell (0,0,0), (1,0,0), (2,1,1): centres at (i + 0.5) * 0.5
    expect([...inst.positions]).toEqual([0.25, 0.25, 0.25, 0.75, 0.25, 0.25, 1.25, 0.75, 0.75])
  })

  test('bounds of the centres', () => {
    expect(positionBounds(inst.positions, inst.count)).toEqual([0.25, 0.25, 0.25, 1.25, 0.75, 0.75])
  })
})

describe('legendRows', () => {
  test('types come from CTE and cilia', () => {
    const rows = legendRows(grid)
    expect(rows.map((r) => [r.name, r.type, r.cells])).toEqual([
      ['Soft & Passive', 'passive', 1],
      ['Active+', 'contractile, ciliated', 1],
      ['Hard', 'contractile', 1],
    ])
  })
})

describe('colours', () => {
  const inst = gridInstances(grid)

  test('material colours are the palette colours', () => {
    const {colors} = gridColors(inst, grid, 'material')
    expect([...colors.slice(0, 3)]).toEqual([0, 1, 1])
    expect([...colors.slice(3, 6)]).toEqual([1, 0, 0])
  })

  test('phase offset maps through the scalar range', () => {
    const {colors, range} = gridColors(inst, grid, 'phaseOffset')
    expect(range).toEqual(grid.scalars[0].range)
    // the lowest occupied value gets the first ramp stop
    const lo = colorMap(range[0], range)
    expect(colorMap(range[0], range)).toEqual(colorMap(-100, range))
    expect(colors.length).toBe(9)
    expect(lo[0]).toBeLessThan(colorMap(range[1], range)[0])
  })

  test('phase offset throws when the design has none', () => {
    expect(() => gridColors(inst, {...grid, scalars: []}, 'phaseOffset')).toThrow()
  })
})

describe('history', () => {
  const {frames} = history.instanceTrack
  const {settings} = history

  test('frames and capacity', () => {
    expect(frames.map((f) => f.materials.length)).toEqual([2, 1, 0])
    expect(maxFrameCount(frames)).toBe(2)
  })

  test('record matrix: translation, rotation about z, scale x voxel size', () => {
    const out = new Float32Array(16)
    // record 1 of frame 0: 90 degrees about z, scale 2 on z (ppp - nnn = 20 -> 20*0.001/0.02 = 1 on each axis)
    recordMatrix(frames[0], 1, settings.voxelSize, out, 0)
    const s = 0.02
    expect(out[0]).toBeCloseTo(0, 6)
    expect(out[1]).toBeCloseTo(s, 6) // x axis maps to +y
    expect(out[4]).toBeCloseTo(-s, 6)
    expect(out[5]).toBeCloseTo(0, 6)
    expect(out[10]).toBeCloseTo(s, 6)
    expect(out[12]).toBeCloseTo(0.03, 6)
    expect(out[15]).toBe(1)
  })

  test('frameAtTime picks the last frame at or before t', () => {
    expect(frameAtTime(frames, 0)).toBe(0)
    expect(frameAtTime(frames, 0.0105)).toBe(1)
    expect(frameAtTime(frames, 0.015)).toBe(1)
    expect(frameAtTime(frames, 1)).toBe(2)
  })

  test('bounds cover every frame with a half voxel of margin', () => {
    const b = historyBounds(frames, settings.voxelSize)
    expect(b[0]).toBeCloseTo(0.01 - 0.01, 6)
    expect(b[3]).toBeCloseTo(0.03 + 0.01, 6)
  })

  test('colours come from the history matColors', () => {
    const c = frameColors(frames[0], settings, 'material')
    expect([...c.slice(0, 3)].map((x) => +x.toFixed(2))).toEqual([0, 0.9, 0.9])
    expect([...c.slice(3, 6)].map((x) => +x.toFixed(2))).toEqual([0.9, 0, 0])
  })

  test('signal mode falls back to material colours if frames carry no signal', () => {
    expect(signalRange(frames)).toBeNull()
    const c = frameColors(frames[0], settings, 'signal')
    expect(c[1]).toBeCloseTo(0.9, 6)
  })

  test('signal heat map when a frame has a signal', () => {
    const f = {...frames[0], signal: Float32Array.of(0, 1)}
    expect(signalRange([f])).toEqual([0, 1])
    const c = frameColors(f, settings, 'signal', [0, 1])
    colorMap(0, [0, 1]).forEach((v, i) => expect(c[i]).toBeCloseTo(v, 5))
    colorMap(1, [0, 1]).forEach((v, i) => expect(c[3 + i]).toBeCloseTo(v, 5))
  })
})
