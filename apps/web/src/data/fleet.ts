export type FleetCategory = "Sedan" | "SUV" | "Van" | "Executive" | "Coach";

export interface FleetVehicle {
  id: string;
  name: string;
  dropdownName: string;
  description: string;
  image: string;
  category: FleetCategory;
  seating: string;
  luggage: string;
  /** Hourly booking: $/hour. */
  price: number;
  /** Distance booking: flat fare for the first baseDistanceKm. Falls back to `price` if omitted. */
  basePrice?: number;
  /** Public per-kilometre rate (display / legacy). */
  pricePerKm: number;
  /** Per-vehicle: km covered by base price. */
  baseDistanceKm?: number;
  /** Per-vehicle: $/km after base distance. */
  extraKmRate?: number;
}

export const fleetData: FleetVehicle[] = [
  {
    id: "cadillac-xts",
    name: "Cadillac XTS",
    dropdownName: "LUXURY SEDAN",
    description: "Luxury Sedan, Spacious and comfortable, prioritizing a quiet, smooth ride",
    image: "/fleet/xts1.png",
    category: "Sedan",
    seating: "3 maximum, 3 comfortable",
    luggage: "2 large, 2 medium",
    price: 125,
    basePrice: 125,
    baseDistanceKm: 27,
    extraKmRate: 3.15,
    pricePerKm: 3.15,
  },
  {
    id: "cadillac-lyric",
    name: "Cadillac Lyric",
    dropdownName: "EXECUTIVE VAN",
    description: "Elegant luxury sedan. Refined styling, smooth performance, and exceptional passenger comfort.",
    image: "/fleet/lyricfront.png",
    category: "Sedan",
    seating: "3 maximum, 3 comfortable",
    luggage: "2 large, 2 medium",
    price: 125,
    basePrice: 125,
    baseDistanceKm: 27,
    extraKmRate: 2.75,
    pricePerKm: 2.75,
  },
  {
    id: "lexus-es",
    name: "Lexus ES",
    dropdownName: "LEXUS ES",
    description: "Premium luxury sedan with smooth performance, refined cabin, and executive-level comfort.",
    image: "https://images.unsplash.com/photo-1621007947382-b0046d7c7f33?w=800&auto=format&fit=crop",
    category: "Sedan",
    seating: "3 maximum, 3 comfortable",
    luggage: "2 large, 2 medium",
    price: 125,
    pricePerKm: 3.05,
  },
  {
    id: "volvo-s90",
    name: "Volvo S90",
    dropdownName: "VOLVO S90",
    description: "Scandinavian luxury sedan with sophisticated design, serene ride quality, and premium appointments.",
    image: "https://images.unsplash.com/photo-1614162692292-7cdb56f0cedf?w=800&auto=format&fit=crop",
    category: "Sedan",
    seating: "3 maximum 3 comfortable",
    luggage: "2 large, 2 medium",
    price: 125,
    pricePerKm: 3.05,
  },
  {
    id: "chevrolet-suburban",
    name: "Chevrolet Suburban",
    dropdownName: "SUV",
    description: "Spacious SUV for larger groups. Comfort, capacity, and capability in one package.",
    image: "/fleet/suburban.png",
    category: "SUV",
    seating: "6 maximum, 5 comfortable",
    luggage: "5 large, 2 medium, 4 small",
    price: 147,
    basePrice: 147,
    baseDistanceKm: 27,
    extraKmRate: 3.28,
    pricePerKm: 3.28,
  },
  {
    id: "cadillac-escalade",
    name: "Cadillac Escalade",
    dropdownName: "ESCALADE",
    description: "Full-size luxury SUV. Spacious, powerful, and perfect for groups or extra luggage.",
    image: "/fleet/escalade.png",
    category: "SUV",
    seating: "6 maximum, 5 comfortable",
    luggage: "5 large, 2 medium, 4 small",
    price: 185,
    basePrice: 185,
    baseDistanceKm: 27,
    extraKmRate: 3.97,
    pricePerKm: 3.97,
  },
  {
    id: "lincoln-navigator",
    name: "Lincoln Navigator",
    dropdownName: "NAVIGATOR",
    description: "Refined full-size luxury SUV with commanding presence, premium comfort, and generous space for groups.",
    image: "https://images.unsplash.com/photo-1606664515524-ed2f786a0bd6?w=800&auto=format&fit=crop",
    category: "SUV",
    seating: "6 maximum, 5 comfortable",
    luggage: "4 large, 2 medium",
    price: 170,
    pricePerKm: 3.85,
  },
  {
    id: "gmc-yukon-xl",
    name: "GMC Yukon",
    dropdownName: "YUKON",
    description: "Extended luxury SUV with extra cargo room and seating comfort for families and executive group travel.",
    image: "https://images.unsplash.com/photo-1519641471654-76ce0107ad1b?w=800&auto=format&fit=crop",
    category: "SUV",
    seating: "6 maximum, 5 comfortable",
    luggage: "5 large, 2 medium, 4 small",
    price: 165,
    basePrice: 165,
    baseDistanceKm: 27,
    extraKmRate: 3.97,
    pricePerKm: 3.97,
  },
  {
    id: "mercedes-s-class",
    name: "Mercedes S Class",
    dropdownName: "MERCEDES BENZ",
    description: "Flagship luxury sedan. Premium comfort, cutting-edge tech, and refined elegance.",
    image: "/fleet/mercedesS1.png",
    category: "Executive",
    seating: "3 maximum, 3 comfortable",
    luggage: "3 pieces",
    price: 275,
    basePrice: 275,
    baseDistanceKm: 23,
    extraKmRate: 4.97,
    pricePerKm: 4.97,
  },
  {
    id: "sprinter-van",
    name: "Sprinter Van",
    dropdownName: "SPRINTER",
    description: "Luxury van with premium amenities. Ideal for airport transfers and group travel.",
    image: "/fleet/sprinter.jpeg",
    category: "Van",
    seating: "14 maximum, 14 comfortable",
    luggage: "14 large",
    price: 297,
    basePrice: 297,
    baseDistanceKm: 23,
    extraKmRate: 4.97,
    pricePerKm: 4.97,
  },
  {
    id: "only-black-sedan",
    name: "Black Sedan",
    dropdownName: "BLACK SEDAN",
    description: "Sedan only, no SUV swap.",
    image: "/fleet/xts1.png",
    category: "Sedan",
    seating: "3 maximum, 3 comfortable",
    luggage: "2 large, 2 medium",
    price: 125,
    basePrice: 125,
    baseDistanceKm: 27,
    extraKmRate: 3.15,
    pricePerKm: 3.15,
  },
  {
    id: "exec-black-suv",
    name: "Executive SUV",
    dropdownName: "EXECUTIVE SUV",
    description: "High-rated chauffeurs, SUV class.",
    image: "/fleet/suburban.png",
    category: "Executive",
    seating: "6 maximum, 5 comfortable",
    luggage: "5 large, 2 medium, 4 small",
    price: 165,
    basePrice: 165,
    baseDistanceKm: 27,
    extraKmRate: 3.97,
    pricePerKm: 3.97,
  },
  {
    id: "exec-black-sedan",
    name: "Executive Sedan",
    dropdownName: "EXECUTIVE SEDAN",
    description: "High-rated chauffeurs, sedan class.",
    image: "/fleet/mercedesS1.png",
    category: "Executive",
    seating: "3 maximum, 3 comfortable",
    luggage: "3 pieces",
    price: 145,
    basePrice: 145,
    baseDistanceKm: 27,
    extraKmRate: 3.97,
    pricePerKm: 3.97,
  },
  {
    id: "sarj-pet-3",
    name: "SARJ Pet",
    dropdownName: "SARJ PET",
    description: "You and your pet welcome.",
    image: "/fleet/xts1.png",
    category: "Sedan",
    seating: "3 maximum, 3 comfortable",
    luggage: "2 large, 2 medium",
    price: 135,
    basePrice: 135,
    baseDistanceKm: 27,
    extraKmRate: 2.95,
    pricePerKm: 2.95,
  },
  {
    id: "exec-cadillac-escalade",
    name: "Executive Cadillac Escalade",
    dropdownName: "EXECUTIVE ESCALADE",
    description: "Escalade with top-rated executive chauffeurs.",
    image: "/fleet/escalade.png",
    category: "Executive",
    seating: "6 maximum, 6 comfortable",
    luggage: "5 large",
    price: 197,
    basePrice: 197,
    baseDistanceKm: 23,
    extraKmRate: 4.97,
    pricePerKm: 4.97,
  },
];

/** Public pages keep the original website name for each vehicle (database rows may carry app names). */
export const siteVehicleName = (id: string, fallback: string) =>
  fleetData.find((v) => v.id === id)?.name ?? fallback;

/** Vehicles that exist in code but may be missing from a database fleet table. */
export const CODE_ONLY_VEHICLE_IDS = [
  "only-black-sedan",
  "exec-black-suv",
  "exec-black-sedan",
  "sarj-pet-3",
  "exec-cadillac-escalade",
];

export function getVehicleMaxSeats(seating: string): number {
  const match = seating.match(/(\d+)\s+maximum/i);
  if (match) return parseInt(match[1], 10);
  const fallback = parseInt(seating, 10);
  return Number.isNaN(fallback) ? 0 : fallback;
}

/** Vehicles hidden from Online Reservation Select Vehicle (still on homepage / fleet if active). */
export const RESERVATION_EXCLUDED_VEHICLE_IDS = new Set([
  "sprinter-van",
]);

/** Vehicles available for online reservation. */
export function getFleetForReservation(
  passengerCount: number,
  source: FleetVehicle[] = fleetData
): FleetVehicle[] {
  const count = Math.max(1, passengerCount);
  return source.filter(
    (vehicle) =>
      !RESERVATION_EXCLUDED_VEHICLE_IDS.has(vehicle.id) &&
      getVehicleMaxSeats(vehicle.seating) >= count
  );
}

export const fleetCategories: FleetCategory[] = ["Sedan", "SUV", "Executive", "Van", "Coach"];

/** No hourly rate on Online Reservation vehicle cards or confirmation for these vehicles. */
export const RESERVATION_HIDE_HOURLY_RATE_IDS = new Set([
  "cadillac-escalade",
  "exec-cadillac-escalade",
  "sprinter-van",
]);

/** Public pages show the Yukon XL as plain "GMC Yukon". Display only; ids and booking data are unchanged. */
export const fleetDisplayName = (name: string) => name.replace(/\bYukon XL\b/i, "Yukon");
