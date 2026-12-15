import { World } from 'miniplex'
import * as THREE from 'three'
import type { NearbyNpc } from './npcPopulationProtocol'
import type { NpcMovement } from './npcMovement'
import type { WalkingRoute } from './sidewalkNetwork'

export type NpcTravel = { route: WalkingRoute; movement: NpcMovement }

/** Only the nearby NPCs enter this world; the full population stays in the worker. */
export type NpcEntity = {
  npcId: number
  person: NearbyNpc
  position: THREE.Vector3
  heading: number
  wanderPlaceId: string | null
  street?: true
  travel?: NpcTravel
  wander?: WalkingRoute
  detailed?: true
  selected?: true
}

export class NpcWorld {
  readonly world = new World<NpcEntity>()
  readonly byId = new Map<number, NpcEntity>()
  readonly street = this.world.with('street')
  readonly traveling = this.world.with('travel')
  readonly wandering = this.world.with('wander').without('travel')
  readonly detailed = this.world.with('detailed')
  readonly selected = this.world.with('selected')

  sync(people: NearbyNpc[]): void {
    const incoming = new Set(people.map((person) => person.npcId))
    for (const [id, entity] of this.byId) if (!incoming.has(id)) {
      this.world.remove(entity)
      this.byId.delete(id)
    }
    for (const person of people) {
      let entity = this.byId.get(person.npcId)
      if (!entity) {
        entity = this.world.add({ npcId: person.npcId, person,
          position: new THREE.Vector3(person.x, .02, person.z), heading: 0, wanderPlaceId: null })
        this.byId.set(person.npcId, entity)
      } else entity.person = person
    }
  }

  get(id: number): NpcEntity | undefined { return this.byId.get(id) }

  setStreet(entity: NpcEntity, active: boolean): void {
    if (active && !entity.street) this.world.addComponent(entity, 'street', true)
    else if (!active && entity.street) this.world.removeComponent(entity, 'street')
  }

  setTravel(entity: NpcEntity, travel: NpcTravel | null): void {
    if (travel && entity.travel) entity.travel = travel
    else if (travel) this.world.addComponent(entity, 'travel', travel)
    else if (entity.travel) this.world.removeComponent(entity, 'travel')
  }

  setWander(entity: NpcEntity, route: WalkingRoute | null, placeId: string | null = null): void {
    if (route && entity.wander) entity.wander = route
    else if (route) this.world.addComponent(entity, 'wander', route)
    else if (entity.wander) this.world.removeComponent(entity, 'wander')
    entity.wanderPlaceId = route ? placeId : null
  }

  setDetailed(entity: NpcEntity, active: boolean): void {
    if (active && !entity.detailed) this.world.addComponent(entity, 'detailed', true)
    else if (!active && entity.detailed) this.world.removeComponent(entity, 'detailed')
  }

  select(id: number): void {
    for (const entity of this.selected) if (entity.npcId !== id)
      this.world.removeComponent(entity, 'selected')
    const entity = this.get(id)
    if (entity && !entity.selected) this.world.addComponent(entity, 'selected', true)
  }

  clear(): void {
    for (const entity of this.byId.values()) this.world.remove(entity)
    this.byId.clear()
  }
}
