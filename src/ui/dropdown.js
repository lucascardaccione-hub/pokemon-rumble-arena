// Desplegables propios para todos los <select>: se ven igual que el resto de la interfaz,
// se deslizan hacia abajo y se manejan con mouse, teclado y joystick. El <select> real sigue
// guardando el valor, así que nada más del juego tiene que enterarse.

let panel = null;
let owner = null;

export const openDropdownRoot = () => panel;

export function closeDropdown() {
  if (!panel) return false;
  panel.remove();
  panel = null;
  owner?.classList.remove('dd-open');
  owner = null;
  return true;
}

export function openDropdown(select) {
  if (owner === select) return closeDropdown();
  closeDropdown();
  if (select.disabled || !select.options.length) return false;
  owner = select;
  select.classList.add('dd-open');

  panel = document.createElement('div');
  panel.className = 'dd-panel';
  panel.setAttribute('role', 'listbox');
  [...select.options].forEach((opt, i) => {
    const item = document.createElement('button');
    item.type = 'button';
    item.className = `dd-item${i === select.selectedIndex ? ' selected' : ''}`;
    item.setAttribute('role', 'option');
    item.textContent = opt.textContent;
    item.disabled = opt.disabled;
    item.addEventListener('click', () => {
      const changed = select.selectedIndex !== i;
      select.selectedIndex = i;
      closeDropdown();
      if (changed) select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    panel.appendChild(item);
  });
  // En pantalla completa solo se ve lo que está dentro del elemento ampliado
  (document.fullscreenElement || document.body).appendChild(panel);
  placePanel();
  const current = panel.children[select.selectedIndex];
  if (current) panel.scrollTop = current.offsetTop - panel.clientHeight / 2 + current.offsetHeight / 2;
  return true;
}

function placePanel() {
  const r = owner.getBoundingClientRect();
  const width = Math.min(Math.max(r.width, 220), innerWidth - 16);
  const below = innerHeight - r.bottom - 12;
  const above = r.top - 12;
  const down = below >= 180 || below >= above;
  panel.style.width = `${width}px`;
  panel.style.left = `${Math.max(8, Math.min(r.left, innerWidth - width - 8))}px`;
  panel.style.maxHeight = `${Math.max(120, Math.min(360, down ? below : above))}px`;
  panel.style.top = down ? `${r.bottom + 4}px` : '';
  panel.style.bottom = down ? '' : `${innerHeight - r.top + 4}px`;
}

export function initDropdowns() {
  // Con el dedo se deja el selector nativo del teléfono, que ya es cómodo
  const mouse = () => matchMedia('(pointer: fine)').matches;
  document.addEventListener(
    'mousedown',
    (e) => {
      const select = e.target.closest?.('select');
      if (select && e.button === 0 && mouse()) {
        e.preventDefault();
        select.focus({ preventScroll: true });
        openDropdown(select);
      } else if (panel && !panel.contains(e.target)) {
        closeDropdown();
      }
    },
    true
  );
  window.addEventListener(
    'keydown',
    (e) => {
      if (panel && e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        closeDropdown();
      }
    },
    true
  );
  window.addEventListener('resize', closeDropdown);
  document.addEventListener(
    'scroll',
    (e) => {
      if (panel && e.target !== panel) closeDropdown();
    },
    true
  );
}
