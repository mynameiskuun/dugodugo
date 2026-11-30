import { extractUrl } from '../index';

describe('NORM-01 extractUrl', () => {
  it('공유 텍스트에서 URL만 추출하고 앞 문구는 메모 초깃값으로 남긴다 (PRD AC 예시)', () => {
    expect(extractUrl('5분 완성 라떼 #홈카페 https://vm.tiktok.com/x/')).toEqual({
      url: 'https://vm.tiktok.com/x/',
      rest: '5분 완성 라떼 #홈카페',
    });
  });

  it('URL이 없으면 null, 전체 문구를 메모 초깃값으로', () => {
    expect(extractUrl('그냥 텍스트')).toEqual({ url: null, rest: '그냥 텍스트' });
  });

  it('URL이 여러 개면 첫 번째만 추출하고, 나머지는 문구에 남긴다', () => {
    expect(extractUrl('a https://one.example/1 b https://two.example/2')).toEqual({
      url: 'https://one.example/1',
      rest: 'a b https://two.example/2',
    });
  });

  it('http도 추출한다', () => {
    expect(extractUrl('보기 http://example.com/a').url).toBe('http://example.com/a');
  });

  it('ftp 등 http(s)가 아닌 링크는 추출하지 않는다', () => {
    expect(extractUrl('ftp://example.com/file').url).toBeNull();
  });

  it('줄바꿈으로 나뉜 공유 텍스트도 처리하고 공백을 하나로 합친다', () => {
    expect(extractUrl('제주 카페\n\nhttps://www.instagram.com/p/Cabc/\n추천')).toEqual({
      url: 'https://www.instagram.com/p/Cabc/',
      rest: '제주 카페 추천',
    });
  });

  it.each([
    ['문장 끝 마침표', '여기 https://example.com/a.', 'https://example.com/a'],
    ['쉼표', 'https://example.com/a, 좋아요', 'https://example.com/a'],
    ['느낌표', '대박 https://example.com/a!', 'https://example.com/a'],
    ['괄호로 감싼 링크', '(https://example.com/a)', 'https://example.com/a'],
  ])('URL 뒤에 붙은 문장부호는 URL에 포함하지 않는다: %s', (_name, input, expected) => {
    expect(extractUrl(input).url).toBe(expected);
  });

  it('괄호로 감싼 링크를 빼면 빈 괄호가 메모에 남지 않는다', () => {
    expect(extractUrl('제주 카페 (https://example.com/a) 추천')).toEqual({
      url: 'https://example.com/a',
      rest: '제주 카페 추천',
    });
  });

  it('스킴만 있고 호스트가 없으면 URL로 보지 않는다', () => {
    expect(extractUrl('링크 https:// 깨짐')).toEqual({ url: null, rest: '링크 https:// 깨짐' });
  });

  it('URL 경로 안의 괄호 쌍은 유지한다', () => {
    expect(extractUrl('https://en.wikipedia.org/wiki/Seoul_(city)').url).toBe('https://en.wikipedia.org/wiki/Seoul_(city)');
  });

  it('빈 문자열', () => {
    expect(extractUrl('   ')).toEqual({ url: null, rest: '' });
  });
});
