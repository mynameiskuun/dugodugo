-- pgTAP 스모크 테스트: CI의 DB 테스트 파이프라인 동작 확인용. M1에서 RLS 테스트로 대체/확장.
begin;
select plan(1);
select ok(true, 'pgTAP 실행 확인');
select * from finish();
rollback;
