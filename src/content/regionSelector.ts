import type { RegionRect } from '../shared/types';

const REGION_HOST_ID = 'prismside-region-crop-host';
let activeRegionCleanup: (() => void) | null = null;

/**
 * Launches a high-precision translucent drag-to-select overlay on the webpage.
 * Leaves the selected rectangle crystal-clear via an outer shadow mask, removes
 * itself cleanly before capture, and emits the selected viewport coordinates.
 */
export function startRegionSelector(): Promise<RegionRect | null> {
  if (window !== window.top) return Promise.resolve(null);

  // Clean up any prior active selector AND its capture-phase window listeners cleanly
  if (activeRegionCleanup) {
    activeRegionCleanup();
    activeRegionCleanup = null;
  }
  document.getElementById(REGION_HOST_ID)?.remove();

  return new Promise((resolve) => {
    const host = document.createElement('div');
    host.id = REGION_HOST_ID;
    host.style.cssText = 'position:fixed;inset:0;z-index:2147483647;';
    const shadow = host.attachShadow({ mode: 'open' });

    const style = document.createElement('style');
    style.textContent = `
      :host { all: initial; }
      .ps-region-backdrop {
        position: fixed;
        inset: 0;
        cursor: crosshair;
        user-select: none;
        background: rgba(12, 15, 22, 0.28);
        font-family: "Segoe UI Variable Text", "PingFang SC", "Microsoft YaHei UI", system-ui, sans-serif;
      }
      .ps-region-backdrop.dragging {
        background: transparent;
      }
      .ps-region-tip {
        position: fixed;
        top: 18px;
        left: 50%;
        transform: translateX(-50%);
        padding: 7px 14px;
        border-radius: 999px;
        background: rgba(18, 21, 28, 0.88);
        backdrop-filter: blur(10px);
        color: #f4f6fa;
        font-size: 12.5px;
        font-weight: 500;
        border: 1px solid rgba(255, 255, 255, 0.14);
        box-shadow: 0 8px 28px rgba(0, 0, 0, 0.28);
        pointer-events: none;
        display: flex;
        align-items: center;
        gap: 8px;
        white-space: nowrap;
      }
      .ps-region-tip kbd {
        font-family: ui-monospace, monospace;
        font-size: 11px;
        padding: 1px 6px;
        border-radius: 5px;
        background: rgba(255, 255, 255, 0.14);
        color: #ffffff;
      }
      .ps-region-box {
        position: fixed;
        display: none;
        border: 1.5px solid #ffffff;
        border-radius: 6px;
        box-shadow: 0 0 0 99999px rgba(12, 15, 22, 0.36), 0 0 0 1px rgba(15, 118, 110, 0.85);
        pointer-events: none;
      }
      .ps-region-dim {
        position: fixed;
        display: none;
        padding: 2px 8px;
        border-radius: 6px;
        background: rgba(18, 21, 28, 0.88);
        color: #ffffff;
        font-family: ui-monospace, monospace;
        font-size: 11px;
        font-weight: 500;
        pointer-events: none;
        box-shadow: 0 4px 12px rgba(0, 0, 0, 0.25);
      }
    `;
    shadow.appendChild(style);

    const backdrop = document.createElement('div');
    backdrop.className = 'ps-region-backdrop';

    const tip = document.createElement('div');
    tip.className = 'ps-region-tip';
    tip.innerHTML = '<span>拖拽框选页面区域，松手即同步到右侧直接提问</span><kbd>Esc 取消</kbd>';

    const box = document.createElement('div');
    box.className = 'ps-region-box';

    const dim = document.createElement('div');
    dim.className = 'ps-region-dim';

    backdrop.appendChild(tip);
    backdrop.appendChild(box);
    backdrop.appendChild(dim);
    shadow.appendChild(backdrop);
    document.documentElement.appendChild(host);

    let startX = 0;
    let startY = 0;
    let dragging = false;
    let curRect = { x: 0, y: 0, width: 0, height: 0 };

    let cleanedUp = false;
    const cleanup = (result: RegionRect | null) => {
      if (cleanedUp) return;
      cleanedUp = true;
      if (activeRegionCleanup === cancelCleanup) activeRegionCleanup = null;
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('mousemove', onMouseMove, true);
      window.removeEventListener('mouseup', onMouseUp, true);
      host.remove();
      if (!result) {
        resolve(null);
        return;
      }
      // Wait 2 animation frames so the page repaints cleanly without the dimmed veil before capture
      requestAnimationFrame(() => {
        requestAnimationFrame(() => resolve(result));
      });
    };
    const cancelCleanup = () => cleanup(null);
    activeRegionCleanup = cancelCleanup;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        cleanup(null);
      }
    };

    const updateBox = (clientX: number, clientY: number) => {
      const x = Math.min(startX, clientX);
      const y = Math.min(startY, clientY);
      const width = Math.abs(clientX - startX);
      const height = Math.abs(clientY - startY);
      curRect = { x, y, width, height };

      box.style.display = 'block';
      box.style.left = `${x}px`;
      box.style.top = `${y}px`;
      box.style.width = `${width}px`;
      box.style.height = `${height}px`;

      dim.style.display = 'block';
      dim.textContent = `${Math.round(width)} × ${Math.round(height)}`;
      const dimTop = y + height + 8 < window.innerHeight - 28 ? y + height + 8 : Math.max(8, y - 26);
      dim.style.left = `${Math.min(window.innerWidth - 96, Math.max(8, x))}px`;
      dim.style.top = `${dimTop}px`;
    };

    const onMouseMove = (e: MouseEvent) => {
      if (!dragging) return;
      e.preventDefault();
      updateBox(e.clientX, e.clientY);
    };

    const onMouseUp = (e: MouseEvent) => {
      if (!dragging) return;
      e.preventDefault();
      dragging = false;
      updateBox(e.clientX, e.clientY);

      if (curRect.width < 18 || curRect.height < 18) {
        cleanup(null);
        return;
      }

      cleanup({
        x: Math.round(curRect.x),
        y: Math.round(curRect.y),
        width: Math.round(curRect.width),
        height: Math.round(curRect.height),
        dpr: window.devicePixelRatio || 1,
        viewportWidth: window.innerWidth,
        viewportHeight: window.innerHeight,
      });
    };

    backdrop.addEventListener('mousedown', (e) => {
      if (e.button !== 0) {
        cleanup(null);
        return;
      }
      e.preventDefault();
      dragging = true;
      backdrop.classList.add('dragging');
      tip.style.opacity = '0';
      startX = e.clientX;
      startY = e.clientY;
      updateBox(e.clientX, e.clientY);
    });

    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('mousemove', onMouseMove, true);
    window.addEventListener('mouseup', onMouseUp, true);
  });
}
