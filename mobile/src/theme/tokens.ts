/** Design tokens centralisés (couleurs, espacements, typographie, rayons). */
export const colors = {
  primary: '#0B6E4F',
  primaryDark: '#075239',
  primaryLight: '#E3F3EC',
  accent: '#F2A900',
  accentLight: '#FFF4D6',
  background: '#F6F7F9',
  surface: '#FFFFFF',
  text: '#14201A',
  textSecondary: '#55635B',
  textMuted: '#7C8982',
  border: '#E1E6E3',
  success: '#1C8C4B',
  successLight: '#E4F4EA',
  warning: '#B26A00',
  warningLight: '#FFF1DC',
  danger: '#C0392B',
  dangerLight: '#FBE7E4',
  info: '#1D6FA5',
  infoLight: '#E4F0F8',
  disabled: '#B8C2BC',
  white: '#FFFFFF',
  overlay: 'rgba(10, 20, 15, 0.45)',
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const;

export const radius = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  pill: 999,
} as const;

export const typography = {
  title: { fontSize: 26, fontWeight: '700' as const, lineHeight: 32 },
  heading: { fontSize: 20, fontWeight: '700' as const, lineHeight: 26 },
  subheading: { fontSize: 16, fontWeight: '600' as const, lineHeight: 22 },
  body: { fontSize: 15, fontWeight: '400' as const, lineHeight: 22 },
  bodyStrong: { fontSize: 15, fontWeight: '600' as const, lineHeight: 22 },
  caption: { fontSize: 13, fontWeight: '400' as const, lineHeight: 18 },
  captionStrong: { fontSize: 13, fontWeight: '600' as const, lineHeight: 18 },
  label: { fontSize: 13, fontWeight: '600' as const, lineHeight: 18 },
  amount: { fontSize: 24, fontWeight: '700' as const, lineHeight: 30 },
  small: { fontSize: 12, fontWeight: '400' as const, lineHeight: 16 },
} as const;

export const shadow = {
  card: {
    shadowColor: '#0A1410',
    shadowOpacity: 0.06,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
} as const;
