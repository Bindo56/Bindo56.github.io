import * as THREE from 'three'

export type AdRoad = { id: string; name: string; points: [number, number][]; width: number; sidewalk?: boolean; bridge?: boolean }
export type AdTile = { data: Uint8ClampedArray; width: number; step: number; originX: number; originZ: number;
  groundByte: number; lod: 'standard' | 'detail'; crop?: { x: number; z: number; radius: number } }
export type AdTree = [number, number, number, number]
export type StreetPlace = { id: string; label: string; kind: string; x: number; z: number;
  buildingX: number; buildingZ: number }
type Block = { x: number; y: number; z: number; w: number; h: number; d: number; color: number; angle: number }
type Sign = { x: number; z: number; angle: number }
const signLabels = ['CAFE', 'FOOD', 'MARKET', 'STORE', 'SCHOOL', 'CLINIC', 'LIBRARY', 'OFFICE', 'COMMUNITY'] as const
type SignLabel = typeof signLabels[number]
const signFor: Record<string, SignLabel> = { cafe: 'CAFE', restaurant: 'FOOD', grocery: 'MARKET',
  retail: 'STORE', school: 'SCHOOL', clinic: 'CLINIC', library: 'LIBRARY', office: 'OFFICE', community: 'COMMUNITY' }
const colors: Record<string, number> = { cafe: 0x994f40, restaurant: 0xb2773a, grocery: 0x49775a,
  retail: 0x507397, school: 0x6f638d, clinic: 0x578b91, library: 0x826b48,
  office: 0x61798b, community: 0x718657, home: 0x756c61 }

function hash(value: string): number {
  let result = 2166136261
  for (let i = 0; i < value.length; i++) result = Math.imul(result ^ value.charCodeAt(i), 16777619)
  return result >>> 0
}

function inTile(tile: AdTile, x: number, z: number): boolean {
  return x >= tile.originX && z >= tile.originZ && x < tile.originX + tile.width * tile.step
    && z < tile.originZ + tile.width * tile.step
    && (!tile.crop || (Math.abs(x - tile.crop.x) < tile.crop.radius && Math.abs(z - tile.crop.z) < tile.crop.radius))
}

function onGround(tile: AdTile, x: number, z: number): boolean {
  if (!inTile(tile, x, z)) return false
  const px = Math.floor((x - tile.originX) / tile.step), pz = Math.floor((z - tile.originZ) / tile.step)
  return tile.data[(pz * tile.width + px) * 4 + 3] <= tile.groundByte + 1
}

function add(out: Block[], x: number, y: number, z: number, w: number, h: number, d: number,
  color: number, angle = 0): void { out.push({ x, y, z, w, h, d, color, angle }) }

function frontage(out: Block[], signs: Map<SignLabel, Sign[]>, place: StreetPlace): void {
  const dx = place.x - place.buildingX, dz = place.z - place.buildingZ
  const length = Math.hypot(dx, dz)
  if (length < .01) return
  const nx = dx / length, nz = dz / length, tx = nz, tz = -nx
  const angle = Math.atan2(nx, nz)
  const part = (along: number, outward: number, y: number, w: number, h: number, d: number, color: number) =>
    add(out, place.x + tx * along + nx * outward, y, place.z + tz * along + nz * outward,
      w, h, d, color, angle)
  // All parts sit against the facade. The entrance connector remains clear for NPCs.
  part(0, .045, .47, .62, .88, .07, 0x26373e)
  part(.22, .09, .47, .045, .05, .035, 0xe7c887)
  for (const side of [-1, 1]) {
    part(side * .76, .045, .58, .62, .67, .07, 0x72a4aa)
    part(side * 1.09, .08, .58, .08, .77, .1, 0x584e42)
  }
  if (place.kind === 'home') { part(0, .12, 1.03, .88, .1, .27, colors.home); return }
  const color = colors[place.kind] ?? colors.retail
  part(0, .28, 1.29, 2.35, .14, .56, color)
  for (let stripe = -2; stripe <= 2; stripe++)
    part(stripe * .46, .53, 1.23, .23, .13, .07, stripe % 2 ? 0xe8dfca : color)
  const label = signFor[place.kind] ?? 'STORE'
  signs.get(label)!.push({ x: place.x + nx * .12, z: place.z + nz * .12, angle })
}

function furniture(out: Block[], kind: number, x: number, z: number, angle: number): void {
  const part = (along: number, depth: number, y: number, w: number, h: number, d: number, color: number) =>
    add(out, x + along * Math.cos(angle) + depth * Math.sin(angle), y,
      z - along * Math.sin(angle) + depth * Math.cos(angle), w, h, d, color, angle)
  if (kind === 0 || kind === 6) {
    part(0, 0, 1.18, .12, 2.28, .12, 0x424b4c)
    part(.33, 0, 2.3, .76, .1, .12, 0x424b4c)
    part(.68, 0, 2.22, .23, .15, .23, 0xf4df9d)
  } else if (kind === 1) {
    part(0, 0, .34, 1.25, .12, .42, 0x886445)
    part(0, .18, .55, 1.25, .38, .1, 0x886445)
    for (const side of [-1, 1]) part(side * .48, 0, .16, .11, .32, .36, 0x3a4442)
  } else if (kind === 2) {
    part(0, 0, .22, .22, .42, .22, 0xb73e32)
    part(0, 0, .45, .34, .09, .34, 0xd1513c)
    part(0, 0, .56, .14, .16, .14, 0xb73e32)
  } else if (kind === 3) {
    part(0, 0, .3, .4, .55, .4, 0x455d54)
    part(0, 0, .59, .49, .08, .49, 0x2b3b37)
  } else if (kind === 4) {
    part(0, 0, .27, .12, .52, .12, 0x444f57)
    part(0, 0, .65, .48, .32, .33, 0x416b96)
    part(0, .17, .66, .28, .06, .025, 0xd2d7d0)
  } else {
    part(0, 0, .2, .64, .38, .48, 0x776451)
    part(-.15, 0, .57, .32, .42, .32, 0x4e874e)
    part(.16, 0, .61, .34, .49, .34, 0x699b54)
  }
}

function roadSamples(road: AdRoad): { x: number; z: number; nx: number; nz: number }[] {
  const segments: { ax: number; az: number; bx: number; bz: number; length: number }[] = []
  let length = 0
  for (let i = 1; i < road.points.length; i++) {
    const [ax, az] = road.points[i - 1], [bx, bz] = road.points[i]
    const segment = Math.hypot(bx - ax, bz - az)
    if (segment > .01) { segments.push({ ax, az, bx, bz, length: segment }); length += segment }
  }
  if (length < 9) return []
  const count = Math.min(48, Math.max(1, Math.floor(length / 11)))
  const result: { x: number; z: number; nx: number; nz: number }[] = []
  for (let i = 0; i < count; i++) {
    let target = length * (i + .5) / count
    for (const segment of segments) {
      if (target > segment.length) { target -= segment.length; continue }
      const t = target / segment.length
      result.push({ x: segment.ax + (segment.bx - segment.ax) * t,
        z: segment.az + (segment.bz - segment.az) * t,
        nx: -(segment.bz - segment.az) / segment.length,
        nz: (segment.bx - segment.ax) / segment.length })
      break
    }
  }
  return result
}

function signTexture(label: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 256; canvas.height = 64
  const context = canvas.getContext('2d')!
  context.fillStyle = '#24353b'; context.fillRect(0, 0, 256, 64)
  context.fillStyle = '#e7d4a7'; context.fillRect(3, 3, 250, 4); context.fillRect(3, 57, 250, 4)
  context.font = 'bold 29px monospace'; context.textAlign = 'center'; context.textBaseline = 'middle'
  context.fillText(label, 128, 33, 242)
  const texture = new THREE.CanvasTexture(canvas)
  texture.magFilter = THREE.NearestFilter
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

/** Blocky mapped entrances and repeatable pavement objects for one loaded tile. */
export function buildStreetAds(roads: AdRoad[], tile: AdTile, trees: AdTree[],
  places: StreetPlace[] = [], footpathWidth = 2): THREE.Group {
  const group = new THREE.Group()
  group.name = 'Block storefronts and street furniture'
  const blocks: Block[] = []
  const signs = new Map<SignLabel, Sign[]>(signLabels.map((label) => [label, []]))
  const entrances = places.filter((place) => inTile(tile, place.x, place.z))
  for (const place of entrances) frontage(blocks, signs, place)
  const occupied = new Set<string>()
  let furnitureCount = 0
  const left = tile.crop ? Math.max(tile.originX, tile.crop.x - tile.crop.radius) : tile.originX
  const right = tile.crop ? Math.min(tile.originX + tile.width * tile.step, tile.crop.x + tile.crop.radius)
    : tile.originX + tile.width * tile.step
  const top = tile.crop ? Math.max(tile.originZ, tile.crop.z - tile.crop.radius) : tile.originZ
  const bottom = tile.crop ? Math.min(tile.originZ + tile.width * tile.step, tile.crop.z + tile.crop.radius)
    : tile.originZ + tile.width * tile.step
  for (const road of roads) {
    if (road.bridge || !road.sidewalk || road.points.length < 2 || road.width < 1.2) continue
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity
    for (const [x, z] of road.points) {
      minX = Math.min(minX, x); maxX = Math.max(maxX, x)
      minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z)
    }
    const reach = road.width / 2 + footpathWidth + 2
    if (maxX + reach < left || minX - reach >= right || maxZ + reach < top || minZ - reach >= bottom) continue
    const first = road.points[0], last = road.points.at(-1)!
    for (const [index, point] of roadSamples(road).entries()) for (const side of [-1, 1]) {
      const offset = road.width / 2 + footpathWidth * .88
      const x = point.x + point.nx * offset * side, z = point.z + point.nz * offset * side
      if (!onGround(tile, x, z) || Math.hypot(x - first[0], z - first[1]) < 4
        || Math.hypot(x - last[0], z - last[1]) < 4) continue
      if (trees.some(([tx, tz]) => Math.hypot(x - tx, z - tz) < 2.4)
        || entrances.some((entry) => Math.hypot(x - entry.x, z - entry.z) < 2.2)) continue
      const cell = `${Math.round(x / 4)},${Math.round(z / 4)}`
      if (occupied.has(cell)) continue
      occupied.add(cell)
      furniture(blocks, (hash(road.id) + index * 3 + side + 7) % 7, x, z,
        Math.atan2(point.nx * side, point.nz * side))
      furnitureCount++
    }
  }
  if (blocks.length) {
    const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshBasicMaterial({ color: 0xffffff, fog: true }), blocks.length)
    mesh.name = `${entrances.length} entrances and ${furnitureCount} street objects`
    const dummy = new THREE.Object3D()
    blocks.forEach((item, index) => {
      dummy.position.set(item.x, item.y, item.z)
      dummy.rotation.set(0, item.angle, 0)
      dummy.scale.set(item.w, item.h, item.d)
      dummy.updateMatrix()
      mesh.setMatrixAt(index, dummy.matrix)
      mesh.setColorAt(index, new THREE.Color(item.color))
    })
    mesh.instanceMatrix.needsUpdate = true
    mesh.instanceColor!.needsUpdate = true
    mesh.computeBoundingSphere()
    group.add(mesh)
  }
  for (const [label, items] of signs) {
    if (!items.length) continue
    const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ map: signTexture(label), side: THREE.DoubleSide, fog: true }), items.length)
    mesh.name = `${label} storefront signs`
    const dummy = new THREE.Object3D()
    items.forEach((item, index) => {
      dummy.position.set(item.x, 1.58, item.z)
      dummy.rotation.set(0, item.angle, 0)
      dummy.scale.set(1.92, .46, 1)
      dummy.updateMatrix()
      mesh.setMatrixAt(index, dummy.matrix)
    })
    mesh.instanceMatrix.needsUpdate = true
    mesh.computeBoundingSphere()
    group.add(mesh)
  }
  return group
}

export function disposeStreetAds(group: THREE.Group): void {
  group.traverse((item) => {
    if (!(item instanceof THREE.InstancedMesh)) return
    item.geometry.dispose()
    const material = item.material as THREE.MeshBasicMaterial
    material.map?.dispose()
    material.dispose()
    item.dispose()
  })
}
