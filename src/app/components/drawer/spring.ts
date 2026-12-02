export const SPRING_STIFFNESS = 300;

export const SPRING_ZETA = 0.95;

export const SPRING_MAX_STEP = 1 / 30;

export interface SpringState {
  readonly x: number;
  readonly vel: number;
}

const SPRING_DAMPING = 2 * Math.sqrt(SPRING_STIFFNESS) * SPRING_ZETA;

const SETTLE_DISTANCE = 0.5;

const SETTLE_VELOCITY = 5;

export const springStep = (
  state: SpringState,
  target: number,
  dt: number
): SpringState => {
  const step = Math.min(Math.max(dt, 0), SPRING_MAX_STEP);
  const accel =
    -SPRING_STIFFNESS * (state.x - target) - SPRING_DAMPING * state.vel;
  const vel = state.vel + accel * step;
  return { x: state.x + vel * step, vel };
};

export const springSettled = (state: SpringState, target: number): boolean =>
  Math.abs(state.x - target) < SETTLE_DISTANCE &&
  Math.abs(state.vel) < SETTLE_VELOCITY;

export const springFrom = (x: number, velocityPerMs: number): SpringState => ({
  x,
  vel: velocityPerMs * 1000,
});
