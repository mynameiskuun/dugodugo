import { LegalDocView } from '@/features/legal/legal-doc-view';
import { TERMS_OF_SERVICE } from '@/features/legal/legal-docs';

/** 이용약관 — 로그아웃 상태에서도 열린다 (_layout의 보호 화면 밖) */
export default function TermsScreen() {
  return <LegalDocView doc={TERMS_OF_SERVICE} />;
}
