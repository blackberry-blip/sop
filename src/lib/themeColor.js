export const TAB_THEME_COLORS = {
  welcome: '#0f7655',
  tasks: '#c9eedf',
  query: '#ffefd0',
  profile: '#e5e3fc',
  manager: '#eef0ec',
};

function upsertMeta(name, content) {
  let metas = document.querySelectorAll(`meta[name="${name}"]`);
  if (metas.length === 0) {
    const meta = document.createElement('meta');
    meta.setAttribute('name', name);
    document.head.appendChild(meta);
    metas = [meta];
  }
  metas.forEach((meta) => meta.setAttribute('content', content));
}

/**
 * Syncs browser chrome, Android status/nav bars, and root overscroll background
 * with the active tab color.
 */
export function applyThemeColor(color) {
  if (typeof document === 'undefined' || !color) return;
  upsertMeta('theme-color', color);
  upsertMeta('msapplication-navbutton-color', color);
  document.documentElement.style.backgroundColor = color;
  document.body.style.backgroundColor = color;
}
