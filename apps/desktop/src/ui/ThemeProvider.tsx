import { createContext, ReactNode, useContext, useEffect, useState } from 'react';
import { SemanticTokenSet, ThemeName, TOKENS_DARK, TOKENS_LIGHT_RESERVED } from './tokens';

export interface ThemeContextValue {
  /** Active shipped theme (M2.0 ships dark only; light tokens are reserved). */
  theme: 'dark';
  tokens: SemanticTokenSet;
  reservedThemes: Record<ThemeName, SemanticTokenSet>;
  reducedMotion: boolean;
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: 'dark',
  tokens: TOKENS_DARK,
  reservedThemes: {
    dark: TOKENS_DARK,
    light: TOKENS_LIGHT_RESERVED,
  },
  reducedMotion: false,
});

function readReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [reducedMotion, setReducedMotion] = useState<boolean>(readReducedMotion);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', 'dark');
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReducedMotion(mq.matches);
    const onChange = (ev: MediaQueryListEvent) => setReducedMotion(ev.matches);
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', onChange);
      return () => mq.removeEventListener('change', onChange);
    }
    return undefined;
  }, []);

  return (
    <ThemeContext.Provider
      value={{
        theme: 'dark',
        tokens: TOKENS_DARK,
        reservedThemes: {
          dark: TOKENS_DARK,
          light: TOKENS_LIGHT_RESERVED,
        },
        reducedMotion,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme(): ThemeContextValue {
  return useContext(ThemeContext);
}
