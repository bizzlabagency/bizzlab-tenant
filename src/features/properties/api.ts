import { apiRequest } from '@/lib/api/client';

export interface PropertySettings {
  defaultCheckInTime: string;
  defaultCheckOutTime: string;
  lateCheckoutGraceMinutes: number;
  defaultTurnoverBufferMinutes: number;
  allowStaffCheckOutWithDebt: boolean;
}

export interface PropertyItem {
  id: string;
  workspaceId: string;
  name: string;
  code: string;
  address: string;
  phone: string;
  timezone: string;
  currency: string;
  settings: PropertySettings;
  isActive: boolean;
}

export interface RoomTypeItem {
  id: string;
  propertyId: string;
  name: string;
  description: string;
  facilities: string[];
  sortOrder: number;
  isActive: boolean;
}

export type RoomStatus =
  | 'AVAILABLE'
  | 'RESERVED'
  | 'OCCUPIED'
  | 'CLEANING'
  | 'MAINTENANCE'
  | 'INACTIVE';

export interface RoomItem {
  id: string;
  propertyId: string;
  roomTypeId: string | null;
  roomCode: string;
  name: string;
  floor: string;
  facilities: string[];
  operationalStatus: RoomStatus;
  notes: string;
}

export async function listPropertiesApi(workspaceId: string) {
  const res = await apiRequest<{ properties: PropertyItem[] }>(
    `/workspaces/${workspaceId}/properties`,
  );
  return res.properties;
}

export function createPropertyApi(
  workspaceId: string,
  body: {
    name: string;
    code: string;
    address?: string;
    phone?: string;
    settings?: Partial<PropertySettings>;
  },
) {
  return apiRequest<{ property: PropertyItem }>(
    `/workspaces/${workspaceId}/properties`,
    { method: 'POST', body },
  );
}

export function updatePropertyApi(
  workspaceId: string,
  propertyId: string,
  body: {
    name?: string;
    address?: string;
    phone?: string;
    isActive?: boolean;
    settings?: Partial<PropertySettings>;
  },
) {
  return apiRequest<{ property: PropertyItem }>(
    `/workspaces/${workspaceId}/properties/${propertyId}`,
    { method: 'PATCH', body },
  );
}

export async function listRoomTypesApi(
  workspaceId: string,
  propertyId: string,
) {
  const res = await apiRequest<{ roomTypes: RoomTypeItem[] }>(
    `/workspaces/${workspaceId}/properties/${propertyId}/room-types`,
  );
  return res.roomTypes;
}

export function createRoomTypeApi(
  workspaceId: string,
  propertyId: string,
  body: { name: string; description?: string; facilities?: string[] },
) {
  return apiRequest<{ roomType: RoomTypeItem }>(
    `/workspaces/${workspaceId}/properties/${propertyId}/room-types`,
    { method: 'POST', body },
  );
}

export async function listRoomsApi(workspaceId: string, propertyId: string) {
  const res = await apiRequest<{ rooms: RoomItem[] }>(
    `/workspaces/${workspaceId}/properties/${propertyId}/rooms`,
  );
  return res.rooms;
}

export function createRoomApi(
  workspaceId: string,
  propertyId: string,
  body: {
    roomCode: string;
    name: string;
    roomTypeId?: string | null;
    floor?: string;
    facilities?: string[];
  },
) {
  return apiRequest<{ room: RoomItem }>(
    `/workspaces/${workspaceId}/properties/${propertyId}/rooms`,
    { method: 'POST', body },
  );
}

export function updateRoomStatusApi(
  workspaceId: string,
  propertyId: string,
  roomId: string,
  body: { operationalStatus: RoomStatus; notes?: string },
) {
  return apiRequest<{ room: RoomItem }>(
    `/workspaces/${workspaceId}/properties/${propertyId}/rooms/${roomId}/status`,
    { method: 'PATCH', body },
  );
}
