import GuestHouseBooking from "../modules/guesthouse/guesthouseBooking.model.js";
import GuestHouseRoom from "../modules/guesthouse/guesthouseRoom.model.js";

/**
 * Checks availability of rooms for a given date range.
 */
export const getAvailableInventory = async (checkIn, checkOut) => {
  const allRooms = await GuestHouseRoom.find();
  const inventory = {};
  allRooms.forEach((r) => {
    inventory[r.roomTypeId] = {
      ...r.toObject(),
      available_count: r.total_rooms,
    };
  });

  const overlappingBookings = await GuestHouseBooking.find({
    status: "confirmed",
    paymentStatus: { $in: ["paid", "pending"] },
    $and: [{ checkIn: { $lt: checkOut } }, { checkOut: { $gt: checkIn } }],
  });

  overlappingBookings.forEach((booking) => {
    booking.rooms.forEach((bookedRoom) => {
      if (inventory[bookedRoom.roomTypeId]) {
        inventory[bookedRoom.roomTypeId].available_count -= bookedRoom.number_of_rooms;
      }
    });
  });

  return inventory;
};

/**
 * Calculates the best room combination.
 * Goal: Minimize total cost first, then minimize number of rooms.
 */
export const calculateBestCombination = (guests, roomPreference, inventory) => {
  const availableRoomTypes = Object.values(inventory)
    .filter((r) => r.type === roomPreference && r.available_count > 0)
    .sort((a, b) => b.number_of_beds - a.number_of_beds);

  // We use exhaustive recursion without memoization for small inventory to ensure correctness
  // with room count limits.
  function findMinCost(remGuests, currentInventory) {
    if (remGuests <= 0) return { cost: 0, rooms: [], roomCount: 0 };

    let minCost = Infinity;
    let minRoomCount = Infinity;
    let bestCombination = null;

    for (let i = 0; i < availableRoomTypes.length; i++) {
      const roomType = availableRoomTypes[i];
      const typeId = roomType.roomTypeId;

      if (currentInventory[typeId] > 0) {
        currentInventory[typeId]--;
        const res = findMinCost(remGuests - roomType.number_of_beds, currentInventory);
        
        if (res !== null) {
          const totalCost = roomType.price_per_night + res.cost;
          const totalRoomCount = 1 + res.roomCount;

          if (totalCost < minCost || (totalCost === minCost && totalRoomCount < minRoomCount)) {
            minCost = totalCost;
            minRoomCount = totalRoomCount;
            bestCombination = [
              {
                roomTypeId: roomType.roomTypeId,
                number_of_beds: roomType.number_of_beds,
                type: roomType.type,
                price_per_night: roomType.price_per_night,
                image: roomType.image,
                number_of_rooms: 1
              },
              ...res.rooms
            ];
          }
        }
        currentInventory[typeId]++; // Backtrack
      }
    }

    return bestCombination ? { cost: minCost, rooms: bestCombination, roomCount: minRoomCount } : null;
  }

  const counts = {};
  availableRoomTypes.forEach(r => counts[r.roomTypeId] = r.available_count);

  const finalRes = findMinCost(guests, counts);

  if (!finalRes) {
    return { success: false, message: "Not enough rooms available for the requested number of guests." };
  }

  const consolidated = {};
  finalRes.rooms.forEach(r => {
    if (consolidated[r.roomTypeId]) {
      consolidated[r.roomTypeId].number_of_rooms += 1;
    } else {
      consolidated[r.roomTypeId] = { ...r };
    }
  });

  return {
    success: true,
    selectedRooms: Object.values(consolidated),
    totalPrice: finalRes.cost,
  };
};
