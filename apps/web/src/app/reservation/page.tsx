"use client";

import { useState, useRef, useEffect, useCallback, useMemo, Suspense, type CSSProperties } from "react";
import { bookingFleetLikeApp, resolveVehicleParam } from "@/lib/fleet-tiers";
import { usePathname, useSearchParams } from "next/navigation";
import Link from "next/link";
import { 
  MapPin, 
  Users, 
  User, 
  Phone, 
  Mail, 
  ArrowRight,
  ArrowUpDown,
  CheckCircle,
  Plus,
  Minus,
  X,
  ChevronDown,
  ChevronUp,
  Pencil,
  AlertCircle,
  Loader2,
  Handshake,
  Clock,
  LocateFixed,
  Briefcase,
  CreditCard,
  Banknote,
} from "lucide-react";
import TopNav from "@/components/TopNav";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import { THANK_YOU_STORAGE_KEY, type ThankYouProps } from "@/components/ReservationThankYou";
import RouteMap from "@/components/RouteMap";
import PlacesAutocomplete, {
  PLACES_CLOSE_EVENT,
  PLACES_OPEN_EVENT,
} from "@/components/PlacesAutocomplete";
import { stripTrailingCountryLabel } from "@/lib/places-display";
import DatePicker from "react-datepicker";
import "react-datepicker/dist/react-datepicker.css";
import StripePayment from "@/components/StripePayment";
import Turnstile from "@/components/Turnstile";
import {
  clearSession,
  customerFetch,
  readSession,
  updateSessionCustomer,
  useSession,
} from "@/components/passenger-auth/api";
import { splitPhoneForBookingForm } from "@/lib/phone-us-ca";
import { fleetData, RESERVATION_HIDE_HOURLY_RATE_IDS, RESERVATION_EXCLUDED_VEHICLE_IDS, getFleetForReservation, type FleetVehicle, type FleetCategory } from "@/data/fleet";
import {
  calculateReservationPricing,
  APP_GRATUITY_PERCENTS,
  APP_DEFAULT_GRATUITY_PERCENT,
  APP_HOURLY_DURATIONS,
  APP_MIN_HOURLY_HOURS,
} from "@/lib/reservation-pricing";
import { GoogleMapsProvider, useGoogleMaps } from "@/components/GoogleMapsProvider";
import {
  PARCEL_SERVICE_TYPE,
  encodeParcelRequirements,
  formatParcelWeight,
  isParcelServiceType,
} from "@/lib/parcel";
import TripPurposeToggle from "@/components/TripPurposeToggle";
import type { TripPurpose } from "@/lib/trip-purpose";
import { cleanPhoneInput, validateBookingPhone, validateRecipientPhone } from "@/lib/booking-phone";

const COUNTRY_CODES = [
  { code: "+1", label: "CA", name: "Canada", flagCode: "ca" },
  { code: "+1", label: "US", name: "United States", flagCode: "us" },
  { code: "+44", label: "UK", name: "United Kingdom", flagCode: "gb" },
  { code: "+33", label: "FR", name: "France", flagCode: "fr" },
  { code: "+49", label: "DE", name: "Germany", flagCode: "de" },
];

function formatHourlyRate(price: number): string {
  const n = Number(price);
  if (!Number.isFinite(n)) return "0";
  return Number.isInteger(n) ? String(n) : n.toFixed(2);
}

/** Temporarily stop taking payments/bookings on the reservation form. Set to false to re-enable. */
const PAYMENTS_DISABLED = false;

function ReservationPageContent() {
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const { isLoaded: mapsLoaded } = useGoogleMaps();
  const passengerSession = useSession();
  const passengerToken = passengerSession?.token || null;
  const contactPrefillDone = useRef(false);
  /** Tracks signed-in customer so logout / account-switch can wipe contact PII. */
  const lastCustomerIdRef = useRef<string | null>(null);
  const loginNextHref = useMemo(() => {
    const qs = searchParams.toString();
    const path = `${pathname || "/reservation"}${qs ? `?${qs}` : ""}`;
    return `/login?next=${encodeURIComponent(path)}`;
  }, [pathname, searchParams]);
  
  const [currentStep, setCurrentStep] = useState(1);
  const [stops, setStops] = useState<string[]>([]);
  const [selectedVehicle, setSelectedVehicle] = useState("");
  const [vehicleCategoryFilter, setVehicleCategoryFilter] = useState<"All" | FleetCategory>("All");
  const [reservationFleet, setReservationFleet] = useState<FleetVehicle[]>(bookingFleetLikeApp(fleetData));
  const [countryCode, setCountryCode] = useState(COUNTRY_CODES[0].code);
  // Canada and the US share +1, so the flag needs its own state.
  const [countryFlag, setCountryFlag] = useState(COUNTRY_CODES[0].flagCode);
  const [countryDropdownOpen, setCountryDropdownOpen] = useState(false);
  const [mobileMapOpen, setMobileMapOpen] = useState(false);
  const [placesOpen, setPlacesOpen] = useState(false);

  useEffect(() => {
    const onOpen = () => setPlacesOpen(true);
    const onClose = () => setPlacesOpen(false);
    window.addEventListener(PLACES_OPEN_EVENT, onOpen);
    window.addEventListener(PLACES_CLOSE_EVENT, onClose);
    return () => {
      window.removeEventListener(PLACES_OPEN_EVENT, onOpen);
      window.removeEventListener(PLACES_CLOSE_EVENT, onClose);
    };
  }, []);
  
  // Dynamic location states
  const [bookingMode, setBookingMode] = useState<"distance" | "hourly">("distance");
  const [serviceType, setServiceType] = useState("Point-to-Point transportation");
  const [pickupLocation, setPickupLocation] = useState("");
  const [dropoffLocation, setDropoffLocation] = useState("");
  /** false = top is Pickup; true = titles swapped (addresses stay in their slots). */
  const [routeRolesReversed, setRouteRolesReversed] = useState(false);
  const [routeSwapSpin, setRouteSwapSpin] = useState(0);
  const [pickupDateTime, setPickupDateTime] = useState<Date | null>(null);
  const [hourlyDuration, setHourlyDuration] = useState(APP_MIN_HOURLY_HOURS);
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState<string | null>(null);

  const handleGetMyLocation = useCallback(() => {
    if (typeof window === "undefined" || !navigator.geolocation) {
      setLocationError("Location is not supported on this device.");
      return;
    }

    setLocating(true);
    setLocationError(null);

    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const { latitude, longitude } = position.coords;

        try {
          if (!mapsLoaded || !window.google?.maps) {
            setPickupLocation(`${latitude.toFixed(5)}, ${longitude.toFixed(5)}`);
            setLocating(false);
            return;
          }

          const geocoder = new window.google.maps.Geocoder();
          const address = await new Promise<string>((resolve, reject) => {
            geocoder.geocode(
              { location: { lat: latitude, lng: longitude } },
              (results, status) => {
                if (status === "OK" && results?.[0]?.formatted_address) {
                  resolve(stripTrailingCountryLabel(results[0].formatted_address));
                } else {
                  reject(new Error(String(status)));
                }
              }
            );
          });
          setPickupLocation(address);
        } catch {
          setPickupLocation(`${latitude.toFixed(5)}, ${longitude.toFixed(5)}`);
          setLocationError("Address lookup failed — coordinates filled instead.");
        } finally {
          setLocating(false);
        }
      },
      (err) => {
        setLocating(false);
        if (err.code === err.PERMISSION_DENIED) {
          setLocationError("Location permission denied. Enable it in browser settings.");
        } else if (err.code === err.TIMEOUT) {
          setLocationError("Location request timed out. Try again.");
        } else {
          setLocationError("Could not get your location. Try again.");
        }
      },
      {
        enableHighAccuracy: true,
        timeout: 15000,
        maximumAge: 30000,
      }
    );
  }, [mapsLoaded]);


  // Keep Select Vehicle in sync with /api/fleet (same source as homepage fleet)
  useEffect(() => {
    fetch("/api/fleet")
      .then((res) => res.json())
      .then((data: { success?: boolean; vehicles?: FleetVehicle[] }) => {
        if (data?.success && Array.isArray(data.vehicles) && data.vehicles.length > 0) {
          setReservationFleet(bookingFleetLikeApp(data.vehicles));
        }
      })
      .catch(() => {});
  }, []);

  // Prefill Contact from signed-in account; wipe on logout / switch so the next person never sees PII.
  useEffect(() => {
    if (passengerSession === undefined) return; // still hydrating

    const customerId = passengerSession?.customer?.id ?? null;
    const prevId = lastCustomerIdRef.current;

    if (!customerId) {
      if (prevId) {
        setFirstName("");
        setLastName("");
        setEmail("");
        setPhone("");
        setEmailLockedToAccount(false);
        setUseAlternateReceiptEmail(false);
        setAccountBlockMessage("");
        contactPrefillDone.current = false;
      }
      lastCustomerIdRef.current = null;
      return;
    }

    const switchedAccount = !!prevId && prevId !== customerId;
    if (switchedAccount) {
      contactPrefillDone.current = false;
      setUseAlternateReceiptEmail(false);
      setAccountBlockMessage("");
    }
    lastCustomerIdRef.current = customerId;

    const apply = (
      c: {
        firstName?: string;
        lastName?: string;
        email?: string;
        phone?: string | null;
      },
      force = false
    ) => {
      if (c.firstName) setFirstName((v) => (force || !v ? c.firstName || "" : v));
      if (c.lastName) setLastName((v) => (force || !v ? c.lastName || "" : v));
      if (c.email) {
        setEmail((v) => (force || !v ? c.email || "" : v));
        setEmailLockedToAccount(true);
      }
      if (c.phone) {
        const parts = splitPhoneForBookingForm(c.phone);
        setPhone((v) => (force || !v ? parts.national : v));
        if (force || !prevId) {
          setCountryCode(parts.countryCode);
          setCountryFlag(parts.flagCode);
        }
      }
    };

    if (!contactPrefillDone.current) {
      apply(passengerSession.customer, switchedAccount);
      contactPrefillDone.current = true;
    }

    void customerFetch<{ success?: boolean; customer?: typeof passengerSession.customer }>("profile")
      .then((res) => {
        if (res?.customer) {
          apply(res.customer, switchedAccount);
          // Keep navbar avatar / session fields fresh (e.g. photo uploaded elsewhere).
          updateSessionCustomer(res.customer);
        }
      })
      .catch(() => {});

    void customerFetch<{ success?: boolean; outstandingBalance?: number; error?: string; code?: string }>(
      "outstanding"
    )
      .then((res) => {
        if (res?.code === "ACCOUNT_BLOCKED" || res?.code === "ACCOUNT_DEACTIVATED") {
          setAccountBlockMessage(res.error || "This account cannot book right now.");
          return;
        }
        const owed = Number(res?.outstandingBalance || 0);
        if (owed > 0.009) {
          setAccountBlockMessage(
            `Outstanding balance of $${owed.toFixed(2)} CAD must be paid in the SARJ app before booking again.`
          );
        } else {
          setAccountBlockMessage("");
        }
      })
      .catch(() => setAccountBlockMessage(""));
  }, [passengerSession]);

  // Pre-select vehicle from URL (e.g. Discover Fleet card)
  useEffect(() => {
    const vehicleIdParam = searchParams.get("vehicleId");
    if (!vehicleIdParam) return;
    const resolved = resolveVehicleParam(vehicleIdParam, reservationFleet);
    if (!resolved || RESERVATION_EXCLUDED_VEHICLE_IDS.has(resolved)) return;
    setSelectedVehicle(resolved);
  }, [searchParams, reservationFleet]);

  // Clear selection if current vehicle is excluded from reservation (e.g. Sprinter)
  useEffect(() => {
    if (selectedVehicle && RESERVATION_EXCLUDED_VEHICLE_IDS.has(selectedVehicle)) {
      setSelectedVehicle("");
    }
  }, [selectedVehicle]);

  const [transferType, setTransferType] = useState<"oneWay" | "return" | "returnNewRide">("oneWay");
  /** When returnNewRide: customer can set a different return drop-off. */
  const [returnDropoffLocation, setReturnDropoffLocation] = useState("");
  const [adultsCount, setAdultsCount] = useState(1);
  const [childrenCount, setChildrenCount] = useState(0);
  const passengersCount = adultsCount + childrenCount;
  const isReturnTrip = transferType === "return" || transferType === "returnNewRide";
  const returnSamePickup = transferType === "return";

  const availableVehicles = useMemo(
    () => getFleetForReservation(passengersCount, reservationFleet),
    [passengersCount, reservationFleet]
  );

  const vehicleCategories = useMemo(() => {
    const cats = Array.from(new Set(availableVehicles.map((v) => v.category)));
    return cats as FleetCategory[];
  }, [availableVehicles]);

  const filteredVehicles = useMemo(() => {
    if (vehicleCategoryFilter === "All") return availableVehicles;
    return availableVehicles.filter((v) => v.category === vehicleCategoryFilter);
  }, [availableVehicles, vehicleCategoryFilter]);

  // Reset category filter if current filter has no vehicles (e.g. passenger count changed)
  useEffect(() => {
    if (
      vehicleCategoryFilter !== "All" &&
      !availableVehicles.some((v) => v.category === vehicleCategoryFilter)
    ) {
      setVehicleCategoryFilter("All");
    }
  }, [availableVehicles, vehicleCategoryFilter]);

  const resolveVehicle = useCallback(
    (vehicleId: string) =>
      reservationFleet.find((v) => v.id === vehicleId) ?? fleetData.find((v) => v.id === vehicleId),
    [reservationFleet]
  );
  const [returnDateTime, setReturnDateTime] = useState<Date | null>(null);
  const [childSeatCount, setChildSeatCount] = useState(0);
  const [childSeatType, setChildSeatType] = useState("");
  const [etr407, setEtr407] = useState(false);
  const [meetGreet, setMeetGreet] = useState(false);
  const [bouquetFlowers, setBouquetFlowers] = useState(false);
  const [extraOptionsOpen, setExtraOptionsOpen] = useState(false);

  // Contact Info states
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  /** When signed in, account email is locked unless customer opts into a receipt override. */
  const [emailLockedToAccount, setEmailLockedToAccount] = useState(false);
  const [useAlternateReceiptEmail, setUseAlternateReceiptEmail] = useState(false);
  const [accountBlockMessage, setAccountBlockMessage] = useState("");
  const [tripPurpose, setTripPurpose] = useState<TripPurpose>("PERSONAL");
  const [companyName, setCompanyName] = useState("");
  const [companyCardConfirmed, setCompanyCardConfirmed] = useState(false);
  const businessReady =
    tripPurpose !== "BUSINESS" || (companyName.trim() !== "" && companyCardConfirmed);
  const [specialRequirements, setSpecialRequirements] = useState("");
  const [recipientName, setRecipientName] = useState("");
  const [recipientPhone, setRecipientPhone] = useState("");
  const [parcelWeight, setParcelWeight] = useState("");
  const [parcelNote, setParcelNote] = useState("");
  const isParcel = isParcelServiceType(serviceType);

  // Flight Info states
  const [airlineName, setAirlineName] = useState("");
  const [flightNumber, setFlightNumber] = useState("");
  const [flightNote, setFlightNote] = useState("");

  // Admin, Fuel & Grat — mandatory, default 18%, customer may raise to 20% or 25%
  const [gratuityPercent, setGratuityPercent] = useState(APP_DEFAULT_GRATUITY_PERCENT);
  const [tipModalOpen, setTipModalOpen] = useState(false);

  // Payment states (card info)
  const [cardType, setCardType] = useState("");
  const [nameOnCard, setNameOnCard] = useState("");
  const [cardNumber, setCardNumber] = useState("");
  const [expirationYear, setExpirationYear] = useState("");
  const [expirationMonth, setExpirationMonth] = useState("");
  const [cvv, setCvv] = useState("");
  const [billingAddress, setBillingAddress] = useState("");
  const [zipCode, setZipCode] = useState("");
  const [purchaseOrder, setPurchaseOrder] = useState("");
  const [deptNumber, setDeptNumber] = useState("");

  // Payment states
  const [checkoutPaymentMethod, setCheckoutPaymentMethod] = useState<"card" | "cash">("card");
  const [cardDetailsComplete, setCardDetailsComplete] = useState(false);
  const [paymentSuccess, setPaymentSuccess] = useState(false);

  // Always clear card-complete when leaving payment step (Edit / Change vehicle / back)
  useEffect(() => {
    if (currentStep !== 4) setCardDetailsComplete(false);
  }, [currentStep]);
  const [bookingRef, setBookingRef] = useState("");
  const [paymentError, setPaymentError] = useState<string | null>(null);
  const [termsAccepted, setTermsAccepted] = useState(false);

  // Pre-fill from URL query parameters (from homepage hero form & service quote form)
  useEffect(() => {
    const modeParam = searchParams.get("mode");
    const serviceTypeParam = searchParams.get("serviceType");
    const pickupParam = searchParams.get("pickup");
    const dropoffParam = searchParams.get("dropoff");
    const dateParam = searchParams.get("date");
    const durationParam = searchParams.get("duration");
    const adultsParam = searchParams.get("adults");
    const airlineParam = searchParams.get("airline");
    const flightParam = searchParams.get("flight");
    
    if (modeParam === "hourly" || modeParam === "distance" || modeParam === "parcel") {
      if (modeParam === "hourly") {
        setBookingMode("hourly");
        setServiceType("Hourly ride");
      } else if (modeParam === "parcel") {
        setBookingMode("distance");
        setServiceType(PARCEL_SERVICE_TYPE);
      } else {
        setBookingMode("distance");
        if (serviceTypeParam) {
          setServiceType(serviceTypeParam);
        }
      }
    } else if (serviceTypeParam && isParcelServiceType(serviceTypeParam)) {
      setBookingMode("distance");
      setServiceType(PARCEL_SERVICE_TYPE);
    }
    if (pickupParam) setPickupLocation(pickupParam);
    if (dropoffParam) setDropoffLocation(dropoffParam);
    if (dateParam) {
      const parsedDate = new Date(dateParam);
      if (!isNaN(parsedDate.getTime())) {
        setPickupDateTime(parsedDate);
      }
    }
    if (durationParam) {
      const dur = parseInt(durationParam);
      if (!isNaN(dur) && dur >= 3) setHourlyDuration(dur);
    }
    if (adultsParam) {
      const parsedAdults = parseInt(adultsParam);
      if (!isNaN(parsedAdults) && parsedAdults > 0) {
        setAdultsCount(parsedAdults);
      }
    }
    if (airlineParam) setAirlineName(airlineParam);
    if (flightParam) setFlightNumber(flightParam);

    const noteParam = searchParams.get("note") || searchParams.get("event");
    if (noteParam?.trim()) {
      setSpecialRequirements((prev) => {
        const tag = noteParam.trim();
        if (prev.includes(tag)) return prev;
        return prev.trim() ? `${prev.trim()}\n${tag}` : tag;
      });
    }

    // Prefer explicit serviceType when not already set by mode handlers above
    if (
      serviceTypeParam &&
      !isParcelServiceType(serviceTypeParam) &&
      modeParam !== "hourly" &&
      modeParam !== "parcel"
    ) {
      setServiceType(serviceTypeParam);
      if (/hourly/i.test(serviceTypeParam)) {
        setBookingMode("hourly");
      }
    }
  }, [searchParams]);
  const [stepError, setStepError] = useState("");

  // Route calculation states
  const [routeDistance, setRouteDistance] = useState("--");
  const [routeDuration, setRouteDuration] = useState("--");
  const [routePrice, setRoutePrice] = useState(0);
  const [routeDistanceValue, setRouteDistanceValue] = useState(0);
  const [routeDurationValue, setRouteDurationValue] = useState(0);
  /** Round-trip = reverse of outbound (same km) → bill 2× distance for fare. */
  const billableDistanceMeters =
    bookingMode === "distance" && isReturnTrip ? routeDistanceValue * 2 : routeDistanceValue;

  // When “return to same pickup”, return drop-off always mirrors outbound pickup.
  useEffect(() => {
    if (transferType === "return") {
      setReturnDropoffLocation(pickupLocation);
    }
  }, [transferType, pickupLocation]);

  // Dynamic pricing config from database (admin panel). All charges flow from here
  // so the displayed total and the actually-charged amount always match the server.
  const [pricingConfig, setPricingConfig] = useState({
    baseDistanceKm: 17,
    extraKmRate: 3.2,
    stop: 20,
    childSeat: 25,
    meetGreet: 110,
    bouquet: 75,
    hstRate: 0.13,
  });

  // Email states
  const [emailSending, setEmailSending] = useState(false);
  const [emailSent, setEmailSent] = useState(false);
  const [emailError, setEmailError] = useState("");

  // Turnstile
  const [turnstileToken, setTurnstileToken] = useState("");

  const sendReservationEmails = useCallback(async (paymentIntentId?: string) => {
    setEmailSending(true);
    setEmailError("");
    try {
      const vehicleName = resolveVehicle(selectedVehicle)?.name || selectedVehicle;
      const parcelExtra = isParcelServiceType(serviceType)
        ? encodeParcelRequirements({
            recipientName,
            recipientPhone,
            parcelWeight: formatParcelWeight(parcelWeight),
            parcelNote,
          })
        : "";
      const returnExtra =
        bookingMode === "distance" && isReturnTrip
          ? [
              "Return trip: Yes",
              transferType === "return"
                ? "Return to same pickup: Yes"
                : `Return drop-off: ${returnDropoffLocation.trim() || dropoffLocation}`,
            ].join("\n")
          : "";
      const mergedSpecialRequirements = [parcelExtra, returnExtra, specialRequirements.trim()]
        .filter(Boolean)
        .join("\n");
      const token = readSession()?.token || passengerToken;
      const res = await fetch("/api/reservation", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          firstName, lastName, email, phone, phoneCode: countryCode,
          serviceType,
          tripPurpose,
          companyName,
          bookingMode,
          transferType,
          adultsCount: isParcelServiceType(serviceType) ? 1 : adultsCount,
          childrenCount: isParcelServiceType(serviceType) ? 0 : childrenCount,
          hourlyDuration,
          returnDateTime: returnDateTime ? returnDateTime.toLocaleString("en-US", { dateStyle: "full", timeStyle: "short" }) : undefined,
          returnDropoffLocation:
            transferType === "return"
              ? pickupLocation
              : transferType === "returnNewRide"
                ? returnDropoffLocation
                : undefined,
          pickupLocation, dropoffLocation,
          stops: stops.filter((s) => s.trim() !== ""),
          serviceDate: pickupDateTime ? pickupDateTime.toLocaleDateString("en-CA") : "",
          serviceTime: pickupDateTime ? pickupDateTime.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", hour12: false }) : "",
          vehicle: vehicleName,
          vehicleId: selectedVehicle,
          passengers: isParcelServiceType(serviceType) ? 1 : passengersCount,
          childSeatCount: isParcelServiceType(serviceType) ? 0 : childSeatCount,
          childSeatType: isParcelServiceType(serviceType) ? "" : childSeatType,
          etr407,
          meetGreet: isParcelServiceType(serviceType) ? false : meetGreet,
          bouquetFlowers: isParcelServiceType(serviceType) ? false : bouquetFlowers,
          specialRequirements: mergedSpecialRequirements,
          routeDistance, routeDuration, routePrice,
          routeDistanceValue,
          gratuityPercent,
          airlineName, flightNumber, flightNote,
          billingAddress, zipCode,
          purchaseOrder, deptNumber,
          paymentMethod: checkoutPaymentMethod,
          stripePaymentIntentId: checkoutPaymentMethod === "card" ? paymentIntentId : undefined,
          turnstileToken,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (res.status === 401 || data.code === "SESSION_EXPIRED") {
          clearSession();
        }
        const msg =
          data.code === "OUTSTANDING_BALANCE"
            ? data.error
            : data.code === "SESSION_EXPIRED" || res.status === 401
              ? "Your session expired. Sign in again, or continue as a guest with your contact details."
              : data.details || data.error || "Failed to save reservation";
        throw new Error(msg);
      }
      if (typeof data.bookingId === "string") setBookingRef(data.bookingId);
      if (data.emailSent) {
        setEmailSent(true);
      } else {
        setEmailError(
          typeof data.emailError === "string" && data.emailError
            ? data.emailError
            : "Failed to send confirmation emails."
        );
      }
    } catch (err: unknown) {
      const errorMessage = err instanceof Error ? err.message : "Failed to save reservation.";
      setEmailError(errorMessage);
    } finally {
      setEmailSending(false);
    }
  }, [firstName, lastName, email, phone, countryCode, serviceType, tripPurpose, companyName, businessReady, bookingMode, transferType, isReturnTrip, adultsCount, childrenCount, hourlyDuration, returnDateTime, returnDropoffLocation, pickupLocation, dropoffLocation, stops, pickupDateTime, selectedVehicle, passengersCount, childSeatCount, childSeatType, etr407, meetGreet, bouquetFlowers, specialRequirements, recipientName, recipientPhone, parcelWeight, parcelNote, routeDistance, routeDuration, routePrice, routeDistanceValue, gratuityPercent, airlineName, flightNumber, flightNote, billingAddress, zipCode, purchaseOrder, deptNumber, checkoutPaymentMethod, turnstileToken, resolveVehicle, passengerToken]);

  const confirmCashReservation = useCallback(async () => {
    if (!termsAccepted || !turnstileToken || emailSending || !businessReady) return;
    setPaymentError(null);
    setStepError("");
    setEmailSending(true);
    setEmailError("");
    try {
      const vehicleName = resolveVehicle(selectedVehicle)?.name || selectedVehicle;
      const parcelExtra = isParcelServiceType(serviceType)
        ? encodeParcelRequirements({
            recipientName,
            recipientPhone,
            parcelWeight: formatParcelWeight(parcelWeight),
            parcelNote,
          })
        : "";
      const returnExtra =
        bookingMode === "distance" && isReturnTrip
          ? [
              "Return trip: Yes",
              transferType === "return"
                ? "Return to same pickup: Yes"
                : `Return drop-off: ${returnDropoffLocation.trim() || dropoffLocation}`,
            ].join("\n")
          : "";
      const mergedSpecialRequirements = [parcelExtra, returnExtra, specialRequirements.trim()]
        .filter(Boolean)
        .join("\n");
      const token = readSession()?.token || passengerToken;
      const res = await fetch("/api/reservation", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          firstName, lastName, email, phone, phoneCode: countryCode,
          serviceType,
          tripPurpose,
          companyName,
          bookingMode,
          transferType,
          adultsCount: isParcelServiceType(serviceType) ? 1 : adultsCount,
          childrenCount: isParcelServiceType(serviceType) ? 0 : childrenCount,
          hourlyDuration,
          returnDateTime: returnDateTime ? returnDateTime.toLocaleString("en-US", { dateStyle: "full", timeStyle: "short" }) : undefined,
          returnDropoffLocation:
            transferType === "return"
              ? pickupLocation
              : transferType === "returnNewRide"
                ? returnDropoffLocation
                : undefined,
          pickupLocation, dropoffLocation,
          stops: stops.filter((s) => s.trim() !== ""),
          serviceDate: pickupDateTime ? pickupDateTime.toLocaleDateString("en-CA") : "",
          serviceTime: pickupDateTime ? pickupDateTime.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", hour12: false }) : "",
          vehicle: vehicleName,
          vehicleId: selectedVehicle,
          passengers: isParcelServiceType(serviceType) ? 1 : passengersCount,
          childSeatCount: isParcelServiceType(serviceType) ? 0 : childSeatCount,
          childSeatType: isParcelServiceType(serviceType) ? "" : childSeatType,
          etr407,
          meetGreet: isParcelServiceType(serviceType) ? false : meetGreet,
          bouquetFlowers: isParcelServiceType(serviceType) ? false : bouquetFlowers,
          specialRequirements: mergedSpecialRequirements,
          routeDistance, routeDuration, routePrice,
          routeDistanceValue,
          gratuityPercent,
          airlineName, flightNumber, flightNote,
          billingAddress, zipCode,
          purchaseOrder, deptNumber,
          paymentMethod: "cash",
          turnstileToken,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (res.status === 401 || data.code === "SESSION_EXPIRED") {
          clearSession();
        }
        const msg =
          data.code === "OUTSTANDING_BALANCE"
            ? data.error
            : data.code === "SESSION_EXPIRED" || res.status === 401
              ? "Your session expired. Sign in again, or continue as a guest with your contact details."
              : data.details || data.error || "Failed to confirm reservation";
        throw new Error(msg);
      }
      if (typeof data.bookingId === "string") setBookingRef(data.bookingId);
      setPaymentSuccess(true);
      if (data.emailSent) {
        setEmailSent(true);
      } else {
        setEmailError(
          typeof data.emailError === "string" && data.emailError
            ? data.emailError
            : "Failed to send confirmation emails."
        );
      }
    } catch (err: unknown) {
      const errorMessage = err instanceof Error ? err.message : "Failed to confirm cash reservation.";
      setPaymentError(errorMessage);
      setStepError(errorMessage);
      setEmailError(errorMessage);
    } finally {
      setEmailSending(false);
    }
  }, [termsAccepted, turnstileToken, emailSending, resolveVehicle, selectedVehicle, firstName, lastName, email, phone, countryCode, serviceType, tripPurpose, companyName, businessReady, bookingMode, transferType, isReturnTrip, adultsCount, childrenCount, hourlyDuration, returnDateTime, returnDropoffLocation, pickupLocation, dropoffLocation, stops, pickupDateTime, passengersCount, childSeatCount, childSeatType, etr407, meetGreet, bouquetFlowers, specialRequirements, recipientName, recipientPhone, parcelWeight, parcelNote, routeDistance, routeDuration, routePrice, routeDistanceValue, gratuityPercent, airlineName, flightNumber, flightNote, billingAddress, zipCode, purchaseOrder, deptNumber, passengerToken]);

  // Store route data; price is recalculated via useEffect when vehicle or route changes
  const handleRouteCalculated = useCallback((distance: string, duration: string, distanceValue: number, durationValue: number) => {
    setRouteDistance(distance);
    setRouteDuration(duration);
    setRouteDistanceValue(distanceValue);
    setRouteDurationValue(durationValue);
  }, []);

  // Fetch dynamic pricing config from database
  useEffect(() => {
    fetch("/api/pricing-config")
      .then((res) => res.json())
      .then((data) => {
        if (data.success && data.charges) {
          setPricingConfig({
            baseDistanceKm: data.charges.baseDistanceKm ?? 17,
            extraKmRate: data.charges.extraKmRate ?? 3.2,
            stop: data.charges.stop ?? 20,
            childSeat: data.charges.childSeat ?? 25,
            meetGreet: data.charges.meetGreet ?? 110,
            bouquet: data.charges.bouquet ?? 75,
            hstRate: data.charges.hstRate ?? 0.13,
          });
        }
      })
      .catch(() => {});
  }, []);

  // Recalculate price whenever vehicle selection, route data, or transfer type changes
  useEffect(() => {
    const vehicle = resolveVehicle(selectedVehicle);
    if (!vehicle) {
      setRoutePrice(0);
      return;
    }

    if (bookingMode === "hourly") {
      // Hourly mode: hourlyRate × hours
      const calculatedPrice = vehicle.price * hourlyDuration;
      setRoutePrice(calculatedPrice);
    } else {
      // Distance mode: basePrice covers first X km, then extra $/km after
      if (billableDistanceMeters <= 0) {
        setRoutePrice(0);
        return;
      }
      const distanceKm = billableDistanceMeters / 1000;
      const basePrice = vehicle.basePrice && vehicle.basePrice > 0 ? vehicle.basePrice : vehicle.price;
      const baseKm = vehicle.baseDistanceKm && vehicle.baseDistanceKm > 0 ? vehicle.baseDistanceKm : 17;
      const extraRate =
        vehicle.extraKmRate && vehicle.extraKmRate > 0
          ? vehicle.extraKmRate
          : vehicle.pricePerKm > 0
            ? vehicle.pricePerKm
            : pricingConfig.extraKmRate;
      const extraKm = Math.max(0, distanceKm - baseKm);
      const extraCharge = extraKm * extraRate;
      const calculatedPrice = basePrice + extraCharge;
      setRoutePrice(calculatedPrice);
    }
  }, [selectedVehicle, billableDistanceMeters, bookingMode, hourlyDuration, resolveVehicle, pricingConfig]);

  const activeStopCount = stops.filter((s) => s.trim() !== "").length;

  /** Ride fare for a vehicle from trip distance/hours (not the static base list price). */
  const getVehicleRideFare = useCallback(
    (vehicle: {
      price: number;
      basePrice?: number;
      baseDistanceKm?: number;
      extraKmRate?: number;
      pricePerKm?: number;
    }) => {
      if (bookingMode === "hourly") {
        return vehicle.price * hourlyDuration;
      }
      if (billableDistanceMeters <= 0) return null;
      const distanceKm = billableDistanceMeters / 1000;
      const basePrice = vehicle.basePrice && vehicle.basePrice > 0 ? vehicle.basePrice : vehicle.price;
      const baseKm = vehicle.baseDistanceKm && vehicle.baseDistanceKm > 0 ? vehicle.baseDistanceKm : 17;
      const extraRate =
        vehicle.extraKmRate && vehicle.extraKmRate > 0
          ? vehicle.extraKmRate
          : vehicle.pricePerKm && vehicle.pricePerKm > 0
            ? vehicle.pricePerKm
            : pricingConfig.extraKmRate;
      const extraKm = Math.max(0, distanceKm - baseKm);
      return basePrice + extraKm * extraRate;
    },
    [bookingMode, hourlyDuration, billableDistanceMeters, pricingConfig]
  );

  const pricingFleetSource = useMemo(
    () =>
      reservationFleet.map((vehicle) => ({
        id: vehicle.id,
        hourlyRate: vehicle.price,
        basePrice: vehicle.basePrice && vehicle.basePrice > 0 ? vehicle.basePrice : vehicle.price,
        pricePerKm: vehicle.pricePerKm,
        baseDistanceKm: vehicle.baseDistanceKm,
        extraKmRate: vehicle.extraKmRate ?? vehicle.pricePerKm,
      })),
    [reservationFleet]
  );

  const pricingSummary = useMemo(() => {
    if (!selectedVehicle) return null;
    return calculateReservationPricing(
      {
        vehicleId: selectedVehicle,
        bookingMode,
        distanceMeters: billableDistanceMeters,
        hourlyDuration,
        stopCount: activeStopCount,
        childSeatCount: isParcel ? 0 : childSeatCount,
        meetGreet: isParcel ? false : meetGreet,
        bouquetFlowers: isParcel ? false : bouquetFlowers,
        gratuityPercent,
        pickupLocation,
      },
      pricingFleetSource,
      {
        stop: pricingConfig.stop,
        childSeat: pricingConfig.childSeat,
        meetGreet: pricingConfig.meetGreet,
        bouquet: pricingConfig.bouquet,
        hstRate: pricingConfig.hstRate,
      }
    );
  }, [
    selectedVehicle,
    bookingMode,
    billableDistanceMeters,
    hourlyDuration,
    activeStopCount,
    childSeatCount,
    meetGreet,
    bouquetFlowers,
    gratuityPercent,
    pricingFleetSource,
    pricingConfig,
    isParcel,
    pickupLocation,
  ]);

  const paymentAmountCents = pricingSummary ? Math.round(pricingSummary.total * 100) : 0;
  const paymentAmountLabel = pricingSummary
    ? `$${pricingSummary.total.toFixed(2)} CAD`
    : "$0.00 CAD";

  const paymentMetadata = useMemo(
    () => ({
      pickup: pickupLocation,
      dropoff: dropoffLocation,
      date: pickupDateTime ? pickupDateTime.toLocaleDateString("en-CA") : "",
      time: pickupDateTime
        ? pickupDateTime.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", hour12: true })
        : "",
      vehicle: selectedVehicle,
      passengers: String(passengersCount),
    }),
    [pickupLocation, dropoffLocation, pickupDateTime, selectedVehicle, passengersCount]
  );

  // Card validation functions
  const validateCardNumber = (number: string): boolean => {
    const cleanNumber = number.replace(/\D/g, '');
    if (cleanNumber.length < 13 || cleanNumber.length > 19) return false;
    
    // Luhn algorithm
    let sum = 0;
    let isEven = false;
    
    for (let i = cleanNumber.length - 1; i >= 0; i--) {
      let digit = parseInt(cleanNumber.charAt(i));
      
      if (isEven) {
        digit *= 2;
        if (digit > 9) digit -= 9;
      }
      
      sum += digit;
      isEven = !isEven;
    }
    
    return sum % 10 === 0;
  };

  const detectCardType = (number: string): string => {
    const cleanNumber = number.replace(/\D/g, '');
    const patterns = {
      'Visa': /^4[0-9]/,
      'Mastercard': /^5[1-5][0-9]/,
      'American Express': /^3[47][0-9]/,
      'Discover': /^6(?:011|5[0-9]{2})[0-9]/
    };
    
    for (let [type, pattern] of Object.entries(patterns)) {
      if (pattern.test(cleanNumber)) return type;
    }
    return '';
  };

  // Auto-detect card type when user enters card number
  useEffect(() => {
    if (cardNumber.length >= 4) {
      const detectedType = detectCardType(cardNumber);
      if (detectedType && detectedType !== cardType) {
        setCardType(detectedType);
      }
    }
  }, [cardNumber, cardType]);

  // Step validation
  const validateStep = (step: number): boolean => {
    setStepError("");
    if (step === 1) {
      if (!pickupLocation.trim()) { setStepError("Please enter a pickup location."); return false; }
      if (bookingMode === "distance" && !dropoffLocation.trim()) { setStepError("Please enter a drop-off location."); return false; }
      if (!pickupDateTime) { setStepError("Please select date and time."); return false; }
      if (pickupDateTime.getTime() < Date.now() - 60_000) {
        setStepError("Please select a future date and time.");
        return false;
      }
      if (bookingMode === "distance" && isReturnTrip) {
        if (!returnDateTime) {
          setStepError("Please select a return date and time.");
          return false;
        }
        if (returnDateTime.getTime() <= pickupDateTime.getTime()) {
          setStepError("Return time must be after pick-up time.");
          return false;
        }
        if (transferType === "returnNewRide" && !returnDropoffLocation.trim()) {
          setStepError("Please enter a return drop-off location.");
          return false;
        }
      }
      if (isParcel) {
        if (!recipientName.trim()) { setStepError("Please enter the recipient name."); return false; }
        if (!recipientPhone.trim()) { setStepError("Please enter the recipient phone number."); return false; }
        const recipientError = validateRecipientPhone(recipientPhone);
        if (recipientError) { setStepError(recipientError); return false; }
      }
    } else if (step === 2) {
      if (!selectedVehicle) { setStepError("Please select a vehicle."); return false; }
    } else if (step === 3) {
      if (!firstName.trim()) { setStepError("Please enter your first name."); return false; }
      if (!lastName.trim()) { setStepError("Please enter your last name."); return false; }
      if (!email.trim()) { setStepError("Please enter your email address."); return false; }
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(email)) { setStepError("Please enter a valid email address."); return false; }
      const phoneError = validateBookingPhone(phone, countryCode);
      if (phoneError) { setStepError(phoneError); return false; }
    }
    return true;
  };

  const handleNext = () => {
    if (validateStep(currentStep)) {
      setCurrentStep(Math.min(4, currentStep + 1));
      // Smooth scroll to top of page on mobile, slightly below on desktop
      setTimeout(() => {
        const isMobile = window.innerWidth < 768;
        window.scrollTo({ top: isMobile ? 0 : 200, behavior: 'smooth' });
      }, 100);
    }
  };

  const handlePrevious = () => {
    setCurrentStep(Math.max(1, currentStep - 1));
    setStepError("");
    // Smooth scroll to top of page on mobile, slightly below on desktop
    setTimeout(() => {
      const isMobile = window.innerWidth < 768;
      window.scrollTo({ top: isMobile ? 0 : 200, behavior: 'smooth' });
    }, 100);
  };

  const scrollToFormTop = () => {
    setTimeout(() => {
      const isMobile = window.innerWidth < 768;
      window.scrollTo({ top: isMobile ? 0 : 200, behavior: "smooth" });
    }, 100);
  };

  const handleGoToStep = (stepId: number) => {
    if (stepId >= currentStep || stepId < 1) return;
    setCurrentStep(stepId);
    setStepError("");
    scrollToFormTop();
  };

  const steps = [
    { id: 1, title: "Ride Details", description: "When and where" },
    { id: 2, title: "Select Vehicle", description: "Choose your ride" },
    { id: 3, title: "Contact Info", description: "Your details" },
    { id: 4, title: "Confirmation", description: "Booking Summary" }
  ];

  // Once the booking is complete (card paid or pay-on-delivery confirmed) and the email attempt has
  // finished, hand the summary to the thank-you page.
  useEffect(() => {
    if (!paymentSuccess || emailSending || !(emailSent || emailError)) return;
    const summary: ThankYouProps = {
      firstName,
      email,
      bookingId: bookingRef,
      serviceLabel: serviceType,
      isHourly: bookingMode === "hourly",
      hourlyDuration: bookingMode === "hourly" ? hourlyDuration : undefined,
      dateTimeLabel: pickupDateTime ? pickupDateTime.toLocaleString("en-US", { dateStyle: "full", timeStyle: "short" }) : "",
      pickup: pickupLocation,
      dropoff: dropoffLocation,
      vehicleName: resolveVehicle(selectedVehicle)?.name || selectedVehicle,
      passengers: isParcel ? 1 : passengersCount,
      totalLabel: paymentAmountLabel,
      paymentMethod: checkoutPaymentMethod,
      emailSending: false,
      emailSent,
      emailError,
    };
    try {
      sessionStorage.setItem(THANK_YOU_STORAGE_KEY, JSON.stringify(summary));
    } catch {}
    window.location.replace("/reservation/thankyou");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paymentSuccess, emailSending, emailSent, emailError]);

  return (
    <main
      className="min-h-screen bg-gradient-to-br from-gray-50 via-white to-gray-50 overflow-x-hidden"
      style={
        {
          ["--reservation-nav-h" as string]: "108px",
          ["--reservation-nav-h-md" as string]: "120px",
        } as CSSProperties
      }
    >
      <TopNav />
      <Navbar />

      <section className="pt-[calc(var(--reservation-nav-h)+16px)] md:pt-[calc(var(--reservation-nav-h-md)+20px)] pb-[calc(6.5rem+env(safe-area-inset-bottom,0px))] sm:pb-12 overflow-x-hidden">
        <div className="max-w-[1400px] mx-auto px-4 sm:px-8 md:px-12">
          
          {/* Header — slim */}
          <div className="text-center mb-4 sm:mb-5">
            <div className="inline-flex items-center gap-2 px-4 sm:px-5 py-2 sm:py-2.5 rounded-full bg-white border border-[#C9A063]/40 shadow-sm mb-2.5 max-w-full">
              <div className="w-2 h-2 rounded-full bg-[#C9A063] flex-shrink-0" />
              <span className="text-gray-800 text-[12px] sm:text-[13px] font-bold tracking-[0.14em] uppercase">
                Make A Reservation
              </span>
            </div>
            <p className="text-gray-500 text-[12px] sm:text-[13px] max-w-xl mx-auto">
              Experience world-class chauffeur service with our premium fleet
            </p>
          </div>

          {/* Progress Steps */}
          <div className="mb-4 sm:mb-6">
            {/* Desktop Progress */}
            <div className="hidden md:flex items-center justify-center">
              <div className="flex items-center">
                {steps.map((step, index) => {
                  const isCompleted = currentStep > step.id;
                  const isCurrent = currentStep === step.id;
                  const isClickable = isCompleted;

                  return (
                  <div key={step.id} className="flex items-center">
                    <button
                      type="button"
                      onClick={() => handleGoToStep(step.id)}
                      disabled={!isClickable}
                      aria-label={
                        isClickable
                          ? `Go back to ${step.title} and edit`
                          : isCurrent
                            ? `Current step: ${step.title}`
                            : `${step.title} (not yet available)`
                      }
                      aria-current={isCurrent ? "step" : undefined}
                      className={`flex flex-col items-center text-center transition-all duration-200 ${
                        currentStep >= step.id ? "text-[#C9A063]" : "text-gray-400"
                      } ${
                        isClickable
                          ? "cursor-pointer hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C9A063]/40 focus-visible:ring-offset-1 rounded-md"
                          : "cursor-default"
                      }`}
                    >
                      <div className={`w-10 h-10 rounded-full flex items-center justify-center font-bold text-[14px] border-2 transition-all duration-300 ${
                        currentStep >= step.id 
                          ? 'bg-[#C9A063] text-white border-[#C9A063] shadow-md shadow-[#C9A063]/30' 
                          : 'bg-white text-gray-400 border-gray-300'
                      }`}>
                        {isCompleted ? (
                          <CheckCircle className="w-5 h-5" />
                        ) : (
                          step.id
                        )}
                      </div>
                      <div className="mt-2 text-center max-w-[110px]">
                        <div className="text-[13px] font-bold leading-tight">{step.title}</div>
                        <div className="text-[11px] text-gray-500 leading-tight mt-0.5">{step.description}</div>
                      </div>
                    </button>
                    {index < steps.length - 1 && (
                      <div className={`w-12 lg:w-16 h-[2px] mx-3 lg:mx-4 ${currentStep > step.id ? 'bg-[#C9A063]' : 'bg-gray-300'}`} />
                    )}
                  </div>
                )})}
              </div>
            </div>

            {/* Mobile Progress */}
            <div className="md:hidden">
              <div className="flex items-center justify-between mb-1.5">
                <div className="text-[12px] font-medium text-gray-600">
                  Step {currentStep} of {steps.length}
                </div>
                <div className="text-[12px] text-gray-500">
                  {Math.round((currentStep / steps.length) * 100)}%
                </div>
              </div>
              <div className="w-full bg-gray-200 rounded-full h-1.5 mb-3">
                <div 
                  className="bg-[#C9A063] h-1.5 rounded-full transition-all duration-300"
                  style={{ width: `${(currentStep / steps.length) * 100}%` }}
                />
              </div>

              <div className="flex items-stretch justify-between gap-1 mb-2.5">
                {steps.map((step) => {
                  const isCompleted = currentStep > step.id;
                  const isCurrent = currentStep === step.id;
                  return (
                    <button
                      key={step.id}
                      type="button"
                      onClick={() => handleGoToStep(step.id)}
                      disabled={!isCompleted}
                      aria-label={
                        isCompleted
                          ? `Go back to ${step.title} and edit`
                          : isCurrent
                            ? `Current step: ${step.title}`
                            : step.title
                      }
                      aria-current={isCurrent ? "step" : undefined}
                      className={`flex flex-1 flex-col items-center gap-1.5 min-w-0 py-1 transition-all ${
                        isCompleted
                          ? "cursor-pointer active:scale-95"
                          : "cursor-default"
                      }`}
                    >
                      <span
                        className={`w-11 h-11 rounded-full flex items-center justify-center text-[13px] font-bold border-2 transition-colors ${
                          isCompleted
                            ? "bg-[#C9A063] text-white border-[#C9A063]"
                            : isCurrent
                              ? "bg-[#C9A063] text-white border-[#C9A063] ring-2 ring-[#C9A063]/25"
                              : "bg-white text-gray-400 border-gray-300"
                        }`}
                      >
                        {isCompleted ? <CheckCircle className="w-4 h-4" /> : step.id}
                      </span>
                      <span
                        className={`text-[11px] font-semibold leading-tight text-center truncate w-full px-0.5 ${
                          isCurrent || isCompleted ? "text-[#C9A063]" : "text-gray-400"
                        }`}
                      >
                        {step.title.split(" ")[0]}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="text-center">
                <h3 className="text-[15px] font-semibold text-gray-900">{steps[currentStep - 1].title}</h3>
                <p className="text-[12px] text-gray-500">{steps[currentStep - 1].description}</p>
              </div>
            </div>
          </div>

          {/* Main Content */}
          <div className={`grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-6 lg:gap-8 ${currentStep === 1 ? "lg:items-stretch" : "lg:items-start"}`}>
            
            {/* Form Section */}
            <div className={`lg:col-span-2 ${currentStep === 1 ? "flex" : ""}`}>
              <div className="bg-white rounded-xl sm:rounded-2xl shadow-sm border border-gray-200/80 overflow-visible w-full h-fit">
                {currentStep === 1 ? (
                  <div className="px-3.5 sm:px-4 pt-3.5 sm:pt-4 pb-0">
                    <div className="mb-3">
                      <p className="text-[11px] sm:text-[12px] font-semibold tracking-[0.12em] uppercase text-[#C9A063] mb-0.5">
                        Step 1
                      </p>
                      <h2 className="text-base sm:text-lg font-semibold text-gray-900 tracking-tight leading-tight">
                        {isParcel ? "Parcel Details" : "Ride Details"}
                      </h2>
                    </div>

                    <div
                      className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-gray-100 border border-gray-200/70"
                      role="tablist"
                      aria-label="Booking mode"
                    >
                      <button
                        type="button"
                        role="tab"
                        aria-selected={bookingMode === "distance" && !isParcel}
                        onClick={() => {
                          setBookingMode("distance");
                          setServiceType("Point-to-Point transportation");
                          setDropoffLocation("");
                          setRouteRolesReversed(false);
                          setTransferType("oneWay");
                          setReturnDateTime(null);
                          setReturnDropoffLocation("");
                        }}
                        className={`min-h-11 px-1.5 sm:px-2 py-2 rounded-lg text-[11px] sm:text-[12px] font-semibold tracking-wide transition-all duration-200 ${
                          bookingMode === "distance" && !isParcel
                            ? "bg-gray-900 text-white shadow-sm"
                            : "text-gray-600 hover:text-gray-900"
                        }`}
                      >
                        Distance
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={bookingMode === "hourly"}
                        onClick={() => {
                          setBookingMode("hourly");
                          setServiceType("Hourly ride");
                          setDropoffLocation("");
                          setRouteRolesReversed(false);
                          setTransferType("oneWay");
                          setReturnDateTime(null);
                          setReturnDropoffLocation("");
                        }}
                        className={`min-h-11 px-1.5 sm:px-2 py-2 rounded-lg text-[11px] sm:text-[12px] font-semibold tracking-wide transition-all duration-200 ${
                          bookingMode === "hourly"
                            ? "bg-gray-900 text-white shadow-sm"
                            : "text-gray-600 hover:text-gray-900"
                        }`}
                      >
                        Hourly
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={isParcel}
                        onClick={() => {
                          setBookingMode("distance");
                          setServiceType(PARCEL_SERVICE_TYPE);
                          setAdultsCount(1);
                          setChildrenCount(0);
                          setChildSeatCount(0);
                          setMeetGreet(false);
                          setBouquetFlowers(false);
                          setRouteRolesReversed(false);
                          setTransferType("oneWay");
                          setReturnDateTime(null);
                          setReturnDropoffLocation("");
                        }}
                        className={`min-h-11 px-1.5 sm:px-2 py-2 rounded-lg text-[11px] sm:text-[12px] font-semibold tracking-wide transition-all duration-200 ${
                          isParcel
                            ? "bg-gray-900 text-white shadow-sm"
                            : "text-gray-600 hover:text-gray-900"
                        }`}
                      >
                        Parcel
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="px-3.5 sm:px-4 pt-3.5 sm:pt-4 pb-0">
                    <div className="mb-1">
                      <p className="text-[11px] sm:text-[12px] font-semibold tracking-[0.12em] uppercase text-[#C9A063] mb-0.5">
                        Step {currentStep}
                      </p>
                      <h2 className="text-base sm:text-lg font-semibold text-gray-900 tracking-tight leading-tight">
                        {steps[currentStep - 1].title}
                      </h2>
                      <p className="text-[12px] text-gray-500 mt-0.5">
                        {steps[currentStep - 1].description}
                        {currentStep === 2
                          ? ` · ${filteredVehicles.length} option${filteredVehicles.length === 1 ? "" : "s"}`
                          : ""}
                      </p>
                    </div>
                  </div>
                )}

                <div className="p-3.5 sm:p-4 bg-white">
                  {/* Step 1: Ride Details */}
                  {currentStep === 1 && (
                    <div className="space-y-2.5">
                      {/* Trip Route — addresses stay in slots; titles animate swap */}
                      <div
                        className={`relative rounded-xl border border-gray-200 divide-y divide-gray-100 ${
                          bookingMode === "distance" ? "overflow-visible" : "overflow-hidden"
                        }`}
                      >
                        {(() => {
                          const topValue = routeRolesReversed ? dropoffLocation : pickupLocation;
                          const bottomValue = routeRolesReversed ? pickupLocation : dropoffLocation;
                          const setTopValue = (val: string) => {
                            if (routeRolesReversed) setDropoffLocation(val);
                            else setPickupLocation(val);
                          };
                          const setBottomValue = (val: string) => {
                            if (routeRolesReversed) setPickupLocation(val);
                            else setDropoffLocation(val);
                          };
                          const labelSlide =
                            "transition-transform duration-[420ms] ease-[cubic-bezier(0.22,1,0.36,1)] will-change-transform";
                          const getLocationBtn = (
                            <button
                              type="button"
                              onClick={handleGetMyLocation}
                              disabled={locating}
                              className="inline-flex items-center gap-1.5 min-h-9 px-2 rounded-md text-[12px] font-semibold text-[#7A5A22] hover:text-[#5E4418] hover:bg-[#C9A063]/10 disabled:opacity-60 transition-colors whitespace-nowrap"
                              title="Use your current location"
                            >
                              {locating ? (
                                <Loader2 className="w-3 h-3 animate-spin" strokeWidth={2.5} />
                              ) : (
                                <LocateFixed className="w-3 h-3" strokeWidth={2.5} />
                              )}
                              {locating ? "Locating…" : "Get my location"}
                            </button>
                          );
                          const pickupLabelRow = (
                            <div className="h-8 flex items-center gap-2 flex-wrap">
                              <span className="w-3.5 h-3.5 rounded-full border-2 border-[#C9A063] shrink-0" aria-hidden />
                              <span className="text-[11px] sm:text-[12px] font-semibold text-[#C9A063] uppercase tracking-wider">
                                Pickup
                              </span>
                              {getLocationBtn}
                            </div>
                          );
                          const dropoffLabelRow = (
                            <div className="h-8 flex items-center gap-2">
                              <MapPin className="w-3.5 h-3.5 text-[#C9A063] shrink-0" strokeWidth={2} />
                              <span className="text-[11px] sm:text-[12px] font-semibold text-[#C9A063] uppercase tracking-wider">
                                Drop-off
                              </span>
                            </div>
                          );

                          return (
                            <>
                              <div className={`px-3 py-2.5 bg-white rounded-t-xl ${bookingMode === "distance" ? "pr-14" : ""}`}>
                                {bookingMode === "distance" ? (
                                  <div className="relative h-8 mb-1 overflow-hidden">
                                    <div
                                      className={labelSlide}
                                      style={{
                                        transform: routeRolesReversed
                                          ? "translateY(-2rem)"
                                          : "translateY(0)",
                                      }}
                                    >
                                      {pickupLabelRow}
                                      {dropoffLabelRow}
                                    </div>
                                  </div>
                                ) : (
                                  <div className="mb-1">{pickupLabelRow}</div>
                                )}
                                <PlacesAutocomplete
                                  value={topValue}
                                  onChange={(val) => {
                                    setTopValue(val);
                                    setStepError("");
                                    if (locationError) setLocationError(null);
                                  }}
                                  placeholder={
                                    routeRolesReversed && bookingMode === "distance"
                                      ? "Destination address"
                                      : "Address or airport code (e.g. YYZ)"
                                  }
                                  className="w-full min-h-11 py-2.5 bg-transparent text-base text-gray-900 placeholder-gray-400 focus:outline-none"
                                />
                                {locationError && !routeRolesReversed && (
                                  <p className="text-[10px] text-red-500 mt-1 leading-tight">{locationError}</p>
                                )}
                              </div>

                              {bookingMode === "distance" && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      // Swap roles + values together so typed addresses stay in the same slots;
                                      // only Pickup / Drop-off titles slide.
                                      setPickupLocation(dropoffLocation);
                                      setDropoffLocation(pickupLocation);
                                      setRouteRolesReversed((r) => !r);
                                      setRouteSwapSpin((n) => n + 1);
                                      setStepError("");
                                      if (locationError) setLocationError(null);
                                    }}
                                    className="absolute right-3 top-1/2 z-20 -translate-y-1/2 w-10 h-10 rounded-full border border-gray-200 bg-white shadow-md text-gray-800 hover:border-[#C9A063]/50 hover:text-[#C9A063] hover:bg-[#C9A063]/5 active:scale-95 flex items-center justify-center"
                                    aria-label="Swap pickup and drop-off titles"
                                    title="Swap pickup and drop-off"
                                  >
                                    <ArrowUpDown
                                      className="w-4 h-4 transition-transform duration-[420ms] ease-[cubic-bezier(0.22,1,0.36,1)]"
                                      style={{ transform: `rotate(${routeSwapSpin * 180}deg)` }}
                                      strokeWidth={2.25}
                                    />
                                  </button>
                                  <div className="px-3 py-2.5 pr-14 bg-white rounded-b-xl">
                                    <div className="relative h-8 mb-1 overflow-hidden">
                                      <div
                                        className={labelSlide}
                                        style={{
                                          transform: routeRolesReversed
                                            ? "translateY(-2rem)"
                                            : "translateY(0)",
                                        }}
                                      >
                                        {dropoffLabelRow}
                                        {pickupLabelRow}
                                      </div>
                                    </div>
                                    <PlacesAutocomplete
                                      value={bottomValue}
                                      onChange={(val) => {
                                        setBottomValue(val);
                                        setStepError("");
                                      }}
                                      placeholder={
                                        routeRolesReversed
                                          ? "Address or airport code (e.g. YYZ)"
                                          : "Destination address"
                                      }
                                      className="w-full min-h-11 py-2.5 bg-transparent text-base text-gray-900 placeholder-gray-400 focus:outline-none"
                                    />
                                    {locationError && routeRolesReversed && (
                                      <p className="text-[10px] text-red-500 mt-1 leading-tight">{locationError}</p>
                                    )}
                                  </div>
                                </>
                              )}

                              {bookingMode === "hourly" && (
                                <div className="px-3 py-2.5 bg-white">
                                  <div className="flex items-center gap-2 mb-1">
                                    <Clock className="w-3.5 h-3.5 text-[#C9A063] shrink-0" strokeWidth={2} />
                                    <label className="text-[11px] sm:text-[12px] font-semibold text-[#C9A063] uppercase tracking-wider">Duration (Hours)</label>
                                  </div>
                                  <select
                                    value={hourlyDuration}
                                    onChange={(e) => setHourlyDuration(parseInt(e.target.value))}
                                    className="w-full min-h-11 py-2.5 bg-transparent text-base text-gray-900 focus:outline-none"
                                  >
                                    {APP_HOURLY_DURATIONS.map((h) => (
                                      <option key={h} value={h}>{h} hours</option>
                                    ))}
                                  </select>
                                </div>
                              )}
                            </>
                          );
                        })()}
                      </div>

                      {stops.map((stop, index) => (
                        <div key={index} className="rounded-xl border border-gray-200 bg-white px-3 py-2.5">
                          <label className="block text-[11px] sm:text-[12px] font-semibold text-gray-500 uppercase tracking-wider mb-1">Stop {index + 1}</label>
                          <div className="flex items-center gap-2">
                            <div className="flex-1">
                              <PlacesAutocomplete
                                value={stop}
                                onChange={(val) => {
                                  const newStops = [...stops];
                                  newStops[index] = val;
                                  setStops(newStops);
                                }}
                                placeholder="Stop address"
                                className="w-full min-h-11 py-2.5 bg-transparent text-base text-gray-900 placeholder-gray-400 focus:outline-none"
                              />
                            </div>
                            <button
                              type="button"
                              onClick={() => setStops(stops.filter((_, i) => i !== index))}
                              className="w-11 h-11 shrink-0 rounded-lg text-gray-400 hover:text-gray-700 hover:bg-gray-100 active:bg-gray-100 transition-colors flex items-center justify-center"
                              aria-label={`Remove stop ${index + 1}`}
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      ))}

                      <button
                        type="button"
                        onClick={() => setStops([...stops, ""])}
                        className="inline-flex items-center justify-center gap-1.5 min-h-11 px-3 rounded-lg text-[#C9A063] hover:text-[#B8935A] hover:bg-[#C9A063]/10 text-[13px] font-semibold transition-colors"
                      >
                        <Plus className="w-4 h-4" strokeWidth={2.5} />
                        Add Stop
                      </button>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div>
                          <label className="block text-[11px] sm:text-[12px] font-semibold text-gray-500 uppercase tracking-wider mb-1">Pick-up Time</label>
                          <div className="relative reservation-datepicker">
                            <DatePicker
                              selected={pickupDateTime}
                              onChange={(date: Date | null) => {
                                if (!date) {
                                  setPickupDateTime(null);
                                  setStepError("");
                                  return;
                                }
                                const now = new Date();
                                const next =
                                  date.toDateString() === now.toDateString() &&
                                  date.getTime() < now.getTime()
                                    ? now
                                    : date;
                                setPickupDateTime(next);
                                setStepError("");
                              }}
                              showTimeSelect
                              timeIntervals={15}
                              timeCaption="Time"
                              dateFormat="MMM d, yyyy  h:mm aa"
                              timeFormat="h:mm aa"
                              minDate={new Date()}
                              minTime={
                                !pickupDateTime ||
                                pickupDateTime.toDateString() === new Date().toDateString()
                                  ? new Date()
                                  : new Date(new Date().setHours(0, 0, 0, 0))
                              }
                              maxTime={new Date(new Date().setHours(23, 45, 0, 0))}
                              placeholderText="Select date & time"
                              className="w-full min-h-11 px-3 py-2.5 pr-9 border border-gray-200 rounded-lg text-base text-gray-900 bg-white focus:outline-none focus:ring-2 focus:ring-[#C9A063]/20 focus:border-[#C9A063] transition-all duration-200"
                              withPortal
                              required
                            />
                            <div className="absolute inset-y-0 right-0 pr-2.5 flex items-center pointer-events-none">
                              <Clock className="w-3.5 h-3.5 text-gray-400" strokeWidth={1.75} />
                            </div>
                          </div>
                        </div>

                        <div>
                          <label className="block text-[11px] sm:text-[12px] font-semibold text-gray-500 uppercase tracking-wider mb-1">
                            {isParcel ? "Service" : "Passengers"}
                          </label>
                          {isParcel ? (
                            <div className="flex items-center px-3 py-2 border border-[#C9A063]/35 rounded-lg bg-[#C9A063]/8 min-h-11">
                              <span className="text-[13px] font-semibold text-[#8B6914]">Parcel Delivery</span>
                            </div>
                          ) : (
                          <div className="flex items-center justify-between px-3 py-1.5 border border-gray-200 rounded-lg bg-white min-h-11">
                            <span className="text-[13px] font-semibold text-gray-900 tabular-nums">{passengersCount}</span>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => { setAdultsCount((p) => Math.max(1, p - 1)); }}
                                disabled={passengersCount <= 1}
                                className="w-11 h-11 rounded-lg border border-gray-200 bg-gray-50 text-gray-700 hover:border-[#C9A063]/50 hover:text-[#C9A063] disabled:opacity-40 disabled:cursor-not-allowed transition-colors flex items-center justify-center text-base leading-none"
                                aria-label="Decrease"
                              >
                                −
                              </button>
                              <button
                                type="button"
                                onClick={() => { setAdultsCount((p) => Math.min(50, p + 1)); }}
                                disabled={passengersCount >= 50}
                                className="w-11 h-11 rounded-lg border border-gray-200 bg-gray-50 text-gray-700 hover:border-[#C9A063]/50 hover:text-[#C9A063] disabled:opacity-40 disabled:cursor-not-allowed transition-colors flex items-center justify-center text-base leading-none"
                                aria-label="Increase"
                              >
                                +
                              </button>
                            </div>
                          </div>
                          )}
                        </div>
                      </div>

                      {bookingMode === "distance" && !isParcel && (
                        <div className="rounded-xl border border-gray-200 bg-white overflow-hidden">
                          <div className="flex items-center justify-between gap-3 px-3 py-3 border-b border-gray-100">
                            <div>
                              <p className="text-[13px] font-semibold text-gray-900">Return Trip</p>
                              <p className="text-[11px] text-gray-500 mt-0.5">
                                Book the reverse leg with return date &amp; time
                              </p>
                            </div>
                            <button
                              type="button"
                              role="switch"
                              aria-checked={isReturnTrip}
                              aria-label="Enable return trip"
                              onClick={() => {
                                if (isReturnTrip) {
                                  setTransferType("oneWay");
                                  setReturnDateTime(null);
                                  setReturnDropoffLocation("");
                                } else {
                                  setTransferType("return");
                                  setReturnDropoffLocation(pickupLocation);
                                }
                                setStepError("");
                              }}
                              className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C9A063]/40 ${
                                isReturnTrip ? "bg-gray-900" : "bg-gray-300"
                              }`}
                            >
                              <span
                                className={`inline-block h-5 w-5 rounded-full bg-white shadow-sm transition-transform duration-200 ${
                                  isReturnTrip ? "translate-x-6" : "translate-x-1"
                                }`}
                              />
                            </button>
                          </div>

                          {isReturnTrip && (
                            <div className="p-3 space-y-3">
                              <div className="flex items-center gap-3">
                                <button
                                  type="button"
                                  role="switch"
                                  aria-checked={returnSamePickup}
                                  aria-label="Return to the same pickup location"
                                  onClick={() => {
                                    if (returnSamePickup) {
                                      setTransferType("returnNewRide");
                                      setReturnDropoffLocation(pickupLocation || returnDropoffLocation);
                                    } else {
                                      setTransferType("return");
                                      setReturnDropoffLocation(pickupLocation);
                                    }
                                    setStepError("");
                                  }}
                                  className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C9A063]/40 ${
                                    returnSamePickup ? "bg-gray-900" : "bg-gray-300"
                                  }`}
                                >
                                  <span
                                    className={`inline-block h-5 w-5 rounded-full bg-white shadow-sm transition-transform duration-200 ${
                                      returnSamePickup ? "translate-x-6" : "translate-x-1"
                                    }`}
                                  />
                                </button>
                                <span className="text-[13px] font-medium text-gray-800">
                                  Return to the same pickup location
                                </span>
                              </div>

                              <div className="rounded-xl border border-gray-200 overflow-hidden divide-y divide-gray-100">
                                <div className="px-3 py-2.5 bg-gray-50">
                                  <div className="flex items-center gap-2 mb-1">
                                    <MapPin className="w-3.5 h-3.5 text-[#C9A063] shrink-0" strokeWidth={2} />
                                    <label className="text-[11px] sm:text-[12px] font-semibold text-[#C9A063] uppercase tracking-wider">
                                      Return Pickup
                                    </label>
                                  </div>
                                  <p className="text-base text-gray-900 leading-snug break-words min-h-11 py-2.5">
                                    {dropoffLocation.trim() || "— set drop-off above —"}
                                  </p>
                                </div>
                                <div className="px-3 py-2.5 bg-white">
                                  <div className="flex items-center gap-2 mb-1">
                                    <MapPin className="w-3.5 h-3.5 text-[#C9A063] shrink-0" strokeWidth={2} />
                                    <label className="text-[11px] sm:text-[12px] font-semibold text-[#C9A063] uppercase tracking-wider">
                                      Return Drop-off
                                    </label>
                                  </div>
                                  {returnSamePickup ? (
                                    <p className="text-base text-gray-900 leading-snug break-words min-h-11 py-2.5">
                                      {pickupLocation.trim() || "— set pickup above —"}
                                    </p>
                                  ) : (
                                    <PlacesAutocomplete
                                      value={returnDropoffLocation}
                                      onChange={(val) => {
                                        setReturnDropoffLocation(val);
                                        setStepError("");
                                      }}
                                      placeholder="Return destination address"
                                      className="w-full min-h-11 py-2.5 bg-transparent text-base text-gray-900 placeholder-gray-400 focus:outline-none"
                                    />
                                  )}
                                </div>
                              </div>

                              <div>
                                <label className="block text-[11px] sm:text-[12px] font-semibold text-gray-500 uppercase tracking-wider mb-1">
                                  Return Date &amp; Time
                                </label>
                                <div className="relative reservation-datepicker">
                                  <DatePicker
                                    selected={returnDateTime}
                                    onChange={(date: Date | null) => {
                                      if (!date) {
                                        setReturnDateTime(null);
                                        setStepError("");
                                        return;
                                      }
                                      const min =
                                        pickupDateTime && date.getTime() <= pickupDateTime.getTime()
                                          ? new Date(pickupDateTime.getTime() + 15 * 60_000)
                                          : date;
                                      setReturnDateTime(min);
                                      setStepError("");
                                    }}
                                    showTimeSelect
                                    timeIntervals={15}
                                    timeCaption="Time"
                                    dateFormat="MMM d, yyyy  h:mm aa"
                                    timeFormat="h:mm aa"
                                    minDate={pickupDateTime || new Date()}
                                    minTime={
                                      pickupDateTime &&
                                      returnDateTime &&
                                      returnDateTime.toDateString() === pickupDateTime.toDateString()
                                        ? pickupDateTime
                                        : !returnDateTime ||
                                            returnDateTime.toDateString() === new Date().toDateString()
                                          ? new Date()
                                          : new Date(new Date().setHours(0, 0, 0, 0))
                                    }
                                    maxTime={new Date(new Date().setHours(23, 45, 0, 0))}
                                    placeholderText="Return Date & Time"
                                    className="w-full min-h-11 px-3 py-2.5 pr-9 border border-gray-200 rounded-lg text-base text-gray-900 bg-white focus:outline-none focus:ring-2 focus:ring-[#C9A063]/20 focus:border-[#C9A063] transition-all duration-200"
                                    withPortal
                                  />
                                  <div className="absolute inset-y-0 right-0 pr-2.5 flex items-center pointer-events-none">
                                    <Clock className="w-3.5 h-3.5 text-gray-400" strokeWidth={1.75} />
                                  </div>
                                </div>
                              </div>
                            </div>
                          )}
                        </div>
                      )}

                      {isParcel && (
                        <div className="rounded-xl border border-gray-200 p-3 space-y-2.5 bg-white">
                          <p className="text-[11px] sm:text-[12px] font-semibold text-[#C9A063] uppercase tracking-wider">Recipient</p>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            <div>
                              <label className="block text-[11px] sm:text-[12px] font-semibold text-gray-500 uppercase tracking-wider mb-1">Name</label>
                              <input
                                type="text"
                                value={recipientName}
                                onChange={(e) => { setRecipientName(e.target.value); setStepError(""); }}
                                placeholder="Who receives the parcel?"
                                className="w-full min-h-11 px-3 py-2.5 border border-gray-200 rounded-lg text-base text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-[#C9A063]/20 focus:border-[#C9A063] transition-all"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] sm:text-[12px] font-semibold text-gray-500 uppercase tracking-wider mb-1">Phone</label>
                              <input
                                type="tel"
                                value={recipientPhone}
                                onChange={(e) => { setRecipientPhone(cleanPhoneInput(e.target.value)); setStepError(""); }}
                                placeholder="Recipient phone"
                                className="w-full min-h-11 px-3 py-2.5 border border-gray-200 rounded-lg text-base text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-[#C9A063]/20 focus:border-[#C9A063] transition-all"
                              />
                            </div>
                          </div>
                          <div>
                            <label className="block text-[11px] sm:text-[12px] font-semibold text-gray-500 uppercase tracking-wider mb-1">
                              Parcel weight
                            </label>
                            <div className="flex gap-2">
                              <input
                                type="number"
                                inputMode="decimal"
                                min="0"
                                step="0.1"
                                value={parcelWeight}
                                onChange={(e) => setParcelWeight(e.target.value)}
                                placeholder="e.g. 2.5"
                                className="flex-1 min-h-11 px-3 py-2.5 border border-gray-200 rounded-lg text-base text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-[#C9A063]/20 focus:border-[#C9A063] transition-all"
                              />
                              <span className="inline-flex items-center justify-center min-w-[52px] px-3 rounded-lg border border-gray-200 bg-gray-50 text-[12px] font-bold text-gray-500 tracking-wide">
                                kg
                              </span>
                            </div>
                            <p className="mt-1 text-[11px] text-gray-400">Approximate weight helps the chauffeur prepare</p>
                          </div>
                          <div>
                            <label className="block text-[11px] sm:text-[12px] font-semibold text-gray-500 uppercase tracking-wider mb-1">Package note</label>
                            <input
                              type="text"
                              value={parcelNote}
                              onChange={(e) => setParcelNote(e.target.value)}
                              placeholder="e.g. Small box, fragile"
                              className="w-full min-h-11 px-3 py-2.5 border border-gray-200 rounded-lg text-base text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-[#C9A063]/20 focus:border-[#C9A063] transition-all"
                            />
                          </div>
                        </div>
                      )}

                    </div>
                  )}

                  {/* Step 2: Extra Options → Select Vehicle */}
                  {currentStep === 2 && (
                    <div className="space-y-3">
                      {/* Extra Options — above vehicle list */}
                      <div className="bg-white rounded-xl border border-gray-200/60 overflow-hidden">
                        <button
                          type="button"
                          onClick={() => setExtraOptionsOpen(!extraOptionsOpen)}
                          className="w-full min-h-12 px-4 py-3 flex items-center justify-between hover:bg-gray-50 active:bg-gray-50 transition-colors"
                        >
                          <div className="flex items-center gap-3">
                            <div className="w-7 h-7 rounded-lg bg-[#C9A063]/10 flex items-center justify-center">
                              <Plus className="w-3.5 h-3.5 text-[#C9A063]" />
                            </div>
                            <div className="text-left">
                              <span className="block text-[13px] font-semibold text-gray-900">Extra Options</span>
                              <span className="block text-[11px] text-gray-500">Add extras to your ride</span>
                            </div>
                          </div>
                          <ChevronDown className={`w-4 h-4 text-gray-400 transition-transform duration-300 ${extraOptionsOpen ? "rotate-180" : ""}`} />
                        </button>
                        
                        {extraOptionsOpen && (
                          <div className="border-t border-gray-100 divide-y divide-gray-100">
                            {/* 407 ETR */}
                            <div className="px-4 py-3 flex items-center justify-between">
                              <div>
                                <span className="block text-[14px] font-medium text-gray-900">407 ETR</span>
                                <span className="block text-[12px] text-gray-500">Highway 407 Express Toll Route</span>
                              </div>
                              <button
                                type="button"
                                onClick={() => setEtr407(!etr407)}
                                aria-pressed={etr407}
                                aria-label="Toggle 407 ETR"
                                className="p-2 -m-2 flex items-center justify-center"
                              >
                                <span
                                  className={`relative block w-12 h-7 rounded-full transition-colors duration-300 ${etr407 ? "bg-[#C9A063]" : "bg-gray-300"}`}
                                >
                                  <span
                                    className={`absolute top-0.5 left-0.5 w-6 h-6 bg-white rounded-full shadow transition-transform duration-300 ${etr407 ? "translate-x-5" : "translate-x-0"}`}
                                  />
                                </span>
                              </button>
                            </div>
                            
                            {/* Child Seat */}
                            {!isParcel && (
                            <div className="px-4 py-3">
                              <div className="flex items-center justify-between">
                                <div>
                                  <span className="block text-[14px] font-medium text-gray-900">Child Seat</span>
                                  <span className="block text-[12px] text-gray-500">${pricingConfig.childSeat.toFixed(0)} per seat</span>
                                </div>
                                <div className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => setChildSeatCount(Math.max(0, childSeatCount - 1))}
                                    className="w-11 h-11 rounded-full border border-gray-300 flex items-center justify-center text-gray-600 hover:border-[#C9A063] hover:text-[#C9A063] transition-colors"
                                    aria-label="Decrease child seats"
                                  >
                                    <Minus className="w-4 h-4" />
                                  </button>
                                  <span className="text-[14px] font-semibold text-gray-900 w-6 text-center tabular-nums">{childSeatCount}</span>
                                  <button
                                    type="button"
                                    onClick={() => setChildSeatCount(childSeatCount + 1)}
                                    className="w-11 h-11 rounded-full border border-gray-300 flex items-center justify-center text-gray-600 hover:border-[#C9A063] hover:text-[#C9A063] transition-colors"
                                    aria-label="Increase child seats"
                                  >
                                    <Plus className="w-4 h-4" />
                                  </button>
                                </div>
                              </div>
                              {childSeatCount > 0 && (
                                <div className="mt-2">
                                  <input
                                    type="text"
                                    placeholder="Type (e.g., Infant, Toddler, Booster)"
                                    value={childSeatType}
                                    onChange={(e) => setChildSeatType(e.target.value)}
                                    className="w-full min-h-11 px-3 py-2.5 bg-gray-50 border border-gray-200 rounded-lg text-base text-gray-900 placeholder-gray-400 focus:outline-none focus:border-[#C9A063] transition-all"
                                  />
                                </div>
                              )}
                            </div>
                            )}
                            
                            {/* Meet & Greet */}
                            {!isParcel && (
                            <div className="px-4 py-3 flex items-center justify-between">
                              <div>
                                <span className="block text-[14px] font-medium text-gray-900">Meet & Greet</span>
                                <span className="block text-[12px] text-gray-500">Personal airport assistance <span className="text-[#C9A063] font-semibold">+${pricingConfig.meetGreet.toFixed(0)}</span></span>
                              </div>
                              <button
                                type="button"
                                onClick={() => setMeetGreet(!meetGreet)}
                                aria-pressed={meetGreet}
                                aria-label="Toggle Meet & Greet"
                                className="p-2 -m-2 flex items-center justify-center"
                              >
                                <span
                                  className={`relative block w-12 h-7 rounded-full transition-colors duration-300 ${meetGreet ? "bg-[#C9A063]" : "bg-gray-300"}`}
                                >
                                  <span
                                    className={`absolute top-0.5 left-0.5 w-6 h-6 bg-white rounded-full shadow transition-transform duration-300 ${meetGreet ? "translate-x-5" : "translate-x-0"}`}
                                  />
                                </span>
                              </button>
                            </div>
                            )}
                            
                            {/* Bouquet of Flowers */}
                            {!isParcel && (
                            <div className="px-4 py-3 flex items-center justify-between">
                              <div>
                                <span className="block text-[14px] font-medium text-gray-900">Bouquet of Flowers</span>
                                <span className="block text-[12px] text-gray-500">Fresh flowers for your ride <span className="text-[#C9A063] font-semibold">+${pricingConfig.bouquet.toFixed(0)}</span></span>
                              </div>
                              <button
                                type="button"
                                onClick={() => setBouquetFlowers(!bouquetFlowers)}
                                aria-pressed={bouquetFlowers}
                                aria-label="Toggle Bouquet of Flowers"
                                className="p-2 -m-2 flex items-center justify-center"
                              >
                                <span
                                  className={`relative block w-12 h-7 rounded-full transition-colors duration-300 ${bouquetFlowers ? "bg-[#C9A063]" : "bg-gray-300"}`}
                                >
                                  <span
                                    className={`absolute top-0.5 left-0.5 w-6 h-6 bg-white rounded-full shadow transition-transform duration-300 ${bouquetFlowers ? "translate-x-5" : "translate-x-0"}`}
                                  />
                                </span>
                              </button>
                            </div>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Select Vehicle */}
                      <div>
                        <p className="text-[11px] sm:text-[12px] font-semibold text-gray-500 uppercase tracking-wider mb-2 px-0.5">
                          Select Vehicle
                        </p>
                        {/* Category filters — horizontal scroll on mobile */}
                        <div className="-mx-1 mb-3">
                          <div className="flex gap-1.5 overflow-x-auto px-1 pb-1 touch-pan-x [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                            {(["All", ...vehicleCategories] as const).map((cat) => {
                              const isActive = vehicleCategoryFilter === cat;
                              const count =
                                cat === "All"
                                  ? availableVehicles.length
                                  : availableVehicles.filter((v) => v.category === cat).length;
                              return (
                                <button
                                  key={cat}
                                  type="button"
                                  onClick={() => setVehicleCategoryFilter(cat)}
                                  className={`flex-shrink-0 min-h-11 px-3.5 py-2 rounded-full text-[13px] font-semibold transition-colors whitespace-nowrap ${
                                    isActive
                                      ? "bg-[#1C1C1E] text-white"
                                      : "bg-white border border-gray-200 text-gray-600 active:bg-gray-50"
                                  }`}
                                >
                                  {cat}
                                  <span className={`ml-1.5 ${isActive ? "text-white/60" : "text-gray-400"}`}>
                                    {count}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        {/* Vehicle rows — image | name+price | select+capacity */}
                        <div className="bg-white rounded-xl border border-gray-200/70 overflow-hidden divide-y divide-gray-200">
                          {filteredVehicles.length === 0 ? (
                            <div className="px-4 py-8 text-center text-[13px] text-gray-500">
                              No vehicles match this filter for your passenger count.
                            </div>
                          ) : (
                            filteredVehicles.map((vehicle) => {
                              const isSelected = selectedVehicle === vehicle.id;
                              const passengers =
                                parseInt(vehicle.seating.match(/(\d+)/)?.[1] || "3", 10) || 3;
                              const luggage =
                                parseInt(vehicle.luggage.match(/(\d+)/)?.[1] || "2", 10) || 2;
                              const imageSrc =
                                (vehicle as FleetVehicle & { imageUrl?: string }).imageUrl ||
                                vehicle.image;

                              return (
                                <div
                                  key={vehicle.id}
                                  className={`flex max-[379px]:flex-col min-[380px]:flex-row items-stretch min-[380px]:items-center gap-3 sm:gap-4 px-3 py-3.5 sm:px-4 sm:py-4 transition-colors ${
                                    isSelected ? "bg-[#C9A063]/[0.06]" : "bg-white"
                                  }`}
                                >
                                  <div className="flex items-center gap-3 min-w-0 flex-1">
                                  <div className="w-[88px] sm:w-[120px] h-[56px] sm:h-[72px] flex-shrink-0 flex items-center justify-center">
                                    {/* eslint-disable-next-line @next/next/no-img-element */}
                                    <img
                                      src={imageSrc}
                                      alt={vehicle.name}
                                      className="max-w-full max-h-full object-contain"
                                    />
                                  </div>

                                  <div className="flex-1 min-w-0">
                                    <h4 className="text-[14px] sm:text-[15px] font-medium text-gray-800 leading-snug">
                                      {vehicle.name}
                                    </h4>
                                    {(() => {
                                      const fare = getVehicleRideFare(vehicle);
                                      return (
                                        <p className="mt-0.5 text-[20px] sm:text-[22px] font-bold text-[#4A2C5A] tabular-nums leading-tight">
                                          {fare != null
                                            ? `CAD${fare.toFixed(2)}`
                                            : "—"}
                                        </p>
                                      );
                                    })()}
                                  </div>
                                  </div>

                                  <div className="flex-shrink-0 flex flex-row min-[380px]:flex-col items-center min-[380px]:items-end justify-between gap-2 max-[379px]:w-full pl-[100px] min-[380px]:pl-0">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setSelectedVehicle(vehicle.id);
                                        setStepError("");
                                        setCurrentStep(3);
                                        scrollToFormTop();
                                      }}
                                      className={`min-h-11 px-5 py-2 rounded-full text-[13px] font-semibold uppercase tracking-wide transition-colors max-[379px]:flex-1 ${
                                        isSelected
                                          ? "bg-gray-900 text-white"
                                          : "bg-gray-200/90 text-gray-600 active:bg-gray-300"
                                      }`}
                                    >
                                      {isSelected ? "Selected" : "Select"}
                                    </button>
                                    <div className="flex items-center gap-3 text-gray-500">
                                      <span className="inline-flex items-center gap-1">
                                        <Users className="w-3.5 h-3.5" strokeWidth={1.75} />
                                        <span className="w-5 h-5 rounded-full bg-gray-100 text-[10px] font-semibold text-gray-600 flex items-center justify-center tabular-nums">
                                          {passengers}
                                        </span>
                                      </span>
                                      <span className="inline-flex items-center gap-1">
                                        <Briefcase className="w-3.5 h-3.5" strokeWidth={1.75} />
                                        <span className="w-5 h-5 rounded-full bg-gray-100 text-[10px] font-semibold text-gray-600 flex items-center justify-center tabular-nums">
                                          {luggage}
                                        </span>
                                      </span>
                                    </div>
                                  </div>
                                </div>
                              );
                            })
                          )}
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Step 3: Contact Information */}
                  {currentStep === 3 && (
                    <div className="space-y-3">
                      {passengerSession?.customer ? (
                        <div className="rounded-xl border border-[#C9A063]/35 bg-[#C9A063]/10 px-4 py-3 text-[13px] text-gray-800">
                          <p className="font-semibold text-gray-900">
                            Signed in as {passengerSession.customer.firstName}{" "}
                            {passengerSession.customer.lastName}
                          </p>
                          <p className="mt-0.5 text-gray-600">
                            This ride will appear in{" "}
                            <Link href="/account/rides" className="font-semibold text-[#8B6914] underline underline-offset-2">
                              My rides
                            </Link>{" "}
                            for your SARJ account.
                          </p>
                        </div>
                      ) : passengerSession === null ? (
                        <div className="rounded-xl border border-gray-200 bg-gray-50 px-4 py-3 text-[13px] text-gray-700">
                          Have an account?{" "}
                          <Link
                            href={loginNextHref}
                            className="font-semibold text-[#8B6914] underline underline-offset-2"
                          >
                            Sign in for faster checkout
                          </Link>
                        </div>
                      ) : null}
                      {accountBlockMessage ? (
                        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-[13px] text-amber-900">
                          {accountBlockMessage}
                        </div>
                      ) : null}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div>
                          <label className="block text-[11px] sm:text-[12px] font-semibold text-gray-500 uppercase tracking-wider mb-1">
                            First Name *
                          </label>
                          <div className="relative">
                            <User className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[#C9A063]" strokeWidth={2} />
                            <input
                              type="text"
                              required
                              placeholder="John"
                              value={firstName}
                              onChange={(e) => { setFirstName(e.target.value); setStepError(""); }}
                              className="w-full min-h-11 pl-9 pr-3 py-2.5 border border-gray-200 rounded-lg text-base text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-[#C9A063]/20 focus:border-[#C9A063] transition-all"
                            />
                          </div>
                        </div>
                        <div>
                          <label className="block text-[11px] sm:text-[12px] font-semibold text-gray-500 uppercase tracking-wider mb-1">
                            Last Name *
                          </label>
                          <div className="relative">
                            <User className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[#C9A063]" strokeWidth={2} />
                            <input
                              type="text"
                              required
                              placeholder="Smith"
                              value={lastName}
                              onChange={(e) => { setLastName(e.target.value); setStepError(""); }}
                              className="w-full min-h-11 pl-9 pr-3 py-2.5 border border-gray-200 rounded-lg text-base text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-[#C9A063]/20 focus:border-[#C9A063] transition-all"
                            />
                          </div>
                        </div>
                      </div>

                      <div>
                        <label className="block text-[11px] sm:text-[12px] font-semibold text-gray-500 uppercase tracking-wider mb-1">
                          Email Address *
                        </label>
                        <div className="relative">
                          <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[#C9A063]" strokeWidth={2} />
                          <input
                            type="email"
                            required
                            placeholder="john.smith@example.com"
                            value={email}
                            readOnly={emailLockedToAccount && !useAlternateReceiptEmail}
                            onChange={(e) => { setEmail(e.target.value); setStepError(""); }}
                            className={`w-full min-h-11 pl-9 pr-3 py-2.5 border border-gray-200 rounded-lg text-base text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-[#C9A063]/20 focus:border-[#C9A063] transition-all ${
                              emailLockedToAccount && !useAlternateReceiptEmail ? "bg-gray-50 text-gray-700" : ""
                            }`}
                          />
                        </div>
                        {emailLockedToAccount ? (
                          <label className="mt-2 flex items-start gap-2 text-[12px] text-gray-600">
                            <input
                              type="checkbox"
                              className="mt-0.5 accent-[#1C1C1E]"
                              checked={useAlternateReceiptEmail}
                              onChange={(e) => {
                                setUseAlternateReceiptEmail(e.target.checked);
                                if (!e.target.checked && passengerSession?.customer?.email) {
                                  setEmail(passengerSession.customer.email);
                                }
                              }}
                            />
                            <span>
                              Use a different email for receipts on this trip only. The ride still stays on your SARJ account.
                            </span>
                          </label>
                        ) : null}
                      </div>

                      <div>
                        <label className="block text-[11px] sm:text-[12px] font-semibold text-gray-500 uppercase tracking-wider mb-1">
                          Phone Number *
                        </label>
                        <div className="flex rounded-lg border border-gray-200 min-h-11 focus-within:border-[#C9A063] focus-within:ring-2 focus-within:ring-[#C9A063]/20 transition-all">
                          <div className="relative">
                            <button
                              type="button"
                              onClick={() => setCountryDropdownOpen(!countryDropdownOpen)}
                              className="flex items-center gap-1.5 min-h-11 px-3 py-2 bg-gray-50 border-r border-gray-200 rounded-l-lg hover:bg-gray-100 transition-colors"
                            >
                              <img
                                src={`https://flagcdn.com/w40/${countryFlag}.png`}
                                alt=""
                                className="w-4 h-3 object-cover rounded-sm"
                              />
                              <span className="text-[12px] font-semibold text-gray-900">{countryCode}</span>
                              <ChevronDown className="w-3.5 h-3.5 text-gray-500" />
                            </button>
                            {countryDropdownOpen && (
                              <div className="absolute top-full left-0 mt-1 w-52 max-h-56 overflow-y-auto overscroll-contain bg-white border border-gray-200 rounded-lg shadow-lg z-[60]">
                                {COUNTRY_CODES.map((country) => (
                                  <button
                                    key={`${country.code}-${country.label}`}
                                    type="button"
                                    onClick={() => {
                                      setCountryCode(country.code);
                                      setCountryFlag(country.flagCode);
                                      setStepError("");
                                      setCountryDropdownOpen(false);
                                    }}
                                    className="flex items-center gap-2.5 w-full min-h-11 px-3 py-2.5 hover:bg-gray-50 active:bg-gray-50 text-left"
                                  >
                                    <img
                                      src={`https://flagcdn.com/w40/${country.flagCode}.png`}
                                      alt=""
                                      className="w-4 h-3 object-cover rounded-sm"
                                    />
                                    <span className="text-[12px] font-medium text-gray-900">{country.code} {country.name}</span>
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                          <div className="relative flex-1">
                            <Phone className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[#C9A063]" strokeWidth={2} />
                            <input
                              type="tel"
                              required
                              placeholder={countryCode === "+1" ? "416-555-1234" : "Phone number"}
                              value={phone}
                              onChange={(e) => { setPhone(cleanPhoneInput(e.target.value)); setStepError(""); }}
                              className="w-full min-h-11 pl-9 pr-3 py-2.5 bg-transparent text-base text-gray-900 placeholder-gray-400 focus:outline-none"
                            />
                          </div>
                        </div>
                      </div>

                      <div>
                        <label className="block text-[11px] sm:text-[12px] font-semibold text-gray-500 uppercase tracking-wider mb-1">
                          Special Requirements (Optional)
                        </label>
                        <textarea
                          placeholder="Special requests"
                          rows={3}
                          value={specialRequirements}
                          onChange={(e) => setSpecialRequirements(e.target.value)}
                          className="w-full min-h-[88px] px-3 py-2.5 border border-gray-200 rounded-lg text-base text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-[#C9A063]/20 focus:border-[#C9A063] transition-all resize-none"
                        />
                      </div>
                    </div>
                  )}

                  {/* Step 4: Payment — fare & tip live in the right Summary */}
                  {currentStep === 4 && (
                    <div className="space-y-3">
                      {PAYMENTS_DISABLED && !paymentSuccess && (
                        <div className="bg-white rounded-xl border border-amber-200 p-5 text-center">
                          <AlertCircle className="w-8 h-8 text-amber-600 mx-auto mb-2" strokeWidth={2} />
                          <h3 className="text-[15px] font-semibold text-gray-900">Online booking is temporarily unavailable</h3>
                          <p className="text-[13px] text-gray-600 mt-1.5">
                            We&apos;re not accepting online payments right now. Please call{" "}
                            <a href="tel:+14168935779" className="font-semibold text-gray-900 underline">+1 (416) 893-5779</a>{" "}
                            or request a quote and we&apos;ll arrange your ride.
                          </p>
                        </div>
                      )}
                      {!PAYMENTS_DISABLED && !paymentSuccess && (
                        <div className="bg-white rounded-xl border border-gray-200 p-3.5">
                          <h3 className="text-[13px] font-semibold text-gray-900 mb-2">Trip profile</h3>
                          <TripPurposeToggle value={tripPurpose} onChange={setTripPurpose} />
                          <div className="mt-2.5 mb-3.5 pb-3.5 border-b border-gray-100">
                            {tripPurpose === "BUSINESS" ? (
                              <div className="space-y-2.5">
                                <input
                                  type="text"
                                  aria-label="Company name"
                                  placeholder="Company name *"
                                  maxLength={120}
                                  value={companyName}
                                  onChange={(e) => setCompanyName(e.target.value)}
                                  className="w-full min-h-11 px-3 py-2.5 border border-gray-200 rounded-lg text-base text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-[#C9A063]/20 focus:border-[#C9A063]"
                                />
                                <label className="flex items-start gap-2.5 cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={companyCardConfirmed}
                                    onChange={(e) => setCompanyCardConfirmed(e.target.checked)}
                                    className="mt-0.5 w-5 h-5 rounded border-gray-300 text-[#C9A063] focus:ring-[#C9A063] flex-shrink-0"
                                  />
                                  <span className="text-[12px] text-gray-600 leading-snug">
                                    I am paying with my company card *
                                  </span>
                                </label>
                              </div>
                            ) : (
                              <p className="text-[12px] text-gray-500">Personal trip.</p>
                            )}
                          </div>

                          <h3 className="text-[13px] font-semibold text-gray-900 mb-0.5">Payment</h3>
                          <p className="text-[12px] text-gray-500 mb-3">
                            Choose how you&apos;d like to pay, then confirm your reservation.
                          </p>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mb-3.5">
                            <button
                              type="button"
                              onClick={() => {
                                setCheckoutPaymentMethod("card");
                                setPaymentError(null);
                              }}
                              className={`relative text-left rounded-xl border px-3.5 py-3.5 min-h-[72px] transition-all ${
                                checkoutPaymentMethod === "card"
                                  ? "border-[#C9A063] bg-[#C9A063]/10 ring-1 ring-[#C9A063]/35"
                                  : "border-gray-200 bg-white hover:border-gray-300"
                              }`}
                            >
                              <div className="flex items-start gap-3">
                                <div
                                  className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                                    checkoutPaymentMethod === "card"
                                      ? "bg-[#C9A063]/15 text-[#C9A063]"
                                      : "bg-gray-100 text-gray-500"
                                  }`}
                                >
                                  <CreditCard className="w-4 h-4" strokeWidth={2} />
                                </div>
                                <div className="min-w-0">
                                  <div className="text-[13px] font-semibold text-gray-900">Pay by Card</div>
                                  <p className="text-[11px] text-gray-500 leading-snug mt-0.5">
                                    Secure online payment via Stripe
                                  </p>
                                </div>
                              </div>
                              {checkoutPaymentMethod === "card" && (
                                <span className="absolute top-2.5 right-2.5 h-2 w-2 rounded-full bg-[#C9A063]" />
                              )}
                            </button>

                            <button
                              type="button"
                              disabled
                              aria-disabled="true"
                              title="On Delivery is temporarily unavailable"
                              className="relative text-left rounded-xl border border-gray-200 bg-gray-50 px-3.5 py-3.5 min-h-[72px] opacity-55 cursor-not-allowed"
                            >
                              <div className="flex items-start gap-3">
                                <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-gray-100 text-gray-400">
                                  <Banknote className="w-4 h-4" strokeWidth={2} />
                                </div>
                                <div className="min-w-0">
                                  <div className="text-[13px] font-semibold text-gray-500">On Delivery</div>
                                  <p className="text-[11px] text-gray-400 leading-snug mt-0.5">
                                    Temporarily unavailable
                                  </p>
                                </div>
                              </div>
                            </button>
                          </div>

                          {!businessReady && (
                            <p className="text-[12px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-2.5 mb-3">
                              Enter your company name and confirm the company card before paying.
                            </p>
                          )}
                          {!termsAccepted && (
                            <p className="text-[12px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-2.5 mb-3">
                              Please accept the terms below before continuing.
                            </p>
                          )}
                          {termsAccepted && !turnstileToken && (
                            <p className="text-[12px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-2.5 mb-3">
                              Please complete the security check below before continuing.
                            </p>
                          )}

                          {checkoutPaymentMethod === "card" ? (
                            <StripePayment
                              amountCents={paymentAmountCents}
                              amountLabel={paymentAmountLabel}
                              vehicleId={selectedVehicle}
                              bookingMode={bookingMode}
                              distanceMeters={billableDistanceMeters}
                              hourlyDuration={hourlyDuration}
                              stopCount={activeStopCount}
                              childSeatCount={childSeatCount}
                              meetGreet={meetGreet}
                              bouquetFlowers={bouquetFlowers}
                              gratuityPercent={gratuityPercent}
                              pickupLocation={pickupLocation}
                              email={email}
                              authToken={passengerToken}
                              disabled={
                                !termsAccepted ||
                                !turnstileToken ||
                                emailSending ||
                                !businessReady ||
                                !!accountBlockMessage
                              }
                              onCardComplete={setCardDetailsComplete}
                              metadata={paymentMetadata}
                              beforeSubmit={
                                <div className="space-y-3">
                                  <label className="flex items-start gap-2.5 cursor-pointer">
                                    <input
                                      type="checkbox"
                                      checked={termsAccepted}
                                      onChange={(e) => setTermsAccepted(e.target.checked)}
                                      className="mt-0.5 w-5 h-5 rounded border-gray-300 text-[#C9A063] focus:ring-[#C9A063] flex-shrink-0"
                                    />
                                    <span className="text-[12px] text-gray-600 leading-snug">
                                      I agree to the{" "}
                                      <a href="/terms-of-service" target="_blank" rel="noopener noreferrer" className="text-[#C9A063] underline">
                                        Terms
                                      </a>
                                      ,{" "}
                                      <a href="/privacy-policy" target="_blank" rel="noopener noreferrer" className="text-[#C9A063] underline">
                                        Privacy
                                      </a>
                                      {" "}&{" "}
                                      <a href="/privacy-policy#cancellation" target="_blank" rel="noopener noreferrer" className="text-[#C9A063] underline">
                                        Cancellation Policy
                                      </a>
                                    </span>
                                  </label>
                                  <div>
                                    <div className="text-[11px] font-semibold uppercase tracking-[0.1em] text-gray-500 mb-1.5">
                                      Security check
                                    </div>
                                    <Turnstile
                                      onVerify={(token) => setTurnstileToken(token)}
                                      onExpire={() => setTurnstileToken("")}
                                      onError={() => setTurnstileToken("")}
                                    />
                                  </div>
                                </div>
                              }
                              onSuccess={async (paymentIntentId) => {
                                setPaymentSuccess(true);
                                setPaymentError(null);
                                setStepError("");
                                await sendReservationEmails(paymentIntentId);
                              }}
                              onError={(err) => {
                                setPaymentError(err);
                                setStepError(err);
                              }}
                            />
                          ) : (
                            <div className="space-y-3">
                              <div className="rounded-lg border border-gray-200 bg-[#fafafa] px-3.5 py-3">
                                <div className="flex items-center justify-between gap-3 mb-1.5">
                                  <span className="text-[12px] font-medium text-gray-600">Amount due at pickup</span>
                                  <span className="text-[15px] font-bold text-gray-900 tabular-nums">
                                    {paymentAmountLabel}
                                  </span>
                                </div>
                                <p className="text-[11px] text-gray-500 leading-snug">
                                  Your booking will be confirmed now. Please have the exact amount ready for your chauffeur.
                                </p>
                              </div>
                              <label className="flex items-start gap-2.5 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={termsAccepted}
                                  onChange={(e) => setTermsAccepted(e.target.checked)}
                                  className="mt-0.5 w-5 h-5 rounded border-gray-300 text-[#C9A063] focus:ring-[#C9A063] flex-shrink-0"
                                />
                                <span className="text-[12px] text-gray-600 leading-snug">
                                  I agree to the{" "}
                                  <a href="/terms-of-service" target="_blank" rel="noopener noreferrer" className="text-[#C9A063] underline">
                                    Terms
                                  </a>
                                  ,{" "}
                                  <a href="/privacy-policy" target="_blank" rel="noopener noreferrer" className="text-[#C9A063] underline">
                                    Privacy
                                  </a>
                                  {" "}&{" "}
                                  <a href="/privacy-policy#cancellation" target="_blank" rel="noopener noreferrer" className="text-[#C9A063] underline">
                                    Cancellation Policy
                                  </a>
                                </span>
                              </label>
                              <div className="overflow-x-auto max-w-full -mx-0.5 px-0.5">
                                <div className="text-[11px] font-semibold uppercase tracking-[0.1em] text-gray-500 mb-1.5">
                                  Security check
                                </div>
                                <Turnstile
                                  onVerify={(token) => setTurnstileToken(token)}
                                  onExpire={() => setTurnstileToken("")}
                                  onError={() => setTurnstileToken("")}
                                />
                              </div>
                              <button
                                type="button"
                                onClick={confirmCashReservation}
                                disabled={!termsAccepted || !turnstileToken || emailSending || !businessReady}
                                className="w-full min-h-12 flex items-center justify-center gap-2 bg-[#C9A063] text-white px-5 py-3.5 rounded-xl text-[15px] font-semibold hover:bg-[#B8935A] disabled:opacity-50 disabled:cursor-not-allowed transition-all shadow-sm shadow-[#C9A063]/20"
                              >
                                {emailSending ? (
                                  <>
                                    <Loader2 className="w-4 h-4 animate-spin" />
                                    Confirming reservation...
                                  </>
                                ) : (
                                  <>
                                    <Banknote className="w-4 h-4" />
                                    Confirm Cash Reservation
                                  </>
                                )}
                              </button>
                            </div>
                          )}
                        </div>
                      )}

                      {paymentSuccess && (
                        <div className="bg-white rounded-xl border border-gray-200 p-5 text-center">
                          <CheckCircle className="w-9 h-9 text-emerald-600 mx-auto mb-2.5" strokeWidth={2} />
                          <h3 className="text-[15px] font-semibold text-gray-900">
                            {checkoutPaymentMethod === "cash"
                              ? "Reservation confirmed"
                              : "Payment successful"}
                          </h3>
                          {checkoutPaymentMethod === "cash" && !emailSending && !emailError && (
                            <p className="text-[12px] text-gray-500 mt-1.5">
                              Payment method: On Delivery — pay {paymentAmountLabel} at trip time.
                            </p>
                          )}
                          {emailSending && (
                            <div className="flex items-center justify-center gap-2 mt-2">
                              <Loader2 className="w-4 h-4 animate-spin text-[#C9A063]" />
                              <p className="text-[13px] text-gray-500">Sending confirmation...</p>
                            </div>
                          )}
                          {emailSent && (
                            <p className="text-[13px] text-emerald-700 mt-2">
                              Confirmation sent to {email}
                            </p>
                          )}
                          {emailError && (
                            <p className="text-[13px] text-red-600 mt-2">{emailError}</p>
                          )}
                          {!emailSending && !emailSent && !emailError && checkoutPaymentMethod === "card" && (
                            <p className="text-[13px] text-gray-500 mt-2">Your reservation is confirmed.</p>
                          )}
                        </div>
                      )}

                      {paymentError && (
                        <div className="flex items-start gap-2 p-3 bg-red-50 border border-red-200 rounded-xl">
                          <AlertCircle className="w-4 h-4 text-red-500 flex-shrink-0 mt-0.5" />
                          <span className="text-red-700 text-[13px]">{paymentError}</span>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Validation Error */}
                  {stepError && (
                    <div className="mt-4 p-3 bg-red-50 border border-red-200 rounded-xl flex items-center gap-2.5">
                      <AlertCircle className="w-4.5 h-4.5 text-red-500 flex-shrink-0" strokeWidth={2} />
                      <p className="text-red-700 text-[13px] font-medium">{stepError}</p>
                    </div>
                  )}

                  {/* Navigation Buttons — desktop / tablet; mobile uses sticky bar */}
                  <div className="hidden sm:flex flex-row justify-between items-center gap-2.5 mt-3 pt-3 border-t border-gray-200/60">
                    <button
                      type="button"
                      onClick={handlePrevious}
                      disabled={currentStep === 1}
                      className={`min-h-11 px-4 py-2.5 rounded-lg text-[14px] font-medium transition-colors ${
                        currentStep === 1
                          ? "bg-[#e5e5ea] text-gray-400 cursor-not-allowed"
                          : "bg-white border border-gray-200 text-gray-700 hover:bg-[#f2f2f7]"
                      }`}
                    >
                      Previous
                    </button>
                    {currentStep < 4 ? (
                      <button
                        type="button"
                        onClick={handleNext}
                        className="min-h-11 flex items-center justify-center gap-1.5 bg-[#1C1C1E] text-white px-5 py-2.5 rounded-lg text-[14px] font-medium hover:bg-[#2C2C2E] transition-colors"
                      >
                        Continue
                        <ArrowRight className="w-4 h-4" />
                      </button>
                    ) : null}
                  </div>
                  {/* Mobile: keep Previous only when past step 1 */}
                  {currentStep > 1 ? (
                    <div className="sm:hidden mt-3 pt-3 border-t border-gray-200/60">
                      <button
                        type="button"
                        onClick={handlePrevious}
                        className="w-full min-h-11 px-4 py-2.5 rounded-lg text-[14px] font-medium bg-white border border-gray-200 text-gray-700 active:bg-[#f2f2f7]"
                      >
                        Previous
                      </button>
                    </div>
                  ) : null}
                </div>
              </div>
            </div>

            {/* Right Sidebar - Map (Step 1) or Ride Details (Step 2+) — form stays first on mobile */}
            <div className="lg:col-span-1 flex">
              <div
                className={`w-full overflow-hidden bg-white flex flex-col ${
                  currentStep === 1
                    ? "rounded-xl sm:rounded-2xl shadow-sm border border-gray-200/60 lg:border-0 lg:h-full lg:min-h-[280px]"
                    : "rounded-xl sm:rounded-2xl border border-gray-200/60 shadow-sm md:sticky md:top-[calc(var(--reservation-nav-h-md)+12px)]"
                }`}
              >
                {currentStep === 1 ? (
                  <>
                    {/* Mobile / tablet: collapsed map by default */}
                    <div className="lg:hidden">
                      <button
                        type="button"
                        onClick={() => setMobileMapOpen((o) => !o)}
                        className="w-full min-h-12 px-4 py-3 flex items-center justify-between gap-3 text-left bg-white"
                        aria-expanded={mobileMapOpen}
                      >
                        <span className="inline-flex items-center gap-2 min-w-0">
                          <span className="w-9 h-9 rounded-lg bg-[#C9A063]/12 flex items-center justify-center shrink-0">
                            <MapPin className="w-4 h-4 text-[#C9A063]" />
                          </span>
                          <span className="min-w-0">
                            <span className="block text-[14px] font-semibold text-gray-900">
                              {mobileMapOpen ? "Hide route map" : "Show route map"}
                            </span>
                            <span className="block text-[12px] text-gray-500 truncate">
                              {routeDistanceValue > 0
                                ? `${(billableDistanceMeters / 1000).toFixed(1)} km${
                                    isReturnTrip ? " · RT" : ""
                                  }`
                                : routeDistance !== "--"
                                  ? routeDistance
                                  : "Map updates as you enter addresses"}
                              {routeDuration !== "--" ? ` · ${routeDuration}` : ""}
                            </span>
                          </span>
                        </span>
                        {mobileMapOpen ? (
                          <ChevronUp className="w-5 h-5 text-gray-400 shrink-0" />
                        ) : (
                          <ChevronDown className="w-5 h-5 text-gray-400 shrink-0" />
                        )}
                      </button>
                      <div
                        className={`relative bg-gray-100 transition-[height] duration-300 ease-out ${
                          mobileMapOpen ? "h-[220px] sm:h-[260px]" : "h-0"
                        } overflow-hidden`}
                        aria-hidden={!mobileMapOpen}
                      >
                        {/* Keep mounted when collapsed so DirectionsService still updates fare */}
                        <div className={`absolute inset-0 ${mobileMapOpen ? "" : "pointer-events-none"}`}>
                          <RouteMap
                            pickupLocation={pickupLocation}
                            dropoffLocation={dropoffLocation}
                            stops={stops}
                            onRouteCalculated={handleRouteCalculated}
                          />
                        </div>
                      </div>
                    </div>

                    {/* Desktop: always-visible map */}
                    <div className="hidden lg:flex flex-col flex-1 min-h-0">
                      <div className="relative flex-1 min-h-[280px] bg-gray-100">
                        <div className="absolute inset-0">
                          <RouteMap
                            pickupLocation={pickupLocation}
                            dropoffLocation={dropoffLocation}
                            stops={stops}
                            onRouteCalculated={handleRouteCalculated}
                          />
                        </div>
                      </div>
                      <div className="shrink-0 px-3 py-2 border-t border-gray-100 bg-white">
                        <div className="flex items-center justify-between gap-3 text-[12px]">
                          <span className="text-gray-500 font-medium">
                            Distance{" "}
                            <span className="text-gray-900 font-semibold tabular-nums">
                              {routeDistanceValue > 0
                                ? `${(billableDistanceMeters / 1000).toFixed(1)} km${
                                    isReturnTrip ? " · RT" : ""
                                  }`
                                : routeDistance !== "--"
                                  ? routeDistance
                                  : "-- km"}
                            </span>
                          </span>
                          <span className="text-gray-500 font-medium">
                            Duration{" "}
                            <span className="text-gray-900 font-semibold tabular-nums">
                              {routeDuration !== "--" ? routeDuration : "-- min"}
                            </span>
                          </span>
                        </div>
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="bg-[#f8f9fa] p-4 sm:p-5">
                    <div className="flex items-center justify-between mb-1">
                      <h3 className="text-[18px] sm:text-[20px] font-bold text-gray-900 tracking-tight">
                        Summary
                      </h3>
                      <button
                        type="button"
                        onClick={() => setCurrentStep(1)}
                        className="inline-flex items-center gap-1 text-[12px] font-medium text-[#C9A063] hover:text-[#B8935A] transition-colors"
                      >
                        <Pencil className="w-3 h-3" strokeWidth={2} />
                        Edit
                      </button>
                    </div>

                    <div className="divide-y divide-gray-200/90">
                      <div className="py-3">
                        <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-gray-500 mb-1">
                          Service Type
                        </div>
                        <div className="text-[14px] text-gray-900">
                          {isParcel
                            ? "Parcel Delivery"
                            : bookingMode === "distance"
                              ? isReturnTrip
                                ? "Distance · Return Trip"
                                : "Distance"
                              : "Hourly"}
                        </div>
                      </div>

                      <div className="py-3">
                        <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-gray-500 mb-1">
                          Pickup Location
                        </div>
                        <div className="text-[14px] text-gray-900 break-words leading-snug">
                          {pickupLocation || "--"}
                        </div>
                      </div>

                      {bookingMode === "distance" && (
                        <div className="py-3">
                          <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-gray-500 mb-1">
                            Drop-off Location
                          </div>
                          <div className="text-[14px] text-gray-900 break-words leading-snug">
                            {dropoffLocation || "--"}
                          </div>
                        </div>
                      )}

                      {bookingMode === "hourly" && (
                        <div className="py-3">
                          <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-gray-500 mb-1">
                            Duration
                          </div>
                          <div className="text-[14px] text-gray-900">{hourlyDuration} hours</div>
                        </div>
                      )}

                      <div className="py-3">
                        <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-gray-500 mb-1">
                          Pickup Date, Time
                        </div>
                        <div className="text-[14px] text-gray-900">
                          {pickupDateTime
                            ? pickupDateTime
                                .toLocaleString("en-GB", {
                                  day: "2-digit",
                                  month: "2-digit",
                                  year: "numeric",
                                  hour: "numeric",
                                  minute: "2-digit",
                                  hour12: true,
                                })
                                .replace(/\//g, "-")
                                .replace(",", ",")
                            : "--"}
                        </div>
                      </div>

                      {bookingMode === "distance" && isReturnTrip && (
                        <>
                          <div className="py-3">
                            <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-gray-500 mb-1">
                              Return Pickup
                            </div>
                            <div className="text-[14px] text-gray-900 break-words leading-snug">
                              {dropoffLocation || "--"}
                            </div>
                          </div>
                          <div className="py-3">
                            <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-gray-500 mb-1">
                              Return Drop-off
                            </div>
                            <div className="text-[14px] text-gray-900 break-words leading-snug">
                              {returnSamePickup
                                ? pickupLocation || "--"
                                : returnDropoffLocation || "--"}
                            </div>
                          </div>
                          <div className="py-3">
                            <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-gray-500 mb-1">
                              Return Date, Time
                            </div>
                            <div className="text-[14px] text-gray-900">
                              {returnDateTime
                                ? returnDateTime
                                    .toLocaleString("en-GB", {
                                      day: "2-digit",
                                      month: "2-digit",
                                      year: "numeric",
                                      hour: "numeric",
                                      minute: "2-digit",
                                      hour12: true,
                                    })
                                    .replace(/\//g, "-")
                                : "--"}
                            </div>
                          </div>
                        </>
                      )}

                      {bookingMode === "distance" && (
                        <div className="py-3 grid grid-cols-2 gap-3">
                          <div>
                            <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-gray-500 mb-1">
                              Total Distance
                            </div>
                            <div className="text-[14px] text-gray-900 tabular-nums">
                              {routeDistanceValue > 0
                                ? `${(billableDistanceMeters / 1000).toFixed(1)} km${
                                    isReturnTrip ? " (round trip)" : ""
                                  }`
                                : routeDistance !== "--"
                                  ? routeDistance
                                  : "-- km"}
                            </div>
                          </div>
                          <div>
                            <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-gray-500 mb-1">
                              Total Time
                            </div>
                            <div className="text-[14px] text-gray-900 tabular-nums">
                              {routeDurationValue > 0
                                ? `${Math.floor(routeDurationValue / 3600)} h ${Math.floor((routeDurationValue % 3600) / 60)} m`
                                : routeDuration !== "--"
                                  ? routeDuration
                                  : "--"}
                            </div>
                          </div>
                        </div>
                      )}

                      <div className="py-3">
                        <div className="rounded-lg bg-[#f1f2f4] px-3 py-2.5">
                          <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-gray-500 mb-1">
                            {isParcel ? "Recipient" : "Passengers"}
                          </div>
                          <div className="text-[14px] text-gray-900">
                            {isParcel
                              ? [recipientName, recipientPhone].filter(Boolean).join(" · ") || "—"
                              : `${adultsCount} adult${adultsCount === 1 ? "" : "s"}${
                                  childrenCount > 0
                                    ? `, ${childrenCount} child${childrenCount === 1 ? "" : "ren"}`
                                    : ""
                                }`}
                          </div>
                        </div>
                      </div>

                      {(firstName || lastName) && (
                        <div className="py-3">
                          <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-gray-500 mb-1">
                            Guest
                          </div>
                          <div className="text-[14px] text-gray-900">
                            {[firstName, lastName].filter(Boolean).join(" ")}
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Pricing: compact until card details complete, then full breakdown */}
                    <div className="mt-3 space-y-3">
                      {(() => {
                        // Full breakdown only after card fields are complete (or paid).
                        // If online card checkout is unavailable, show breakdown on step 4.
                        const showFullFare =
                          currentStep === 4 &&
                          (cardDetailsComplete ||
                            paymentSuccess ||
                            PAYMENTS_DISABLED ||
                            checkoutPaymentMethod !== "card");
                        const vehicle = selectedVehicle
                          ? resolveVehicle(selectedVehicle)
                          : null;
                        const vehicleAmount =
                          pricingSummary?.rideFare ?? routePrice ?? vehicle?.price ?? 0;
                        const totalAmount = pricingSummary?.total ?? routePrice ?? 0;

                        if (!showFullFare) {
                          // Pre-card: vehicle price only — no Total / fees / HST.
                          return (
                            <div className="rounded-xl border border-gray-200 bg-white overflow-hidden">
                              <div className="divide-y divide-gray-100">
                                {vehicle ? (
                                  <div className="flex items-center justify-between gap-3 px-3 py-3">
                                    <div className="min-w-0">
                                      <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-gray-500 mb-0.5">
                                        Selected vehicle
                                      </div>
                                      <div className="text-[13px] font-medium text-gray-900 truncate">
                                        {vehicle.name}
                                      </div>
                                    </div>
                                    <span className="text-[14px] font-semibold text-gray-900 tabular-nums shrink-0">
                                      ${Number(vehicleAmount).toFixed(2)}
                                    </span>
                                  </div>
                                ) : null}
                              </div>
                              {currentStep === 4 ? (
                                <div className="px-3 pb-3 pt-0">
                                  <button
                                    type="button"
                                    onClick={() => setTipModalOpen(true)}
                                    className="w-full min-h-10 flex items-center justify-between gap-2 rounded-lg border border-gray-200 bg-[#f8fafc] px-3 py-2 text-left text-[12px] text-gray-700 hover:border-gray-300"
                                  >
                                    <span>Admin, Fuel &amp; Grat ({gratuityPercent}%)</span>
                                    <ArrowRight className="w-3.5 h-3.5 text-gray-400 shrink-0" />
                                  </button>
                                </div>
                              ) : null}
                            </div>
                          );
                        }

                        return (
                          <>
                            {(selectedVehicle ||
                              (pricingSummary &&
                                (pricingSummary.stopCharge > 0 ||
                                  pricingSummary.childSeatCharge > 0 ||
                                  pricingSummary.meetGreetCharge > 0 ||
                                  pricingSummary.bouquetCharge > 0 ||
                                  pricingSummary.airportPickupFee > 0))) && (
                              <div className="space-y-2">
                                {selectedVehicle && vehicle ? (
                                  <div className="flex items-center justify-between text-[13px] text-gray-700">
                                    <span>Selected vehicle</span>
                                    <span className="tabular-nums font-medium text-gray-800">
                                      ${Number(vehicleAmount).toFixed(2)}
                                    </span>
                                  </div>
                                ) : null}
                                {pricingSummary && pricingSummary.stopCharge > 0 && (
                                  <div className="flex items-center justify-between text-[13px] text-gray-700">
                                    <span>Stops</span>
                                    <span className="tabular-nums">
                                      ${pricingSummary.stopCharge.toFixed(2)}
                                    </span>
                                  </div>
                                )}
                                {pricingSummary && pricingSummary.childSeatCharge > 0 && (
                                  <div className="flex items-center justify-between text-[13px] text-gray-700">
                                    <span>Child seat</span>
                                    <span className="tabular-nums">
                                      ${pricingSummary.childSeatCharge.toFixed(2)}
                                    </span>
                                  </div>
                                )}
                                {pricingSummary && pricingSummary.meetGreetCharge > 0 && (
                                  <div className="flex items-center justify-between text-[13px] text-gray-700">
                                    <span>Meet &amp; Greet</span>
                                    <span className="tabular-nums">
                                      ${pricingSummary.meetGreetCharge.toFixed(2)}
                                    </span>
                                  </div>
                                )}
                                {pricingSummary && pricingSummary.bouquetCharge > 0 && (
                                  <div className="flex items-center justify-between text-[13px] text-gray-700">
                                    <span>Bouquet</span>
                                    <span className="tabular-nums">
                                      ${pricingSummary.bouquetCharge.toFixed(2)}
                                    </span>
                                  </div>
                                )}
                                {pricingSummary && pricingSummary.airportPickupFee > 0 && (
                                  <div className="flex items-center justify-between text-[13px] text-gray-700">
                                    <span>Airport pickup fee ( GTA )</span>
                                    <span className="tabular-nums">
                                      ${pricingSummary.airportPickupFee.toFixed(2)}
                                    </span>
                                  </div>
                                )}
                              </div>
                            )}

                            <div>
                              <div className="text-[12px] font-semibold text-gray-800 mb-2">
                                Fare summary
                              </div>
                              <div className="rounded-xl border border-gray-200 bg-white overflow-hidden">
                                <div className="divide-y divide-gray-100">
                                  <div className="flex items-center justify-between gap-3 px-3 py-2.5">
                                    <span className="text-[13px] text-gray-500">Subtotal</span>
                                    <span className="text-[13px] font-medium text-gray-900 tabular-nums">
                                      ${(pricingSummary?.subtotal ?? 0).toFixed(2)}
                                    </span>
                                  </div>
                                  <div className="px-3 py-2.5">
                                    <button
                                      type="button"
                                      onClick={() => setTipModalOpen(true)}
                                      className="w-full min-h-11 flex items-center justify-between gap-3 rounded-xl border border-gray-200 bg-[#f8fafc] px-3 py-3 text-left hover:border-gray-300 active:bg-gray-50 transition-colors"
                                    >
                                      <div className="min-w-0">
                                        <div className="text-[12px] font-normal text-gray-900">
                                          Admin, Fuel &amp; Grat
                                        </div>
                                      </div>
                                      <ArrowRight className="w-4 h-4 text-gray-400 shrink-0" />
                                    </button>
                                    <div className="flex items-center justify-between gap-3 mt-2.5 px-0.5">
                                      <span className="text-[13px] text-gray-400">
                                        Admin, Fuel &amp; Grat ({gratuityPercent}%)
                                      </span>
                                      <span className="text-[13px] font-medium text-gray-900 tabular-nums">
                                        ${(pricingSummary?.gratuity ?? 0).toFixed(2)}
                                      </span>
                                    </div>
                                  </div>
                                  <div className="flex items-center justify-between gap-3 px-3 py-2.5">
                                    <span className="text-[13px] text-gray-500">
                                      HST ({(pricingConfig.hstRate * 100).toFixed(0)}%)
                                    </span>
                                    <span className="text-[13px] font-medium text-gray-900 tabular-nums">
                                      ${(pricingSummary?.hst ?? 0).toFixed(2)}
                                    </span>
                                  </div>
                                  <div className="flex items-center justify-between gap-3 px-3 py-2.5 border-t border-gray-200">
                                    <span className="text-[14px] font-semibold text-gray-900">
                                      Total
                                    </span>
                                    <span className="text-[15px] font-bold text-gray-900 tabular-nums">
                                      ${Number(totalAmount).toFixed(2)}{" "}
                                      <span className="text-[11px] font-semibold text-gray-500">
                                        CAD
                                      </span>
                                    </span>
                                  </div>
                                </div>
                              </div>
                            </div>
                          </>
                        );
                      })()}

                      {currentStep >= 3 && currentStep < 4 && selectedVehicle && (
                        <button
                          type="button"
                          onClick={() => setCurrentStep(2)}
                          className="w-full min-h-11 inline-flex items-center justify-center text-center text-[13px] font-medium text-[#C9A063] hover:text-[#B8935A] transition-colors"
                        >
                          Change vehicle
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {tipModalOpen ? (
        <div
          className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center"
          role="dialog"
          aria-modal="true"
          aria-labelledby="tip-modal-title"
        >
          <button
            type="button"
            className="absolute inset-0 bg-black/45"
            aria-label="Close Admin Fuel & Grat options"
            onClick={() => setTipModalOpen(false)}
          />
          <div className="relative z-[81] w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-2xl px-5 pt-3 pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))] sm:pb-5 shadow-xl">
            <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-gray-300 sm:hidden" />
            <div className="flex items-center justify-between gap-3 mb-5">
              <h3 id="tip-modal-title" className="text-[22px]  text-gray-900 tracking-tight">
                Admin, Fuel &amp; Grat
              </h3>
              <button
                type="button"
                onClick={() => setTipModalOpen(false)}
                className="w-11 h-11 rounded-full bg-gray-100 flex items-center justify-center text-gray-600 hover:bg-gray-200"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-[13px] text-gray-500 mb-4">
              Administration Fuel and Gratuity. You can increase it to 20% or 25%.
            </p>
            <div className="grid grid-cols-3 gap-2.5">
              {APP_GRATUITY_PERCENTS.map((pct) => {
                const selected = gratuityPercent === pct;
                return (
                  <button
                    key={pct}
                    type="button"
                    onClick={() => {
                      setGratuityPercent(pct);
                      setTipModalOpen(false);
                    }}
                    className={`min-h-[72px] rounded-2xl border-2 text-[22px] font-bold transition-colors ${
                      selected
                        ? "bg-gray-900 border-gray-900 text-white"
                        : "bg-[#f8fafc] border-gray-200 text-gray-900 hover:border-gray-400"
                    }`}
                  >
                    {pct}%
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      ) : null}

      {/* On phones the sticky Continue / Pay strip owns the bottom edge, so hide the floating chat button here */}
      <style>{`@media (max-width:639px){[data-floating-contact]{display:none !important}}`}</style>

      {/* Mobile sticky fare + Continue / Pay (enterprise checkout strip) */}
      {currentStep < 4 && !tipModalOpen && !placesOpen ? (
        <div className="sm:hidden fixed bottom-0 inset-x-0 z-[45] border-t border-gray-200/80 bg-white/95 backdrop-blur-md">
          <div className="px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] flex items-center gap-3">
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-gray-500">
                Selected vehicle
              </p>
              <p className="text-[18px] font-bold text-gray-900 tabular-nums leading-tight">
                $
                {(
                  pricingSummary?.rideFare ??
                  routePrice ??
                  (selectedVehicle ? resolveVehicle(selectedVehicle)?.price : 0) ??
                  0
                ).toFixed(2)}{" "}
                <span className="text-[12px] font-semibold text-gray-500">CAD</span>
              </p>
            </div>
            <button
              type="button"
              onClick={handleNext}
              className="shrink-0 min-h-12 px-5 rounded-xl bg-[#1C1C1E] text-white text-[15px] font-semibold inline-flex items-center gap-2 active:bg-[#2C2C2E]"
            >
              Continue
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      ) : null}

      {!PAYMENTS_DISABLED && currentStep === 4 && !paymentSuccess && !tipModalOpen && !placesOpen ? (
        <div className="sm:hidden fixed bottom-0 inset-x-0 z-[45] border-t border-gray-200/80 bg-white/95 backdrop-blur-md">
          <div className="px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] flex items-center gap-3">
            <div className="min-w-0 flex-1">
              {cardDetailsComplete || checkoutPaymentMethod !== "card" ? (
                <>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-gray-500">
                    Total due
                  </p>
                  <p className="text-[18px] font-bold text-gray-900 tabular-nums leading-tight">
                    ${(pricingSummary?.total ?? routePrice ?? 0).toFixed(2)}{" "}
                    <span className="text-[12px] font-semibold text-gray-500">CAD</span>
                  </p>
                </>
              ) : (
                <>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-gray-500">
                    Selected vehicle
                  </p>
                  <p className="text-[18px] font-bold text-gray-900 tabular-nums leading-tight">
                    $
                    {(
                      pricingSummary?.rideFare ??
                      routePrice ??
                      (selectedVehicle ? resolveVehicle(selectedVehicle)?.price : 0) ??
                      0
                    ).toFixed(2)}{" "}
                    <span className="text-[12px] font-semibold text-gray-500">CAD</span>
                  </p>
                </>
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                const el = document.getElementById("reservation-pay-cta");
                el?.scrollIntoView({ behavior: "smooth", block: "center" });
                window.setTimeout(() => el?.focus(), 350);
              }}
              className="shrink-0 min-h-12 px-5 rounded-xl bg-[#C9A063] text-white text-[15px] font-semibold inline-flex items-center gap-2 active:bg-[#B8935A]"
            >
              Pay
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      ) : null}

      <Footer />
    </main>
  );
}

export default function ReservationPage() {
  return (
    <GoogleMapsProvider>
      <Suspense
        fallback={
          <main className="min-h-screen bg-[#f5f5f7] flex items-center justify-center">
            <Loader2 className="w-8 h-8 text-[#C9A063] animate-spin" />
          </main>
        }
      >
        <ReservationPageContent />
      </Suspense>
    </GoogleMapsProvider>
  );
}
