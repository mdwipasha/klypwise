export type ThemeName = 'dark' | 'light';

/**
 * Brand geometry colors sampled from design/brand/source/*.png (design/brand/tokens.json).
 */
export const BRAND_COLORS = {
  markOnLight: '#17191F',
  markOnDark: '#F4F3EF',
  diamondLime: '#A6E56D',
  tileBg: '#12131D',
} as const;

export interface SemanticTokenSet {
  bg: string;
  sidebar: string;
  surface: string;
  raised: string;
  borderSubtle: string;
  border: string;
  text: string;
  textMuted: string;
  accent: string;
  accentHover: string;
  onAccent: string;
  danger: string;
  warning: string;
  info: string;
}

/**
 * Shipped dark theme tokens matching docs/DESIGN.md §3 and design/brand/tokens.json.
 */
export const TOKENS_DARK: SemanticTokenSet = {
  bg: '#0D0E11',
  sidebar: '#101216',
  surface: '#14161A',
  raised: '#1B1E23',
  borderSubtle: '#1D2025',
  border: '#262A31',
  text: '#E8E9EC',
  textMuted: '#8A8F99',
  accent: '#A6E56D',
  accentHover: '#B4EC80',
  onAccent: '#0D0E11',
  danger: '#F0716B',
  warning: '#E9B44C',
  info: '#6DB3F2',
};

/**
 * Reserved light theme tokens (structure-ready per DESIGN.md §3; not shipped in M2.0).
 */
export const TOKENS_LIGHT_RESERVED: SemanticTokenSet = {
  bg: '#F4F3EF',
  sidebar: '#ECEAE4',
  surface: '#FFFFFF',
  raised: '#E4E2DC',
  borderSubtle: '#DDDAD3',
  border: '#C7C3BA',
  text: '#17191F',
  textMuted: '#555A64',
  accent: '#34660C',
  accentHover: '#2B5509',
  onAccent: '#FFFFFF',
  danger: '#B42318',
  warning: '#8F5600',
  info: '#1558A0',
};
