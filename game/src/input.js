// Keyboard and pointer input. Held keys give a selection direction; one-shot presses
// (confirm, pause, survey, zoom, event choices) are queued as bit flags and taken once by
// the loop, so a press between two frames is never lost and never counted twice. Pointer
// clicks are reported as field coordinates for the main loop to hit-test.
export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_SURVEY = 4;
export const ACTION_ZOOM = 8;
export const ACTION_CHOICE_1 = 16;
export const ACTION_CHOICE_2 = 32;
export const ACTION_CHOICE_3 = 64;
export const ACTION_EMERGENCY = 128;

const UP = new Set(['ArrowUp', 'KeyW']);
const DOWN = new Set(['ArrowDown', 'KeyS']);
const LEFT = new Set(['ArrowLeft', 'KeyA']);
const RIGHT = new Set(['ArrowRight', 'KeyD']);
const CONFIRM = new Set(['Space', 'Enter']);
const PAUSE = new Set(['KeyP', 'Escape']);
const SURVEY = new Set(['KeyF']);
const ZOOM = new Set(['KeyM']);
const EMERGENCY = new Set(['KeyR']);
const FIRST_CHOICE = new Set(['KeyE']);
const CHOICES = new Map([['Digit1', 0], ['Digit2', 1], ['Digit3', 2], ['Numpad1', 0], ['Numpad2', 1], ['Numpad3', 2]]);

export function createInput(target, onClick) {
  const held = new Set();
  let actions = 0;
  let click = null;

  function onKeyDown(event) {
    if (event.repeat) return;
    if (UP.has(event.code) || DOWN.has(event.code) || LEFT.has(event.code) || RIGHT.has(event.code)) {
      held.add(event.code);
      event.preventDefault();
    } else if (CONFIRM.has(event.code)) {
      actions |= ACTION_CONFIRM;
      event.preventDefault();
    } else if (PAUSE.has(event.code)) {
      actions |= ACTION_PAUSE;
    } else if (SURVEY.has(event.code)) {
      actions |= ACTION_SURVEY;
    } else if (EMERGENCY.has(event.code)) {
      actions |= ACTION_EMERGENCY;
    } else if (ZOOM.has(event.code)) {
      actions |= ACTION_ZOOM;
    } else if (FIRST_CHOICE.has(event.code)) {
      actions |= ACTION_CHOICE_1;
    } else if (CHOICES.has(event.code)) {
      actions |= [ACTION_CHOICE_1, ACTION_CHOICE_2, ACTION_CHOICE_3][CHOICES.get(event.code)];
    }
  }

  function onKeyUp(event) {
    held.delete(event.code);
  }

  function onPointerDown(event) {
    click = { x: event.clientX, y: event.clientY };
    if (onClick) onClick(click);
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  target.addEventListener('pointerdown', onPointerDown);

  return {
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
    takeClick() {
      const taken = click;
      click = null;
      return taken;
    },
    /** Direction the selection should move: {x, y} in {-1,0,1}. */
    direction() {
      let x = 0;
      let y = 0;
      for (const code of held) {
        if (LEFT.has(code)) x -= 1;
        if (RIGHT.has(code)) x += 1;
        if (UP.has(code)) y -= 1;
        if (DOWN.has(code)) y += 1;
      }
      return { x, y };
    },
  };
}
