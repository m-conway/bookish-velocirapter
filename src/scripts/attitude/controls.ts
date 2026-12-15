import { MathUtils } from 'three';
import {
  channels,
  instruments,
  limit,
  wrapHeading,
  wrapRoll,
  type Channel,
  type State,
} from './mathematics';

export type Options = Record<'hud' | 'sphere' | 'axes', boolean>;

export function controls(
  root: HTMLElement,
  request: () => void,
  camera: (name: string) => void,
  signal: AbortSignal,
) {
  const initial: State = JSON.parse(root.dataset.state!);
  const state = { ...initial };
  const options: Options = JSON.parse(root.dataset.options!);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const keys = new Set<string>();
  const rows = channels.map((key) => ({
    key,
    slider: root.querySelector<HTMLInputElement>(`[data-slider="${key}"]`),
    input: root.querySelector<HTMLInputElement>(`[data-input="${key}"]`),
  }));
  let transition: { from: State; pitch: number; roll: number; elapsed: number } | undefined;
  function sync() {
    for (const { key, slider, input } of rows) {
      const value = String(limit(key, state[key]));
      if (slider && slider.value !== value) slider.value = value;
      if (input && input.value !== value && document.activeElement !== input) input.value = value;
    }
  }
  function interrupt() {
    if (!transition) return;
    // Snap all axes to the displayed increments when an animation is
    // interrupted, including the axis the user is not about to edit.
    transition = undefined;
    for (const key of channels) state[key] = limit(key, state[key]);
    sync();
    request();
  }
  function set(key: Channel, value: number) {
    interrupt();
    state[key] = limit(key, value);
    sync();
    request();
  }
  function release() {
    if (!keys.size) return;
    keys.clear();
    for (const key of channels) state[key] = limit(key, state[key]);
    sync();
    request();
  }
  function reset() {
    release();
    transition = undefined;
    Object.assign(state, initial);
    Object.assign(options, JSON.parse(root.dataset.options!));
    for (const box of root.querySelectorAll<HTMLInputElement>('[data-option]')) {
      box.checked = options[box.dataset.option as keyof Options];
    }
    camera('Isometric');
    sync();
    request();
  }

  for (const { key, slider, input } of rows) {
    slider?.addEventListener('input', () => set(key, slider.valueAsNumber), { signal });
    slider?.addEventListener(
      'keydown',
      (event) => {
        if (key === 'pitch') return;
        const { min, max } = instruments[key];
        const up = event.key === 'ArrowRight' || event.key === 'ArrowUp';
        const down = event.key === 'ArrowLeft' || event.key === 'ArrowDown';
        if ((up && state[key] === max) || (down && state[key] === min)) {
          event.preventDefault();
          set(key, state[key] + (up ? 1 : -1));
        }
      },
      { signal },
    );
    if (!input) continue;
    let before = state[key];
    function commit() {
      if (!input) return;
      if (Number.isFinite(input.valueAsNumber)) set(key, input.valueAsNumber);
      input.value = String(limit(key, state[key]));
      before = state[key];
    }
    input.addEventListener(
      'focus',
      () => {
        interrupt();
        before = limit(key, state[key]);
        input.select();
      },
      { signal },
    );
    input.addEventListener(
      'input',
      () => {
        if (Number.isFinite(input.valueAsNumber)) set(key, input.valueAsNumber);
      },
      { signal },
    );
    input.addEventListener('blur', commit, { signal });
    input.addEventListener('change', commit, { signal });
    input.addEventListener(
      'keydown',
      (event) => {
        if (event.key === 'Escape') {
          input.value = String(before);
          set(key, before);
        }
        if (event.key === 'Enter') {
          event.preventDefault();
          commit();
          input.select();
        }
      },
      { signal },
    );
  }
  root.addEventListener(
    'change',
    (event) => {
      const box = event.target as HTMLInputElement;
      if (box.dataset.option) {
        options[box.dataset.option as keyof Options] = box.checked;
        request();
      }
    },
    { signal },
  );
  root.addEventListener(
    'click',
    (event) => {
      const button = (event.target as HTMLElement).closest('button');
      if (!button) return;
      const { preset, resetKey, view } = button.dataset;
      if (view) camera(view);
      if (resetKey) {
        const key = resetKey as Channel;
        set(key, initial[key]);
      }
      if (button.hasAttribute('data-reset')) reset();
      if (preset) {
        const [pitch, roll] =
          preset === 'random'
            ? [MathUtils.randInt(-180, 180) / 2, MathUtils.randInt(-180, 180)]
            : preset.split(',').map(Number);
        transition = { from: { ...state }, pitch, roll, elapsed: reduced.matches ? 1 : 0 };
        request();
      }
    },
    { signal },
  );

  const stage = root.querySelector<HTMLElement>('[data-stage]')!;
  stage.addEventListener(
    'pointerdown',
    (e) => {
      if (!(e.target as HTMLElement).closest('button, label, input'))
        stage.focus({ preventScroll: true });
    },
    { signal },
  );
  stage.addEventListener(
    'keydown',
    (event) => {
      if (event.target !== stage || event.ctrlKey || event.altKey || event.metaKey) return;
      const key = event.key.toLowerCase();
      if (
        ['arrowleft', 'arrowright', 'arrowup', 'arrowdown', '+', '=', '-'].includes(key) &&
        root.querySelector('[data-external]')
      ) {
        event.preventDefault();
        camera(key);
        return;
      }
      if (!['w', 's', 'a', 'd', 'q', 'e', ' '].includes(key)) return;
      event.preventDefault();
      if (event.repeat) return;
      if (key === ' ') return reset();
      interrupt();
      keys.add(key);
      // Respond to short taps even when keyup precedes the next frame.
      const channel = 'ws'.includes(key) ? 'pitch' : 'ad'.includes(key) ? 'roll' : 'heading';
      move(channel, instruments[channel].step * ('wde'.includes(key) ? 1 : -1));
      request();
    },
    { signal },
  );
  stage.addEventListener(
    'keyup',
    (event) => {
      const key = event.key.toLowerCase();
      if (keys.has(key) && keys.size === 1) release();
      else if (keys.delete(key)) request();
    },
    { signal },
  );
  stage.addEventListener('blur', release, { signal });
  window.addEventListener('blur', release, { signal });

  function move(channel: Channel, delta: number) {
    const value = state[channel] + delta;
    if (channel === 'pitch') state.pitch = MathUtils.clamp(value, -90, 90);
    if (channel === 'roll') state.roll = wrapRoll(value);
    if (channel === 'heading') state.heading = wrapHeading(value);
  }
  function direction(positive: string, negative: string) {
    return Number(keys.has(positive)) - Number(keys.has(negative));
  }
  function advance(dt: number) {
    const changed = Boolean(transition || keys.size);
    if (transition) {
      const t = Math.min(1, (transition.elapsed += dt) / 0.55);
      const { from, pitch, roll } = transition;
      // Ease the commanded axes, then compose a quaternion. This preserves
      // heading and avoids introducing yaw during combined preset changes.
      const f = MathUtils.smootherstep(t, 0, 1);
      state.pitch = MathUtils.lerp(from.pitch, pitch, f);
      state.roll = wrapRoll(from.roll + wrapRoll(roll - from.roll) * f);
      if (t === 1) {
        state.roll = roll;
        transition = undefined;
      }
    }
    if (keys.size) {
      if (direction('w', 's')) move('pitch', direction('w', 's') * dt * 25);
      if (direction('d', 'a')) move('roll', direction('d', 'a') * dt * 55);
      if (direction('e', 'q')) move('heading', direction('e', 'q') * dt * 35);
    }
    if (changed) sync();
    // Stop scheduling frames against a pitch limit or with opposing
    // keys held. A new key press or release restarts the loop.
    const pitchRate = direction('w', 's');
    return Boolean(
      transition ||
      direction('d', 'a') ||
      direction('e', 'q') ||
      (pitchRate && pitchRate * state.pitch < 90),
    );
  }
  // A reattached element may still contain edited form values.
  reset();
  return { state, options, advance, release };
}
