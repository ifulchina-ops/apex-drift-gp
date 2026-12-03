// Keyboard, mouse and touch input. Arrows or WASD drive, Space is the
// handbrake for drifting, P or Esc pauses, R restarts, M mutes. Menus
// are clickable with the mouse and navigable with the arrow keys plus
// Enter. On touch screens, multi-touch on-screen buttons (steer, brake,
// drift, gas) feed the same driving inputs, tracked per pointer so two
// thumbs can steer and throttle at once.

export function makeInput() {
  return {
    keys: new Set(),
    pressed: new Set(),
    pointer: { x: 0, y: 0, down: false, clicked: false },
    pointers: new Map(),
    touchButtons: [],
    touchPressed: new Set(),
    isTouch: false,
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
    return {
      x: ((e.clientX - rect.left) / rect.width) * view.width,
      y: ((e.clientY - rect.top) / rect.height) * view.height,
    };
  };
  canvas.addEventListener('pointermove', (e) => {
    const p = toView(e);
    input.pointer.x = p.x;
    input.pointer.y = p.y;
    if (input.pointers.has(e.pointerId)) input.pointers.set(e.pointerId, p);
  });
  canvas.addEventListener('pointerdown', (e) => {
    const p = toView(e);
    input.pointer.x = p.x;
    input.pointer.y = p.y;
    input.pointer.down = true;
    input.pointer.clicked = true;
    input.anyInput = true;
    if (e.pointerType === 'touch' || e.pointerType === 'pen') input.isTouch = true;
    input.pointers.set(e.pointerId, p);
    if (e.pointerType === 'touch') e.preventDefault();
  });
  const release = (e) => {
    input.pointers.delete(e.pointerId);
    if (input.pointers.size === 0) input.pointer.down = false;
  };
  window.addEventListener('pointerup', release);
  window.addEventListener('pointercancel', release);
  if ('ontouchstart' in window || navigator.maxTouchPoints > 0) input.isTouch = true;
}

export function refreshTouchButtons(input) {
  input.touchPressed.clear();
  for (const p of input.pointers.values()) {
    for (const b of input.touchButtons) {
      if (pointInRect(p.x, p.y, b)) input.touchPressed.add(b.id);
    }
  }
  return input.touchPressed;
}

export function readDrivingInput(input) {
  const k = input.keys;
  const t = input.touchPressed;
  const left = k.has('ArrowLeft') || k.has('KeyA') || t.has('left');
  const right = k.has('ArrowRight') || k.has('KeyD') || t.has('right');
  const up = k.has('ArrowUp') || k.has('KeyW') || t.has('gas');
  const downKey = k.has('ArrowDown') || k.has('KeyS') || t.has('brake');
  return {
    steer: (right ? 1 : 0) - (left ? 1 : 0),
    throttle: up ? 1 : 0,
    brake: downKey ? 1 : 0,
    handbrake: k.has('Space') || t.has('drift'),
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
