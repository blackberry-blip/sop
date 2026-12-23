export const TAB_THEME_COLORS = {
  welcome: '#141414',
  tasks: '#f4f4f2',
  query: '#f4f4f2',
  attendance: '#f4f4f2',
  profile: '#f4f4f2',
  today: '#f4f4f2',
  sops: '#f4f4f2',
  team: '#f4f4f2',
  inbox: '#f4f4f2',
  manager: '#f4f4f2',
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
