// Gaadi ki categories. Server aur frontend dono yahin se padhte hain, isliye yahi ek jagah hai jahan list badalti hai.
// Rate hamesha category ke hisaab se lagta hai; sub-type sirf customer ki gaadi ka label hai.

export const VEHICLE_CATEGORIES = ["Bike", "Auto", "Car", "Pickup", "Truck", "Bus"] as const;
export type VehicleCategory = (typeof VEHICLE_CATEGORIES)[number];

export type CategoryInfo = {
  label: string;
  wheels: string;
  emoji: string;
  /** Ek line me: is category me kaun si gaadi aati hai (customer ko chunne me madad ke liye). */
  summary: string;
  subTypes: string[];
};

export const CATEGORY_INFO: Record<VehicleCategory, CategoryInfo> = {
  Bike: {
    label: "Bike",
    wheels: "2 wheeler",
    emoji: "🏍️",
    summary: "Motorcycles, scooters and electric 2 wheelers.",
    subTypes: ["Motorcycle", "Scooter", "Electric bike / scooter"],
  },
  Auto: {
    label: "Auto",
    wheels: "3 wheeler",
    emoji: "🛺",
    summary: "Passenger autos, e-rickshaws and 3 wheel cargo loaders.",
    subTypes: ["Auto-rickshaw", "E-rickshaw", "Cargo loader (3 wheel)"],
  },
  Car: {
    label: "Car",
    wheels: "4 wheeler",
    emoji: "🚗",
    summary: "Private 4 wheelers that seat up to about 8 people: hatchbacks, sedans, SUVs and vans.",
    subTypes: ["Hatchback", "Sedan", "SUV / MUV", "Van (Omni, Eeco)", "Electric car"],
  },
  Pickup: {
    label: "Pickup",
    wheels: "light goods",
    emoji: "🛻",
    summary: "Light goods vehicles up to about 3.5 tonnes: Tata Ace (Chhota Hathi), Bolero Pickup, Mahindra Jeeto.",
    subTypes: ["Mini truck (Tata Ace, Chhota Hathi)", "Pickup (Bolero Pickup, Dost)", "Small tempo"],
  },
  Truck: {
    label: "Truck",
    wheels: "heavy goods",
    emoji: "🚚",
    summary: "Heavy goods vehicles above about 3.5 tonnes with 6 or more wheels: trucks, tippers, tankers and trailers.",
    subTypes: ["Truck (6 wheel)", "Truck (10 wheel or more)", "Tipper", "Tanker", "Trailer / container"],
  },
  Bus: {
    label: "Bus",
    wheels: "passenger",
    emoji: "🚌",
    summary: "Passenger vehicles that seat more than 8 people: buses, mini buses and Tempo Traveller.",
    subTypes: ["Tempo Traveller / mini bus", "Bus", "School bus"],
  },
};

export const OTHER_SUBTYPE = "Other";

export const isVehicleCategory = (value: unknown): value is VehicleCategory =>
  typeof value === "string" && (VEHICLE_CATEGORIES as readonly string[]).includes(value);

/** "Bike (2 wheeler)" */
export const categoryName = (c: VehicleCategory) => `${CATEGORY_INFO[c].label} (${CATEGORY_INFO[c].wheels})`;
