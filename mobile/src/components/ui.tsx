import React from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type DimensionValue,
  type StyleProp,
  type TextInputProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useToast } from '@/store/toast';
import { colors, radius, spacing, typography, shadow } from '@/theme';
import { toneColors, type StatusDisplay } from '@/utils/status';
import { useT } from '@/i18n';

export function Card({
  children,
  variant = 'default',
  style,
}: {
  children: React.ReactNode;
  variant?: 'default' | 'hero' | 'flat' | 'tinted';
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View
      style={[
        styles.card,
        variant === 'hero' && styles.cardHero,
        variant === 'flat' && styles.cardFlat,
        variant === 'tinted' && styles.cardTinted,
        style,
      ]}
    >
      {children}
    </View>
  );
}

/** Grouped list container with zero vertical padding and clean hairline rows. */
export function ListCard({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const items = React.Children.toArray(children).filter(Boolean);
  return (
    <View style={[{ backgroundColor: colors.surface, borderRadius: radius.md, marginBottom: spacing.md, borderWidth: 1, borderColor: colors.border, ...shadow.card }, style]}>
      {items.map((child, index) => (
        <React.Fragment key={(child as React.ReactElement)?.key ?? index}>
          {child}
          {index < items.length - 1 ? <View style={styles.rowDivider} /> : null}
        </React.Fragment>
      ))}
    </View>
  );
}

/** Section title with optional right-side element. */
export function SectionTitle({ children, right, style }: { children: React.ReactNode; right?: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[styles.sectionTitleRow, style]}>
      <Text style={styles.sectionTitle}>{children}</Text>
      {right}
    </View>
  );
}

type ButtonProps = {
  title: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'outline' | 'danger' | 'ghost' | 'heroLight';
  size?: 'md' | 'sm';
  loading?: boolean;
  disabled?: boolean;
  icon?: keyof typeof Ionicons.glyphMap;
  style?: StyleProp<ViewStyle>;
};

export function Button({
  title,
  onPress,
  variant = 'primary',
  size = 'md',
  loading,
  disabled,
  icon,
  style,
}: ButtonProps) {
  const isDisabled = Boolean(disabled || loading);
  const palette = {
    primary: { bg: colors.primary, fg: colors.white, border: colors.primaryBorder },
    secondary: { bg: colors.primaryLight, fg: colors.primaryDark, border: colors.primaryBorder },
    outline: { bg: colors.surface, fg: colors.primaryDark, border: colors.primaryBorder },
    danger: { bg: colors.danger, fg: colors.white, border: colors.danger },
    ghost: { bg: 'transparent', fg: colors.textSecondary, border: 'transparent' },
    heroLight: { bg: colors.white, fg: colors.primaryDark, border: colors.primaryBorder },
  }[variant];

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: isDisabled, busy: Boolean(loading) }}
      android_ripple={!isDisabled ? { color: variant === 'primary' ? 'rgba(13,115,74,0.18)' : 'rgba(26,151,106,0.08)' } : undefined}
      onPress={onPress}
      disabled={isDisabled}
      style={({ pressed }) => [
        styles.button,
        size === 'sm' && styles.buttonSm,
        {
          backgroundColor: palette.bg,
          borderColor: palette.border,
          opacity: isDisabled ? 0.5 : pressed ? 0.85 : 1,
        },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={palette.fg} />
      ) : (
        <>
          {icon ? (
            <Ionicons name={icon} size={size === 'sm' ? 16 : 18} color={palette.fg} style={{ marginRight: 7 }} />
          ) : null}
          <Text style={[styles.buttonText, size === 'sm' && styles.buttonTextSm, { color: palette.fg }]} numberOfLines={1}>
            {title}
          </Text>
        </>
      )}
    </Pressable>
  );
}

export function Chip({
  label,
  active,
  disabled,
  onPress,
}: {
  label: string;
  active: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: active, disabled: Boolean(disabled) }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.chip,
        active && styles.chipActive,
        disabled && { opacity: 0.55 },
        pressed && !disabled && { opacity: 0.82 },
      ]}
    >
      <Text style={[styles.chipText, active && styles.chipTextActive]} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

type TextFieldProps = TextInputProps & {
  label?: string;
  error?: string | null;
  hint?: string;
  prefix?: React.ReactNode;
  right?: React.ReactNode;
};

export const TextField = React.forwardRef<React.ComponentRef<typeof TextInput>, TextFieldProps>(function TextField(
  { label, error, hint, prefix, right, style, multiline, editable = true, ...rest },
  ref,
) {
  return (
    <View style={styles.fieldGroup}>
      {label ? <Text style={styles.fieldLabel}>{label}</Text> : null}
      <View
        style={[
          styles.inputWrap,
          multiline && styles.inputWrapMultiline,
          !editable && styles.inputWrapDisabled,
          error ? styles.inputWrapError : null,
        ]}
      >
        {prefix ? <View style={styles.inputPrefix}>{prefix}</View> : null}
        <TextInput
          ref={ref}
          editable={editable}
          placeholderTextColor={colors.textMuted}
          multiline={multiline}
          style={[
            styles.input,
            !editable && { color: colors.textSecondary },
            multiline && styles.inputMultiline,
            style as TextStyle,
          ]}
          {...rest}
        />
        {right}
      </View>
      {error ? <Text style={styles.fieldError}>{error}</Text> : null}
      {!error && hint ? <Text style={styles.fieldHint}>{hint}</Text> : null}
    </View>
  );
});

export function Badge({
  display,
  small,
  onDark,
}: {
  display: StatusDisplay;
  small?: boolean;
  onDark?: boolean;
}) {
  const { bg, fg } = onDark
    ? { bg: colors.whiteSubtle, fg: colors.white }
    : toneColors(display.tone);
  return (
    <View style={[styles.badge, small && styles.badgeSm, { backgroundColor: bg }]}>
      <View style={[styles.badgeDot, { backgroundColor: fg }]} />
      <Text style={[styles.badgeText, small && styles.badgeTextSm, { color: fg }]} numberOfLines={1}>
        {display.label}
      </Text>
    </View>
  );
}

export function ProgressBar({ percent, onDark }: { percent: number; onDark?: boolean }) {
  const clamped = Math.max(0, Math.min(100, Math.round(percent)));
  return (
    <View style={[styles.progressTrack, onDark && { backgroundColor: colors.whiteSubtle }]}>
      <View style={[styles.progressFill, onDark && { backgroundColor: colors.white }, { width: `${clamped}%` }]} />
    </View>
  );
}

export function LoadingState({ label }: { label?: string }) {
  const t = useT();
  return (
    <View style={styles.stateBox}>
      <ActivityIndicator size="small" color={colors.primary} />
      <Text style={styles.stateText}>{label ?? t('loading')}</Text>
    </View>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  const t = useT();
  return (
    <View style={styles.stateBox}>
      <View style={[styles.stateIconWrap, { backgroundColor: colors.dangerLight }]}>
        <Ionicons name="alert-circle-outline" size={26} color={colors.danger} />
      </View>
      <Text style={styles.stateTitle}>{t('errorTitle')}</Text>
      <Text style={styles.stateText}>{message}</Text>
      {onRetry ? <Button title={t('retry')} variant="outline" size="sm" onPress={onRetry} style={{ marginTop: spacing.xs }} /> : null}
    </View>
  );
}

export function EmptyState({
  icon = 'folder-open-outline',
  title,
  message,
}: {
  icon?: keyof typeof Ionicons.glyphMap;
  title: string;
  message?: string;
}) {
  return (
    <View style={styles.stateBox}>
      <View style={styles.stateIconWrap}>
        <Ionicons name={icon} size={24} color={colors.textMuted} />
      </View>
      <Text style={styles.stateTitle}>{title}</Text>
      {message ? <Text style={styles.stateText}>{message}</Text> : null}
    </View>
  );
}

export function ErrorBanner({ message }: { message?: string | null }) {
  if (!message) return null;
  return (
    <View accessibilityRole="alert" style={styles.errorBanner}>
      <Ionicons name="alert-circle" size={18} color={colors.danger} style={{ marginTop: 1 }} />
      <Text style={styles.errorBannerText}>{message}</Text>
    </View>
  );
}

export function InfoBanner({
  message,
  tone = 'info',
}: {
  message: string;
  tone?: 'info' | 'warning' | 'success';
}) {
  const palette = {
    info: { bg: colors.infoLight, fg: colors.info, icon: 'information-circle' as const },
    warning: { bg: colors.warningLight, fg: colors.warning, icon: 'time' as const },
    success: { bg: colors.successLight, fg: colors.success, icon: 'checkmark-circle' as const },
  }[tone];
  return (
    <View style={[styles.infoBanner, { backgroundColor: palette.bg }]}>
      <Ionicons name={palette.icon} size={18} color={palette.fg} style={{ marginTop: 1 }} />
      <Text style={[styles.infoBannerText, { color: palette.fg }]}>{message}</Text>
    </View>
  );
}

export function KeyValue({
  label,
  value,
  strong,
  tabular,
}: {
  label: string;
  value: string;
  strong?: boolean;
  tabular?: boolean;
}) {
  return (
    <View style={styles.kvRow}>
      <Text style={styles.kvLabel}>{label}</Text>
      <Text style={[styles.kvValue, strong && styles.kvValueStrong, tabular && typography.tabular]}>
        {value}
      </Text>
    </View>
  );
}

export function MenuRow({
  icon,
  title,
  subtitle,
  onPress,
  right,
  tone = 'default',
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  subtitle?: string;
  onPress?: () => void;
  right?: React.ReactNode;
  tone?: 'default' | 'danger';
}) {
  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : undefined}
      android_ripple={onPress ? { color: 'rgba(13,115,74,0.06)' } : undefined}
      disabled={!onPress}
      onPress={onPress}
      style={({ pressed }) => [styles.menuRow, pressed && onPress && styles.menuRowPressed]}
    >
      <View style={[styles.menuIcon, tone === 'danger' && { backgroundColor: colors.dangerLight }]}>
        <Ionicons name={icon} size={18} color={tone === 'danger' ? colors.danger : colors.primary} />
      </View>
      <View style={styles.menuTextWrap}>
        <Text style={[styles.menuTitle, tone === 'danger' && { color: colors.danger }]}>{title}</Text>
        {subtitle ? <Text style={styles.menuSubtitle}>{subtitle}</Text> : null}
      </View>
      {right ?? (onPress ? <Ionicons name="chevron-forward" size={18} color={colors.textMuted} /> : null)}
    </Pressable>
  );
}

export type ConfirmDialogProps = {
  visible: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
};

/**
 * Unified Material Design confirmation dialog.
 * Works identically on Android, iOS and Web with zero flashy animations.
 */
export function ConfirmDialog({
  visible,
  title,
  message,
  confirmLabel,
  cancelLabel,
  destructive = false,
  loading = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const t = useT();
  const finalConfirmLabel = confirmLabel ?? t('confirm');
  const finalCancelLabel = cancelLabel ?? t('cancel');
  return (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      statusBarTranslucent
      onRequestClose={loading ? () => undefined : onCancel}
    >
      <Pressable
        style={styles.dialogBackdrop}
        onPress={loading ? undefined : onCancel}
        accessibilityLabel={t('close')}
      >
        <Pressable
          style={styles.dialogCard}
          onPress={() => undefined}
          accessibilityRole="alert"
        >
          <Text style={styles.dialogTitle}>{title}</Text>
          <Text style={styles.dialogMessage}>{message}</Text>
          <View style={styles.dialogActions}>
            <Pressable
              accessibilityRole="button"
              disabled={loading}
              onPress={onCancel}
              style={({ pressed }) => [styles.dialogBtn, pressed && styles.dialogBtnPressed]}
            >
              <Text style={styles.dialogCancelText}>{finalCancelLabel}</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              disabled={loading}
              onPress={onConfirm}
              style={({ pressed }) => [
                styles.dialogBtn,
                                destructive ? styles.dialogConfirmDanger : styles.dialogConfirmPrimary,
                pressed && { opacity: 0.85 },
                loading && { opacity: 0.6 },
              ]}
            >
              {loading ? (
                <ActivityIndicator size="small" color={destructive ? colors.danger : colors.white} />
              ) : (
                <Text style={destructive ? styles.dialogConfirmDangerText : styles.dialogConfirmPrimaryText}>
                  {finalConfirmLabel}
                </Text>
              )}
            </Pressable>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

/** Modal de déconnexion premium - usage : <LogoutModal visible={...} onConfirm={...} /> */
export function LogoutModal({
  visible,
  onConfirm,
  onCancel,
}: {
  visible: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const t = useT();
  return (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      statusBarTranslucent
      onRequestClose={onCancel}
    >
      <Pressable
        style={styles.modalBackdrop}
        onPress={onCancel}
        accessibilityLabel={t('close')}
      >
        <Pressable
          style={styles.modalCard}
          onPress={() => undefined}
          accessibilityRole="alert"
        >
          <View style={styles.modalHeader}>
            <Ionicons name="log-out" size={24} color={colors.primary} style={{ marginRight: 8 }} />
            <Text style={styles.modalTitle}>{t('logoutModalTitle')}</Text>
          </View>
          <View style={styles.modalContent}>
            <Text style={styles.modalSubtitle}>
              {t('logoutModalMessage')}
            </Text>
          </View>
          <View style={styles.modalActions}>
            <Pressable
              accessibilityRole="button"
              onPress={onCancel}
              style={({ pressed }) => [styles.modalBtn, styles.modalBtnSecondary, pressed && { opacity: 0.8 }]}
            >
              <Text style={styles.modalBtnText}>{t('cancel')}</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={onConfirm}
              style={({ pressed }) => [styles.modalBtn, styles.modalBtnPrimary, pressed && { opacity: 0.8 }]}
            >
              <Text style={styles.modalBtnText}>{t('logoutConfirm')}</Text>
            </Pressable>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

/** Static Material snackbar/toast for non-blocking feedback. */
export function ToastHost() {
  const message = useToast((s) => s.message);
  const tone = useToast((s) => s.tone);
  const hide = useToast((s) => s.hide);
  const insets = useSafeAreaInsets();

  if (!message) return null;

  const bg = tone === 'error' ? colors.danger : tone === 'success' ? colors.primaryDark : colors.warning;
  const icon =
    tone === 'error' ? 'alert-circle' : tone === 'success' ? 'checkmark-circle' : 'information-circle';

  return (
    <View
      pointerEvents="box-none"
      style={[styles.toastWrap, { bottom: Math.max(insets.bottom, 10) + 78 }]}
    >
      <Pressable
        onPress={hide}
        accessibilityRole="alert"
        style={[styles.toast, { backgroundColor: bg }]}
      >
        <Ionicons name={icon} size={18} color={colors.white} />
        <Text style={styles.toastText}>{message}</Text>
      </Pressable>
    </View>
  );
}

export function SkeletonBlock({
  width = '100%',
  height = 14,
  radiusSize = radius.xs,
  style,
}: {
  width?: DimensionValue;
  height?: number;
  radiusSize?: number;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View
      style={[
        {
          width,
          height,
          borderRadius: radiusSize,
          backgroundColor: colors.border, // leger gris pour skeletons
        },
        style,
      ]}
    />
  );
}

export function HomeSkeleton() {
  const t = useT();
  return (
    <View accessibilityLabel={t('loading')}>
      <View style={styles.skelTopRow}>
        <SkeletonBlock width={42} height={42} radiusSize={21} />
        <View style={{ flex: 1, gap: 6 }}>
          <SkeletonBlock width={80} height={10} />
          <SkeletonBlock width={140} height={18} />
        </View>
        <SkeletonBlock width={42} height={42} radiusSize={21} />
      </View>
      <Card variant="flat" style={{ padding: spacing.xl, backgroundColor: colors.surfaceSubtle, borderColor: colors.border }}>
        <SkeletonBlock width={120} height={12} style={{ backgroundColor: colors.border }} />
        <SkeletonBlock width={180} height={30} style={{ marginTop: spacing.sm, backgroundColor: colors.border }} />
        <View style={{ height: 1, backgroundColor: colors.border, marginVertical: spacing.lg }} />
        <View style={{ flexDirection: 'row', justifyContent: 'space-around' }}>
          <SkeletonBlock width={100} height={16} style={{ backgroundColor: colors.border }} />
          <SkeletonBlock width={80} height={16} style={{ backgroundColor: colors.border }} />
        </View>
      </Card>
      <SkeletonBlock width={90} height={16} style={{ marginTop: spacing.sm, marginBottom: spacing.sm }} />
      <Card variant="flat">
        <SkeletonBlock width="60%" height={16} />
        <SkeletonBlock width="80%" height={12} style={{ marginTop: spacing.sm }} />
        <SkeletonBlock width="35%" height={22} style={{ marginTop: spacing.md }} />
        <SkeletonBlock width="100%" height={40} radiusSize={radius.md} style={{ marginTop: spacing.md }} />
      </Card>
    </View>
  );
}

export function ListSkeleton({ count = 4 }: { count?: number }) {
  const t = useT();
  return (
    <View accessibilityLabel={t('loading')}>
      {Array.from({ length: count }).map((_, i) => (
        <Card key={i} variant="flat">
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <SkeletonBlock width="55%" height={16} />
            <SkeletonBlock width={64} height={22} radiusSize={radius.pill} />
          </View>
          <SkeletonBlock width="70%" height={12} style={{ marginTop: spacing.sm }} />
          <SkeletonBlock width="40%" height={14} style={{ marginTop: spacing.md }} />
        </Card>
      ))}
    </View>
  );
}

export function SkeletonImage({
  width = 40,
  height = 40,
  radiusSize = radius.xs,
}: {
  width?: number;
  height?: number;
  radiusSize?: number;
}) {
  return (
    <SkeletonBlock width={width} height={height} radiusSize={radiusSize} />
  );
}

export const styles = StyleSheet.create({
  // Amélioration : focus state sur les inputs
  inputFocusRing: {
    borderColor: colors.primary,
    shadowColor: colors.primary,
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.15,
    shadowRadius: 8,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: spacing.lg,
    marginBottom: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadow.card,
  },
  cardHero: {
    backgroundColor: colors.primary,
    borderRadius: radius.lg,
    ...shadow.raised,
  },
  cardFlat: {
    shadowOpacity: 0,
    elevation: 0,
  },
  cardTinted: {
    backgroundColor: colors.primaryLight,
    borderRadius: radius.md,
    shadowOpacity: 0,
    elevation: 0,
  },
  listCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    marginBottom: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadow.card,
  },
  rowDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.divider,
    marginLeft: 64,
  },
  sectionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.sm,
    marginTop: spacing.sm,
  },
  sectionTitle: { ...typography.subheading, color: colors.text },
  button: {
    minHeight: 52,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.lg,
    borderWidth: 0,
    elevation: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonSm: { minHeight: 40, paddingHorizontal: spacing.md, borderRadius: radius.md },
  buttonText: { ...typography.bodyStrong, textAlign: 'center' },
  buttonTextSm: { fontSize: 13, lineHeight: 18 },
  chip: {
    minHeight: 36,
    paddingHorizontal: spacing.md,
    paddingVertical: 7,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  chipText: { ...typography.captionStrong, color: colors.textSecondary },
  chipTextActive: { color: colors.white },
  fieldGroup: { marginBottom: spacing.md },
  fieldLabel: { ...typography.label, color: colors.text, marginBottom: 6 },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    minHeight: 50,
  },
  inputWrapFocused: {
    borderColor: colors.border,
  },
  inputWrapError: {
    borderColor: colors.danger,
  },
  inputWrapDisabled: {
    backgroundColor: colors.surfaceDisabled,
  },
  inputWrapMultiline: { alignItems: 'flex-start', paddingVertical: spacing.xs },
  inputPrefix: {
    marginRight: spacing.sm,
    paddingRight: spacing.sm,
    borderRightWidth: StyleSheet.hairlineWidth,
    borderRightColor: colors.border,
  },
  input: {
    flex: 1,
    minHeight: 52,
    fontSize: 15,
    color: colors.text,
    paddingVertical: 6,
    paddingHorizontal: spacing.md,
    borderRadius: radius.sm,
    ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as Record<string, unknown>) : null),
    // Focus state managed via parent onFocus/onBlur
  },
  inputMultiline: { minHeight: 92, textAlignVertical: 'top', paddingTop: spacing.sm, paddingBottom: spacing.sm },
  fieldError: { ...typography.small, color: colors.danger, marginTop: 5 },
  fieldHint: { ...typography.small, color: colors.textMuted, marginTop: 5 },
  badge: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: radius.pill,
  },
  badgeSm: { paddingHorizontal: 8, paddingVertical: 3 },
  badgeDot: { width: 6, height: 6, borderRadius: 3 },
  badgeText: { fontSize: 12, fontWeight: '600', lineHeight: 15 },
  badgeTextSm: { fontSize: 11, lineHeight: 14 },
  progressTrack: { height: 6, borderRadius: 3, backgroundColor: colors.surfaceSubtle, overflow: 'hidden' },
  progressFill: { height: 6, borderRadius: 3, backgroundColor: colors.primary },
  stateBox: { alignItems: 'center', justifyContent: 'center', paddingVertical: spacing.xl, paddingHorizontal: spacing.lg, gap: spacing.sm },
  stateIconWrap: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.surfaceSubtle,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },
  stateTitle: { ...typography.subheading, color: colors.text, textAlign: 'center' },
  stateText: { ...typography.caption, color: colors.textSecondary, textAlign: 'center', maxWidth: 280 },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    backgroundColor: colors.dangerLight,
    borderRadius: radius.md,
    padding: spacing.md,
    marginBottom: spacing.md,
  },
  errorBannerText: { flex: 1, ...typography.caption, color: colors.danger },
  infoBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    borderRadius: radius.md,
    padding: spacing.md,
    marginBottom: spacing.md,
  },
  infoBannerText: { flex: 1, ...typography.caption },
  kvRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    paddingVertical: 7,
    gap: spacing.md,
  },
  kvLabel: { ...typography.caption, color: colors.textSecondary, flexShrink: 0 },
  kvValue: { ...typography.caption, color: colors.text, textAlign: 'right', flex: 1 },
  kvValueStrong: { fontWeight: '700', color: colors.text },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: 15,
    minHeight: 62,
  },
  menuRowPressed: {
    backgroundColor: colors.surfaceSubtle,
  },
  menuIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuTextWrap: { flex: 1 },
  menuTitle: { ...typography.bodyStrong, color: colors.text },
  menuSubtitle: { ...typography.small, color: colors.textSecondary, marginTop: 1 },
  dialogBackdrop: {
    flex: 1,
    backgroundColor: colors.overlay,
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.xl,
  },
  dialogCard: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.xl,
    borderWidth: 1,
    borderColor: colors.border,
  },
  dialogTitle: { ...typography.heading, color: colors.text, marginBottom: spacing.sm },
  dialogMessage: { ...typography.body, color: colors.textSecondary, marginBottom: spacing.xl },
  dialogActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: spacing.sm,
  },
  dialogBtn: {
    minHeight: 42,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 96,
  },
  dialogBtnPressed: {
    backgroundColor: colors.surfaceSubtle,
  },
  dialogCancelText: { ...typography.bodyStrong, color: colors.textSecondary },
  dialogConfirmPrimary: { backgroundColor: colors.primary },
  dialogConfirmPrimaryText: { ...typography.bodyStrong, color: colors.white },
  dialogConfirmDanger: { backgroundColor: colors.dangerLight },
  dialogConfirmDangerText: { ...typography.bodyStrong, color: colors.danger },
  toastWrap: {
    position: 'absolute',
    left: spacing.lg,
    right: spacing.lg,
    alignItems: 'center',
  },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingVertical: 12,
    borderRadius: radius.md,
    maxWidth: 420,
    width: '100%',
  },
  toastText: { ...typography.captionStrong, color: colors.white, flex: 1 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: colors.overlay,
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalCard: {
    width: '80%',
    maxWidth: 340,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.xl,
    shadowColor: '#0A1A14',
    shadowOpacity: 0.3,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 4,
    alignItems: 'center',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    width: '100%',
    marginBottom: spacing.xl,
  },
  modalTitle: { ...typography.heading, color: colors.text },
  modalSubtitle: { ...typography.body, color: colors.textSecondary, textAlign: 'center', marginBottom: spacing.xl },
  modalContent: {
    width: '100%',
  },
  modalActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    width: '100%',
    gap: spacing.sm,
    marginTop: spacing.md,
  },
  modalBtn: {
    minHeight: 40,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    flex: 1,
  },
  modalBtnSecondary: { backgroundColor: colors.surfaceSubtle, borderWidth: 1, borderColor: colors.border },
  modalBtnPrimary: { backgroundColor: colors.primary },
  modalBtnText: { ...typography.bodyStrong, color: colors.white, textAlign: 'center' },
  skelTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginBottom: spacing.lg,
  },
});