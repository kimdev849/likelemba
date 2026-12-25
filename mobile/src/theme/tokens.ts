/**
 * Design tokens pour la refonte LIKELEMBA+.
 * Identité : confiance, proximité, solidarité, simplicité.
 * Plus chaleureux que l'institutionnel froid, mais toujours professionnel.
 * Palette inspirée des tons terre, argile cuite et verts profonds
 * qui évoquent la terre, la communauté et la fiabilité.
 *
 * Principes :
 * - Un seul accent principal (plus chaleureux que le vert forêt profond d'avant)
 * - Des neutres qui ont du caractère (pas de gris anonymes)
 * - Des arrondis variables selon le contexte, jamais mécaniques
 * - Typographie qui porte la personnalité (la police actuelle conservée)
 */

// ── Couleurs ──
// Primary : le vert LIKELEMBA+, adouci mais reconnaissable.
// On garde l'essence (#075C38) mais avec des variantes plus douces.
// L'ancien était trop "fintech rigide", on varie maintenant pour avoir de la chaleur.
export const colors = {
  // Accent principal : Harmonisé avec le bleu officiel de l'icône "App Icon"
  primary: '#1A73E8',         // Bleu moderne et professionnel inspiré de l'icône officielle
  primaryDark: '#0D47A1',    // Pour le texte sur fond ou les hover
  primarySoft: '#4285F4',    // Variante "clair" plus vive pour les actions positives
  primaryLight: '#E8F0FE',   // Fond très clair associé au primary
  primaryBorder: '#D2E3FC',  // Bordure du primary

  // Neutres : plus chaleureux que le pure-white / froids-grises d'avant
  background: '#FAFAF7',     // Très clair, presque blanc cassé — repos pour les yeux
  surface: '#FFFFFF',        // Blanc pur pour les cartes et surfaces critiques
  surfaceSubtle: '#F7F7F4',  // Pour les zones secondaires, non envahissantes
  surfaceUnread: '#FDF4EB',  // Pour les états "non lu / nouvelle activité"
  surfaceDisabled: '#EFEFE8',// Désactivé — toujours lisible mais atténué

  // Textes : profondeur, pas de noir purement agressif
  text: '#182D24',           // Presque noir, mais avec de la profondeur/chaleur
  textSecondary: '#5A6B65',  // Secondaire — assez luisant pour hiérarchiser
  textMuted: '#7A8A85',      // Muted — assez distinct mais sans concurrence
  border: '#E8E8E5',         // Bordure par défaut — subtil
  divider: '#EFEFE8',        // Séparezures légères

  // Statuts — toujours clairs, mais avec des palettes pensées "chaleur/refroidissement"
  success: '#1E7D4E',        // Vert action — "payé", "réussi"
  successLight: '#E8F5E8',   // Fond succès, très léger
  warning: '#8C6A3C',        // Terre / argile — "attention", "en attente"
  warningLight: '#F3E8E0',   // Fond warning
  danger: '#C42D2D',         // Rouge sincere — "échoué", "danger"
  dangerLight: '#FDECEC',    // Fond danger
  info: '#2A5C8A',           // Bleu fonte — "info", "notification"
  infoLight: '#EBF4F9',      // Fond info
  disabled: '#B8C2BC',       // Désactivé — conservé pour cohérence, mais revoir usage

  white: '#FFFFFF',
  whiteMuted: 'rgba(255, 255, 255, 0.78)',
  whiteSubtle: 'rgba(255, 255, 255, 0.14)',
  whiteBorder: 'rgba(255, 255, 255, 0.22)',
  overlay: 'rgba(10, 20, 18, 0.45)',
} as const;

// ── Espacements ──
// Légèrement rééquilibrés : plus de "respir" dans les compositions,
// moins de densité "carde-mania".
export const spacing = {
  xxs: 2,
  xs: 4,
  sm: 6,   // légèrement réduit (was 8) pour plus d'air
  md: 8,   // conservé
  lg: 12,  // légèrement accru (was 16) pour plus de respiration
  xl: 16,  // conservé
  xxl: 24, // conservé
} as const;

// ── Rayons (arrondis) ──
// Plus variés : on n'utilise plus un seul radius par composant.
// xs = petits coins (chips, icônes inline)
// sm = coins standards (inputs, badges)
// md = cartes générales, modals
// lg = grandes cartes, sections importantes
// xl = hero sections, gros blocs d'attention
// pill = pour les chips / tags ronds
// flat = arrondi "plat" pour certains contextes non-carrés
export const radius = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 28,
  pill: 999,
  flat: 0,     // Pour les éléments "plat" sans arrondi (headers, barres)
} as const;

// ── Typographie ──
// CONSERVÉ : la police actuelle est préservée telle quelle.
// Seules les hauteurs de ligne et espacements sont affinés pour meilleure lecture.
// Le "feeling" de la police existante est maintenu — on ne la remplace pas.
export const typography = {
  // Ces valeurs sont légèrement affinées par rapport à l'original pour
  // meilleure lisibilité et hiérarchie, sans changer la police.
  display: { fontSize: 30, fontWeight: '700' as const, lineHeight: 36, letterSpacing: -0.4 },
  title: { fontSize: 25, fontWeight: '700' as const, lineHeight: 31, letterSpacing: -0.3 },
  heading: { fontSize: 19, fontWeight: '700' as const, lineHeight: 25, letterSpacing: -0.25 },
  subheading: { fontSize: 16, fontWeight: '600' as const, lineHeight: 22, letterSpacing: -0.15 },
  body: { fontSize: 15, fontWeight: '400' as const, lineHeight: 22 },
  bodyStrong: { fontSize: 15, fontWeight: '600' as const, lineHeight: 21 },
  caption: { fontSize: 13, fontWeight: '400' as const, lineHeight: 18 },
  captionStrong: { fontSize: 13, fontWeight: '600' as const, lineHeight: 18 },
  label: { fontSize: 13, fontWeight: '600' as const, lineHeight: 18 },
  overline: { fontSize: 11, fontWeight: '600' as const, lineHeight: 14, letterSpacing: 0.4 },
  amountLg: { fontSize: 28, fontWeight: '700' as const, lineHeight: 34, letterSpacing: -0.4, fontVariant: ['tabular-nums'] as ('tabular-nums')[] },
  amount: { fontSize: 22, fontWeight: '700' as const, lineHeight: 28, letterSpacing: -0.3, fontVariant: ['tabular-nums'] as ('tabular-nums')[] },
  tabular: { fontVariant: ['tabular-nums'] as ('tabular-nums')[] },
  small: { fontSize: 12, fontWeight: '400' as const, lineHeight: 16 },
  smallStrong: { fontSize: 12, fontWeight: '600' as const, lineHeight: 16 },
} as const;

// ── Ombres ──
// Plus légères, jamais lourdes. Le "card" n'a plus besoin d'être une boîte
// noire flottante — l'espace et la couleur font le travail.
export const shadow = {
  card: {
    shadowColor: '#0A1A14',
    shadowOpacity: 0.03,     // Légèrement plus léger que 0.04
    shadowRadius: 6,         // Réduit de 10 → 6 pour moins "lourd"
    shadowOffset: { width: 0, height: 1 }, // Plus discret
    elevation: 1,
  },
  raised: {
    shadowColor: '#05291A',
    shadowOpacity: 0.08,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 2,
  },
} as const;