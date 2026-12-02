export const SPRING_STIFFNESS = 300;

export const SPRING_ZETA = 0.95;

export const EASE_SAMPLES = 24;

const SPRING_DAMPING = 2 * Math.sqrt(SPRING_STIFFNESS) * SPRING_ZETA;

const SPRING_STEP_MS = 16;

const SETTLE_EPSILON = 0.005;

const DRAWER_TRAVEL_PX = 288;

const MAX_SETTLE_MS = 5000;

const MIN_DURATION_MS = 120;

const MAX_DURATION_MS = 420;

const BASE_DURATION_MS = 320;

const VELOCITY_DURATION_MS = 180;

const DECIMAL_SCALE = 1000;

interface SpringSample {
  readonly time: number;
  readonly position: number;
}

const finiteVelocity = (velocityPerMs: number): number =>
  Number.isFinite(velocityPerMs) ? velocityPerMs : 0;

const simulate = (velocityPerMs: number): readonly SpringSample[] => {
  const secondsPerStep = SPRING_STEP_MS / 1000;
  const samples: SpringSample[] = [{ time: 0, position: 0 }];
  let position = 0;
  let velocity = (finiteVelocity(velocityPerMs) * 1000) / DRAWER_TRAVEL_PX;
  let time = 0;
  while (Math.abs(position - 1) >= SETTLE_EPSILON && time < MAX_SETTLE_MS) {
    const acceleration =
      -SPRING_STIFFNESS * (position - 1) - SPRING_DAMPING * velocity;
    velocity += acceleration * secondsPerStep;
    position += velocity * secondsPerStep;
    if (!(Number.isFinite(position) && Number.isFinite(velocity))) {
      position = 1;
      velocity = 0;
    }
    time += SPRING_STEP_MS;
    samples.push({ time, position });
  }
  return samples;
};

const positionAt = (samples: readonly SpringSample[], time: number): number => {
  const last = samples.at(-1);
  if (last === undefined || time >= last.time) {
    return last?.position ?? 1;
  }
  const step = Math.floor(time / SPRING_STEP_MS);
  const start = samples[step] ?? last;
  const end = samples[step + 1] ?? last;
  const span = end.time - start.time;
  if (span <= 0) {
    return end.position;
  }
  return (
    start.position +
    (end.position - start.position) * ((time - start.time) / span)
  );
};

export const settleDurationMs = (velocityPerMs: number): number => {
  const velocity = Math.abs(finiteVelocity(velocityPerMs));
  const duration = BASE_DURATION_MS - velocity * VELOCITY_DURATION_MS;
  return Math.round(
    Math.min(MAX_DURATION_MS, Math.max(MIN_DURATION_MS, duration))
  );
};

export const springCurve = (velocityPerMs: number): readonly number[] => {
  const samples = simulate(velocityPerMs);
  const settled = samples.at(-1)?.time ?? 0;
  const curve: number[] = [0];
  let previous = 0;
  for (let index = 1; index <= EASE_SAMPLES; index += 1) {
    const time = (settled * index) / EASE_SAMPLES;
    const position = Math.min(1, Math.max(previous, positionAt(samples, time)));
    curve.push(position);
    previous = position;
  }
  curve[EASE_SAMPLES] = 1;
  return curve;
};

const formatPoint = (value: number): string => {
  const rounded = Math.round(value * DECIMAL_SCALE) / DECIMAL_SCALE;
  return String(rounded);
};

export const linearEasing = (velocityPerMs: number): string =>
  `linear(${springCurve(velocityPerMs).map(formatPoint).join(", ")})`;
