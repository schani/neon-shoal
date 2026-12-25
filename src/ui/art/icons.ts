/** Station pictograms on a 24 × 24 grid. `f` marks filled shapes, everything else is a 2-unit stroke. */
const ICONS = {
  menu: '<path d="M4 6h16M4 12h16M4 18h10"/><circle class="f" cx="19" cy="18" r="1.7"/>',
  guide: '<path d="M12 6.2C9.6 4.6 6.8 4.4 3.8 5v13.4c3-.6 5.8-.4 8.2 1.2 2.4-1.6 5.2-1.8 8.2-1.2V5c-3-.6-5.8-.4-8.2 1.2Zm0 0v13.4"/><path d="M7 9.2h1.8M15.2 9.2H17M7 12.6h1.8M15.2 12.6H17"/>',
  undo: '<path d="M8.5 4.5 4 9l4.5 4.5"/><path d="M4.5 9H14a5.5 5.5 0 0 1 0 11H9"/>',
  redo: '<path d="M15.5 4.5 20 9l-4.5 4.5"/><path d="M19.5 9H10a5.5 5.5 0 0 0 0 11h5"/>',
  lens: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 5 5"/><path d="M7.5 12.5v-1.5M10.5 12.5V8.3M13.5 12.5v-2.8" stroke-width="1.7"/>',
  camera: '<path d="M4 8h3.2L9 5.5h6L16.8 8H20a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1Z"/><circle cx="12" cy="13" r="3.3"/>',
  visit: '<circle class="f" cx="13.2" cy="4.3" r="2.2"/><path d="M12.6 8.6 11 14l3.6 2.6.9 4.4M11 14l-1.2 3.6L6.5 21M12.6 8.6l-3.8 1.6L7.6 13M12.6 8.6l2.2 2.6 3.2.9"/>',
  hide: '<path d="M3 12s3.3-6 9-6 9 6 9 6-3.3 6-9 6-9-6-9-6Z"/><circle class="f" cx="12" cy="12" r="2.6"/>',
  build: '<path d="M4 20.5V9.5l5-3 5 3v11ZM2.5 20.5h15"/><path d="M19 3v7M15.5 6.5h7"/><path d="M9 12v.01M9 16v.01" stroke-width="2.6"/>',
  erase: '<path d="M4 20.5V9.5l5-3 5 3v11ZM2.5 20.5h15" stroke-dasharray="2.8 3.2"/><path d="M15.5 6.5h7"/>',
  paint: '<rect x="4" y="4" width="13" height="5.5" rx="1.2"/><path d="M17 6.7h3v5.3h-8.5v3"/><rect class="f" x="9.8" y="15" width="3.4" height="6" rx=".8"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  back: '<path d="M14.5 5.5 8 12l6.5 6.5"/>',
  play: '<path class="f" d="M8 5.2v13.6a.6.6 0 0 0 .9.5l10.3-6.8a.6.6 0 0 0 0-1L8.9 4.7a.6.6 0 0 0-.9.5Z"/>',
  pause: '<rect class="f" x="6.5" y="5" width="4" height="14" rx="1"/><rect class="f" x="13.5" y="5" width="4" height="14" rx="1"/>',
  check: '<path d="m5 12.5 4.7 4.7L19 7.5"/>',
  locate: '<circle cx="12" cy="12" r="6.5"/><path d="M12 2.5v4M12 17.5v4M2.5 12h4M17.5 12h4"/><circle class="f" cx="12" cy="12" r="1.8"/>',
  copy: '<rect x="8.5" y="8.5" width="11.5" height="11.5" rx="1.6"/><path d="M15.5 8.5V5.6A1.6 1.6 0 0 0 13.9 4H5.6A1.6 1.6 0 0 0 4 5.6v8.3a1.6 1.6 0 0 0 1.6 1.6h2.9"/>',
  trash: '<path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13M10.5 11v5.5M13.5 11v5.5"/>',
  save: '<path d="M4 11.5V19a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-7.5"/><path d="M12 3.5V15M7.5 10.5 12 15l4.5-4.5"/>',
  city: '<path d="M4 20V9.5h6V20M10 20V4h6v16M16 20v-8h4.5v8M2.5 20h19"/><path d="M13 7.5v.01M13 11v.01M13 14.5v.01M7 13v.01M7 16.5v.01" stroke-width="1.9"/>',
  walkOut: '<path d="M10 4H5.5a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1H10"/><path d="M9.5 12H20M16 8l4 4-4 4"/>',
  clearSky: '<path d="M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10Z"/><path class="f" d="m16.5 4 .8 1.9 1.9.8-1.9.8-.8 1.9-.8-1.9-1.9-.8 1.9-.8Z"/>',
  mist: '<path d="M7 13.5a4 4 0 0 1 .3-8 5.2 5.2 0 0 1 9.9 1.2 3.5 3.5 0 0 1-.4 6.8Z"/><path d="M12 17.2v.6"/>',
  drizzle: '<path d="M7 13.5a4 4 0 0 1 .3-8 5.2 5.2 0 0 1 9.9 1.2 3.5 3.5 0 0 1-.4 6.8Z"/><path d="M9 17.5v.8M15 17.5v.8M12 19.5v.8"/>',
  downpour: '<path d="M7 12.5a4 4 0 0 1 .3-8 5.2 5.2 0 0 1 9.9 1.2 3.5 3.5 0 0 1-.4 6.8Z"/><path d="m8.5 15.5-1.7 5M13 15.5l-1.7 5M17.5 15.5l-1.7 5"/>',
  smog: '<path d="M4 8.5c1.8-1.7 3.6-1.7 5.4 0s3.6 1.7 5.4 0 3.5-1.6 5.2-.2M4 13c1.8-1.7 3.6-1.7 5.4 0s3.6 1.7 5.4 0 3.5-1.6 5.2-.2M4 17.5c1.8-1.7 3.6-1.7 5.4 0s3.6 1.7 5.4 0 3.5-1.6 5.2-.2"/>',
  storm: '<path d="M7 12.5a4 4 0 0 1 .3-8 5.2 5.2 0 0 1 9.9 1.2 3.5 3.5 0 0 1-.4 6.8"/><path class="f" d="M13.5 10 8.5 16h3.2l-1.4 5 5.2-6.8h-3.3Z"/>',
  glow: '<path d="M8.5 4.5h7M8.5 19.5h7M12 2.5v2M12 19.5v2"/><rect x="6.5" y="4.5" width="11" height="15" rx="5"/><path d="M7 9.5h10M7 14.5h10" stroke-width="1.5"/>',
  hush: '<path d="M4 9.5v5h3.5l4.5 4v-13l-4.5 4Z"/><path d="m16 9.5 5 5M21 9.5l-5 5"/>',
  green: '<path d="M12 21v-9M12 14.5C6.5 14.5 4.5 11 4.5 6c5 0 7.5 2.8 7.5 8.5ZM12 12c0-4.5 2.3-7 7.5-7 0 4.7-2.5 7-7.5 7Z"/>',
  signal: '<path d="M12 11v10M8.5 21h7"/><circle class="f" cx="12" cy="9" r="2"/><path d="M8 13a5.7 5.7 0 0 1 0-8M16 13a5.7 5.7 0 0 0 0-8M5.2 15.5a9.5 9.5 0 0 1 0-13M18.8 15.5a9.5 9.5 0 0 0 0-13"/>',
  view: '<path d="m3 18 5.5-8 4 5.5 2.5-3.2 6 5.7Z"/><circle cx="16.5" cy="6.5" r="2.3"/>',
} as const;

export type IconName = keyof typeof ICONS;

export const iconMarkup = (name: IconName): string =>
  `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${ICONS[name]}</svg>`;
