export type UpdatePlatform = 'all' | 'android' | 'web';

export interface AppUpdate {
  id: string;
  title: string;
  version: string;
  message: string;
  link: string;
  platform: UpdatePlatform;
  is_active?: boolean;
  created_at: string;
  updated_at?: string;
}

export interface PublishUpdateInput {
  title: string;
  version: string;
  message: string;
  link: string;
  platform: UpdatePlatform;
}

export interface AdminUpdatesResponse {
  authenticated: boolean;
  active: AppUpdate | null;
  items: AppUpdate[];
}
