import prisma from "@/lib/prisma";
import { fleetData, CODE_ONLY_VEHICLE_IDS } from "@/data/fleet";
import type { VehiclePricing, ChargesConfig } from "@/lib/reservation-pricing";
import { STOP_CHARGE, CHILD_SEAT_CHARGE, MEET_GREET_CHARGE, BOUQUET_CHARGE, HST_RATE, BASE_DISTANCE_KM, EXTRA_KM_RATE } from "@/lib/reservation-pricing";

export interface PricingConfig {
  fleet: VehiclePricing[];
  charges: ChargesConfig;
}

/**
 * Fetches fleet pricing and charges from database.
 * Falls back to static data if database is unavailable.
 */
export async function getPricingConfig(): Promise<PricingConfig> {
  let fleet: VehiclePricing[] = [];
  let charges: ChargesConfig = {
    stop: STOP_CHARGE,
    childSeat: CHILD_SEAT_CHARGE,
    meetGreet: MEET_GREET_CHARGE,
    bouquet: BOUQUET_CHARGE,
    hstRate: HST_RATE,
    baseDistanceKm: BASE_DISTANCE_KM,
    extraKmRate: EXTRA_KM_RATE,
  };

  try {
    // Fetch fleet from database
    const dbVehicles = await prisma.fleetVehicle.findMany({
      where: { isActive: true },
      select: {
        vehicleId: true,
        hourlyRate: true,
        basePrice: true,
        pricePerKm: true,
        baseDistanceKm: true,
        extraKmRate: true,
      },
    });

    if (dbVehicles.length > 0) {
      fleet = dbVehicles.map((v) => ({
        id: v.vehicleId,
        hourlyRate: v.hourlyRate,
        basePrice: v.basePrice > 0 ? v.basePrice : v.hourlyRate,
        pricePerKm: v.pricePerKm,
        baseDistanceKm: v.baseDistanceKm > 0 ? v.baseDistanceKm : BASE_DISTANCE_KM,
        extraKmRate:
          v.extraKmRate > 0 ? v.extraKmRate : v.pricePerKm > 0 ? v.pricePerKm : EXTRA_KM_RATE,
      }));
    }

    // Fetch charges from database
    const dbCharges = await prisma.reservationCharges.findMany({
      where: { isActive: true },
    });

    for (const c of dbCharges) {
      switch (c.chargeKey) {
        case "stop":
          charges.stop = c.amount;
          break;
        case "childSeat":
          charges.childSeat = c.amount;
          break;
        case "meetGreet": {
          // Policy floor: Meet & Greet is $110 CAD. Auto-heal legacy $95 seed rows.
          let amt = c.amount;
          if (amt === 95) {
            amt = MEET_GREET_CHARGE;
            void prisma.reservationCharges
              .update({
                where: { chargeKey: "meetGreet" },
                data: { amount: MEET_GREET_CHARGE },
              })
              .catch(() => {});
          }
          charges.meetGreet = amt;
          break;
        }
        case "bouquet":
          charges.bouquet = c.amount;
          break;
        case "hst":
          charges.hstRate = c.isPercentage ? c.amount / 100 : c.amount;
          break;
        case "baseDistanceKm":
          charges.baseDistanceKm = c.amount;
          break;
        case "extraKmRate":
          charges.extraKmRate = c.amount;
          break;
      }
    }
  } catch (error) {
    // Database not available - use static data
    console.log("[PricingConfig] Using static data (DB unavailable)");
  }

  // Fall back to static fleet if database is empty
  if (fleet.length === 0) {
    fleet = fleetData.map((v) => ({
      id: v.id,
      hourlyRate: v.price,
      basePrice: v.basePrice ?? v.price,
      pricePerKm: v.pricePerKm,
      baseDistanceKm: v.baseDistanceKm ?? BASE_DISTANCE_KM,
      extraKmRate: v.extraKmRate ?? v.pricePerKm ?? EXTRA_KM_RATE,
    }));
  }

  for (const v of fleetData) {
    if (CODE_ONLY_VEHICLE_IDS.includes(v.id) && !fleet.some((f) => f.id === v.id)) {
      fleet.push({
        id: v.id,
        hourlyRate: v.price,
        basePrice: v.basePrice ?? v.price,
        pricePerKm: v.pricePerKm,
        baseDistanceKm: v.baseDistanceKm ?? BASE_DISTANCE_KM,
        extraKmRate: v.extraKmRate ?? v.pricePerKm ?? EXTRA_KM_RATE,
      });
    }
  }

  return { fleet, charges };
}
