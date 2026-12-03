import type { Database } from '@/lib/supabase/database.types';

type ItemsTable = Database['public']['Tables']['items'];

/** 목록·상세에 쓰는 아이템 필드 (PRD 8장 items) */
export type Item = Pick<
  ItemsTable['Row'],
  | 'id'
  | 'url'
  | 'url_raw'
  | 'platform'
  | 'is_closed'
  | 'title'
  | 'category_id'
  | 'memo'
  | 'is_done'
  | 'done_at'
  | 'created_at'
  | 'og_image_url'
  | 'og_title_suggestion'
> & {
  status: 'pending' | 'ready';
  /** RESURF-01·02. 서버 행에만 있다 (기기에만 있는 새 항목은 없음 = 방금 본 것으로 친다) */
  last_viewed_at?: string | null;
};

export const ITEM_COLUMNS =
  'id, url, url_raw, platform, is_closed, title, category_id, memo, is_done, done_at, status, created_at, og_image_url, og_title_suggestion, last_viewed_at' as const;

/** 생성 요청 본문. id는 클라이언트가 만든 UUID (SHARE-07 멱등). user_id는 서버 기본값(auth.uid()) */
export type ItemCreate = Pick<
  Item,
  'id' | 'url' | 'url_raw' | 'platform' | 'is_closed' | 'title' | 'category_id' | 'memo'
>;

/** 사용자가 바꿀 수 있는 필드 (ITEM-06 제목·카테고리·메모, RECORD-01 완료) */
export type ItemPatch = Partial<Pick<Item, 'title' | 'category_id' | 'memo' | 'is_done' | 'done_at'>>;

/**
 * PREVIEW-01 개방형 og 메타데이터 (Edge Function 결과). 사용자가 직접 고치는 값이 아니다.
 * og_title_suggestion은 입력 칸 초깃값 제안일 뿐 검색 색인에 넣지 않는다. 폐쇄형 아이템에는 DB 제약(items_closed_no_og)으로 둘 수 없다.
 */
export type MetaPatch = Partial<Pick<Item, 'og_image_url' | 'og_title_suggestion'>>;

/** CLIP-04 스크린샷 아이템에 링크 연결 (정규화·플랫폼 판별을 거친 값) */
export type LinkPatch = Partial<Pick<Item, 'url' | 'url_raw' | 'platform' | 'is_closed'>>;

export type Category = Pick<Database['public']['Tables']['categories']['Row'], 'id' | 'name' | 'sort_order'>;
