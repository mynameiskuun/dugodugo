import { LegalDocView } from '@/features/legal/legal-doc-view';
import { PRIVACY_POLICY } from '@/features/legal/legal-docs';

/** 개인정보처리방침 — 로그아웃 상태에서도 열린다 (_layout의 보호 화면 밖) */
export default function PrivacyScreen() {
  return <LegalDocView doc={PRIVACY_POLICY} />;
}
