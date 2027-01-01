import mongoose, { type ClientSession, type Types } from 'mongoose';

import {
  Room,
  type RoomDocument,
  type RoomFields,
  type RoomStatus,
} from '../models/room.js';
import {
  RoomType,
  type RoomTypeDocument,
  type RoomTypeFields,
} from '../models/room-type.js';
import type {
  CreateRoomBody,
  CreateRoomTypeBody,
  UpdateRoomBody,
  UpdateRoomStatusBody,
  UpdateRoomTypeBody,
} from '../schemas/room.js';
import { AppError } from '../utils/app-error.js';
import { diffChanges, recordAudit } from './audit.js';
import { assertCanCreateRoomInSession } from './plan-enforcement.js';

const OBJECT_ID_RE = /^[a-f0-9]{24}$/i;
const notFound = () =>
  new AppError(404, 'NOT_FOUND', 'Resource tidak ditemukan');

const ROOM_TYPE_AUDIT = [
  'name',
  'description',
  'facilities',
  'sortOrder',
  'isActive',
] as const;

const ROOM_AUDIT = [
  'roomTypeId',
  'roomCode',
  'name',
  'floor',
  'facilities',
  'operationalStatus',
  'notes',
] as const;

export function toPublicRoomType(
  doc: (RoomTypeFields & { _id: Types.ObjectId }) | RoomTypeDocument,
) {
  return {
    id: doc._id.toString(),
    propertyId: doc.propertyId.toString(),
    name: doc.name,
    description: doc.description,
    facilities: doc.facilities,
    sortOrder: doc.sortOrder,
    isActive: doc.isActive,
    createdAt: doc.createdAt ?? null,
    updatedAt: doc.updatedAt ?? null,
  };
}

export function toPublicRoom(
  doc: (RoomFields & { _id: Types.ObjectId }) | RoomDocument,
) {
  return {
    id: doc._id.toString(),
    propertyId: doc.propertyId.toString(),
    roomTypeId: doc.roomTypeId ? doc.roomTypeId.toString() : null,
    roomCode: doc.roomCode,
    name: doc.name,
    floor: doc.floor,
    facilities: doc.facilities,
    operationalStatus: doc.operationalStatus,
    notes: doc.notes,
    createdAt: doc.createdAt ?? null,
    updatedAt: doc.updatedAt ?? null,
  };
}

async function assertRoomTypeInProperty(
  workspaceId: string,
  propertyId: string,
  roomTypeId: string,
  session: ClientSession,
): Promise<Types.ObjectId> {
  if (!OBJECT_ID_RE.test(roomTypeId)) {
    throw new AppError(400, 'INVALID_ROOM_TYPE', 'Tipe kamar tidak valid');
  }
  const exists = await RoomType.exists({
    _id: roomTypeId,
    workspaceId,
    propertyId,
  }).session(session);

  if (!exists) {
    throw new AppError(404, 'ROOM_TYPE_NOT_FOUND', 'Tipe kamar tidak ditemukan di properti ini');
  }
  return new mongoose.Types.ObjectId(roomTypeId);
}

// --- Room Types ---

export async function listRoomTypes(
  workspaceId: string,
  propertyId: string,
  options: { activeOnly?: boolean } = {},
) {
  const filter: Record<string, unknown> = { workspaceId, propertyId };
  if (options.activeOnly) filter.isActive = true;

  const docs = await RoomType.find(filter)
    .sort({ sortOrder: 1, name: 1 })
    .lean();
  return docs.map(toPublicRoomType);
}

export async function createRoomType(input: {
  workspaceId: string;
  propertyId: string;
  actorId: string;
  body: CreateRoomTypeBody;
}) {
  const { workspaceId, propertyId, actorId, body } = input;
  let created: RoomTypeDocument | null = null;

  await mongoose.connection.transaction(async (session) => {
    const [doc] = await RoomType.create(
      [
        {
          workspaceId,
          propertyId,
          name: body.name,
          description: body.description ?? '',
          facilities: body.facilities ?? [],
          sortOrder: body.sortOrder ?? 0,
        },
      ],
      { session },
    );
    created = doc;

    await recordAudit(
      {
        workspaceId,
        actorId,
        action: 'room_type.created',
        entityType: 'room_type',
        entityId: doc._id,
        changes: diffChanges(null, doc.toObject(), ROOM_TYPE_AUDIT),
        metadata: { propertyId },
      },
      session,
    );
  });

  return toPublicRoomType(created!);
}

export async function updateRoomType(input: {
  workspaceId: string;
  propertyId: string;
  roomTypeId: string;
  actorId: string;
  body: UpdateRoomTypeBody;
}) {
  const { workspaceId, propertyId, roomTypeId, actorId, body } = input;
  if (!OBJECT_ID_RE.test(roomTypeId)) throw notFound();

  let updated: RoomTypeDocument | null = null;

  await mongoose.connection.transaction(async (session) => {
    const doc = await RoomType.findOne({
      _id: roomTypeId,
      workspaceId,
      propertyId,
    }).session(session);
    if (!doc) throw notFound();

    const before = doc.toObject();
    if (body.name !== undefined) doc.name = body.name;
    if (body.description !== undefined) doc.description = body.description;
    if (body.facilities !== undefined) doc.facilities = body.facilities;
    if (body.sortOrder !== undefined) doc.sortOrder = body.sortOrder;
    if (body.isActive !== undefined) doc.isActive = body.isActive;

    await doc.save({ session });
    updated = doc;

    const changes = diffChanges(before, doc.toObject(), ROOM_TYPE_AUDIT);
    if (Object.keys(changes).length > 0) {
      await recordAudit(
        {
          workspaceId,
          actorId,
          action: 'room_type.updated',
          entityType: 'room_type',
          entityId: doc._id,
          changes,
          metadata: { propertyId },
        },
        session,
      );
    }
  });

  return toPublicRoomType(updated!);
}

// --- Rooms ---

export async function listRooms(
  workspaceId: string,
  propertyId: string,
  filters: { status?: RoomStatus; roomTypeId?: string; floor?: string } = {},
) {
  const query: Record<string, unknown> = { workspaceId, propertyId };
  if (filters.status) query.operationalStatus = filters.status;
  if (filters.roomTypeId && OBJECT_ID_RE.test(filters.roomTypeId)) {
    query.roomTypeId = filters.roomTypeId;
  }
  if (filters.floor) query.floor = filters.floor;

  const docs = await Room.find(query)
    .sort({ floor: 1, roomCode: 1 })
    .lean();
  return docs.map(toPublicRoom);
}

export async function createRoom(input: {
  workspaceId: string;
  propertyId: string;
  actorId: string;
  body: CreateRoomBody;
}) {
  const { workspaceId, propertyId, actorId, body } = input;
  let created: RoomDocument | null = null;

  await mongoose.connection.transaction(async (session) => {
    if ((body.operationalStatus ?? 'AVAILABLE') !== 'INACTIVE') {
      await assertCanCreateRoomInSession(workspaceId, session);
    }

    const roomTypeId = body.roomTypeId
      ? await assertRoomTypeInProperty(
          workspaceId,
          propertyId,
          body.roomTypeId,
          session,
        )
      : null;

    const [doc] = await Room.create(
      [
        {
          workspaceId,
          propertyId,
          roomTypeId,
          roomCode: body.roomCode,
          name: body.name,
          floor: body.floor ?? '',
          facilities: body.facilities ?? [],
          operationalStatus: body.operationalStatus ?? 'AVAILABLE',
          notes: body.notes ?? '',
        },
      ],
      { session },
    );
    created = doc;

    await recordAudit(
      {
        workspaceId,
        actorId,
        action: 'room.created',
        entityType: 'room',
        entityId: doc._id,
        changes: diffChanges(null, doc.toObject(), ROOM_AUDIT),
        metadata: { propertyId },
      },
      session,
    );
  });

  return toPublicRoom(created!);
}

export async function updateRoom(input: {
  workspaceId: string;
  propertyId: string;
  roomId: string;
  actorId: string;
  body: UpdateRoomBody;
}) {
  const { workspaceId, propertyId, roomId, actorId, body } = input;
  if (!OBJECT_ID_RE.test(roomId)) throw notFound();

  let updated: RoomDocument | null = null;

  await mongoose.connection.transaction(async (session) => {
    const doc = await Room.findOne({
      _id: roomId,
      workspaceId,
      propertyId,
    }).session(session);
    if (!doc) throw notFound();

    const before = doc.toObject();
    if (body.roomCode !== undefined) doc.roomCode = body.roomCode;
    if (body.name !== undefined) doc.name = body.name;
    if (body.floor !== undefined) doc.floor = body.floor;
    if (body.facilities !== undefined) doc.facilities = body.facilities;
    if (body.notes !== undefined) doc.notes = body.notes;
    if (body.roomTypeId !== undefined) {
      doc.roomTypeId = body.roomTypeId
        ? await assertRoomTypeInProperty(
            workspaceId,
            propertyId,
            body.roomTypeId,
            session,
          )
        : null;
    }

    await doc.save({ session });
    updated = doc;

    const changes = diffChanges(before, doc.toObject(), ROOM_AUDIT);
    if (Object.keys(changes).length > 0) {
      await recordAudit(
        {
          workspaceId,
          actorId,
          action: 'room.updated',
          entityType: 'room',
          entityId: doc._id,
          changes,
          metadata: { propertyId },
        },
        session,
      );
    }
  });

  return toPublicRoom(updated!);
}

export async function updateRoomStatus(input: {
  workspaceId: string;
  propertyId: string;
  roomId: string;
  actorId: string;
  body: UpdateRoomStatusBody;
}) {
  const { workspaceId, propertyId, roomId, actorId, body } = input;
  if (!OBJECT_ID_RE.test(roomId)) throw notFound();

  let updated: RoomDocument | null = null;

  await mongoose.connection.transaction(async (session) => {
    const doc = await Room.findOne({
      _id: roomId,
      workspaceId,
      propertyId,
    }).session(session);
    if (!doc) throw notFound();
    if (doc.operationalStatus === 'INACTIVE' && body.operationalStatus !== 'INACTIVE') {
      await assertCanCreateRoomInSession(workspaceId, session);
    }

    const before = doc.toObject();
    doc.operationalStatus = body.operationalStatus;
    if (body.notes !== undefined) doc.notes = body.notes;

    await doc.save({ session });
    updated = doc;

    const changes = diffChanges(before, doc.toObject(), [
      'operationalStatus',
      'notes',
    ]);
    if (Object.keys(changes).length > 0) {
      await recordAudit(
        {
          workspaceId,
          actorId,
          action: 'room.status_changed',
          entityType: 'room',
          entityId: doc._id,
          changes,
          metadata: { propertyId, roomCode: doc.roomCode },
        },
        session,
      );
    }
  });

  return toPublicRoom(updated!);
}
