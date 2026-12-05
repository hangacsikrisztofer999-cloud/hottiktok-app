import type { SiteConfig, SiteThemeConfig } from '../types';

/** A Tailwind v4 CSS-változóin keresztül az egész felület átszínezhető. */
export function buildThemeCss(theme: SiteThemeConfig): string {
  const h = Math.round(theme.accentHue);
  const s = Math.round(theme.accentSaturation);
  const shade = (lightness: number, saturation = s) => `hsl(${h} ${saturation}% ${lightness}%)`;

  return `
:root {
  --color-sky-50: ${shade(97)};
  --color-sky-100: ${shade(94)};
  --color-sky-200: ${shade(88)};
  --color-sky-300: ${shade(78)};
  --color-sky-400: ${shade(68)};
  --color-sky-500: ${shade(56)};
  --color-sky-600: ${shade(46)};
  --color-sky-700: ${shade(37)};
  --color-blue-400: ${shade(66, Math.min(s, 88))};
  --color-blue-500: ${shade(56, Math.min(s, 85))};
  --color-blue-600: ${shade(46, Math.min(s, 82))};
  --color-blue-700: ${shade(37, Math.min(s, 80))};
  --color-slate-900: ${theme.textLight};
  --color-slate-50: ${theme.textDark};
  --radius-lg: ${Math.max(0, theme.radius - 4)}px;
  --radius-xl: ${theme.radius}px;
  --radius-2xl: ${theme.radius + 4}px;
  --radius-3xl: ${theme.radius + 10}px;
  --font-display: '${theme.fontDisplay}', system-ui, sans-serif;
  --font-sans: '${theme.fontSans}', system-ui, sans-serif;
}
html { font-size: ${theme.scale}px; }
html:not(.dark) body,
html:not(.dark) .bg-\\[\\#F0F7FF\\] { background-color: ${theme.bgLight}; }
html.dark body,
html.dark .dark\\:bg-\\[\\#060D1A\\] { background-color: ${theme.bgDark}; }
html:not(.dark) .bg-white { background-color: ${theme.surfaceLight}; }
html.dark .dark\\:bg-\\[\\#0B172A\\],
html.dark .dark\\:bg-\\[\\#0B172A\\]\\/90,
html.dark .dark\\:bg-\\[\\#0B172A\\]\\/95 { background-color: ${theme.surfaceDark}; }
`;
}

export function SiteThemeStyle({ config }: { config?: SiteConfig | null }) {
  const theme = config?.theme;
  if (!theme) return null;
  return <style id="hotiktok-site-theme">{buildThemeCss(theme)}</style>;
}
