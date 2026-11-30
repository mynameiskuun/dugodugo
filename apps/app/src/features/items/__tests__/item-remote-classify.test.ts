import { classify } from '../item-remote';

// 기대값 출처: PRD SHARE-07 "연결 복구 시 자동 업로드" — 일시적 실패(네트워크·인증 만료·서버 장애·과부하)는
// 다시 보내야 하고(버리면 오프라인 변경이 조용히 사라짐), 다시 보내도 실패할 요청(제약 위반 등)은 버려야 한다
// (안 버리면 맨 앞 작업이 대기열 전체를 영원히 막음). 실제 서버 응답 분류는 __integration__ 테스트도 확인한다.

const err = (code?: string) => ({ code, message: 'x' });

describe('SHARE-07 classify', () => {
  it('오류 없음 → ok (RLS로 0행 처리된 수정·삭제도 다시 보낼 이유가 없음)', () => {
    expect(classify({ error: null, status: 204 })).toBe('ok');
  });

  // 상태 코드만으로 판단되는지 보려고, 상태 코드가 없으면 drop이 될 오류 코드(XX000)를 함께 준다
  it.each([
    ['응답 없음(오프라인)', 0],
    ['인증 만료 — 오프라인이 길어져 토큰이 만료된 뒤 재접속', 401],
    ['요청 시간 초과', 408],
    ['과부하', 429],
    ['서버 오류', 500],
    ['게이트웨이 오류', 502],
    ['서비스 불가', 503],
  ])('retry: %s (%i)', (_name, status) => {
    expect(classify({ error: err('XX000'), status })).toBe('retry');
  });

  it('대조: 같은 오류 코드라도 상태가 400이면 drop', () => {
    expect(classify({ error: err('XX000'), status: 400 })).toBe('drop');
  });

  it.each([
    ['JWT 만료 코드(상태 코드와 무관)', 'PGRST301'],
    ['JWT 만료 코드', 'PGRST303'],
    ['코드 없는 오류(응답 해석 불가)', undefined],
  ])('retry: %s', (_name, code) => {
    expect(classify({ error: err(code), status: 400 })).toBe('retry');
  });

  it.each([
    ['check 제약 위반(제목 61자 등)', 400, '23514'],
    ['외래키 위반', 409, '23503'],
    ['RLS 거부', 403, '42501'],
    ['없는 컬럼 등 잘못된 요청', 400, 'PGRST204'],
    ['중복 키', 409, '23505'],
  ])('drop: %s', (_name, status, code) => {
    expect(classify({ error: err(code), status })).toBe('drop');
  });
});
