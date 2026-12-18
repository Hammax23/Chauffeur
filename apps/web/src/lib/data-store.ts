import prisma from "./prisma";
import { normalizeTripPurpose } from "@/lib/trip-purpose";
import {
  TERMINAL_RESERVATION_STATUSES,
  isReservationTerminal,
} from "./reservation-driver-assignment";
import { parseDistanceKm, resolveIsLongDistance } from "./cancel-policy";

// Reservation interface for API compatibility
export interface ReservationData {
  bookingId: string;
  dateSubmitted?: string;
  status?: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  serviceType: string;
  vehicle: string;
  passengers?: number;
  childSeats?: number;
  childSeatType?: string;
  etr407?: string;
  serviceDate: string;
  serviceTime: string;
  pickupLocation: string;
  stops?: string;
  dropoffLocation: string;
  distance?: string;
  duration?: string;
  airline?: string;
  flightNumber?: string;
  flightNote?: string;
  rideFare?: number;
  stopCharge?: number;
  childSeatCharge?: number;
  meetGreetCharge?: number;
  bouquetCharge?: number;
  subtotal?: number;
  discountAmount?: number;
  promoCode?: string;
  hst?: number;
  gratuity?: number;
  total?: number;
  bookingMode?: string;
  transferType?: string;
  adultsCount?: number;
  childrenCount?: number;
  hourlyDuration?: number;
  returnDateTime?: string;
  returnDropoffLocation?: string;
  meetGreet?: string;
  bouquetFlowers?: string;
  specialRequirements?: string;
  driverLink?: string;
  trackLink?: string;
  assignedDriverId?: string;
  stripeCustomerId?: string;
  stripePaymentMethodId?: string;
  stripePaymentIntentId?: string;
  cardType?: string;
  cardLast4?: string;
  paymentStatus?: string;
  isLongDistance?: boolean;
  /** Route distance in meters (Google) — used when isLongDistance not explicit. */
  routeDistanceValue?: number;
  /** CUSTOM = admin Custom Reservation; WEB = website; APP = mobile. */
  bookingSource?: "CUSTOM" | "WEB" | "APP" | string;
  tripPurpose?: string | null;
  companyName?: string | null;
  /**
   * When set (from verified passenger JWT), always attach this account.
   * Never trust a client-supplied id without auth — callers must derive it server-side.
   */
  customerId?: string | null;
}

// Driver interface for API compatibility
export interface DriverData {
  id?: string;
  driverId?: string;
  name: string;
  phone: string;
  email: string;
  password?: string;
  vehicle: string;
  vehiclePlate: string;
  vehicleCode?: string;
  status?: "available" | "on_trip" | "offline";
  isActive?: boolean;
  photo?: string | null;
  backgroundCheckUrl?: string | null;
  commercialInsuranceUrl?: string | null;
  driverLicenceUrl?: string | null;
  proofOfWorkEligibilityUrl?: string | null;
  municipalTaxiLimoLicenceUrl?: string | null;
  vehicleInsuranceUrl?: string | null;
  vehicleRegistrationUrl?: string | null;
  rating?: number;
  totalTrips?: number;
  createdAt?: string;
}

// Get all reservations
export async function getReservations() {
  const reservations = await prisma.reservation.findMany({
    orderBy: { createdAt: "desc" },
    include: { assignedDriver: true },
  });
  return reservations.map((r: typeof reservations[number]) => {
    const { assignedDriver, ...rest } = r;
    const safeAssigned =
      assignedDriver == null
        ? null
        : (() => {
            const { password: _pw, ...d } = assignedDriver;
            return d;
          })();
    return {
    ...rest,
    assignedDriver: safeAssigned,
    dateSubmitted: r.dateSubmitted.toISOString(),
    driverOnTheWayAt: r.driverOnTheWayAt?.toISOString() ?? null,
    driverArrivedAt: r.driverArrivedAt?.toISOString() ?? null,
    actualLandingAt: r.actualLandingAt?.toISOString() ?? null,
    noShowMarkedAt: r.noShowMarkedAt?.toISOString() ?? null,
    driverStopPeriodsJson: r.driverStopPeriodsJson ?? null,
    completedAt: r.completedAt?.toISOString() ?? null,
    childSeats: r.childSeats || 0,
    childSeatType: r.childSeatType || "",
    stops: r.stops || "",
    distance: r.distance || "",
    duration: r.duration || "",
    airline: r.airline || "",
    flightNumber: r.flightNumber || "",
    flightNote: r.flightNote || "",
    specialRequirements: r.specialRequirements || "",
    driverLink: r.driverLink || "",
    trackLink: r.trackLink || "",
    stripeCustomerId: r.stripeCustomerId || "",
    stripePaymentMethodId: r.stripePaymentMethodId || "",
    cardType: r.cardType || "",
    cardLast4: r.cardLast4 || "",
    paymentStatus: r.paymentStatus || "PENDING",
    driverResponse: r.driverResponse || null,
    driverRespondedAt: r.driverRespondedAt ? r.driverRespondedAt.toISOString() : null,
    rejectedDriverIds: r.rejectedDriverIds || null,
  };
  });
}

// Add a new reservation
export async function addReservation(data: ReservationData) {
  const specialRequirements = [
    data.bookingMode ? `Booking mode: ${data.bookingMode}` : "",
    data.transferType ? `Transfer type: ${data.transferType}` : "",
    data.adultsCount != null ? `Adults: ${data.adultsCount}` : "",
    data.childrenCount != null ? `Children: ${data.childrenCount}` : "",
    data.hourlyDuration ? `Duration (hours): ${data.hourlyDuration}` : "",
    data.returnDateTime ? `Return: ${data.returnDateTime}` : "",
    data.returnDropoffLocation ? `Return drop-off: ${data.returnDropoffLocation}` : "",
    data.stripePaymentIntentId ? `Stripe payment: ${data.stripePaymentIntentId}` : "",
    data.specialRequirements || "",
  ]
    .filter(Boolean)
    .join("\n");

  const distanceKm = parseDistanceKm(data.distance, data.routeDistanceValue ?? null);
  const isLongDistance = resolveIsLongDistance({
    flag: data.isLongDistance,
    distanceKm,
  });

  // Prefer explicit customerId from verified session; else link by contact email (guest).
  let linkedCustomerId =
    typeof data.customerId === "string" && data.customerId.trim()
      ? data.customerId.trim()
      : null;
  if (!linkedCustomerId) {
    const emailNorm = (data.email || "").trim().toLowerCase();
    if (emailNorm) {
      const linkedCustomer = await prisma.customer.findFirst({
        where: { email: { equals: emailNorm, mode: "insensitive" } },
        select: { id: true },
      });
      linkedCustomerId = linkedCustomer?.id ?? null;
    }
  }

  const reservation = await prisma.reservation.create({
    data: {
      bookingId: data.bookingId,
      status: data.status || "PENDING",
      firstName: data.firstName,
      lastName: data.lastName,
      email: data.email,
      phone: data.phone,
      serviceType: data.serviceType,
      tripPurpose: normalizeTripPurpose(data.tripPurpose),
      companyName: normalizeTripPurpose(data.tripPurpose) === "BUSINESS" ? data.companyName?.trim() || null : null,
      vehicle: data.vehicle,
      passengers: data.passengers || 1,
      childSeats: data.childSeats || 0,
      childSeatType: data.childSeatType,
      etr407: data.etr407 || "No",
      serviceDate: data.serviceDate,
      serviceTime: data.serviceTime,
      pickupLocation: data.pickupLocation,
      stops: data.stops,
      dropoffLocation: data.dropoffLocation,
      distance: data.distance,
      duration: data.duration,
      airline: data.airline,
      flightNumber: data.flightNumber,
      flightNote: data.flightNote,
      rideFare: data.rideFare || 0,
      stopCharge: data.stopCharge || 0,
      childSeatCharge: data.childSeatCharge || 0,
      subtotal: data.subtotal || 0,
      hst: data.hst || 0,
      gratuity: data.gratuity || 0,
      total: data.total || 0,
      specialRequirements: specialRequirements || null,
      driverLink: data.driverLink,
      trackLink: data.trackLink,
      stripeCustomerId: data.stripeCustomerId,
      stripePaymentMethodId: data.stripePaymentMethodId,
      stripePaymentIntentId: data.stripePaymentIntentId || null,
      cardType: data.cardType,
      cardLast4: data.cardLast4,
      paymentStatus: data.paymentStatus || "PENDING",
      isLongDistance,
      ...(data.bookingSource
        ? { bookingSource: String(data.bookingSource).trim().toUpperCase() }
        : {}),
      ...(linkedCustomerId ? { customerId: linkedCustomerId } : {}),
    },
  });
  return reservation;
}

// Update reservation status
export async function updateReservationStatus(bookingId: string, status: string) {
  try {
    const now = new Date();
    const prev = await prisma.reservation.findUnique({
      where: { bookingId },
      select: {
        status: true,
        assignedDriverId: true,
        driverResponse: true,
        driverOnTheWayAt: true,
        driverArrivedAt: true,
      },
    });
    if (!prev) return false;

    const updateData: {
      status: string;
      completedAt?: Date;
      statusUpdatedAt: Date;
      driverResponse?: string;
      driverRespondedAt?: Date;
      driverOnTheWayAt?: Date;
      driverArrivedAt?: Date;
    } = {
      status,
      statusUpdatedAt: now,
    };

    // Set completedAt timestamp when ride is marked as DONE
    if (status === "DONE") {
      updateData.completedAt = now;
    }

    if (status === "ON THE WAY" && !prev.driverOnTheWayAt) {
      updateData.driverOnTheWayAt = now;
    }
    if (status === "ARRIVED" && !prev.driverArrivedAt) {
      updateData.driverArrivedAt = now;
    }

    // Progressed trip statuses imply the assignee is accepted for customer visibility.
    const acceptedLike = ["ACCEPTED", "ON THE WAY", "ARRIVED", "CIC", "STOP", "DONE"];
    if (acceptedLike.includes(status)) {
      if (prev.assignedDriverId && prev.driverResponse !== "ACCEPTED") {
        updateData.driverResponse = "ACCEPTED";
        updateData.driverRespondedAt = now;
      }
    }

    await prisma.reservation.update({
      where: { bookingId },
      data: updateData,
    });

    const wasCancelled = ["CANCELLED", "CANCELED"].includes(
      String(prev.status || "").toUpperCase()
    );
    if (
      ["CANCELLED", "CANCELED"].includes(String(status).toUpperCase()) &&
      !wasCancelled
    ) {
      try {
        const { applyCompanyCancelRefund } = await import("@/lib/company-cancel-refund");
        await applyCompanyCancelRefund(bookingId);
      } catch (e) {
        console.error("[company-cancel-refund]", e);
      }
    }

    // Driver-status link POST (and anywhere else that calls updateReservationStatus) flips to DONE
    // — mirror the mobile PATCH behaviour and run the driver-pay completion hook once.
    const transitioningToDone =
      String(status).toUpperCase() === "DONE" &&
      String(prev.status || "").toUpperCase() !== "DONE";
    if (transitioningToDone && prev.assignedDriverId) {
      try {
        const fresh = await prisma.reservation.findUnique({
          where: { bookingId },
          select: { id: true },
        });
        if (fresh) {
          const { onReservationCompleted } = await import("@/lib/driver-pay");
          await onReservationCompleted({
            reservationId: fresh.id,
            mode: "DONE",
            actor: "driver-link",
          });
        }
      } catch (e) {
        console.error("[driver-pay] DONE hook failed (updateReservationStatus)", e);
      }
    }

    return true;
  } catch {
    return false;
  }
}

// Get reservation by booking ID
export async function getReservationById(bookingId: string) {
  const reservation = await prisma.reservation.findUnique({
    where: { bookingId },
    include: { assignedDriver: true },
  });
  return reservation;
}

/** Another active booking already uses this driver (not DONE/CANCELLED). */
export async function driverHasActiveAssignmentElsewhere(
  driverId: string,
  excludeBookingId: string
): Promise<boolean> {
  const row = await prisma.reservation.findFirst({
    where: {
      assignedDriverId: driverId,
      bookingId: { not: excludeBookingId },
      status: { notIn: [...TERMINAL_RESERVATION_STATUSES] },
    },
    select: { id: true },
  });
  return !!row;
}

/** Drivers who currently have any non-terminal assignment (optionally excluding one booking). */
export async function findBusyDriverIds(
  driverIds: string[],
  excludeBookingId?: string
): Promise<Set<string>> {
  if (driverIds.length === 0) return new Set();
  const rows = await prisma.reservation.findMany({
    where: {
      assignedDriverId: { in: driverIds },
      status: { notIn: [...TERMINAL_RESERVATION_STATUSES] },
      ...(excludeBookingId ? { bookingId: { not: excludeBookingId } } : {}),
    },
    select: { assignedDriverId: true },
    distinct: ["assignedDriverId"],
  });
  return new Set(
    rows
      .map((r) => r.assignedDriverId)
      .filter((id): id is string => typeof id === "string" && id.length > 0)
  );
}

export type AssignmentChannel = "app" | "web";

export type AssignDriverToReservationResult =
  | { ok: true }
  | { ok: false; reason: "busy" | "failed" };

export type AssignDriverOptions = {
  /** Dispatch channel — default "app" */
  channel?: AssignmentChannel;
};

function normalizeAssignmentChannel(channel?: string | null): AssignmentChannel {
  return channel === "web" ? "web" : "app";
}

// Assign driver to reservation (blocks if driver already on another active ride).
// Re-assigning a previously rejected driver is allowed — they are cleared from rejectedDriverIds.
// Re-assigning a DONE/CANCELLED booking reopens it as PENDING so Requests + Accept work again.
// Web channel auto-accepts (no in-app Accept) and stores assignmentChannel.
export async function assignDriverToReservation(
  bookingId: string,
  driverId: string,
  options: AssignDriverOptions = {}
): Promise<AssignDriverToReservationResult> {
  try {
    if (await driverHasActiveAssignmentElsewhere(driverId, bookingId)) {
      return { ok: false, reason: "busy" };
    }

    const existing = await prisma.reservation.findUnique({
      where: { bookingId },
      select: {
        id: true,
        rejectedDriverIds: true,
        status: true,
        driverLink: true,
        trackLink: true,
        assignedDriverId: true,
      },
    });

    if (!existing) {
      return { ok: false, reason: "failed" };
    }

    const rejectedClean =
      (existing.rejectedDriverIds || "")
        .split(",")
        .map((s) => s.trim())
        .filter((id) => id && id !== driverId)
        .join(",") || null;

    const reopenFromTerminal = isReservationTerminal(existing.status);
    const now = new Date();
    const channel = normalizeAssignmentChannel(options.channel);
    const { ensureSignedPublicLink } = await import("@/lib/booking-link-token");
    const ensureLinks = {
      driverLink: ensureSignedPublicLink(bookingId, "driver", existing.driverLink),
      trackLink: ensureSignedPublicLink(bookingId, "track", existing.trackLink),
    };

    // Reopening from DONE/CANCELLED means the previously assigned driver's completed-trip earning
    // (if any) must be reconciled BEFORE we re-point the reservation to a new driver:
    //   - unpaid earning → mark REASSIGNED (then delete to free unique reservationId)
    //   - PAID earning   → never void; audit + flag REASSIGN_AFTER_PAID for admin
    //   - same driver    → no-op (don't void own earning)
    if (reopenFromTerminal) {
      try {
        const { voidEarningOnReassignment } = await import("@/lib/driver-pay");
        await voidEarningOnReassignment({
          reservationId: existing.id,
          newDriverId: driverId,
          actor: `reassign:${channel}`,
        });
      } catch (e) {
        console.error("[driver-pay] reassign hook failed", e);
      }
    }

    await prisma.reservation.update({
      where: { bookingId },
      data: {
        assignedDriverId: driverId,
        assignmentChannel: channel,
        driverResponse: channel === "web" ? "ACCEPTED" : null,
        driverRespondedAt: channel === "web" ? now : null,
        rejectedDriverIds: rejectedClean,
        ...ensureLinks,
        ...(reopenFromTerminal
          ? {
              status: "PENDING",
              completedAt: null,
              driverOnTheWayAt: null,
              driverStopPeriodsJson: null,
              statusUpdatedAt: now,
            }
          : channel === "app" && existing.status !== "PENDING"
            ? {
                // New app assignee must accept again — don't leave prior ACCEPTED/ON THE WAY.
                status: "PENDING",
                driverOnTheWayAt: null,
                driverStopPeriodsJson: null,
                statusUpdatedAt: now,
              }
            : channel === "web" && existing.status === "PENDING"
              ? {
                  // Web dispatch auto-accepts the assignment.
                  status: "ACCEPTED",
                  statusUpdatedAt: now,
                }
              : {}),
      },
    });
    return { ok: true };
  } catch {
    return { ok: false, reason: "failed" };
  }
}

// Update reservation
export async function updateReservation(
  bookingId: string,
  updates: Partial<ReservationData>,
  opts: { actor?: string | null } = {}
) {
  const actor = opts.actor || "admin";
  try {
    const data: Record<string, unknown> = { ...updates };
    if ("tripPurpose" in updates) {
      data.tripPurpose = normalizeTripPurpose(updates.tripPurpose);
      if (data.tripPurpose !== "BUSINESS") data.companyName = null;
    }
    if (typeof data.companyName === "string") {
      data.companyName = data.companyName.trim().slice(0, 120) || null;
    }
    const status = typeof updates.status === "string" ? updates.status : null;
    const acceptedLike = ["ACCEPTED", "ON THE WAY", "ARRIVED", "CIC", "STOP", "DONE"];

    const prev = await prisma.reservation.findUnique({
      where: { bookingId },
      select: {
        id: true,
        status: true,
        assignedDriverId: true,
        driverResponse: true,
        completedAt: true,
        paymentStatus: true,
      },
    });
    if (!prev) return false;

    if (status && acceptedLike.includes(status)) {
      // Admin progressing a trip with an assignee ⇒ treat as accepted for customers.
      if (prev.assignedDriverId && prev.driverResponse !== "ACCEPTED") {
        data.driverResponse = "ACCEPTED";
        data.driverRespondedAt = new Date();
      }
    }

    // When admin first transitions a trip to DONE, stamp completedAt so pay aggregates
    // and link-expiry logic behave identically to the mobile DONE path.
    const nowForDone = new Date();
    const transitioningToDone =
      typeof status === "string" &&
      status.toUpperCase() === "DONE" &&
      String(prev.status || "").toUpperCase() !== "DONE";
    if (transitioningToDone && !prev.completedAt && data.completedAt == null) {
      data.completedAt = nowForDone;
    }
    if (transitioningToDone && data.statusUpdatedAt == null) {
      data.statusUpdatedAt = nowForDone;
    }

    await prisma.reservation.update({
      where: { bookingId },
      data,
    });

    const wasCancelled = ["CANCELLED", "CANCELED"].includes(
      String(prev.status || "").toUpperCase()
    );
    const wasRefunded = ["REFUNDED", "PARTIALLY_REFUNDED"].includes(
      String(prev.paymentStatus || "").toUpperCase()
    );

    if (
      status &&
      ["CANCELLED", "CANCELED"].includes(String(status).toUpperCase()) &&
      !wasCancelled
    ) {
      try {
        const { applyCompanyCancelRefund } = await import("@/lib/company-cancel-refund");
        await applyCompanyCancelRefund(bookingId);
      } catch (e) {
        console.error("[company-cancel-refund]", e);
      }
    }

    if (transitioningToDone && prev.assignedDriverId) {
      try {
        const { onReservationCompleted } = await import("@/lib/driver-pay");
        await onReservationCompleted({
          reservationId: prev.id,
          mode: "DONE",
          actor,
        });
      } catch (e) {
        console.error("[driver-pay] DONE hook failed (admin updateReservation)", e);
      }
    }

    // Admin edited paymentStatus to a REFUNDED family on a booking that previously had a different
    // status — flag any driver-pay rows for review (no silent clawback).
    const newPaymentStatus =
      typeof updates.paymentStatus === "string" ? updates.paymentStatus.toUpperCase() : "";
    if (
      newPaymentStatus &&
      ["REFUNDED", "PARTIALLY_REFUNDED"].includes(newPaymentStatus) &&
      !wasRefunded
    ) {
      try {
        const { flagEarningsForRefundReview } = await import("@/lib/driver-pay");
        await flagEarningsForRefundReview({
          reservationId: prev.id,
          reason: `Admin set paymentStatus = ${newPaymentStatus}`,
          actor,
        });
      } catch (e) {
        console.error("[driver-pay] refund review flag failed (updateReservation)", e);
      }
    }

    return true;
  } catch {
    return false;
  }
}

// Delete reservation
export async function deleteReservation(bookingId: string) {
  try {
    await prisma.reservation.delete({
      where: { bookingId },
    });
    return true;
  } catch {
    return false;
  }
}

// Get all drivers
export async function getDrivers() {
  const drivers = await prisma.driver.findMany({
    orderBy: { createdAt: "desc" },
  });
  return drivers.map((d: typeof drivers[number]) => ({
    id: d.id,
    driverId: d.driverId,
    name: d.name,
    phone: d.phone,
    email: d.email,
    vehicle: d.vehicle,
    vehiclePlate: d.vehiclePlate,
    vehicleCode: d.vehicleCode,
    status: d.status as "available" | "on_trip" | "offline",
    isActive: d.isActive,
    photo: d.photo,
    backgroundCheckUrl: d.backgroundCheckUrl,
    commercialInsuranceUrl: d.commercialInsuranceUrl,
    driverLicenceUrl: d.driverLicenceUrl,
    proofOfWorkEligibilityUrl: d.proofOfWorkEligibilityUrl,
    municipalTaxiLimoLicenceUrl: d.municipalTaxiLimoLicenceUrl,
    vehicleInsuranceUrl: d.vehicleInsuranceUrl,
    vehicleRegistrationUrl: d.vehicleRegistrationUrl,
    rating: d.rating,
    totalTrips: d.totalTrips,
    createdAt: d.createdAt.toISOString(),
  }));
}

// Add a new driver
export async function addDriver(data: Omit<DriverData, "id" | "driverId" | "createdAt"> & { password: string }) {
  const driverId = `DRV-${Date.now().toString(36).toUpperCase()}`;
  const driver = await prisma.driver.create({
    data: {
      driverId,
      name: data.name,
      phone: data.phone,
      email: data.email,
      password: data.password,
      vehicle: data.vehicle,
      vehiclePlate: data.vehiclePlate,
      vehicleCode: data.vehicleCode || null,
      status: data.status || "available",
      photo: data.photo,
      backgroundCheckUrl: data.backgroundCheckUrl ?? null,
      commercialInsuranceUrl: data.commercialInsuranceUrl ?? null,
      driverLicenceUrl: data.driverLicenceUrl ?? null,
      proofOfWorkEligibilityUrl: data.proofOfWorkEligibilityUrl ?? null,
      municipalTaxiLimoLicenceUrl: data.municipalTaxiLimoLicenceUrl ?? null,
      vehicleInsuranceUrl: data.vehicleInsuranceUrl ?? null,
      vehicleRegistrationUrl: data.vehicleRegistrationUrl ?? null,
      rating: data.rating || 5.0,
      totalTrips: data.totalTrips || 0,
    },
  });
  return {
    id: driver.id,
    driverId: driver.driverId,
    name: driver.name,
    phone: driver.phone,
    email: driver.email,
    vehicle: driver.vehicle,
    vehiclePlate: driver.vehiclePlate,
    vehicleCode: driver.vehicleCode,
    status: driver.status as "available" | "on_trip" | "offline",
    isActive: driver.isActive,
    photo: driver.photo,
    backgroundCheckUrl: driver.backgroundCheckUrl,
    commercialInsuranceUrl: driver.commercialInsuranceUrl,
    driverLicenceUrl: driver.driverLicenceUrl,
    proofOfWorkEligibilityUrl: driver.proofOfWorkEligibilityUrl,
    municipalTaxiLimoLicenceUrl: driver.municipalTaxiLimoLicenceUrl,
    vehicleInsuranceUrl: driver.vehicleInsuranceUrl,
    vehicleRegistrationUrl: driver.vehicleRegistrationUrl,
    rating: driver.rating,
    totalTrips: driver.totalTrips,
    createdAt: driver.createdAt.toISOString(),
  };
}

// Update driver
export async function updateDriver(id: string, updates: Partial<DriverData>) {
  try {
    await prisma.driver.update({
      where: { id },
      data: updates,
    });
    return true;
  } catch {
    return false;
  }
}

// Delete driver
export async function deleteDriver(id: string) {
  try {
    await prisma.driver.delete({
      where: { id },
    });
    return true;
  } catch {
    return false;
  }
}

// Get driver by ID
export async function getDriverById(id: string) {
  const driver = await prisma.driver.findUnique({
    where: { id },
  });
  if (!driver) return null;
  return {
    id: driver.id,
    driverId: driver.driverId,
    name: driver.name,
    phone: driver.phone,
    email: driver.email,
    vehicle: driver.vehicle,
    vehiclePlate: driver.vehiclePlate,
    vehicleCode: driver.vehicleCode,
    status: driver.status as "available" | "on_trip" | "offline",
    isActive: driver.isActive,
    photo: driver.photo,
    backgroundCheckUrl: driver.backgroundCheckUrl,
    commercialInsuranceUrl: driver.commercialInsuranceUrl,
    driverLicenceUrl: driver.driverLicenceUrl,
    proofOfWorkEligibilityUrl: driver.proofOfWorkEligibilityUrl,
    municipalTaxiLimoLicenceUrl: driver.municipalTaxiLimoLicenceUrl,
    vehicleInsuranceUrl: driver.vehicleInsuranceUrl,
    vehicleRegistrationUrl: driver.vehicleRegistrationUrl,
    rating: driver.rating,
    totalTrips: driver.totalTrips,
    createdAt: driver.createdAt.toISOString(),
  };
}

// Update driver status
export async function updateDriverStatus(id: string, status: "available" | "on_trip" | "offline") {
  try {
    await prisma.driver.update({
      where: { id },
      data: { status },
    });
    return true;
  } catch {
    return false;
  }
}
