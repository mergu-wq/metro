import RAPIER from "@dimforge/rapier3d-compat";

let physicsWorld;
const FIXED_STEP = 1 / 60;
let physicsAccumulator = 0;

export async function createPhysics() {
  await RAPIER.init();
  physicsWorld = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  physicsWorld.timestep = FIXED_STEP;
  physicsAccumulator = 0;
  physicsWorld.numSolverIterations = 6;
  return physicsWorld;
}

export function addGround(world, width, depth, y = 0, centerX = 0, centerZ = 0) {
  const collider = RAPIER.ColliderDesc.cuboid(width / 2, 0.25, depth / 2)
    .setTranslation(centerX, y - 0.25, centerZ)
    .setFriction(1.0);
  return world.createCollider(collider);
}

export function addStaticBuildingBox(world, x, z, width, depth, height, yaw = 0) {
  const halfW = width / 2, halfD = depth / 2;
  const desc = RAPIER.ColliderDesc.cuboid(halfW, height / 2, halfD)
    .setTranslation(x, height / 2, z)
    .setFriction(0.9);
  if (yaw) desc.setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) });
  return world.createCollider(desc);
}


export function addStaticTrimesh(world, geometry) {
  if (!world || !geometry?.attributes?.position) {
    throw new Error("A Rapier world and indexed Three.js position geometry are required");
  }
  const position = geometry.attributes.position;
  if (position.itemSize !== 3 || position.count < 3) {
    throw new Error("Static trimesh geometry has an invalid position attribute");
  }

  const vertices = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++) {
    const offset = i * 3;
    vertices[offset] = position.getX(i);
    vertices[offset + 1] = position.getY(i);
    vertices[offset + 2] = position.getZ(i);
  }

  let indices;
  if (geometry.index) {
    indices = Uint32Array.from(geometry.index.array);
  } else {
    if (position.count % 3 !== 0) {
      throw new Error("Non-indexed trimesh geometry must contain complete triangles");
    }
    indices = Uint32Array.from({ length: position.count }, (_, index) => index);
  }
  if (indices.length < 3 || indices.length % 3 !== 0) {
    throw new Error("Static trimesh index data must contain complete triangles");
  }

  const collider = RAPIER.ColliderDesc.trimesh(vertices, indices)
    .setFriction(0.92)
    .setRestitution(0.0);
  return world.createCollider(collider);
}

export function createPlayerBody(world, x, z) {
  const body = world.createRigidBody(
    RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(x, 1.02, z)
      .lockRotations()
      .setLinearDamping(3.5)
      .setCcdEnabled(true)
  );
  const collider = world.createCollider(
    RAPIER.ColliderDesc.capsule(0.52, 0.3)
      .setFriction(0.0)
      .setRestitution(0.0)
      .setDensity(75),
    body
  );
  return { body, collider };
}

export function createVehicleBody(world, x, z) {
  const body = world.createRigidBody(
    RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(x, 0.82, z)
      .enabledRotations(false, true, false)
      .setLinearDamping(0.9)
      .setAngularDamping(2.8)
      .setCcdEnabled(true)
  );
  const collider = world.createCollider(
    RAPIER.ColliderDesc.cuboid(1.04, 0.58, 2.15)
      .setFriction(1.2)
      .setRestitution(0.08)
      .setDensity(380),
    body
  );
  return { body, collider };
}

export function setHorizontalVelocity(body, x, z) {
  const v = body.linvel();
  body.setLinvel({ x, y: v.y, z }, true);
}

export function jumpBody(body, speed = 5.2) {
  const v = body.linvel();
  body.setLinvel({ x: v.x, y: speed, z: v.z }, true);
}

export function teleportBody(body, x, y, z) {
  body.setTranslation({ x, y, z }, true);
  body.setLinvel({ x: 0, y: 0, z: 0 }, true);
  body.wakeUp();
}

export function stepPhysics(world, dt) {
  physicsAccumulator = Math.min(physicsAccumulator + Math.min(dt, 0.1), FIXED_STEP * 5);
  let steps = 0;
  while (physicsAccumulator >= FIXED_STEP && steps < 5) {
    world.timestep = FIXED_STEP;
    world.step();
    physicsAccumulator -= FIXED_STEP;
    steps++;
  }
  return steps;
}

export function isPlayerGrounded(world, player) {
  if (!world || !player?.body || !player?.collider) return false;
  const p = player.body.translation();
  const velocity = player.body.linvel();
  if (velocity.y > 1.35) return false;
  const ray = new RAPIER.Ray({ x: p.x, y: p.y - 0.76, z: p.z }, { x: 0, y: -1, z: 0 });
  const hit = world.castRay(ray, 0.55, true, undefined, undefined, player.collider, player.body);
  return hit !== null && hit.toi <= 0.34 && velocity.y <= 1.35;
}

export function rapier() {
  return RAPIER;
}
