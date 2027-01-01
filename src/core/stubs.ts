// Замены на случай, когда модуль упал: игра продолжает работать без него.
import * as THREE from 'three';
import type { Art, Audio, Entities, Fx, Part } from './types';
import { createMats } from '../art/materials';
export const stubArt = (): Art => ({ mats: createMats(), flashes: { pop() {} }, marks: { add() {} }, ground: new THREE.MeshLambertMaterial({ vertexColors: true }) });
export const stubWorld = (): Part => ({});
export const stubEntities = (): Entities => ({ muzzle: () => null, crystal: () => null, enemy: () => null, castle: () => HOME });
const HOME = new THREE.Vector3();
export const stubFx = (): Fx => ({ ghostBeam() {} });
export const stubAudio = (): Audio => ({ unlock() {}, volume: { sound: 1, music: 1 } });
