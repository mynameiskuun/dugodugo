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
> & { status: 'pending' | 'ready' };

export const ITEM_COLUMNS =
  'id, url, url_raw, platform, is_closed, title, category_id, memo, is_done, done_at, status, created_at, og_image_url' as const;

/** 생성 요청 본문. id는 클라이언트가 만든 UUID (SHARE-07 멱등). user_id는 서버 기본값(auth.uid()) */
export type ItemCreate = Pick<
  Item,
  'id' | 'url' | 'url_raw' | 'platform' | 'is_closed' | 'title' | 'category_id' | 'memo'
>;

/** 사용자가 바꿀 수 있는 필드 (ITEM-06 제목·카테고리·메모, RECORD-01 완료) */
export type ItemPatch = Partial<Pick<Item, 'title' | 'category_id' | 'memo' | 'is_done' | 'done_at'>>;

export type Category = Pick<Database['public']['Tables']['categories']['Row'], 'id' | 'name' | 'sort_order'>;
