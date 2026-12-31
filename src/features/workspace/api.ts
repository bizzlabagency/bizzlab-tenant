import { queryOptions } from '@tanstack/react-query';

import { apiRequest } from '@/lib/api/client';

export type WorkspaceRole = 'owner' | 'admin' | 'staff' | 'viewer';

export interface WorkspaceSummary {
  id: string;
  name: string;
  slug: string;
  role: WorkspaceRole;
  assignedPropertyIds: string[] | null;
  isOwner: boolean;
}

export interface WorkspaceMember {
  userId: string;
  name: string;
  email: string;
  role: WorkspaceRole;
  assignedPropertyIds: string[] | null;
}

export interface WorkspaceInvitation {
  id: string;
  email: string;
  role: 'admin' | 'staff' | 'viewer';
  assignedPropertyIds: string[] | null;
  expiresAt: string;
}

export const workspacesQuery = queryOptions({
  queryKey: ['workspaces'],
  queryFn: async () => {
    const res = await apiRequest<{ workspaces: WorkspaceSummary[] }>(
      '/workspaces',
    );
    return res.workspaces;
  },
});

export function createWorkspaceApi(name: string) {
  return apiRequest<{ workspace: WorkspaceSummary }>('/workspaces', {
    method: 'POST',
    body: { name },
  });
}

export function updateWorkspaceApi(workspaceId: string, name: string) {
  return apiRequest<{ workspace: WorkspaceSummary }>(
    `/workspaces/${workspaceId}`,
    {
      method: 'PATCH',
      body: { name },
    },
  );
}

export function listMembersApi(workspaceId: string) {
  return apiRequest<{ members: WorkspaceMember[] }>(
    `/workspaces/${workspaceId}/members`,
  );
}

export function changeMemberAccessApi(
  workspaceId: string,
  userId: string,
  body: { role: WorkspaceRole; assignedPropertyIds?: string[] | null },
) {
  return apiRequest<void>(`/workspaces/${workspaceId}/members/${userId}`, {
    method: 'PATCH',
    body,
  });
}

export function removeMemberApi(workspaceId: string, userId: string) {
  return apiRequest<void>(`/workspaces/${workspaceId}/members/${userId}`, {
    method: 'DELETE',
  });
}

export function listInvitationsApi(workspaceId: string) {
  return apiRequest<{ invitations: WorkspaceInvitation[] }>(
    `/workspaces/${workspaceId}/invitations`,
  );
}

export function createInvitationApi(
  workspaceId: string,
  body: {
    email: string;
    role: 'admin' | 'staff' | 'viewer';
    assignedPropertyIds?: string[] | null;
  },
) {
  return apiRequest<{
    invitation: WorkspaceInvitation;
    link: string;
    emailSent: boolean;
  }>(`/workspaces/${workspaceId}/invitations`, {
    method: 'POST',
    body,
  });
}

export function revokeInvitationApi(workspaceId: string, invitationId: string) {
  return apiRequest<void>(
    `/workspaces/${workspaceId}/invitations/${invitationId}`,
    { method: 'DELETE' },
  );
}

export function acceptInvitationApi(token: string) {
  return apiRequest<{ workspaceId: string }>('/invitations/accept', {
    method: 'POST',
    body: { token },
  });
}
