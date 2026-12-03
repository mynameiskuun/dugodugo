import { parseStashedShare } from '../pending-share';
import { shareParamsToStash } from '../share-intake';

// 기대값 출처: PRD AUTH-03 "로그아웃 상태에서 공유하면 '앱에서 로그인해 주세요' 표시 후 링크를 로컬 대기열에 보관, 로그인 직후 업로드",
// web-mvp 2-2 "받은 내용을 기기(localStorage moa.pendingShare)에 보관 … 로그인 후 보관함이 열리면 /share로 이어서 저장".
// 비었거나 깨진 보관본이면 보관함 진입 때 /share로 보내지 않아야 한다(null).

describe('AUTH-03 로그인 전 공유 보관본 해석 (parseStashedShare)', () => {
  it('보관한 공유를 그대로 되읽는다 (직렬화 왕복)', () => {
    const stashed = shareParamsToStash({ title: '제목', text: '성수 카페 https://www.instagram.com/reel/A/', url: '' });
    expect(parseStashedShare(JSON.stringify(stashed))).toEqual({
      title: '제목',
      text: '성수 카페 https://www.instagram.com/reel/A/',
      url: '',
      files: '', // M5-2: 함께 온 이미지 보관함 id (없으면 빈 값)
    });
  });

  it('M5-2: 이미지만 공유한 보관본도 되읽는다 (로그인 후 스크린샷 아이템으로 저장)', () => {
    const id = '0f8fad5b-d9cb-469f-a165-70867728950e';
    const stashed = shareParamsToStash({ files: id });
    expect(parseStashedShare(JSON.stringify(stashed))).toEqual({ title: '', text: '', url: '', files: id });
  });

  it('보관본이 없으면 null', () => {
    expect(parseStashedShare(null)).toBeNull();
    expect(parseStashedShare('')).toBeNull();
  });

  it('깨진 값(JSON 아님·객체 아님)은 null — 앱이 멈추지 않는다', () => {
    expect(parseStashedShare('{')).toBeNull();
    expect(parseStashedShare('null')).toBeNull();
    expect(parseStashedShare('"문자열"')).toBeNull();
  });

  it('모든 칸이 비었거나 공백뿐이면 null (빈 공유로 /share에 보내지 않는다)', () => {
    expect(parseStashedShare('{"title":""}')).toBeNull();
    expect(parseStashedShare('{"title":"  ","text":"","url":null}')).toBeNull();
    expect(parseStashedShare('{}')).toBeNull();
  });

  it('필드가 빠졌거나 숫자여도 문자열로 맞춘다', () => {
    expect(parseStashedShare('{"text":"https://x.com/a/status/1","title":2026}')).toEqual({
      title: '2026',
      text: 'https://x.com/a/status/1',
      url: '',
      files: '', // M5-2 이전에 보관된 값(files 칸 없음)도 읽힌다
    });
  });
});
