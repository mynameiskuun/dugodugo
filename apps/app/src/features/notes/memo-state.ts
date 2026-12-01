/**
 * NOTE-04 메모 공동 편집 화면 판정 (순수 함수).
 * "마지막 저장이 이김. 저장 시 '수정한 사람 · 시각' 표시. 다른 멤버가 편집 중 저장하면 충돌 토스트 'OO님이 방금 수정했어요' + 최신 내용 불러오기"
 * - 편집을 시작할 때 본 수정 시각(base)을 기억한다
 * - 편집 중에 서버 메모가 다른 사람에 의해 바뀌면(실시간·다시 읽기) 알림 + [최신 내용 불러오기]
 * - 저장 응답이 conflict면(알림을 못 받은 사이 저장됨) 내 내용으로 저장됐다고 알린다
 */
export type MemoSnapshot = { updatedAt: string | null; updatedBy: string | null; updatedByName: string | null };

/** 편집 중에 다른 멤버가 저장했는가 */
export function changedByOther(base: string | null, latest: MemoSnapshot, myId: string): boolean {
  return latest.updatedAt !== base && latest.updatedAt !== null && latest.updatedBy !== myId;
}

export function conflictText(name: string | null): string {
  return `${name ?? '다른 멤버'}님이 방금 수정했어요`;
}

/** "수정한 사람 · 시각" — 시각은 기기 시간대의 "12월 1일 오후 3:05" */
export function savedByText(name: string | null, at: string | null, timeZone?: string): string | null {
  if (!at) return null;
  const when = new Intl.DateTimeFormat('ko-KR', { month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone }).format(new Date(at));
  return `${name ?? '알 수 없음'} · ${when}`;
}
