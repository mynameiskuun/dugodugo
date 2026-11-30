import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { supabase } from '@/lib/supabase/client';

import { readCachedProfile, writeCachedProfile } from './profile-cache';
import type { AvatarColor } from './profile-rules';

export type Profile = {
  id: string;
  display_name: string;
  avatar_color: string;
  timezone: string;
};

const profileKey = (userId: string | undefined) => ['profile', userId] as const;

export function useMyProfile(userId: string | undefined) {
  return useQuery({
    queryKey: profileKey(userId),
    enabled: !!userId,
    // 오프라인 재실행: 기기에 둔 마지막 프로필로 바로 앱에 들어가고, 서버 조회는 즉시 다시 한다
    initialData: () => (userId ? readCachedProfile(userId) : undefined),
    initialDataUpdatedAt: 0,
    queryFn: async (): Promise<Profile | null> => {
      const { data, error } = await supabase
        .from('profiles')
        .select('id, display_name, avatar_color, timezone')
        .eq('id', userId!)
        .maybeSingle();
      if (error) throw error;
      writeCachedProfile(userId!, data);
      return data;
    },
  });
}

type CreateProfileInput = { userId: string; displayName: string; avatarColor: AvatarColor };

export function useCreateProfile() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ userId, displayName, avatarColor }: CreateProfileInput): Promise<Profile> => {
      const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Seoul';
      const { data, error } = await supabase
        .from('profiles')
        .upsert(
          { id: userId, display_name: displayName, avatar_color: avatarColor, timezone },
          { onConflict: 'id' }, // 저장 버튼을 두 번 눌러도 한 번만 생성
        )
        .select('id, display_name, avatar_color, timezone')
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: (profile) => {
      writeCachedProfile(profile.id, profile);
      qc.setQueryData(profileKey(profile.id), profile);
    },
  });
}
