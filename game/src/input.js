// Keyboard and mouse input. Arrows or WASD to drive, Space or click for
// nitro, Enter or click to start, R to race again, P to pause, M to mute.

export function createInput() {
  const keys = new Set();
  const pressed = new Set(); // edge-triggered, consumed once per frame
  let mouseDown = false;
  let mousePressed = false;

  function keyName(e) {
    return e.code;
  }

  function onKeyDown(e) {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
      e.preventDefault();
    }
    if (!e.repeat) pressed.add(keyName(e));
    keys.add(keyName(e));
  }

  function onKeyUp(e) {
    keys.delete(keyName(e));
  }

  function onMouseDown() {
    mouseDown = true;
    mousePressed = true;
  }

  function onMouseUp() {
    mouseDown = false;
  }

  const input = {
    attach(target) {
      window.addEventListener('keydown', onKeyDown);
      window.addEventListener('keyup', onKeyUp);
      target.addEventListener('mousedown', onMouseDown);
      window.addEventListener('mouseup', onMouseUp);
    },
    held(code) {
      return keys.has(code);
    },
    // True once, the frame the key went down.
    wasPressed(code) {
      return pressed.has(code);
    },
    consume(code) {
      if (pressed.has(code)) {
        pressed.delete(code);
        return true;
      }
      return false;
    },
    endFrame() {
      pressed.clear();
      mousePressed = false;
    },
    get up() {
      return keys.has('ArrowUp') || keys.has('KeyW');
    },
    get down() {
      return keys.has('ArrowDown') || keys.has('KeyS');
    },
    get left() {
      return keys.has('ArrowLeft') || keys.has('KeyA');
    },
    get right() {
      return keys.has('ArrowRight') || keys.has('KeyD');
    },
    get boost() {
      return keys.has('Space') || mouseDown;
    },
    get boostPressed() {
      return pressed.has('Space') || mousePressed;
    },
    get confirm() {
      return pressed.has('Enter') || pressed.has('NumpadEnter') || mousePressed;
    },
  };
  return input;
}
