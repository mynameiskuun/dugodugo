import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { analyzeUrl, type AnalyzedShare } from '@/lib/normalize';

import { charLength, ITEM_ERROR, MEMO_MAX, TITLE_MAX, validateMemo, validateTitle } from '../item-rules';
import { platformLabel } from '../platform-label';
import type { Category } from '../types';
import { Chip } from './chip';

export type ItemFormValues = {
  title: string | null;
  categoryId: string | null;
  memo: string | null;
  /** 새 항목일 때만: 붙여넣은 링크 분석 결과 (NORM-01~04) */
  link?: AnalyzedShare;
};

type Props = {
  withLink: boolean;
  initial?: { title?: string | null; categoryId?: string | null; memo?: string | null };
  categories: Category[];
  submitLabel: string;
  onSubmit: (values: ItemFormValues) => void;
};

/** ITEM-01 입력 폼: 제목(1~60자, 비우면 pending), 카테고리(선택 1개), 메모(0~500자). 새 항목은 링크 붙여넣기 포함 */
export function ItemForm({ withLink, initial, categories, submitLabel, onSubmit }: Props) {
  const theme = useTheme();
  const [linkText, setLinkText] = useState('');
  const [title, setTitle] = useState(initial?.title ?? '');
  const [categoryId, setCategoryId] = useState<string | null>(initial?.categoryId ?? null);
  const [memo, setMemo] = useState(initial?.memo ?? '');
  const [error, setError] = useState<string | null>(null);

  const link = withLink && linkText.trim() ? analyzeUrl(linkText) : null;
  const inputStyle = [styles.input, { color: theme.text, backgroundColor: theme.backgroundElement }];

  function submit() {
    if (withLink && !link?.url) return setError('링크를 찾지 못했어요. 게시물 주소를 붙여넣어 주세요');
    const t = validateTitle(title);
    if (!t.ok) return setError(ITEM_ERROR[t.reason]);
    const m = validateMemo(memo);
    if (!m.ok) return setError(ITEM_ERROR[m.reason]);
    setError(null);
    onSubmit({ title: t.value, categoryId, memo: m.value, link: link ?? undefined });
  }

  return (
    <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
      {withLink && (
        <View style={styles.field}>
          <ThemedText type="smallBold">링크</ThemedText>
          <TextInput
            value={linkText}
            onChangeText={setLinkText}
            placeholder="게시물 링크를 붙여넣어 주세요"
            placeholderTextColor={theme.textSecondary}
            autoCapitalize="none"
            autoCorrect={false}
            inputMode="url"
            accessibilityLabel="링크"
            style={inputStyle}
          />
          {link?.url ? (
            <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
              {platformLabel(link.platform)} · {link.url}
            </ThemedText>
          ) : null}
        </View>
      )}

      <View style={styles.field}>
        <View style={styles.labelRow}>
          <ThemedText type="smallBold">제목</ThemedText>
          <Counter length={charLength(title.trim())} max={TITLE_MAX} />
        </View>
        <TextInput
          value={title}
          onChangeText={setTitle}
          placeholder="나중에 찾을 수 있게 제목을 붙여 주세요"
          placeholderTextColor={theme.textSecondary}
          accessibilityLabel="제목"
          style={inputStyle}
        />
        <ThemedText type="small" themeColor="textSecondary">
          제목을 비우면 &apos;정보 입력 필요&apos;로 저장되고 검색되지 않아요
        </ThemedText>
      </View>

      <View style={styles.field}>
        <ThemedText type="smallBold">카테고리</ThemedText>
        <View style={styles.chips}>
          {categories.map((c) => (
            <Chip
              key={c.id}
              label={c.name}
              selected={categoryId === c.id}
              onPress={() => setCategoryId(categoryId === c.id ? null : c.id)}
            />
          ))}
        </View>
      </View>

      <View style={styles.field}>
        <View style={styles.labelRow}>
          <ThemedText type="smallBold">메모</ThemedText>
          <Counter length={charLength(memo)} max={MEMO_MAX} />
        </View>
        <TextInput
          value={memo}
          onChangeText={setMemo}
          multiline
          placeholder="메모 (선택)"
          placeholderTextColor={theme.textSecondary}
          accessibilityLabel="메모"
          style={[inputStyle, styles.memo]}
        />
      </View>

      {error ? (
        <ThemedText accessibilityRole="alert" style={styles.error}>
          {error}
        </ThemedText>
      ) : null}

      <Pressable accessibilityRole="button" accessibilityLabel={submitLabel} onPress={submit} style={styles.submit}>
        <ThemedText style={styles.submitText}>{submitLabel}</ThemedText>
      </Pressable>
    </ScrollView>
  );
}

function Counter({ length, max }: { length: number; max: number }) {
  const over = length > max;
  return (
    <ThemedText type="small" themeColor={over ? undefined : 'textSecondary'} style={over ? styles.error : undefined}>
      {length}/{max}
    </ThemedText>
  );
}

const styles = StyleSheet.create({
  container: { padding: Spacing.four, gap: Spacing.four },
  field: { gap: Spacing.two },
  labelRow: { flexDirection: 'row', justifyContent: 'space-between' },
  input: { minHeight: 48, borderRadius: 12, paddingHorizontal: Spacing.three, fontSize: 16 },
  memo: { minHeight: 120, paddingTop: Spacing.three, textAlignVertical: 'top' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  error: { color: '#E5484D' },
  submit: { minHeight: 52, borderRadius: 12, backgroundColor: '#208AEF', alignItems: 'center', justifyContent: 'center' },
  submitText: { color: '#fff', fontWeight: 700 },
});
