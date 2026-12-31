import mongoose, { type HydratedDocument, type Types } from 'mongoose';

export interface RoomTypeFields {
  workspaceId: Types.ObjectId;
  propertyId: Types.ObjectId;
  name: string;
  description: string;
  facilities: string[];
  sortOrder: number;
  isActive: boolean;
  createdAt?: Date;
  updatedAt?: Date;
}

export type RoomTypeDocument = HydratedDocument<RoomTypeFields>;

const roomTypeSchema = new mongoose.Schema<RoomTypeFields>(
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
    name: { type: String, required: true, trim: true, maxlength: 80 },
    description: { type: String, default: '', trim: true, maxlength: 500 },
    facilities: { type: [String], default: [] },
    sortOrder: { type: Number, default: 0 },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
);

roomTypeSchema.index(
  { workspaceId: 1, propertyId: 1, name: 1 },
  { unique: true },
);
roomTypeSchema.index({ workspaceId: 1, propertyId: 1, sortOrder: 1 });

export const RoomType = mongoose.model<RoomTypeFields>('RoomType', roomTypeSchema);
