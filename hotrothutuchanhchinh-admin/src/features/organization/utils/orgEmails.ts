import { organizationApi } from '../services/organizationApi';

export const loadAllOrgEmails = async () => {
  const [svRes, gvRes] = await Promise.allSettled([
    organizationApi.sinhViens.list({ limit: 500, isActive: 'all' }),
    organizationApi.giangViens.list({ limit: 500, isActive: 'all' }),
  ]);

  const svItems = svRes.status === 'fulfilled' ? svRes.value.data.data : [];
  const gvItems = gvRes.status === 'fulfilled' ? gvRes.value.data.data : [];

  return [...new Set(
    [...svItems, ...gvItems]
      .map((item) => item.email?.trim().toLowerCase())
      .filter((email): email is string => Boolean(email)),
  )];
};
