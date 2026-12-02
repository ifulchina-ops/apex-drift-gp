// Keyboard and pointer input. Arrows or WASD drive, Space is the handbrake
// for drifting, P or Esc pauses, R restarts, M mutes. Menus are clickable
// with the mouse and navigable with the arrow keys plus Enter.

export function makeInput() {
  return {
    keys: new Set(),
    pressed: new Set(),
    pointer: { x: 0, y: 0, down: false, clicked: false },
    anyInput: false,
  };
}

export function attachInput(input, canvas, view) {
  const down = (e) => {
    const code = e.code;
    if (!input.keys.has(code)) input.pressed.add(code);
    input.keys.add(code);
    input.anyInput = true;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) e.preventDefault();
  };
  const up = (e) => input.keys.delete(e.code);
  window.addEventListener('keydown', down);
  window.addEventListener('keyup', up);
  const toView = (e) => {
    const rect = canvas.getBoundingClientRect();
    input.pointer.x = ((e.clientX - rect.left) / rect.width) * view.width;
    input.pointer.y = ((e.clientY - rect.top) / rect.height) * view.height;
  };
  canvas.addEventListener('pointermove', toView);
  canvas.addEventListener('pointerdown', (e) => {
    toView(e);
    input.pointer.down = true;
    input.pointer.clicked = true;
    input.anyInput = true;
  });
  window.addEventListener('pointerup', () => { input.pointer.down = false; });
}

export function readDrivingInput(input) {
  const k = input.keys;
  const left = k.has('ArrowLeft') || k.has('KeyA');
  const right = k.has('ArrowRight') || k.has('KeyD');
  const up = k.has('ArrowUp') || k.has('KeyW');
  const downKey = k.has('ArrowDown') || k.has('KeyS');
  return {
    steer: (right ? 1 : 0) - (left ? 1 : 0),
    throttle: up ? 1 : 0,
    brake: downKey ? 1 : 0,
    handbrake: k.has('Space'),
  };
}

export function wasPressed(input, code) {
  return input.pressed.has(code);
}

export function endInputFrame(input) {
  input.pressed.clear();
  input.pointer.clicked = false;
}

export function pointInRect(px, py, rect) {
  return px >= rect.x && px <= rect.x + rect.w && py >= rect.y && py <= rect.y + rect.h;
}
