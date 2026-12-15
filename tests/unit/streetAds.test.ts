import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { buildStreetAds, disposeStreetAds, type AdTile } from '../../src/worlds/skyline/streetAds'

function tile(crop?: AdTile['crop']): AdTile {
  const data = new Uint8ClampedArray(128 * 128 * 4)
  for (let i = 3; i < data.length; i += 4) data[i] = 7
  return { data, width: 128, step: 1, originX: 0, originZ: 0,
    groundByte: 7, lod: 'detail', crop }
}

describe('block street objects', () => {
  it('places deterministic furniture inside the loaded crop and away from roads', () => {
    const road = { id: 'R1', name: 'Main St', points: [[10, 40], [110, 40]] as [number, number][],
      width: 4, sidewalk: true }
    const first = buildStreetAds([road], tile({ x: 40, z: 40, radius: 30 }), [])
    const second = buildStreetAds([road], tile({ x: 40, z: 40, radius: 30 }), [])
    const meshes = [first, second].map((group) => group.children[0] as THREE.InstancedMesh)
    expect(meshes[0].count).toBeGreaterThan(0)
    expect(meshes[0].count).toBe(meshes[1].count)
    const matrix = new THREE.Matrix4(), other = new THREE.Matrix4(), position = new THREE.Vector3()
    for (let i = 0; i < meshes[0].count; i++) {
      meshes[0].getMatrixAt(i, matrix)
      meshes[1].getMatrixAt(i, other)
      expect(matrix.elements).toEqual(other.elements)
      position.setFromMatrixPosition(matrix)
      expect(position.x).toBeGreaterThanOrEqual(10)
      expect(position.x).toBeLessThan(70)
      expect(Math.abs(position.z - 40)).toBeGreaterThan(2)
    }
    disposeStreetAds(first)
    disposeStreetAds(second)
  })
})
