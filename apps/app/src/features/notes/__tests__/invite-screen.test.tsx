/**
 * NOTE-02 초대 링크 `/invite/{token}`. 기대값(PRD): "링크를 연 사용자가 로그인하면 멤버로 추가", 유효기간 7일, 재생성 시 이전 링크 무효,
 * NOTE-12 "초과 시 안내". 웹 대체(web-mvp 1장): Deferred deep link 대신 일반 웹 링크 — 로그아웃이면 링크를 보관했다가 로그인 후 이어서.
 * 서버 경계(getInviteInfo·acceptInvite)와 로그인 상태만 바꿔 끼우고, 보관 상태·화면 이동·문구를 단언한다.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react-native';

import type { InviteInfo } from '../notes-request';

const TOKEN = 'a11a9dee78aec2e5cda07447d3f5e0510425';
const mockState = {
  route: 'app' as string,
  info: null as InviteInfo | null,
  accept: null as null | { reason: string },
  calls: [] as string[],
  nav: [] as string[],
  kv: new Map<string, string>(),
};

jest.mock('@/lib/supabase/client', () => ({ supabase: {} }));
jest.mock('@/lib/kv-storage', () => ({
  kvGetSync: (k: string) => mockState.kv.get(k) ?? null,
  kvSetSync: (k: string, v: string | null) => (v === null ? mockState.kv.delete(k) : mockState.kv.set(k, v)),
}));
jest.mock('@/features/auth/use-auth-route', () => ({ useAuthRoute: () => ({ route: mockState.route, userId: 'u1', retryProfile: () => {} }) }));
jest.mock('expo-router', () => ({
  useLocalSearchParams: () => ({ token: (globalThis as { __token?: string }).__token }),
  router: {
    replace: (to: { pathname: string; params?: Record<string, string> } | string) =>
      mockState.nav.push(typeof to === 'string' ? to : `${to.pathname}?${new URLSearchParams(to.params).toString()}`),
  },
}));
jest.mock('../notes-request', () => {
  const actual = jest.requireActual('../notes-request');
  return {
    ...actual,
    getInviteInfo: async (_c: unknown, token: string) => (mockState.calls.push(`info:${token}`), mockState.info),
    acceptInvite: async (_c: unknown, token: string) => {
      mockState.calls.push(`accept:${token}`);
      if (mockState.accept) throw new actual.NoteActionError(mockState.accept.reason);
      return 'n1';
    },
  };
});

// eslint-disable-next-line import/first
import InviteScreen from '@/app/invite/[token]';
// eslint-disable-next-line import/first
import { PENDING_INVITE_KEY, readStashedInvite } from '../pending-invite';

async function open(token = TOKEN) {
  (globalThis as { __token?: string }).__token = token;
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await render(
    <QueryClientProvider client={qc}>
      <InviteScreen />
    </QueryClientProvider>,
  );
}

const info = (over: Partial<InviteInfo>): InviteInfo => ({ status: 'ok', noteId: 'n1', noteTitle: '제주 3박 4일', ownerName: '소유자', memberCount: 3, ...over });

beforeEach(() => {
  mockState.route = 'app';
  mockState.info = null;
  mockState.accept = null;
  mockState.calls = [];
  mockState.nav = [];
  mockState.kv.clear();
});

describe('NOTE-02 초대 화면 — 로그인 전', () => {
  it('로그아웃 상태로 열면 링크를 기기에 보관하고 로그인으로 안내', async () => {
    mockState.route = 'login';
    await open();
    expect(readStashedInvite()).toBe(TOKEN);
    expect(mockState.calls).toEqual([]); // 로그인 전에는 서버에 묻지 않는다
    await fireEvent.press(screen.getByRole('button', { name: '로그인하고 참여하기' }));
    expect(mockState.nav).toEqual(['/login']);
  });

  it('프로필 입력 전이어도 보관하고 프로필 화면으로', async () => {
    mockState.route = 'onboarding';
    await open();
    expect(readStashedInvite()).toBe(TOKEN);
    await fireEvent.press(screen.getByRole('button', { name: '프로필을 만들고 참여하기' }));
    expect(mockState.nav).toEqual(['/onboarding/profile']);
  });

  it('토큰 모양이 아니면 보관하지 않고 "찾을 수 없어요"', async () => {
    mockState.route = 'login';
    await open('../../etc');
    expect(mockState.kv.has(PENDING_INVITE_KEY)).toBe(false);
    expect(screen.getByText('초대 링크를 찾을 수 없어요')).toBeOnTheScreen();
  });
});

describe('NOTE-02 초대 화면 — 로그인 후', () => {
  it('노트 이름·초대한 사람·인원을 보여 주고 [참여하기] → 노트 상세, 보관분은 지운다', async () => {
    mockState.kv.set(PENDING_INVITE_KEY, TOKEN);
    mockState.info = info({});
    await open();
    expect(await screen.findByText('소유자님이 공유 노트에 초대했어요 · 멤버 3/20명')).toBeOnTheScreen();
    expect(readStashedInvite()).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: '참여하기' }));
    expect(mockState.calls).toEqual([`info:${TOKEN}`, `accept:${TOKEN}`]);
    expect(mockState.nav).toEqual(['/notes/[id]?id=n1']);
  });

  it.each([
    ['expired', '초대 링크 유효기간(7일)이 지났어요. 새 링크를 받아 주세요'],
    ['revoked', '새 초대 링크가 만들어져 이 링크는 쓸 수 없어요. 새 링크를 받아 주세요'],
    ['full', '노트 멤버는 20명까지예요'],
    ['not_found', '초대 링크를 찾을 수 없어요'],
  ] as const)('%s → 안내만 (참여 버튼 없음)', async (status, text) => {
    mockState.info = info({ status, noteTitle: status === 'not_found' ? null : '제주 3박 4일' });
    await open();
    expect(await screen.findByText(text)).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: '참여하기' })).toBeNull();
  });

  it('이미 멤버면 [노트 열기]', async () => {
    mockState.info = info({ status: 'member' });
    await open();
    await fireEvent.press(await screen.findByRole('button', { name: '노트 열기' }));
    expect(mockState.nav).toEqual(['/notes/[id]?id=n1']);
  });

  it('그 사이 20명이 차서 참여가 거부되면 이유를 알린다 (이동하지 않음)', async () => {
    mockState.info = info({});
    mockState.accept = { reason: 'note_full' };
    await open();
    await fireEvent.press(await screen.findByRole('button', { name: '참여하기' }));
    expect(await screen.findByText('노트 멤버는 20명까지예요')).toBeOnTheScreen();
    expect(mockState.nav).toEqual([]);
  });
});
