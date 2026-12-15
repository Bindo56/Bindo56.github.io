import * as THREE from 'three'
import { loadProofCharacter, type ProofCharacter } from './npcProofCharacter'
import { NpcCrowdInstances, type CrowdFigure } from './npcCrowdInstances'
import type { NearbyNpc } from './npcPopulationProtocol'
import type { SidewalkNetwork, WalkingRoute } from './sidewalkNetwork'
import type { NpcMovement } from './npcMovement'
import { NpcWorld, type NpcEntity } from './npcWorld'

function actionFor(activity: string): string {
  if (activity.includes('commute') || activity === 'errand' || activity === 'shopping'
    || activity === 'street_stroll') return 'walk'
  if (activity === 'work' || activity === 'school' || activity === 'study') return 'work'
  if (activity === 'social_meeting') return 'talk'
  return 'idle'
}

/** Detailed people nearby and lightweight, individually selectable city crowds. */
export class NpcPopulationFigures {
  private readonly group = new THREE.Group()
  private readonly selectedRing = new THREE.Mesh(
    new THREE.RingGeometry(.32, .42, 32),
    new THREE.MeshBasicMaterial({ color: 0xf4c780, side: THREE.DoubleSide,
      depthTest: false, depthWrite: false }),
  )
  private readonly figures = new Map<number, ProofCharacter>()
  private readonly crowd = new NpcCrowdInstances(this.group, () => this.onChange())
  private readonly pending = new Set<number>()
  private readonly npcs = new NpcWorld()
  private readonly rendered = new Set<number>()
  private sidewalks: SidewalkNetwork | null = null
  private worldTimeMs = 0
  private zoneId = 'city'
  private selectedId = 0
  private disposed = false

  constructor(private readonly scene: THREE.Scene, private readonly onChange: () => void) {
    this.group.name = 'Browser-hosted New York FBX NPCs'
    this.selectedRing.rotation.x = -Math.PI / 2
    this.selectedRing.renderOrder = 1000
    this.selectedRing.visible = false
    this.group.add(this.selectedRing)
    this.scene.add(this.group)
  }

  select(npcId: number): void {
    this.selectedId = npcId
    this.npcs.select(npcId)
    const entity = this.npcs.get(npcId)
    this.selectedRing.visible = !!entity?.street
    if (entity?.street) this.selectedRing.position.copy(entity.position).setY(.09)
    if (entity?.street && !entity.detailed) this.setPeople([...this.npcs.byId.values()].map((item) => item.person))
    this.onChange()
  }

  setSidewalkNetwork(network: SidewalkNetwork): void {
    this.sidewalks = network
    if (this.npcs.byId.size) this.setPeople([...this.npcs.byId.values()].map((item) => item.person))
  }

  setZone(id: string): void {
    this.zoneId = id
    this.group.visible = id === 'city'
    this.onChange()
  }

  setPeople(people: NearbyNpc[]): void {
    if (this.disposed) return
    this.npcs.sync(people)
    this.npcs.select(this.selectedId)
    for (const entity of this.npcs.byId.values()) {
      const person = entity.person
      // An assigned home, office, school, shop, or cafe is indoors. Keep its data
      // and camera target, but do not put its person on the street.
      let position = new THREE.Vector3(person.x, .02, person.z)
      const movement = person.movement
      const route = movement && this.sidewalks
        ? this.sidewalks.route(movement.from.anchor_id, movement.to.anchor_id) : null
      if (movement && route && route.length > 0) {
        this.npcs.setTravel(entity, { route, movement })
        this.npcs.setWander(entity, null)
        position = this.travelPosition(entity, route, movement, movement.observedAtMs)
        this.npcs.setStreet(entity, true)
      } else {
        this.npcs.setTravel(entity, null)
        if (this.sidewalks && person.outdoor) {
          const roaming = person.activity === 'tourist_visit' || person.placeKind === 'park_access'
            || person.placeKind === 'station_access' || person.activity === 'outdoor_break'
            || person.activity === 'street_stroll'
          if (roaming) {
            let walk = entity.wanderPlaceId === person.placeId ? entity.wander : undefined
            if (!walk) {
              walk = this.sidewalks.wanderRoute(person.x, person.z, person.npcId) ?? undefined
              if (walk) this.npcs.setWander(entity, walk, person.placeId)
            }
            if (walk) position = this.wanderPosition(entity, walk, this.worldTimeMs || person.observedAtMs)
          } else this.npcs.setWander(entity, null)
          if (!roaming || !entity.wander) {
            const point = this.sidewalks.snap(person.x, person.z)
            position.set(point.x, .09, point.z)
          }
          this.npcs.setStreet(entity, true)
        } else {
          this.npcs.setWander(entity, null)
          this.npcs.setStreet(entity, false)
        }
      }
      entity.position.copy(position)
      if (entity.street && !entity.travel && !entity.wander) entity.heading = 0
    }
    const detailIds = new Set<number>()
    const selected = this.npcs.get(this.selectedId)
    if (selected?.street) detailIds.add(selected.npcId)
    // Worker results are ordered by distance, so spend the detailed FBX budget
    // on the closest people before the instanced crowd takes the remainder.
    for (const person of people) {
      if (detailIds.size >= 24) break
      if (this.npcs.get(person.npcId)?.street) detailIds.add(person.npcId)
    }
    for (const entity of this.npcs.byId.values())
      this.npcs.setDetailed(entity, detailIds.has(entity.npcId))
    for (const [id, figure] of this.figures) if (!this.npcs.get(id)?.detailed) {
      figure.dispose()
      this.figures.delete(id)
    }
    for (const entity of this.npcs.detailed) {
      const id = entity.npcId
      const figure = this.figures.get(id)
      if (figure) {
        figure.group.position.copy(entity.position)
        figure.setAction(this.actionForPerson(entity))
      } else if (!this.pending.has(id)) {
        this.pending.add(id)
        // Jose Campbell is variant zero in the proof. All other people use their stable appearance seed.
        const variant = id === 37669 ? 0 : entity.person.appearanceSeed
        void loadProofCharacter(variant).then((character) => {
          const current = this.npcs.get(id)
          if (this.disposed || !current?.detailed) { character.dispose(); return }
          character.group.name = `city-npc-${id}`
          character.group.userData.npcId = id
          character.group.position.copy(current.position)
          character.setAction(this.actionForPerson(current))
          this.group.add(character.group)
          this.figures.set(id, character)
          this.onChange()
        }).catch((error) => {
          console.error('Could not load 100 People NPC model:', error)
        }).finally(() => { this.pending.delete(id) })
      }
    }
    this.selectedRing.visible = !!selected?.street
    if (selected?.street) this.selectedRing.position.copy(selected.position).setY(.09)
    this.onChange()
  }

  positionFor(npcId: number): THREE.Vector3 | null {
    return this.npcs.get(npcId)?.position.clone() ?? null
  }

  orbitFor(npcId: number): number | null {
    return this.npcs.get(npcId)?.heading ?? null
  }

  private actionForPerson(entity: NpcEntity): string {
    const travel = entity.travel
    if (!travel) return entity.wander ? 'walk' : actionFor(entity.person.activity)
    const seconds = (travel.movement.endMinute - travel.movement.startMinute) * 60
    return seconds > 0 && travel.route.length / seconds > 1.1 ? 'run' : 'walk'
  }

  private travelPosition(entity: NpcEntity, route: WalkingRoute, movement: NpcMovement, worldTimeMs: number): THREE.Vector3 {
    const durationMs = (movement.endMinute - movement.startMinute) * 60000
    const progress = Math.max(0, Math.min(1,
      movement.progress + (worldTimeMs - movement.observedAtMs) / durationMs))
    const point = this.sidewalks!.sample(route, progress)
    const next = this.sidewalks!.sample(route, Math.min(1, progress + .001))
    const previous = this.sidewalks!.sample(route, Math.max(0, progress - .001))
    entity.heading = Math.atan2(next.x - previous.x, next.z - previous.z)
    const sidewalk = this.sidewalks!.snap(point.x, point.z)
    return new THREE.Vector3(sidewalk.x, .09, sidewalk.z)
  }

  private wanderPosition(entity: NpcEntity, route: WalkingRoute, worldTimeMs: number): THREE.Vector3 {
    const phase = ((worldTimeMs / Math.max(1, route.length * 2500) + entity.npcId * .173) % 2 + 2) % 2
    const progress = phase <= 1 ? phase : 2 - phase
    const point = this.sidewalks!.sample(route, progress)
    const direction = phase <= 1 ? .002 : -.002
    const next = this.sidewalks!.sample(route, Math.max(0, Math.min(1, progress + direction)))
    entity.heading = Math.atan2(next.x - point.x, next.z - point.z)
    return new THREE.Vector3(point.x, .09, point.z)
  }

  pick(camera: THREE.Camera, x: number, y: number): number | null {
    if (!this.group.visible) return null
    const ray = new THREE.Raycaster()
    ray.setFromCamera(new THREE.Vector2(x, y), camera)
    for (const hit of ray.intersectObject(this.group, true)) {
      const crowdId = this.crowd.npcIdFor(hit)
      if (crowdId !== null) return crowdId
      let object: THREE.Object3D | null = hit.object
      while (object && object !== this.group) {
        const id = object.userData.npcId
        if (typeof id === 'number' && object.visible) return id
        object = object.parent
      }
    }
    // Instanced morph poses move limbs away from the geometry's base pose. Keep
    // the whole person clickable even when an exact triangle ray misses a limb.
    const center = new THREE.Vector3(), closest = new THREE.Vector3()
    let best: { id: number; distance: number } | null = null
    for (const id of this.rendered) {
      const position = this.npcs.get(id)?.position
      if (!position) continue
      center.set(position.x, position.y + .25, position.z)
      ray.ray.closestPointToPoint(center, closest)
      if (closest.distanceToSquared(center) > .32 ** 2) continue
      const distance = ray.ray.origin.distanceToSquared(center)
      if (!best || distance < best.distance) best = { id, distance }
    }
    return best?.id ?? null
  }

  update(dt: number, viewHeight: number, focus: THREE.Vector3, worldTimeMs: number): boolean {
    this.worldTimeMs = worldTimeMs
    const enabled = this.zoneId === 'city' && viewHeight < 300
    if (this.group.visible !== enabled) {
      this.group.visible = enabled
      this.onChange()
    }
    if (!enabled) return false
    let changed = false
    const radius = Math.max(65, viewHeight * 1.5)
    this.rendered.clear()
    for (const entity of this.npcs.traveling)
      entity.position.copy(this.travelPosition(entity, entity.travel.route, entity.travel.movement, worldTimeMs))
    for (const entity of this.npcs.wandering)
      entity.position.copy(this.wanderPosition(entity, entity.wander, worldTimeMs))
    const distant: CrowdFigure[] = []
    for (const entity of this.npcs.street) {
      const id = entity.npcId
      if (this.figures.has(id)) continue
      const position = entity.position, person = entity.person
      if (Math.hypot(position.x - focus.x, position.z - focus.z) >= radius) continue
      this.rendered.add(id)
      distant.push({ npcId: id, appearanceSeed: person.appearanceSeed,
        x: position.x, y: position.y, z: position.z, heading: entity.heading,
        walking: !!(entity.travel || entity.wander) })
    }
    this.crowd.update(distant, dt)
    const selected = this.npcs.get(this.selectedId)
    if (selected?.street) this.selectedRing.position.copy(selected.position).setY(.09)
    for (const [id, figure] of this.figures) {
      const entity = this.npcs.get(id)
      if (!entity) continue
      const position = entity.position
      figure.group.position.copy(position)
      figure.group.rotation.y = entity.heading
      const visible = Math.hypot(position.x - focus.x, position.z - focus.z) < radius
      if (figure.group.visible !== visible) {
        figure.group.visible = visible
        changed = true
      }
      if (visible) {
        this.rendered.add(id)
        figure.update(dt)
        changed = true
      }
    }
    return changed || distant.length > 0
  }

  dispose(): void {
    this.disposed = true
    for (const figure of this.figures.values()) figure.dispose()
    this.figures.clear()
    this.npcs.clear()
    this.crowd.dispose()
    this.scene.remove(this.group)
    this.selectedRing.geometry.dispose()
    ;(this.selectedRing.material as THREE.Material).dispose()
  }
}
