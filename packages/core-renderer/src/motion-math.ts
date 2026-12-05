import type { ShotMotionPreset } from "@platform/contracts";

/**
 * Pure Isomorphic Frame-Stepping Motion Math (Browser Canvas / WebCodecs + Node Sidecar safe)
 */
export interface InterpolateOptions {
  extrapolateLeft?: "clamp" | "extend";
  extrapolateRight?: "clamp" | "extend";
  easing?: (t: number) => number;
}

export function interpolate(
  frame: number,
  inputRange: [number, number],
  outputRange: [number, number],
  options: InterpolateOptions = {}
): number {
  const [inMin, inMax] = inputRange;
  const [outMin, outMax] = outputRange;
  if (inMax === inMin) return outMax;

  let t = (frame - inMin) / (inMax - inMin);
  if (t < 0 && (options.extrapolateLeft ?? "clamp") === "clamp") t = 0;
  if (t > 1 && (options.extrapolateRight ?? "clamp") === "clamp") t = 1;
  if (options.easing) {
    const clamped = Math.max(0, Math.min(1, t));
    t = options.easing(clamped);
  }
  return outMin + t * (outMax - outMin);
}

export interface SpringConfig {
  damping?: number;
  mass?: number;
  stiffness?: number;
}

export function spring(params: {
  frame: number;
  fps: number;
  from?: number;
  to?: number;
  config?: SpringConfig;
}): number {
  const { frame, fps, from = 0, to = 1, config } = params;
  if (frame <= 0) return from;

  const mass = config?.mass ?? 1;
  const stiffness = config?.stiffness ?? 120;
  const damping = config?.damping ?? 14;

  const dt = 1 / (fps * 4);
  const totalSteps = Math.round(frame * 4);
  let position = 0;
  let velocity = 0;

  for (let i = 0; i < totalSteps; i++) {
    const springForce = -stiffness * (position - 1);
    const dampingForce = -damping * velocity;
    const acceleration = (springForce + dampingForce) / mass;
    velocity += acceleration * dt;
    position += velocity * dt;
  }

  return from + position * (to - from);
}

export interface CameraTransform2D {
  scale: number;
  translateX: number;
  translateY: number;
}

export function computeShotCameraTransform(params: {
  preset: ShotMotionPreset;
  localFrame: number;
  durationFrames: number;
  fps: number;
}): CameraTransform2D {
  const { preset, localFrame, durationFrames, fps } = params;
  const maxFrame = Math.max(1, durationFrames - 1);

  switch (preset) {
    case "static_locked":
      return { scale: 1, translateX: 0, translateY: 0 };
    case "parallax_push_in":
      return {
        scale: interpolate(localFrame, [0, maxFrame], [1.0, 1.08]),
        translateX: 0,
        translateY: interpolate(localFrame, [0, maxFrame], [0, -14]),
      };
    case "parallax_pull_out":
      return {
        scale: interpolate(localFrame, [0, maxFrame], [1.09, 1.0]),
        translateX: 0,
        translateY: interpolate(localFrame, [0, maxFrame], [-10, 0]),
      };
    case "detail_pan_right":
      return {
        scale: 1.12,
        translateX: interpolate(localFrame, [0, maxFrame], [-28, 28]),
        translateY: 0,
      };
    case "hero_float": {
      const pop = spring({ frame: localFrame, fps, from: 0.94, to: 1.02 });
      const breathe = Math.sin((localFrame / fps) * Math.PI) * 6;
      return { scale: pop, translateX: 0, translateY: breathe };
    }
    case "controlled_i2v":
      return { scale: 1.0, translateX: 0, translateY: 0 };
  }
}
