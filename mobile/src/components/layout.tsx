import React from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { colors, radius, spacing, typography } from '@/theme';
import { OfflineBanner } from '@/components/offline-banner';
import { useT } from '@/i18n';

type ScreenProps = {
  children: React.ReactNode;
  /** Optional sticky header rendered outside the ScrollView so it stays pinned. */
  header?: React.ReactNode;
  /** Optional sticky footer bar (e.g. primary submit action). */
  footer?: React.ReactNode;
  scroll?: boolean;
  padded?: boolean;
  /** Set true on tab screens where the tab bar already handles the bottom inset. */
  inTab?: boolean;
  keyboardAvoiding?: boolean;
  refreshControl?: React.ReactElement;
  style?: StyleProp<ViewStyle>;
  contentStyle?: StyleProp<ViewStyle>;
};

/**
 * Base screen wrapper:
 * - Proper top/left/right safe areas (plus bottom inset on non-tab screens)
 * - Optional pinned Header above the ScrollView (never double-padded)
 * - Optional pinned Footer above the home indicator / keyboard
 * - Built-in KeyboardAvoidingView for reliable form ergonomics on iOS & Android
 */
export function Screen({
  children,
  header,
  footer,
  scroll = true,
  padded = true,
  inTab = false,
  keyboardAvoiding = true,
  refreshControl,
  style,
  contentStyle,
}: ScreenProps) {
  const insets = useSafeAreaInsets();
  const bottomInset = inTab ? spacing.md : Math.max(insets.bottom, spacing.lg);

  const inner = (
    <View
      style={[
        padded && styles.padded,
        { flexGrow: 1, paddingBottom: footer ? spacing.lg : bottomInset },
        contentStyle,
      ]}
    >
      {children}
    </View>
  );

  const body = scroll ? (
    <ScrollView
      style={styles.flex}
      contentContainerStyle={[
        styles.scrollContent,
        footer ? null : { paddingBottom: spacing.xl },
      ]}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
      automaticallyAdjustKeyboardInsets={Platform.OS === 'ios'}
      refreshControl={refreshControl}
      showsVerticalScrollIndicator={false}
    >
      {inner}
    </ScrollView>
  ) : (
    <View style={[styles.flex, style]}>{inner}</View>
  );

  const wrappedBody = keyboardAvoiding ? (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      keyboardVerticalOffset={0}
    >
      {body}
      {footer ? (
        <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, spacing.md) }]}>{footer}</View>
      ) : null}
    </KeyboardAvoidingView>
  ) : (
    <>
      {body}
      {footer ? (
        <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, spacing.md) }]}>{footer}</View>
      ) : null}
    </>
  );

  return (
    <SafeAreaView style={[styles.safe, style]} edges={['top', 'left', 'right']}>
      <OfflineBanner />
      {header}
      {wrappedBody}
    </SafeAreaView>
  );
}

export function Header({
  title,
  subtitle,
  back = false,
  right,
  bordered = false,
}: {
  title: string;
  subtitle?: string;
  back?: boolean;
  right?: React.ReactNode;
  bordered?: boolean;
}) {
  const router = useRouter();
  const t = useT();
  return (
    <View style={[styles.header, bordered && styles.headerBordered]}>
      {back ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('back')}
          hitSlop={8}
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)/home'))}
          style={({ pressed }) => [styles.backBtn, pressed && styles.backBtnPressed]}
        >
          <Ionicons name="chevron-back" size={24} color={colors.text} />
        </Pressable>
      ) : null}
      <View style={styles.headerTextWrap}>
        <Text style={styles.headerTitle} numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text style={styles.headerSubtitle} numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {right ? <View style={styles.headerRight}>{right}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  scrollContent: { flexGrow: 1 },
  padded: { paddingHorizontal: spacing.lg, paddingTop: spacing.md },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 56,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    backgroundColor: colors.background,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  headerBordered: {
    backgroundColor: colors.surface,
    borderBottomColor: colors.border,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.xs,
  },
  backBtnPressed: {
    backgroundColor: colors.surfaceSubtle,
  },
  headerTextWrap: { flex: 1, paddingLeft: spacing.xs },
  headerTitle: { ...typography.heading, fontSize: 18, lineHeight: 22, color: colors.text },
  headerSubtitle: { ...typography.small, color: colors.textSecondary, marginTop: 1 },
  headerRight: { marginLeft: spacing.sm },
  footer: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    backgroundColor: colors.surface,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
});
