interface Position {
  x: number;
  y: number;
}

interface Size {
  width: number;
  height: number;
}

export function setupDraggable() {
  const panel = document.getElementById('debug-panel');
  const handle = document.getElementById('debug-panel-handle');
  if (!panel || !handle) return;

  let isDragging = false;
  let currentX = 0;
  let currentY = 0;
  let initialX = 0;
  let initialY = 0;

  function dragStart(e: MouseEvent) {
    if (!panel) return;

    isDragging = true;
    panel.classList.add('dragging');

    // Get current position
    const rect = panel.getBoundingClientRect();
    currentX = rect.left;
    currentY = rect.top;

    initialX = e.clientX - currentX;
    initialY = e.clientY - currentY;
  }

  function drag(e: MouseEvent) {
    if (!isDragging || !panel) return;
    e.preventDefault();

    // Calculate new position
    currentX = e.clientX - initialX;
    currentY = e.clientY - initialY;

    // Constrain to window bounds
    const rect = panel.getBoundingClientRect();
    const windowWidth = window.innerWidth;
    const windowHeight = window.innerHeight;

    currentX = Math.max(0, Math.min(currentX, windowWidth - rect.width));
    currentY = Math.max(0, Math.min(currentY, windowHeight - rect.height));

    // Apply new position
    panel.style.left = `${currentX}px`;
    panel.style.top = `${currentY}px`;
    panel.style.right = 'auto';
    panel.style.bottom = 'auto';
  }

  function dragEnd() {
    if (!panel) return;
    isDragging = false;
    panel.classList.remove('dragging');
  }

  // Event listeners
  handle.addEventListener('mousedown', dragStart);
  document.addEventListener('mousemove', drag);
  document.addEventListener('mouseup', dragEnd);

  // Clean up
  return () => {
    handle.removeEventListener('mousedown', dragStart);
    document.removeEventListener('mousemove', drag);
    document.removeEventListener('mouseup', dragEnd);
  };
}
