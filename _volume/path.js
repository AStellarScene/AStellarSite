import { Euler, MathUtils, Matrix3, Matrix4, Vector2, Vector3 } from 'three';

const { clamp, damp, smootherstep } = MathUtils;
const wrap = angle => Math.atan2(Math.sin(angle), Math.cos(angle));

// Two winding lobes with drifting centres and changing reach. Neither the
// path nor the material clock resets when the camera comes back inwards.
function route(s, out) {
  const reach = 0.79 + 0.13 * Math.sin(0.83 * s);
  return out.set(
    -reach * Math.cos(s) + 0.22 * Math.cos(0.37 * s),
    0.27 * Math.sin(1.31 * s) + 0.13 * Math.sin(0.61 * s),
    1.08 + 0.46 * Math.sin(2 * s + 0.28 * Math.sin(0.71 * s)) + 0.17 * Math.sin(0.43 * s)
  );
}

export class Flight {
  static duration = 4.5;
  eye = new Vector3();
  basis = new Matrix3();
  lens = 0.72;
  depth = 0;
  progress = 0;
  active = false;
  steering = new Vector2();
  aim = new Vector2();
  bias = new Vector2();
  drift = new Vector3();
  offset = new Vector3();
  rotation = new Euler(0, 0, 0, 'YXZ');
  matrix = new Matrix4();
  ahead = new Vector3();
  phase = 0;
  yaw = 0;
  pitch = 0;
  bank = 0;
  travelling = false;

  get cruising() { return this.active && this.travelling; }

  setActive(active) {
    this.active = active;
    if (!active) {
      // Select the short way home once, not on each side of the yaw seam.
      if (this.depth === 1) this.yaw = wrap(this.yaw);
      this.steering.set(0, 0);
      this.aim.set(0, 0);
    }
  }

  guide(pixels, width, height) {
    if (!this.cruising) return;
    let best = 0.02;
    for (let y = 1; y < height - 1; y++) {
      for (let x = 1; x < width - 1; x++) {
        const i = 4 * (y * width + x);
        const dx = 2 * (x + 0.5) / width - 1;
        const dy = 2 * (y + 0.5) / height - 1;
        const edge = pixels[i] - Math.min(pixels[i - 4], pixels[i + 4],
          pixels[i - 4 * width], pixels[i + 4 * width]);
        const light = (pixels[i] + pixels[i + 1] + edge) / 510;
        const clearance = Math.min(1, pixels[i + 3] / 90);
        const score = light * clearance - 0.35 * (dx * dx + dy * dy);
        if (score > best) {
          best = score;
          this.aim.set(dx, dy);
        }
      }
    }
  }

  update(dt) {
    this.progress = clamp(this.progress + (this.active ? dt : -dt) / Flight.duration, 0, 1);
    if (this.progress < 1e-8) this.progress = 0;
    if (this.progress > 1 - 1e-8) this.progress = 1;
    const depth = this.depth = smootherstep(this.progress, 0, 1);
    this.lens = 0.72 + depth * 0.09;
    if (!depth) {
      this.eye.set(0, 0, 0);
      this.basis.identity();
      this.bias.set(0, 0);
      this.drift.set(0, 0, 0);
      this.phase = this.yaw = this.pitch = this.bank = 0;
      this.travelling = false;
      return;
    }

    if (!this.travelling) {
      // This part depends only on entry progress, so early returns retrace it.
      this.phase = (this.progress - 1) * 0.43;
      route(this.phase, this.eye);
      this.eye.y += 0.12 * (1 - depth);
      this.yaw = 0.10 * Math.sin(Math.PI * this.progress);
      this.pitch = -0.17 * depth;
      this.bank = 0.10 * Math.sin(Math.PI * this.progress);
      this.travelling = this.progress === 1;
    } else {
      const step = dt * depth;
      route(this.phase, this.eye);
      route(this.phase + 0.05, this.ahead).sub(this.eye);
      this.phase += 0.05 * 0.11 * step / Math.max(0.02, this.ahead.length());
      route(this.phase, this.eye);
      route(this.phase + 0.27, this.ahead).sub(this.eye).normalize();
      this.bias.x = damp(this.bias.x, 0.34 * this.aim.x + 0.20 * this.steering.x, 1.6, step);
      this.bias.y = damp(this.bias.y, 0.28 * this.aim.y + 0.16 * this.steering.y, 1.6, step);
      const turn = wrap(Math.atan2(this.ahead.x, this.ahead.z) + this.bias.x - this.yaw);
      this.yaw += clamp(turn, -0.55, 0.55) * (1 - Math.exp(-1.25 * step));
      this.pitch = damp(this.pitch, -0.58 * Math.asin(this.ahead.y) - this.bias.y, 1.3, step);
      this.bank = damp(this.bank, clamp(-turn * 0.65, -0.26, 0.26), 0.92, step);
      this.offset.set(this.bias.x, this.bias.y, 0).applyMatrix3(this.basis).multiplyScalar(0.22);
      this.drift.lerp(this.offset, 1 - Math.exp(-0.55 * step));
      this.eye.add(this.drift);
    }
    this.eye.multiplyScalar(depth);
    this.rotation.set(this.pitch * depth, this.yaw * depth, this.bank * depth);
    this.basis.setFromMatrix4(this.matrix.makeRotationFromEuler(this.rotation));
  }
}
