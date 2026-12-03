import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { titleSuggestion } from '@/features/preview/open-metadata';
import { SHOT_KEEP_NOTICE } from '@/features/shots/shot-limits';
import { useTheme } from '@/hooks/use-theme';

import { platformLabel } from '../platform-label';
import type { Category, Item } from '../types';
import { ItemForm, type ItemFormValues } from './item-form';

type Props = {
  item: Pick<Item, 'id' | 'url' | 'url_raw' | 'platform' | 'is_closed' | 'title' | 'category_id' | 'memo'> &
    Partial<Pick<Item, 'og_title_suggestion'>>;
  categories: Category[];
  /** ITEM-03 게이트 진행 표시 "1/3" */
  progress?: { current: number; total: number } | null;
  onComplete: (values: ItemFormValues) => void;
  onLater: () => void;
  /** SHOT-01 스크린샷 영역 (라우트가 ItemShots를 넣는다) */
  shots?: ReactNode;
  /** 공유 처리 결과 안내 (PRD 12장 "10장까지 저장돼요") */
  notice?: string | null;
  /** NOTE-05 (1) 공유로 받았을 때 함께 담을 공유 노트 선택 (라우트가 넣는다) */
  destination?: ReactNode;
};

/** 부록 B 화면 문구 */
export const INPUT_COPY = {
  heading: '어떤 게시물인지 직접 기록해 주세요',
  later: '나중에 하기 (제목이 없으면 검색되지 않아요)',
  closed: (platform: string) =>
    `${platform} 게시물은 두고두고가 내용을 읽지 않아요. 내가 적은 제목·카테고리·메모로 나중에 찾을 수 있어요.`,
};

/** S-INPUT 정보 입력 화면 (공유 수신 직후, 앱 실행 게이트, "정보 입력 필요" 카드 탭) */
export function ItemInput({ item, categories, progress, onComplete, onLater, shots, notice, destination }: Props) {
  const theme = useTheme();
  const platform = platformLabel(item.platform);
  const source = item.url ?? item.url_raw;

  const header = (
    <View style={styles.header}>
      {progress ? (
        <ThemedText type="small" themeColor="textSecondary" accessibilityLabel={`${progress.total}개 중 ${progress.current}번째`}>
          {progress.current}/{progress.total}
        </ThemedText>
      ) : null}
      <ThemedText type="subtitle" accessibilityRole="header" style={styles.heading}>
        {INPUT_COPY.heading}
      </ThemedText>
      {source ? (
        <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
          {[platform, source].filter(Boolean).join(' · ')}
        </ThemedText>
      ) : null}
      {item.is_closed && platform ? (
        <View style={[styles.notice, { backgroundColor: theme.backgroundElement }]}>
          <ThemedText type="small">{INPUT_COPY.closed(platform)}</ThemedText>
        </View>
      ) : null}
      {notice ? (
        <ThemedText type="small" accessibilityRole="alert">
          {notice}
        </ThemedText>
      ) : null}
      {shots ? (
        <View style={styles.shots}>
          {/* SHOT-06: 폐쇄형은 원본이 사라질 수 있다 → 보관용 스크린샷 안내 */}
          {item.is_closed ? (
            <ThemedText type="small" themeColor="textSecondary">
              {SHOT_KEEP_NOTICE}
            </ThemedText>
          ) : null}
          {shots}
        </View>
      ) : null}
    </View>
  );

  const footer = (
    <Pressable accessibilityRole="button" accessibilityLabel={INPUT_COPY.later} onPress={onLater} style={styles.later}>
      <ThemedText type="small" themeColor="textSecondary">
        {INPUT_COPY.later}
      </ThemedText>
    </Pressable>
  );

  return (
    <ItemForm
      key={item.id}
      withLink={false}
      initial={{ title: item.title, categoryId: item.category_id, memo: item.memo }}
      // 폐쇄형에는 og 값이 없다(RULE-01, DB 제약). 개방형만 서버 og 제목을 초깃값으로 제안
      titleSuggestion={item.is_closed ? null : titleSuggestion(item.og_title_suggestion)}
      categories={categories}
      submitLabel="완료"
      onSubmit={onComplete}
      header={header}
      attachments={destination}
      footer={footer}
    />
  );
}

const styles = StyleSheet.create({
  header: { gap: Spacing.two },
  heading: { fontSize: 22, lineHeight: 30 },
  notice: { padding: Spacing.three, borderRadius: 12 },
  shots: { gap: Spacing.two },
  later: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
});
