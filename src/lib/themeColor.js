export const TAB_THEME_COLORS = {
  welcome: '#4c43d6',
  tasks: '#e5e3fc',
  query: '#e5e3fc',
  profile: '#e5e3fc',
  today: '#e5e3fc',
  sops: '#e5e3fc',
  team: '#e5e3fc',
  inbox: '#e5e3fc',
  manager: '#e5e3fc',
};

function replaceMeta(name, content) {
  const existing = document.querySelectorAll(`meta[name="${name}"]`);
  if (existing.length > 0) {
    existing.forEach((node) => node.remove());
  }
  const meta = document.createElement('meta');
  meta.setAttribute('name', name);
  meta.setAttribute('content', content);
  document.head.appendChild(meta);
}

/**
 * Syncs browser chrome, Android status/gesture bars, and root background
 * with the active tab color.
 */
export function applyThemeColor(color) {
  if (typeof document === 'undefined' || !color) return;
  replaceMeta('color-scheme', 'light');
  replaceMeta('theme-color', color);
  replaceMeta('msapplication-navbutton-color', color);
  document.documentElement.style.colorScheme = 'light';
  document.documentElement.style.backgroundColor = color;
  document.body.style.backgroundColor = color;
}
