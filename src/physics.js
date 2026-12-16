import { config } from './config.js';
import { roadCenter } from './road.js';

const p = config.physics;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

export class SkatePhysics {
  constructor(sampleGround, centerAt = roadCenter) {
    this.sampleGround = sampleGround;
    this.centerAt = centerAt;
    this.reset();
  }

  reset() {
    this.x = 0;
    this.z = 8;
    this.y = this.sampleGround(this.x, this.z).height + p.boardHeight;
    this.verticalSpeed = 0;
    this.heading = 0;
    this.turn = 0;
    this.charge = 0;
    this.charging = false;
    this.grounded = true;
    this.pushTimer = 0;
    this.pushApplied = false;
    this.setStartSpeed();
    this.manual = 0;
    this.landing = 0;
    this.ollieStrength = 0;
    this.airTime = 0;
    this.timeToLand = 0;
    this.normal = { x: 0, y: 1, z: 0 };
  }

  setStartSpeed() {
    this.speed = p.startSpeed;
    this.cruising = this.speed >= p.maxSpeed;
  }

  startCharge() {
    if (this.grounded) {
      this.charging = true;
      this.charge = 0;
      this.pushTimer = 0;
      this.pushApplied = false;
    }
  }

  releaseCharge() {
    if (this.charging && this.grounded) {
      const ratio = clamp(this.charge / p.maxChargeTime, 0, 1);
      this.verticalSpeed = p.minOllieSpeed + (p.maxOllieSpeed - p.minOllieSpeed) * ratio;
      this.grounded = false;
      this.pushTimer = 0;
      this.pushApplied = false;
      this.ollieStrength = 1;
      this.airTime = 0;
      this.timeToLand = 0;
    }
    this.charging = false;
    this.charge = 0;
  }

  step(dt, input) {
    const speedLimit = input.boost ? p.boostMaxSpeed : Math.max(p.maxSpeed, this.speed);
    const ground = this.sampleGround(this.x, this.z);
    this.normal = ground.normal;
    if (this.charging && this.grounded) this.charge = Math.min(p.maxChargeTime, this.charge + dt);
    if (!this.grounded) {
      this.pushTimer = 0;
      this.pushApplied = false;
    } else if (this.pushTimer === 0 && input.push && !input.brake && !this.charging && !this.cruising && this.manual < 0.05) {
      this.pushTimer = p.pushInterval;
      this.pushApplied = false;
    }
    if (this.pushTimer > 0) {
      this.pushTimer = Math.max(0, this.pushTimer - dt);
      const phase = 1 - this.pushTimer / p.pushInterval;
      if (!this.pushApplied && phase >= p.pushContactPhase) {
        if (!input.brake && !this.cruising) {
          this.speed = Math.min(p.maxSpeed, this.speed + p.pushImpulse);
          if (this.speed >= p.maxSpeed) this.cruising = true;
        }
        this.pushApplied = true;
      }
    }

    const manualTarget = input.manual && this.grounded && this.speed >= p.manualMinSpeed &&
      !input.push && !input.boost && !input.brake && !this.charging && this.pushTimer === 0 ? 1 : 0;
    this.manual += (manualTarget - this.manual) * (1 - Math.exp(-p.manualResponse * dt));

    const digitalSteering = (input.left ? 1 : 0) - (input.right ? 1 : 0);
    const steering = input.steer ? input.steer : digitalSteering;
    const turnTarget = steering * (this.grounded ? 1 : p.airSteeringFactor);
    this.turn += (turnTarget - this.turn) * (1 - Math.exp(-p.steeringResponse * dt));
    const steeringFactor = Math.max(p.minSteeringFactor, Math.min(1, this.speed / p.maxSpeed));
    this.heading += this.turn * p.steeringSpeed * steeringFactor * dt;
    if (this.grounded && this.speed > 0.5 && Math.cos(this.heading) > 0) {
      const roadSlope = this.centerAt(this.z + 0.5) - this.centerAt(this.z - 0.5);
      const roadHeading = Math.atan(roadSlope);
      const normalizedOffset = clamp((this.x - this.centerAt(this.z)) / config.road.rideLimit, -1, 1);
      const targetHeading = roadHeading + normalizedOffset * p.roadAssistAngle;
      const angleDelta = Math.atan2(Math.sin(targetHeading - this.heading), Math.cos(targetHeading - this.heading));
      if (Math.abs(angleDelta) < Math.PI * 0.45) {
        const edgeWeight = steering === 0 ? 1 : Math.max(0, (Math.abs(normalizedOffset) - 0.55) / 0.45) * 0.35;
        this.heading += angleDelta * p.roadAssistStrength * edgeWeight * steeringFactor * dt;
      }
    }
    const dx = -Math.sin(this.heading);
    const dz = -Math.cos(this.heading);

    if (this.grounded) {
      // The surface normal supplies the downhill component along the board.
      const slope = (ground.normal.x * dx + ground.normal.z * dz) / Math.max(ground.normal.y, p.minGroundNormalY);
      this.speed += p.slopeForce * slope * dt;
      if (input.boost && !input.brake && !this.charging) this.speed += p.boostAcceleration * dt;
      if (!this.cruising || input.brake) this.speed -= (p.rollingFriction + this.manual * p.manualDrag) * dt;
      if (input.brake) this.speed -= p.brake * dt;
    }
    // Airborne speed is preserved: only the rider's controls (brake/steer) may slow it.
    if (this.grounded && (!this.cruising || input.brake)) this.speed -= p.airResistance * this.speed * this.speed * dt;
    this.speed = clamp(this.speed, 0, speedLimit);
    if (this.speed >= p.maxSpeed) this.cruising = true;
    else if (this.speed === 0) this.cruising = false;
    this.x += dx * this.speed * dt;
    this.z += dz * this.speed * dt;
    const center = this.centerAt(this.z);
    const offset = this.x - center;
    if (Math.abs(offset) > config.road.rideLimit) {
      this.x = center + Math.sign(offset) * config.road.rideLimit;
      const slope = (this.centerAt(this.z + 0.5) - this.centerAt(this.z - 0.5));
      this.heading = Math.atan(slope) + (dz > 0 ? Math.PI : 0);
      this.turn = 0;
    }

    const nextGround = this.sampleGround(this.x, this.z);
    const floor = nextGround.height + p.boardHeight;
    if (this.grounded && floor < this.y - p.maxGroundDrop) {
      this.grounded = false;
      this.verticalSpeed = 0;
      this.airTime = 0;
      this.timeToLand = 0;
    }
    if (!this.grounded) {
      this.verticalSpeed -= p.gravity * dt;
      this.y += this.verticalSpeed * dt;
      this.airTime += dt;
      // Lets the rig brace for contact instead of snapping into the landing pose.
      this.timeToLand = this.verticalSpeed <= 0
        ? Math.max(0, (this.y - floor) / Math.max(-this.verticalSpeed, 1e-3))
        : 0;
      if (this.y <= floor && this.verticalSpeed <= 0) {
        const impact = -this.verticalSpeed;
        this.y = floor;
        this.verticalSpeed = 0;
        this.grounded = true;
        this.airTime = 0;
        this.timeToLand = 0;
        this.landing = Math.min(1, impact * p.landingDamping);
        if (Math.abs(this.turn) > p.hardLandingThreshold) this.speed *= p.hardLandingSpeedFactor;
      }
    } else {
      this.y = floor;
    }
    this.landing *= Math.exp(-p.landingRecovery * dt);
  }
}
