/**
 * Selectable visual themes for G1294 – Cobalt Capstan.
 * Drives both CSS UI variables and 2D Canvas environmental rendering.
 */
export const THEMES = {
  cobalt: {
    id: 'cobalt',
    name: 'Cobalt Deep',
    accent: '#22e3ff',
    primary: '#3482ff',
    highlight: '#ffb020',
    success: '#2ee698',
    crystal: '#22e3ff',
    bgTop: '#07101d',
    bgBottom: '#101f36',
    gridLine: 'rgba(143, 163, 188, 0.08)',
  },
  amber: {
    id: 'amber',
    name: 'Amber Foundry',
    accent: '#ffb020',
    primary: '#ff7a1a',
    highlight: '#ffd56b',
    success: '#7bed9f',
    crystal: '#ff9f43',
    bgTop: '#140b06',
    bgBottom: '#261409',
    gridLine: 'rgba(255, 176, 32, 0.08)',
  },
  emerald: {
    id: 'emerald',
    name: 'Emerald Brine',
    accent: '#2ee698',
    primary: '#00b894',
    highlight: '#55efc4',
    success: '#22e3ff',
    crystal: '#2ee698',
    bgTop: '#061412',
    bgBottom: '#0c2620',
    gridLine: 'rgba(46, 230, 152, 0.08)',
  },
  crimson: {
    id: 'crimson',
    name: 'Crimson Core',
    accent: '#ff5e78',
    primary: '#d63031',
    highlight: '#ff9f43',
    success: '#55efc4',
    crystal: '#ff6b81',
    bgTop: '#14060b',
    bgBottom: '#290c17',
    gridLine: 'rgba(255, 94, 120, 0.08)',
  },
};

export const THEME_ORDER = ['cobalt', 'amber', 'emerald', 'crimson'];

export function getThemeById(id) {
  return THEMES[id] || THEMES.cobalt;
}
