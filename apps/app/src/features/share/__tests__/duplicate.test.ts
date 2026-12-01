import { analyzeUrl } from '@/lib/normalize';
import type { QueueOp } from '@/lib/offline-queue/queue';

import { deletingIdsOf, pickDuplicate } from '../duplicate';

// 기대값 출처: PRD SHARE-09 "정규화 URL이 같은 아이템이 있으면 '이미 저장한 게시물이에요' + [그래도 저장] [기존 항목 열기]",
// 8장 "(user_id, url) — unique 아님. SHARE-09 중복 확인은 앱에서 조회 후 [그래도 저장] 시 별도 아이템 생성",
// NORM-02 공통 규칙(igsh·utm_* 제거), web-mvp 2-2 "[기존 항목 열기]는 가장 최근 항목, 삭제 대기 제외, 오프라인이면 기기 목록만".
// 서버 조회 자체(RLS로 내 것만)는 __integration__/duplicate.int.test.ts.

const reel = analyzeUrl('https://www.instagram.com/reel/C9xR2mKp7Ab/?igsh=MWZ2').url!;
const none = new Set<string>();

describe('SHARE-09 중복 판별 (pickDuplicate)', () => {
  it('SHARE-09: 공유 파라미터만 다른 같은 게시물은 정규화 URL이 같아 중복으로 잡힌다', () => {
    const saved = analyzeUrl('https://www.instagram.com/reel/C9xR2mKp7Ab/?utm_source=ig_web').url!;
    const local = [{ id: 'old', url: saved, created_at: '2026-11-30T00:00:00Z' }];
    expect(pickDuplicate({ url: reel, serverRows: [], localItems: local, deletingIds: none })).toBe('old');
  });

  it('SHARE-09: 다른 게시물은 중복이 아니다', () => {
    const local = [{ id: 'other', url: 'https://www.instagram.com/reel/ZZZ/', created_at: '2026-11-30T00:00:00Z' }];
    expect(pickDuplicate({ url: reel, serverRows: [], localItems: local, deletingIds: none })).toBeNull();
  });

  it('SHARE-09: 링크 없는 아이템(url null)은 비교 대상이 아니다', () => {
    const local = [{ id: 'shot', url: null, created_at: '2026-11-30T00:00:00Z' }];
    expect(pickDuplicate({ url: reel, serverRows: null, localItems: local, deletingIds: none })).toBeNull();
  });

  it('SHARE-09: 서버 결과만 있으면 그중 가장 최근 항목을 연다 (응답 순서와 무관)', () => {
    const serverRows = [
      { id: 's-old', created_at: '2026-11-01T00:00:00Z' },
      { id: 's-new', created_at: '2026-11-20T00:00:00Z' },
    ];
    expect(pickDuplicate({ url: reel, serverRows, localItems: [], deletingIds: none })).toBe('s-new');
  });

  it('SHARE-09: 서버 항목보다 최근인 업로드 대기 항목이 있으면 그것을 연다 (서버·기기 합쳐 가장 최근)', () => {
    const serverRows = [{ id: 's-old', created_at: '2026-11-01T00:00:00Z' }];
    const local = [{ id: 'q-new', url: reel, created_at: '2026-12-01T00:00:00Z' }];
    expect(pickDuplicate({ url: reel, serverRows, localItems: local, deletingIds: none })).toBe('q-new');
  });

  it('SHARE-09: 기기 항목보다 서버 항목이 최근이면 서버 것', () => {
    const serverRows = [{ id: 's-new', created_at: '2026-12-02T00:00:00Z' }];
    const local = [{ id: 'q-old', url: reel, created_at: '2026-12-01T00:00:00Z' }];
    expect(pickDuplicate({ url: reel, serverRows, localItems: local, deletingIds: none })).toBe('s-new');
  });

  it('SHARE-09 오프라인(서버 조회 실패): 업로드 대기 항목까지 포함한 기기 목록으로 판단, 여럿이면 최근 것', () => {
    const local = [
      { id: 'q-old', url: reel, created_at: '2026-12-01T00:00:00Z' },
      { id: 'q-new', url: reel, created_at: '2026-12-01T01:00:00Z' },
    ];
    expect(pickDuplicate({ url: reel, serverRows: null, localItems: local, deletingIds: none })).toBe('q-new');
  });

  it('SHARE-09: 기기에서 삭제 대기 중인 항목은 서버·기기 어디에 있어도 중복으로 보지 않는다', () => {
    const local = [
      { id: 'kept', url: reel, created_at: '2026-11-01T00:00:00Z' },
      { id: 'deleting-local', url: reel, created_at: '2026-12-03T00:00:00Z' },
    ];
    const deleting = new Set(['deleting', 'deleting-local']);
    const serverRows = [{ id: 'deleting', created_at: '2026-12-02T00:00:00Z' }];
    expect(pickDuplicate({ url: reel, serverRows, localItems: local, deletingIds: deleting })).toBe('kept');
    expect(pickDuplicate({ url: reel, serverRows, localItems: [], deletingIds: deleting })).toBeNull();
  });
});

describe('SHARE-09 삭제 대기 id (deletingIdsOf)', () => {
  const base = { userId: 'me', at: '2026-12-01T00:00:00Z' };
  const ops: QueueOp[] = [
    { ...base, opId: '1', kind: 'delete', id: 'del-mine' },
    { ...base, opId: '2', kind: 'update', id: 'just-titled', data: { title: '방금 입력' } },
    { ...base, opId: '3', kind: 'create', id: 'new', data: { id: 'new', url: reel, url_raw: reel, platform: 'instagram', is_closed: true, title: null, category_id: null, memo: null } },
    { ...base, opId: '4', kind: 'delete', id: 'del-other', userId: 'other' },
  ];

  it('내 삭제 작업만 제외 대상 — 수정·생성 대기 항목(방금 S-INPUT을 마친 항목 등)은 중복 후보로 남는다', () => {
    expect([...deletingIdsOf(ops, 'me')]).toEqual(['del-mine']);
  });

  it('다른 사용자(같은 기기 이전 계정)의 삭제 작업은 영향이 없다', () => {
    expect(deletingIdsOf(ops, 'me').has('del-other')).toBe(false);
  });
});
