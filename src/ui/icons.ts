const paths: Record<string, string> = {
  map: '<path d="m3 5 6-2 6 2 6-2v16l-6 2-6-2-6 2V5Zm6-2v16m6-14v16"/>',
  city: '<path d="M3 21h18M5 21V10h14v11M3 10l9-7 9 7M9 21v-6h6v6M7 10V6m10 4V6"/><path d="M8 12h.01M16 12h.01"/>',
  shield: '<path d="M12 3 4 6v6c0 5 8 9 8 9s8-4 8-9V6l-8-3Z"/><path d="m8 12 3 3 5-6"/>',
  officers:
    '<circle cx="10" cy="7" r="3"/><path d="M4 21v-3a6 6 0 0 1 12 0v3M17 4a3 3 0 0 1 0 6m2 4a5 5 0 0 1 2 4v3M8 17h4"/>',
  academy:
    '<path d="M3 4h5a5 5 0 0 1 4 2 5 5 0 0 1 4-2h5v15h-5a5 5 0 0 0-4 2 5 5 0 0 0-4-2H3V4Zm9 2v15M6 8h3m-3 4h3m6-4h3m-3 4h3"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5M8 10h5m-2.5-2.5v5"/>',
  scroll:
    '<path d="M6 3h12v14a4 4 0 0 1-4 4H6a3 3 0 0 1-3-3v-1h12v1a3 3 0 0 1-1 3M6 3a3 3 0 0 0-3 3v1h6V6a3 3 0 0 0-3-3Zm12 0a3 3 0 0 1 3 3v1h-3M9 10h6m-6 3h6"/>',
  swords: '<path d="M5 3 15 13l-2 2L3 5V3h2Zm14 0L9 13l2 2L21 5V3h-2ZM8 16l-5 5m13-5 5 5M5 13l6 6m2-2 6-6"/>',
  close: '<path d="m6 6 12 12M6 18 18 6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  focus: '<path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5"/><circle cx="12" cy="12" r="4"/>',
  mouse: '<rect x="6" y="2" width="12" height="20" rx="6"/><path d="M12 6v4"/>',
  undo: '<path d="M3 9h11a6 6 0 0 1 0 12h-3M3 9l5-5M3 9l5 5"/>',
  settings:
    '<path d="m9 3-.6 2.2-2 .9-2-.6L2 10l1.7 1.6v2.2L2 15l2.4 4.4 2-.6 2 .9L9 22h5l.6-2.3 2-.9 2 .6L21 15l-1.7-1.2v-2.2L21 10l-2.4-4.5-2 .6-2-.9L14 3H9Z"/><circle cx="11.5" cy="12.5" r="3"/>',
  coin: '<circle cx="12" cy="12" r="9"/><path d="M9 9h6v6H9z"/>',
  grain:
    '<path d="M12 21V6m0 4C6 10 5 6 5 6s6-1 7 4Zm0 5c6 0 7-4 7-4s-6-1-7 4Zm0 4c-6 0-7-4-7-4s6-1 7 4Zm0-13c6 0 7-4 7-4s-6-1-7 4Z"/>',
  flag: '<path d="M5 22V3c6-4 8 4 15 0v11c-7 4-9-4-15 0"/>',
  chevron: '<path d="m9 5 7 7-7 7"/>',
};

export function icon(name: string, className = '') {
  return `<svg class="ui-icon ${className}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name] || paths.flag}</svg>`;
}

export function mountIcons(root: ParentNode = document) {
  root.querySelectorAll<HTMLElement>('[data-icon]').forEach((node) => {
    if (!node.querySelector('svg')) node.innerHTML = icon(node.dataset.icon!);
  });
}
