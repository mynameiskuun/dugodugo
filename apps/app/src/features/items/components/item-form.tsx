import { useState, useSyncExternalStore, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing, WebFont } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { canReadClipboard, readClipboardText } from '@/lib/clipboard';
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
  /** PREVIEW-01: 제목이 비어 있을 때 칸에 미리 채울 제안(개방형 og 제목). 사용자가 칸을 건드리면 더 바꾸지 않는다 */
  titleSuggestion?: string | null;
  categories: Category[];
  submitLabel: string;
  onSubmit: (values: ItemFormValues) => void;
  /** 폼 위 안내 (S-INPUT 문구·진행 표시) */
  header?: ReactNode;
  /** 저장 버튼 아래 (S-INPUT "나중에 하기") */
  footer?: ReactNode;
  /** 링크 칸 바로 아래 (링크 추가 화면의 스크린샷 칸) */
  attachments?: ReactNode;
};

/** ITEM-01 입력 폼: 제목(1~60자, 비우면 pending), 카테고리(선택 1개), 메모(0~500자). 새 항목은 링크 붙여넣기 포함 */
export function ItemForm({ withLink, initial, titleSuggestion, categories, submitLabel, onSubmit, header, footer, attachments }: Props) {
  const theme = useTheme();
  const [linkText, setLinkText] = useState('');
  // null = 아직 안 건드림 → 저장된 제목, 없으면 제안을 보여 준다. 제안이 나중에 도착해도 칸에 반영된다 (상태 복사 없음)
  const [titleEdit, setTitleEdit] = useState<string | null>(null);
  const usingSuggestion = titleEdit === null && !initial?.title && !!titleSuggestion;
  const title = titleEdit ?? (initial?.title || titleSuggestion || '');
  const [categoryId, setCategoryId] = useState<string | null>(initial?.categoryId ?? null);
  const [memo, setMemo] = useState(initial?.memo ?? '');
  const [error, setError] = useState<string | null>(null);

  const link = withLink && linkText.trim() ? analyzeUrl(linkText) : null;
  const inputStyle = [styles.input, WebFont, { color: theme.text, backgroundColor: theme.backgroundElement }];

  // iPhone 웹: 링크 복사 → 앱에서 붙여넣기 (web-mvp 1장 SHARE-01 대체). 버튼을 누를 때만 읽는다
  // 정적 렌더링(SSG)에는 클립보드가 없다 → 서버 스냅샷 false로 하이드레이션 불일치를 막는다
  const pasteAvailable = useSyncExternalStore(noSubscribe, canReadClipboard, () => false) && withLink;
  async function paste() {
    const text = await readClipboardText();
    if (text) setLinkText(text);
    else setError('클립보드를 읽지 못했어요. 입력칸을 길게 눌러 붙여넣어 주세요');
  }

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
      {header}
      {withLink && (
        <View style={styles.field}>
          <View style={styles.labelRow}>
            <ThemedText type="smallBold">링크</ThemedText>
            {pasteAvailable ? (
              <Pressable accessibilityRole="button" accessibilityLabel="클립보드에서 붙여넣기" onPress={paste} style={styles.paste}>
                <ThemedText type="linkPrimary">붙여넣기</ThemedText>
              </Pressable>
            ) : null}
          </View>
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
      {attachments}

      <View style={styles.field}>
        <View style={styles.labelRow}>
          <ThemedText type="smallBold">제목</ThemedText>
          <Counter length={charLength(title.trim())} max={TITLE_MAX} />
        </View>
        <TextInput
          value={title}
          onChangeText={setTitleEdit}
          placeholder="나중에 찾을 수 있게 제목을 붙여 주세요"
          placeholderTextColor={theme.textSecondary}
          accessibilityLabel="제목"
          style={inputStyle}
        />
        {usingSuggestion ? (
          <ThemedText type="small" themeColor="textSecondary">
            링크에서 가져온 제목이에요. 고쳐서 저장할 수 있어요
          </ThemedText>
        ) : null}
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
      {footer}
    </ScrollView>
  );
}

const noSubscribe = () => () => {};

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
  labelRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  paste: { minHeight: 44, justifyContent: 'center', paddingHorizontal: Spacing.two },
  input: { minHeight: 48, borderRadius: 12, paddingHorizontal: Spacing.three, fontSize: 16 },
  memo: { minHeight: 120, paddingTop: Spacing.three, textAlignVertical: 'top' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  error: { color: '#E5484D' },
  submit: { minHeight: 52, borderRadius: 12, backgroundColor: '#208AEF', alignItems: 'center', justifyContent: 'center' },
  submitText: { color: '#fff', fontWeight: 700 },
});
