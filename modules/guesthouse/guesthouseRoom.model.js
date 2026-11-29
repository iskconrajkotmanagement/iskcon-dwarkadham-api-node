import mongoose from "mongoose";

const GuestHouseRoomSchema = new mongoose.Schema(
  {
    roomTypeId: {
      type: String,
      required: true,
      unique: true,
    }, // e.g. "ROOM_3_AC", "ROOM_4_NONAC"

    number_of_beds: {
      type: Number,
      required: true,
    }, // 3, 4, 6

    type: {
      type: String,
      enum: ["AC", "Non-AC"],
      required: true,
    },

    price_per_night: {
      type: Number,
      required: true,
    },

    total_rooms: {
      type: Number,
      required: true,
    }, // total inventory (e.g. 9 for 3-bed)

    image: {
      url: String,
      publicId: String,
    },
  },
  { timestamps: true }
);

export default mongoose.model("GuestHouseRoom", GuestHouseRoomSchema);
