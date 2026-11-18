import { describe, expect, it } from 'vitest'
import { NpcWorld } from '../../src/worlds/npcWorld'
import type { NearbyNpc } from '../../src/worlds/npcPopulationProtocol'

function person(npcId: number, activity = 'street_stroll'): NearbyNpc {
  return { npcId, name: `Person ${npcId}`, role: 'worker', appearanceSeed: npcId,
    activity, placeId: 'park', placeLabel: 'Park', placeKind: 'park_access', outdoor: true,
    x: npcId, z: 0, distance: npcId, observedAtMs: 0, movement: null }
}

describe('nearby NPC world', () => {
  it('keeps stable identities while movement, detail, and selection queries change', () => {
    const npcs = new NpcWorld()
    npcs.sync([person(1), person(2)])
    const first = npcs.get(1)!
    const second = npcs.get(2)!
    npcs.setStreet(first, true)
    npcs.setStreet(second, true)
    npcs.setDetailed(first, true)
    npcs.select(1)
    expect([...npcs.street]).toHaveLength(2)
    expect([...npcs.detailed].map((entity) => entity.npcId)).toEqual([1])
    expect([...npcs.selected].map((entity) => entity.npcId)).toEqual([1])

    const route = { points: [{ x: 1, z: 0 }, { x: 3, z: 0 }], distances: [2], length: 2 }
    npcs.setWander(first, route, 'park')
    expect([...npcs.wandering].map((entity) => entity.npcId)).toEqual([1])
    npcs.setTravel(first, { route, movement: {
      from: { id: 'park', anchor_id: 'park', label: 'Park', x: 1, z: 0 },
      to: { id: 'office', anchor_id: 'office', label: 'Office', x: 3, z: 0 },
      startMinute: 0, endMinute: 10, progress: 0, observedAtMs: 0,
    } })
    expect([...npcs.traveling].map((entity) => entity.npcId)).toEqual([1])
    expect([...npcs.wandering]).toHaveLength(0)

    npcs.sync([person(1, 'commute_to_work')])
    expect(npcs.get(1)).toBe(first)
    expect(first.person.activity).toBe('commute_to_work')
    expect(npcs.get(2)).toBeUndefined()
    npcs.setTravel(first, null)
    npcs.setWander(first, null)
    npcs.setStreet(first, false)
    npcs.select(0)
    expect([...npcs.traveling]).toHaveLength(0)
    expect([...npcs.street]).toHaveLength(0)
    expect([...npcs.selected]).toHaveLength(0)
    npcs.clear()
    expect(npcs.byId.size).toBe(0)
  })
})
