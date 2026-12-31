import mongoose, { type HydratedDocument, type Types } from 'mongoose';

export const ROOM_STATUSES = [
  'AVAILABLE',
  'RESERVED',
  'OCCUPIED',
  'CLEANING',
  'MAINTENANCE',
  'INACTIVE',
] as const;

export type RoomStatus = (typeof ROOM_STATUSES)[number];

export interface RoomFields {
  workspaceId: Types.ObjectId;
  propertyId: Types.ObjectId;
  roomTypeId: Types.ObjectId | null;
  roomCode: string;
  name: string;
  floor: string;
  facilities: string[];
  operationalStatus: RoomStatus;
  notes: string;
  /** Dinaikkan dalam MongoDB transaction untuk Room Lock anti double-booking. */
  bookingRevision: number;
  createdAt?: Date;
  updatedAt?: Date;
}

export type RoomDocument = HydratedDocument<RoomFields>;

const roomSchema = new mongoose.Schema<RoomFields>(
  {
    workspaceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Workspace',
      required: true,
    },
    propertyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Property',
      required: true,
    },
    roomTypeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'RoomType',
      default: null,
    },
    roomCode: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      maxlength: 32,
    },
    name: { type: String, required: true, trim: true, maxlength: 100 },
    floor: { type: String, default: '', trim: true, maxlength: 32 },
    facilities: { type: [String], default: [] },
    operationalStatus: {
      type: String,
      enum: ROOM_STATUSES,
      default: 'AVAILABLE',
    },
    notes: { type: String, default: '', trim: true, maxlength: 500 },
    bookingRevision: { type: Number, default: 0 },
  },
  { timestamps: true },
);

roomSchema.index(
  { workspaceId: 1, propertyId: 1, roomCode: 1 },
  { unique: true },
);
roomSchema.index({ workspaceId: 1, propertyId: 1, operationalStatus: 1 });
roomSchema.index({ workspaceId: 1, propertyId: 1, roomTypeId: 1 });

export const Room = mongoose.model<RoomFields>('Room', roomSchema);
