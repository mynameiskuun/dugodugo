import { extractUrl } from '../index';

describe('NORM-01 extractUrl', () => {
  it('공유 텍스트에서 URL만 추출하고 앞 문구는 메모 초깃값으로 남긴다', () => {
    expect(extractUrl('5분 완성 라떼 #홈카페 https://vm.tiktok.com/x/')).toEqual({
      url: 'https://vm.tiktok.com/x/',
      rest: '5분 완성 라떼 #홈카페',
    });
  });

  it('URL이 없으면 null', () => {
    expect(extractUrl('그냥 텍스트')).toEqual({ url: null, rest: '그냥 텍스트' });
  });
});
