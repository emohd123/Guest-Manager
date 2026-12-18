import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { RGBELoader } from "three/examples/jsm/loaders/RGBELoader.js";

/**
 * Real furniture for the 3D room (free CC0 models from Poly Haven, see
 * public/3d/CREDITS.txt). Loaded once and shared by every 3D view.
 */
export type FurnitureKind = "chair" | "theatre" | "stool" | "table";
export type FurniturePiece = { geometry: THREE.BufferGeometry; material: THREE.MeshStandardMaterial };

const FILES: Record<FurnitureKind, string> = {
  chair: "/3d/dining_chair_02.glb",
  theatre: "/3d/ArmChair_01.glb",
  stool: "/3d/bar_chair_round_01.glb",
  table: "/3d/round_wooden_table_01.glb",
};

let furniture: Promise<Partial<Record<FurnitureKind, FurniturePiece>>> | null = null;

/** One merged piece per model, standing on the floor and centred. */
export function loadFurniture() {
  furniture ??= (async () => {
    const loader = new GLTFLoader();
    const out: Partial<Record<FurnitureKind, FurniturePiece>> = {};
    await Promise.all(
      (Object.keys(FILES) as FurnitureKind[]).map(async (kind) => {
        try {
          const gltf = await loader.loadAsync(FILES[kind]);
          gltf.scene.updateMatrixWorld(true);
          let mesh: THREE.Mesh | null = null;
          gltf.scene.traverse((child) => {
            if (!mesh && (child as THREE.Mesh).isMesh) mesh = child as THREE.Mesh;
          });
          if (!mesh) return;
          const found = mesh as THREE.Mesh;
          const geometry = found.geometry.clone().applyMatrix4(found.matrixWorld);
          geometry.computeBoundingBox();
          const box = geometry.boundingBox!;
          geometry.translate(-(box.min.x + box.max.x) / 2, -box.min.y, -(box.min.z + box.max.z) / 2);
          geometry.computeBoundingBox();
          geometry.computeBoundingSphere();
          const material = (Array.isArray(found.material) ? found.material[0] : found.material) as THREE.MeshStandardMaterial;
          out[kind] = { geometry, material };
        } catch {
          // Missing file or old browser: the simple furniture stays.
        }
      }),
    );
    return out;
  })();
  return furniture;
}

let parquet: Promise<{ map: THREE.Texture; normalMap: THREE.Texture; roughnessMap: THREE.Texture } | null> | null = null;

/** Photo-real herringbone parquet (colour, bumps and shine). */
export function loadParquet() {
  parquet ??= (async () => {
    try {
      const loader = new THREE.TextureLoader();
      const [map, normalMap, roughnessMap] = await Promise.all([
        loader.loadAsync("/3d/parquet_diff.jpg"),
        loader.loadAsync("/3d/parquet_nor.jpg"),
        loader.loadAsync("/3d/parquet_rough.jpg"),
      ]);
      map.colorSpace = THREE.SRGBColorSpace;
      for (const texture of [map, normalMap, roughnessMap]) {
        texture.wrapS = THREE.RepeatWrapping;
        texture.wrapT = THREE.RepeatWrapping;
        texture.anisotropy = 8;
      }
      return { map, normalMap, roughnessMap };
    } catch {
      return null;
    }
  })();
  return parquet;
}

let hall: Promise<THREE.DataTexture | null> | null = null;

/** Light captured in a real events hall, for true reflections and soft light. */
export function loadHallLight() {
  hall ??= new RGBELoader()
    .loadAsync("/3d/events_hall_1k.hdr")
    .then((texture) => {
      texture.mapping = THREE.EquirectangularReflectionMapping;
      return texture;
    })
    .catch(() => null);
  return hall;
}
