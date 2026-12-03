/**
 * PREVIEW-01/03/05 앱 쪽 규칙.
 * 기대값: PRD 7.6 PREVIEW-05 "① 첫 번째 스크린샷 ② 기기 미리보기 이미지 ③ 서버 og 이미지(개방형) ④ 플랫폼 블록",
 * PREVIEW-03 "플랫폼 색 블록 + 플랫폼명", PREVIEW-01 "title_suggestion은 입력 초깃값으로만", 4장 RULE-01,
 * ITEM-01 제목 1~60자, 8장 items_closed_no_og.
 */
import {
  attemptedRecently,
  metaPatchFrom,
  needsOpenMetadata,
  parseAttempts,
  pickMetadataTargets,
  recordAttempt,
  RETRY_AFTER_MS,
  RETRY_TRANSIENT_MS,
  retryDelayFor,
  titleSuggestion,
} from '../open-metadata';
import { pickThumbnail, platformBlock } from '../thumbnail';
import { analyzeUrl } from '@/lib/normalize';
import { itemFromShare } from '@/features/share/share-flow';
import { parseShare } from '@/features/share/share-intake';

describe('PREVIEW-05 카드 썸네일 우선순위', () => {
  const all = { firstShotUri: 'file://shot.jpg', devicePreviewUri: 'file://device.jpg', ogImageUrl: 'https://i.ytimg.com/a.jpg', isClosed: false };

  it('① 스크린샷이 있으면 스크린샷', () => {
    expect(pickThumbnail(all)).toEqual({ kind: 'image', uri: 'file://shot.jpg', source: 'shot' });
  });
  it('② 스크린샷이 없으면 기기 미리보기', () => {
    expect(pickThumbnail({ ...all, firstShotUri: null })).toEqual({ kind: 'image', uri: 'file://device.jpg', source: 'device' });
  });
  it('③ 둘 다 없으면 서버 og 이미지(개방형)', () => {
    expect(pickThumbnail({ ...all, firstShotUri: null, devicePreviewUri: null })).toEqual({
      kind: 'image',
      uri: 'https://i.ytimg.com/a.jpg',
      source: 'og',
    });
  });
  it('④ 아무것도 없으면 플랫폼 블록', () => {
    expect(pickThumbnail({ isClosed: false })).toEqual({ kind: 'block' });
  });
  it('RULE-01: 폐쇄형은 og 이미지가 섞여 들어와도 쓰지 않는다 → 블록', () => {
    expect(pickThumbnail({ ogImageUrl: 'https://example.com/x.jpg', isClosed: true })).toEqual({ kind: 'block' });
  });
  it('폐쇄형도 스크린샷·기기 미리보기는 쓴다 (기기에서 가져온 것)', () => {
    expect(pickThumbnail({ devicePreviewUri: 'file://device.jpg', isClosed: true })).toEqual({
      kind: 'image',
      uri: 'file://device.jpg',
      source: 'device',
    });
    expect(pickThumbnail({ firstShotUri: 'file://shot.jpg', ogImageUrl: 'https://x.example/a.jpg', isClosed: true })).toMatchObject({
      source: 'shot',
    });
  });
  it('http(s)가 아닌 og 이미지 주소는 쓰지 않는다', () => {
    expect(pickThumbnail({ ogImageUrl: 'javascript:alert(1)', isClosed: false })).toEqual({ kind: 'block' });
  });
});

describe('PREVIEW-03 플랫폼 블록', () => {
  it.each([
    ['instagram', 'Instagram'],
    ['tiktok', 'TikTok'],
    ['x', 'X'],
    ['youtube', 'YouTube'],
    ['naver_blog', '네이버 블로그'],
    ['web', '웹'],
  ])('%s → 플랫폼명 "%s"과 색', (platform, label) => {
    const block = platformBlock(platform);
    expect(block.label).toBe(label);
    expect(block.color).toMatch(/^#[0-9A-F]{6}$/i);
  });
  it('플랫폼마다 색이 다르다 (Instagram ≠ YouTube ≠ 네이버 블로그)', () => {
    const colors = ['instagram', 'youtube', 'naver_blog'].map((p) => platformBlock(p).color);
    expect(new Set(colors).size).toBe(3);
  });
  it('링크 없는 아이템은 "메모" 블록', () => {
    expect(platformBlock(null).label).toBe('메모');
  });
  it('모르는 플랫폼 값도 크래시 없이 블록', () => {
    expect(platformBlock('mastodon')).toEqual({ label: 'mastodon', color: platformBlock('web').color });
  });
});

describe('PREVIEW-01 서버 조회 대상', () => {
  const open = { id: 'a', url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', is_closed: false, og_image_url: null, og_title_suggestion: null };

  it('og 값이 없는 개방형 링크 아이템은 조회한다', () => {
    expect(needsOpenMetadata(open)).toBe(true);
  });
  it('RULE-01: 폐쇄형 아이템은 서버에 묻지 않는다', () => {
    expect(needsOpenMetadata({ ...open, url: 'https://www.instagram.com/reel/C9xR2mKp7Ab/', is_closed: true })).toBe(false);
  });
  it('RULE-01: 저장값이 개방형이어도 주소가 폐쇄형 도메인이면 묻지 않는다 (이중 방어)', () => {
    expect(needsOpenMetadata({ ...open, url: 'https://vm.tiktok.com/ZMabc/', is_closed: false })).toBe(false);
  });
  it('링크 없는 아이템, 이미 og 값이 있는 아이템은 묻지 않는다', () => {
    expect(needsOpenMetadata({ ...open, url: null })).toBe(false);
    expect(needsOpenMetadata({ ...open, og_image_url: 'https://i.ytimg.com/a.jpg' })).toBe(false);
    expect(needsOpenMetadata({ ...open, og_title_suggestion: '제목' })).toBe(false);
  });

  it('최근 저장순으로 한 번에 5개, 최근 7일 안에 물어본 것은 뺀다', () => {
    const now = new Date('2026-12-01T00:00:00Z');
    const items = Array.from({ length: 8 }, (_, i) => ({ ...open, id: `i${i}` }));
    const attempts = recordAttempt({}, 'i0', new Date(now.getTime() - 60_000));
    expect(pickMetadataTargets(items, attempts, now).map((i) => i.id)).toEqual(['i1', 'i2', 'i3', 'i4', 'i5']);
  });

  it('RULE-01: 폐쇄형·og 있는 아이템·링크 없는 아이템이 섞여 있으면 그것들은 대상에서 빠진다', () => {
    const now = new Date('2026-12-01T00:00:00Z');
    const items = [
      { ...open, id: 'closed', url: 'https://www.instagram.com/reel/C9xR2mKp7Ab/', is_closed: true },
      { ...open, id: 'closed-url', url: 'https://vm.tiktok.com/ZMabc/' },
      { ...open, id: 'has-og', og_image_url: 'https://i.ytimg.com/a.jpg' },
      { ...open, id: 'no-url', url: null },
      { ...open, id: 'ok' },
    ];
    expect(pickMetadataTargets(items, {}, now).map((i) => i.id)).toEqual(['ok']);
  });
});

describe('PREVIEW-01 응답 → 저장 값', () => {
  it('제목·이미지를 og_title_suggestion·og_image_url로', () => {
    expect(metaPatchFrom({ title: ' Never Gonna ', image_url: 'https://i.ytimg.com/a.jpg', site_name: 'YouTube' })).toEqual({
      og_title_suggestion: 'Never Gonna',
      og_image_url: 'https://i.ytimg.com/a.jpg',
    });
  });
  it('폐쇄형 skipped·빈 결과·실패는 저장할 값이 없다', () => {
    expect(metaPatchFrom({ skipped: true, reason: 'closed' })).toBeNull();
    expect(metaPatchFrom({ title: null, image_url: null, site_name: null, failed: 'timeout' })).toBeNull();
    expect(metaPatchFrom(null)).toBeNull();
    expect(metaPatchFrom('oops')).toBeNull();
  });
  it('응답에 다른 주소(url·final_url)가 있어도 아이템 주소는 바꾸지 않는다 (2026-12-01: 단축 링크 해제 안 함)', () => {
    const patch = metaPatchFrom({ url: 'https://blog.naver.com/moa/1', final_url: 'https://blog.naver.com/moa/1', title: '글' });
    expect(patch).toEqual({ og_title_suggestion: '글' });
  });
  it('이미지 주소가 http(s)가 아니면 버리고 제목만', () => {
    expect(metaPatchFrom({ title: '제목', image_url: 'javascript:alert(1)' })).toEqual({ og_title_suggestion: '제목' });
  });
});

describe('PREVIEW-01 제목 초깃값 제안 (ITEM-01 1~60자)', () => {
  it('60자 이하는 그대로, 공백 정리', () => {
    expect(titleSuggestion('  성수   카페 투어 ')).toBe('성수 카페 투어');
  });
  it('60자를 넘으면 60자에서 자른다 (이모지도 한 글자)', () => {
    expect(Array.from(titleSuggestion('가'.repeat(59) + '😀😀')!)).toHaveLength(60);
    expect(titleSuggestion('가'.repeat(61))).toBe('가'.repeat(60));
  });
  it('비었으면 제안 없음', () => {
    expect(titleSuggestion(null)).toBeNull();
    expect(titleSuggestion('   ')).toBeNull();
  });
});

describe('PREVIEW-01 반복 조회 방지 기록', () => {
  const now = new Date('2026-12-01T00:00:00Z');
  it('기록 후 7일 동안은 다시 묻지 않고, 7일이 지나면 다시 묻는다', () => {
    const a = recordAttempt({}, 'x', now);
    expect(attemptedRecently(a, 'x', new Date(now.getTime() + RETRY_AFTER_MS - 1))).toBe(true);
    expect(attemptedRecently(a, 'x', new Date(now.getTime() + RETRY_AFTER_MS))).toBe(false);
  });
  it('기한이 지난 기록은 지운다', () => {
    const old = recordAttempt({}, 'y', new Date(now.getTime() - RETRY_AFTER_MS - 1));
    expect(Object.keys(recordAttempt(old, 'x', now))).toEqual(['x']);
  });
  it('서버가 상대 사이트에 닿지 못한 일시 실패(timeout·network)는 1시간 뒤 다시 묻는다', () => {
    expect(retryDelayFor({ title: null, image_url: null, site_name: null, failed: 'timeout' })).toBe(RETRY_TRANSIENT_MS);
    expect(retryDelayFor({ title: null, image_url: null, site_name: null, failed: 'network' })).toBe(RETRY_TRANSIENT_MS);
    const a = recordAttempt({}, 'x', now, RETRY_TRANSIENT_MS);
    expect(attemptedRecently(a, 'x', new Date(now.getTime() + RETRY_TRANSIENT_MS - 1))).toBe(true);
    expect(attemptedRecently(a, 'x', new Date(now.getTime() + RETRY_TRANSIENT_MS))).toBe(false);
  });
  it('차단(http)·HTML 아님·로그인 화면·og 없음·폐쇄형 skipped는 7일', () => {
    for (const r of [
      { title: null, image_url: null, site_name: null, failed: 'http' },
      { title: null, image_url: null, site_name: null, failed: 'login' },
      { title: null, image_url: null, site_name: null, failed: 'not_html' },
      { title: null, image_url: null, site_name: null },
      { skipped: true, reason: 'closed' },
    ]) {
      expect(retryDelayFor(r)).toBe(RETRY_AFTER_MS);
    }
  });
  it('깨진 저장값은 빈 기록으로', () => {
    expect(parseAttempts('{not json')).toEqual({});
    expect(parseAttempts('[1,2]')).toEqual({});
    expect(parseAttempts('{"a":"2026-12-01T00:00:00Z","b":3}')).toEqual({ a: '2026-12-01T00:00:00Z' });
  });
});

describe('NORM-03 결정(2026-12-01): 단축 링크는 플랫폼과 무관하게 받은 주소 그대로 저장', () => {
  it.each(['https://naver.me/xAbC12', 'https://bit.ly/abc', 'https://vm.tiktok.com/ZMabc/'])('%s → 저장 주소 그대로', (short) => {
    expect(analyzeUrl(short).url).toBe(short);
    const intake = parseShare({ url: short });
    expect(intake.kind).toBe('link');
    if (intake.kind === 'link') expect(itemFromShare(intake).url).toBe(short);
  });
});
