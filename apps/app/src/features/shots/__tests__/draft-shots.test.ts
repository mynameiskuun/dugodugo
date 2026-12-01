/**
 * 링크 추가 화면의 저장 전 스크린샷(초안).
 * 기대값: SHOT-01 "아이템당 스크린샷 0~10장, 언제든 추가·삭제", PRD 12장 "11장 이상 → 앞 10장".
 * 'link' 출처(링크에서 자동으로 가져올 첫 장)는 사용자 요청(2026-12-01) "첫 장은 기본으로 등록, 사용자가 추가로 등록"의 자리 — 맨 앞 1장.
 *   실제 자동 등록은 RULE-01·RULE-03과 충돌 소지가 있어 PRD 15장 오픈 이슈 8로 보류 — 여기서는 자리(데이터 규칙)만 고정한다.
 */
import { addDrafts, draftFiles, removeDraft, type DraftShot } from '../draft-shots';

const blob = (name: string) => new Blob([name], { type: 'image/png' });
const keys = () => {
  let n = 0;
  return () => `k${n++}`;
};
const names = async (drafts: readonly DraftShot[]) => Promise.all(draftFiles(drafts).map((f) => f.text()));

describe('SHOT-01 저장 전 스크린샷 초안', () => {
  it('고른 순서대로 쌓이고, 다시 고르면 뒤에 붙는다', async () => {
    const k = keys();
    const first = addDrafts([], [blob('a'), blob('b')], 'picked', k);
    const second = addDrafts(first.drafts, [blob('c')], 'picked', k);
    expect(await names(second.drafts)).toEqual(['a', 'b', 'c']);
    expect(second.skipped).toBe(0);
  });

  it('경계: 9장 + 2장 → 10장, 1장 건너뜀 / 10장에서 더 고르면 모두 건너뜀', async () => {
    const k = keys();
    const nine = addDrafts([], Array.from({ length: 9 }, (_, i) => blob(`p${i}`)), 'picked', k).drafts;
    const ten = addDrafts(nine, [blob('x'), blob('y')], 'picked', k);
    expect(ten.drafts).toHaveLength(10);
    expect(ten.skipped).toBe(1);
    expect((await names(ten.drafts)).at(-1)).toBe('x');
    const more = addDrafts(ten.drafts, [blob('z')], 'picked', k);
    expect(more.drafts).toHaveLength(10);
    expect(more.skipped).toBe(1);
  });

  it('12장을 한 번에 고르면 앞 10장만', async () => {
    const r = addDrafts([], Array.from({ length: 12 }, (_, i) => blob(`p${i}`)), 'picked', keys());
    expect(await names(r.drafts)).toEqual(Array.from({ length: 10 }, (_, i) => `p${i}`));
    expect(r.skipped).toBe(2);
  });

  it('× 삭제는 그 장만 빼고 순서를 유지, 0장이 될 수 있다', async () => {
    const r = addDrafts([], [blob('a'), blob('b'), blob('c')], 'picked', keys());
    const without = removeDraft(r.drafts, r.drafts[1].key);
    expect(await names(without)).toEqual(['a', 'c']);
    expect(removeDraft(removeDraft(without, without[0].key), without[1].key)).toEqual([]);
  });
});

describe('SHOT-01 확장 자리 (PRD 15장 오픈 이슈 8): 링크에서 가져올 첫 장(origin link)', () => {
  it('경계: 고른 장 9장 + 링크 장 → 10장(링크 장이 맨 앞)', async () => {
    const k = keys();
    const nine = addDrafts([], Array.from({ length: 9 }, (_, i) => blob(`p${i}`)), 'picked', k).drafts;
    const r = addDrafts(nine, [blob('og')], 'link', k);
    expect(r.drafts).toHaveLength(10);
    expect(r.skipped).toBe(0);
    expect((await names(r.drafts))[0]).toBe('og');
  });

  it('사용자가 고른 장보다 항상 앞, 다시 가져오면 바꿔 끼운다(1장만)', async () => {
    const k = keys();
    const picked = addDrafts([], [blob('a')], 'picked', k).drafts;
    const withLink = addDrafts(picked, [blob('og1')], 'link', k).drafts;
    expect(await names(withLink)).toEqual(['og1', 'a']);
    const replaced = addDrafts(withLink, [blob('og2')], 'link', k);
    expect(await names(replaced.drafts)).toEqual(['og2', 'a']);
    expect(replaced.drafts.filter((d) => d.origin === 'link')).toHaveLength(1);
  });

  it('사용자가 이미 10장을 골랐으면 고른 장을 밀어내지 않고 링크 장을 건너뛴다', async () => {
    const k = keys();
    const ten = addDrafts([], Array.from({ length: 10 }, (_, i) => blob(`p${i}`)), 'picked', k).drafts;
    const r = addDrafts(ten, [blob('og')], 'link', k);
    expect(await names(r.drafts)).toEqual(await names(ten));
    expect(r.skipped).toBe(1);
  });
});
