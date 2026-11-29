import mongoose from "mongoose";

const RoomItemSchema = new mongoose.Schema({
  roomTypeId: String,
  number_of_beds: Number,
  type: String,
  number_of_rooms: Number,
  price_per_night: Number,
  image: {
    url: String,
    publicId: String,
  },
}, { _id: false });

const GuestHouseBookingSchema = new mongoose.Schema(
  {
    bookingId: {
      type: String,
      required: true,
      unique: true,
    }, // unique (e.g. ISKCON-RJT-1234)

    txnid: {
      type: String,
      unique: true,
      sparse: true,
    }, // Easebuzz transaction ID

    checkIn: {
      type: Date,
      required: true,
    },
    checkOut: {
      type: Date,
      required: true,
    },

    guests: {
      type: Number,
      required: true,
    },

    rooms: [RoomItemSchema],

    user: {
      name: { type: String, required: true },
      phone: { type: String, required: true },
      email: { type: String, },
    },

    totalPrice: {
      type: Number,
      required: true,
    },

    paymentStatus: {
      type: String,
      enum: ["pending", "paid", "failed"],
      default: "pending",
    },

    status: {
      type: String,
      enum: ["confirmed", "cancelled"],
      default: "confirmed",
    },

    specialRequests: String,
    easebuzzResponse: Object,
    isReviewed: {
      type: Boolean,
      default: false,
    },
  },
  { timestamps: true }
);

export default mongoose.model("GuestHouseBooking", GuestHouseBookingSchema);
