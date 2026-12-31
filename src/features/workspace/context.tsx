import { useQuery } from '@tanstack/react-query';
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { listPropertiesApi, type PropertyItem } from '@/features/properties/api';
import type { WorkspaceSummary } from '@/features/workspace/api';

const ACTIVE_WS_KEY = 'bizzlab-tenant-active-ws';
const ACTIVE_PROP_KEY = 'bizzlab-tenant-active-prop';

export interface WorkspaceContextValue {
  active: WorkspaceSummary;
  workspaces: WorkspaceSummary[];
  setActiveWorkspaceId: (id: string) => void;
  properties: PropertyItem[];
  activePropertyId: string | null;
  setActivePropertyId: (id: string | null) => void;
  canManageMaster: boolean;
  canOperate: boolean;
  canViewPii: boolean;
  canViewAudit: boolean;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

export function WorkspaceProvider({
  workspaces,
  children,
}: {
  workspaces: WorkspaceSummary[];
  children: ReactNode;
}) {
  const [selectedWsId, setSelectedWsId] = useState<string>(() => {
    try {
      return window.localStorage.getItem(ACTIVE_WS_KEY) ?? '';
    } catch {
      return '';
    }
  });

  const active =
    workspaces.find((w) => w.id === selectedWsId) ?? workspaces[0]!;

  const [selectedPropId, setSelectedPropId] = useState<string | null>(() => {
    try {
      return window.localStorage.getItem(`${ACTIVE_PROP_KEY}:${active.id}`) || null;
    } catch {
      return null;
    }
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(ACTIVE_WS_KEY, active.id);
    } catch {
      // ignore
    }
  }, [active.id]);

  const propsQuery = useQuery({
    queryKey: ['properties', active.id],
    queryFn: () => listPropertiesApi(active.id),
  });

  const properties = propsQuery.data ?? [];

  const validPropertyId = useMemo(() => {
    if (!selectedPropId) return null;
    return properties.some((p) => p.id === selectedPropId)
      ? selectedPropId
      : null;
  }, [properties, selectedPropId]);

  const setActiveWorkspaceId = (id: string) => {
    setSelectedWsId(id);
    try {
      window.localStorage.setItem(ACTIVE_WS_KEY, id);
      const savedProp = window.localStorage.getItem(`${ACTIVE_PROP_KEY}:${id}`);
      setSelectedPropId(savedProp || null);
    } catch {
      setSelectedPropId(null);
    }
  };

  const setActivePropertyId = (id: string | null) => {
    setSelectedPropId(id);
    try {
      if (id) {
        window.localStorage.setItem(`${ACTIVE_PROP_KEY}:${active.id}`, id);
      } else {
        window.localStorage.removeItem(`${ACTIVE_PROP_KEY}:${active.id}`);
      }
    } catch {
      // ignore
    }
  };

  const role = active.role;

  const value: WorkspaceContextValue = {
    active,
    workspaces,
    setActiveWorkspaceId,
    properties,
    activePropertyId: validPropertyId,
    setActivePropertyId,
    canManageMaster: role === 'owner' || role === 'admin',
    canOperate: role === 'owner' || role === 'admin' || role === 'staff',
    canViewPii: role === 'owner' || role === 'admin',
    canViewAudit: role === 'owner' || role === 'admin' || role === 'viewer',
  };

  return (
    <WorkspaceContext.Provider value={value}>
      {children}
    </WorkspaceContext.Provider>
  );
}

export function useWorkspace(): WorkspaceContextValue {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) {
    throw new Error('useWorkspace harus dipakai di dalam WorkspaceProvider');
  }
  return ctx;
}
