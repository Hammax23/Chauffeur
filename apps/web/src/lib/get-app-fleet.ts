import "server-only";
import prisma from "@/lib/prisma";
import { APP_FLEET_SEED } from "@/data/app-fleet-seed";
import { fleetData } from "@/data/fleet";
import { APP_CATEGORIES } from "@/lib/fleet-tiers";

export type PublicAppFleetVehicle = {
  id: string;
  tierId: string;
  title: string;
  subtitle: string;
  description: string;
  image: string;
  imageUrl: string;
  group: string;
  category: string;
  seating: string;
  luggage: string;
  pricePerKm: number;
  hourlyRate: number;
  showOnHome: boolean;
  sortOrder: number;
};

const TITLE_BY_TIER = Object.fromEntries(APP_CATEGORIES.map((c) => [c.id, c.title]));
const SUBTITLE_BY_TIER = Object.fromEntries(APP_CATEGORIES.map((c) => [c.id, c.subtitle]));

function hasPricedVehicle(v: { hourlyRate: number; pricePerKm: number }) {
  return v.hourlyRate > 0 || v.pricePerKm > 0;
}

function staticFallback(): PublicAppFleetVehicle[] {
  const staticById = new Map(fleetData.map((v) => [v.id, v]));
  return APP_FLEET_SEED.map((seed) => {
    const rep = staticById.get(seed.imageFromVehicleId);
    const pricePerKm = seed.pricePerKm > 0 ? seed.pricePerKm : rep?.pricePerKm ?? 0;
    const hourlyRate = seed.hourlyRate > 0 ? seed.hourlyRate : rep?.price ?? 0;
    const image = rep?.image || "";
    return {
      id: seed.tierId,
      tierId: seed.tierId,
      title: TITLE_BY_TIER[seed.tierId] || seed.title,
      subtitle: SUBTITLE_BY_TIER[seed.tierId] || seed.subtitle,
      description: seed.description,
      image,
      imageUrl: image,
      group: seed.group,
      category: seed.category,
      seating: seed.seating || rep?.seating || "",
      luggage: seed.luggage || rep?.luggage || "",
      pricePerKm,
      hourlyRate,
      showOnHome: seed.showOnHome,
      sortOrder: seed.sortOrder,
    };
  }).filter((v) => v.imageUrl && hasPricedVehicle(v));
}

/** Same catalog the mobile app uses (AppFleetVehicle / APP_FLEET_SEED). */
export async function getPublicAppFleet(options?: {
  homeOnly?: boolean;
}): Promise<PublicAppFleetVehicle[]> {
  try {
    const rows = await prisma.appFleetVehicle.findMany({
      where: {
        isActive: true,
        ...(options?.homeOnly ? { showOnHome: true } : {}),
      },
      orderBy: [{ sortOrder: "asc" }, { title: "asc" }],
    });

    if (rows.length === 0) return staticFallback();

    const vehicles = rows
      .map((v) => ({
        id: v.tierId,
        tierId: v.tierId,
        title: TITLE_BY_TIER[v.tierId] || v.title,
        subtitle: SUBTITLE_BY_TIER[v.tierId] || v.subtitle,
        description: v.description,
        image: v.image,
        imageUrl: v.image,
        group: v.group,
        category: v.category,
        seating: v.seating,
        luggage: v.luggage,
        pricePerKm: v.pricePerKm,
        hourlyRate: v.hourlyRate,
        showOnHome: v.showOnHome,
        sortOrder: v.sortOrder,
      }))
      .filter((v) => v.imageUrl && hasPricedVehicle(v));

    return vehicles.length > 0 ? vehicles : staticFallback();
  } catch {
    return staticFallback();
  }
}
