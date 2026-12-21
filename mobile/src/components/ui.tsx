import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, radius, shadow, spacing, typography } from '@/theme';
import { toneColors, type StatusDisplay } from '@/utils/status';

export function Card({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function SectionTitle({ children, right }: { children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <View style={styles.sectionTitleRow}>
      <Text style={styles.sectionTitle}>{children}</Text>
      {right}
    </View>
  );
}

type ButtonProps = {
  title: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'outline' | 'danger' | 'ghost';
  size?: 'md' | 'sm';
  loading?: boolean;
  disabled?: boolean;
  icon?: keyof typeof Ionicons.glyphMap;
  style?: StyleProp<ViewStyle>;
};

export function Button({ title, onPress, variant = 'primary', size = 'md', loading, disabled, icon, style }: ButtonProps) {
  const isDisabled = disabled || loading;
  const palette = {
    primary: { bg: colors.primary, fg: colors.white, border: colors.primary },
    secondary: { bg: colors.primaryLight, fg: colors.primaryDark, border: colors.primaryLight },
    outline: { bg: colors.surface, fg: colors.primary, border: colors.primary },
    danger: { bg: colors.dangerLight, fg: colors.danger, border: colors.dangerLight },
    ghost: { bg: 'transparent', fg: colors.textSecondary, border: 'transparent' },
  }[variant];
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={isDisabled}
      style={({ pressed }) => [
        styles.button,
        size === 'sm' && styles.buttonSm,
        { backgroundColor: palette.bg, borderColor: palette.border, opacity: isDisabled ? 0.55 : pressed ? 0.85 : 1 },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={palette.fg} />
      ) : (
        <>
          {icon ? <Ionicons name={icon} size={size === 'sm' ? 16 : 18} color={palette.fg} style={{ marginRight: 6 }} /> : null}
          <Text style={[styles.buttonText, size === 'sm' && { fontSize: 13 }, { color: palette.fg }]}>{title}</Text>
        </>
      )}
    </Pressable>
  );
}

type TextFieldProps = TextInputProps & {
  label?: string;
  error?: string | null;
  hint?: string;
  right?: React.ReactNode;
};

export const TextField = React.forwardRef<React.ComponentRef<typeof TextInput>, TextFieldProps>(function TextField(
  { label, error, hint, right, style, multiline, ...rest },
  ref,
) {
  return (
    <View style={{ marginBottom: spacing.md }}>
      {label ? <Text style={styles.fieldLabel}>{label}</Text> : null}
      <View style={[styles.inputWrap, multiline && styles.inputWrapMultiline, error ? { borderColor: colors.danger } : null]}>
        <TextInput
          ref={ref}
          placeholderTextColor={colors.textMuted}
          multiline={multiline}
          style={[styles.input, multiline && { minHeight: 88, textAlignVertical: 'top' }, style as TextStyle]}
          {...rest}
        />
        {right}
      </View>
      {error ? <Text style={styles.fieldError}>{error}</Text> : null}
      {!error && hint ? <Text style={styles.fieldHint}>{hint}</Text> : null}
    </View>
  );
});

export function Badge({ display, small }: { display: StatusDisplay; small?: boolean }) {
  const { bg, fg } = toneColors(display.tone);
  return (
    <View style={[styles.badge, small && { paddingHorizontal: 8, paddingVertical: 2 }, { backgroundColor: bg }]}>
      <Text style={[styles.badgeText, small && { fontSize: 11 }, { color: fg }]} numberOfLines={1}>
        {display.label}
      </Text>
    </View>
  );
}

export function ProgressBar({ percent }: { percent: number }) {
  const clamped = Math.max(0, Math.min(100, Math.round(percent)));
  return (
    <View style={styles.progressTrack}>
      <View style={[styles.progressFill, { width: `${clamped}%` }]} />
    </View>
  );
}

export function LoadingState({ label = 'Chargement…' }: { label?: string }) {
  return (
    <View style={styles.stateBox}>
      <ActivityIndicator color={colors.primary} />
      <Text style={styles.stateText}>{label}</Text>
    </View>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <View style={styles.stateBox}>
      <Ionicons name="alert-circle-outline" size={36} color={colors.danger} />
      <Text style={[styles.stateText, { color: colors.text }]}>{message}</Text>
      {onRetry ? <Button title="Réessayer" variant="outline" size="sm" onPress={onRetry} /> : null}
    </View>
  );
}

export function EmptyState({ icon = 'folder-open-outline', title, message }: { icon?: keyof typeof Ionicons.glyphMap; title: string; message?: string }) {
  return (
    <View style={styles.stateBox}>
      <Ionicons name={icon} size={40} color={colors.textMuted} />
      <Text style={[styles.stateText, { color: colors.text, fontWeight: '600' }]}>{title}</Text>
      {message ? <Text style={styles.stateText}>{message}</Text> : null}
    </View>
  );
}

export function ErrorBanner({ message }: { message?: string | null }) {
  if (!message) return null;
  return (
    <View style={styles.errorBanner}>
      <Ionicons name="alert-circle" size={18} color={colors.danger} />
      <Text style={styles.errorBannerText}>{message}</Text>
    </View>
  );
}

export function InfoBanner({ message, tone = 'info' }: { message: string; tone?: 'info' | 'warning' | 'success' }) {
  const palette = {
    info: { bg: colors.infoLight, fg: colors.info, icon: 'information-circle' as const },
    warning: { bg: colors.warningLight, fg: colors.warning, icon: 'time' as const },
    success: { bg: colors.successLight, fg: colors.success, icon: 'checkmark-circle' as const },
  }[tone];
  return (
    <View style={[styles.infoBanner, { backgroundColor: palette.bg }]}>
      <Ionicons name={palette.icon} size={18} color={palette.fg} />
      <Text style={[styles.infoBannerText, { color: palette.fg }]}>{message}</Text>
    </View>
  );
}

export function KeyValue({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <View style={styles.kvRow}>
      <Text style={styles.kvLabel}>{label}</Text>
      <Text style={[styles.kvValue, strong && { fontWeight: '700', color: colors.text }]}>{value}</Text>
    </View>
  );
}

export function MenuRow({ icon, title, subtitle, onPress, right, tone = 'default' }: { icon: keyof typeof Ionicons.glyphMap; title: string; subtitle?: string; onPress?: () => void; right?: React.ReactNode; tone?: 'default' | 'danger' }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.menuRow, { opacity: pressed ? 0.7 : 1 }]}>
      <View style={[styles.menuIcon, tone === 'danger' && { backgroundColor: colors.dangerLight }]}>
        <Ionicons name={icon} size={20} color={tone === 'danger' ? colors.danger : colors.primary} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[styles.menuTitle, tone === 'danger' && { color: colors.danger }]}>{title}</Text>
        {subtitle ? <Text style={styles.menuSubtitle}>{subtitle}</Text> : null}
      </View>
      {right ?? (onPress ? <Ionicons name="chevron-forward" size={18} color={colors.textMuted} /> : null)}
    </Pressable>
  );
}

export const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.lg,
    marginBottom: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadow.card,
  },
  sectionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.sm,
    marginTop: spacing.xs,
  },
  sectionTitle: { ...typography.subheading, color: colors.text },
  button: {
    minHeight: 52,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.md,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonSm: { minHeight: 40, paddingHorizontal: spacing.md, borderRadius: radius.sm },
  buttonText: { ...typography.bodyStrong, textAlign: 'center' },
  fieldLabel: { ...typography.label, color: colors.text, marginBottom: 6 },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
  },
  inputWrapMultiline: { alignItems: 'flex-start', paddingVertical: spacing.sm },
  input: { flex: 1, minHeight: 48, fontSize: 15, color: colors.text },
  fieldError: { ...typography.small, color: colors.danger, marginTop: 4 },
  fieldHint: { ...typography.small, color: colors.textMuted, marginTop: 4 },
  badge: { alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.pill },
  badgeText: { fontSize: 12, fontWeight: '600' },
  progressTrack: { height: 8, borderRadius: 4, backgroundColor: colors.border, overflow: 'hidden' },
  progressFill: { height: 8, borderRadius: 4, backgroundColor: colors.primary },
  stateBox: { alignItems: 'center', justifyContent: 'center', padding: spacing.xl, gap: spacing.sm },
  stateText: { ...typography.body, color: colors.textSecondary, textAlign: 'center' },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.dangerLight,
    borderRadius: radius.md,
    padding: spacing.md,
    marginBottom: spacing.md,
  },
  errorBannerText: { flex: 1, ...typography.caption, color: colors.danger },
  infoBanner: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, borderRadius: radius.md, padding: spacing.md, marginBottom: spacing.md },
  infoBannerText: { flex: 1, ...typography.caption },
  kvRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', paddingVertical: 6, gap: spacing.md },
  kvLabel: { ...typography.caption, color: colors.textSecondary, flexShrink: 0 },
  kvValue: { ...typography.caption, color: colors.textSecondary, textAlign: 'right', flex: 1 },
  menuRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.md },
  menuIcon: { width: 38, height: 38, borderRadius: 19, backgroundColor: colors.primaryLight, alignItems: 'center', justifyContent: 'center' },
  menuTitle: { ...typography.bodyStrong, color: colors.text },
  menuSubtitle: { ...typography.small, color: colors.textSecondary, marginTop: 2 },
});
