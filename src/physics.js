import RAPIER from "@dimforge/rapier3d-compat";

let physicsWorld;

export async function createPhysics() {
  await RAPIER.init();
  physicsWorld = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  physicsWorld.timestep = 1 / 60;
  physicsWorld.numSolverIterations = 6;
  return physicsWorld;
}

export function addGround(world, width, depth, y = 0) {
  const collider = RAPIER.ColliderDesc.cuboid(width / 2, 0.25, depth / 2)
    .setTranslation(0, y - 0.25, 0)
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
  world.timestep = Math.min(1 / 30, Math.max(1 / 120, dt));
  world.step();
}

export function isPlayerGrounded(body) {
  const p = body.translation();
  const v = body.linvel();
  return p.y <= 1.08 && v.y <= 0.8;
}

export function rapier() {
  return RAPIER;
}
