"use client";

import TripPurposeToggle from "@/components/TripPurposeToggle";
import { tripPurposeLabel } from "@/lib/trip-purpose";
import { useState, useEffect, useCallback } from "react";
import { useSearchParams } from "next/navigation";
import {
  Search, RefreshCw, Filter, ExternalLink, Phone, Mail,
  Car, MapPin, Clock, Users, ChevronDown, ChevronUp,
  Loader2, AlertCircle, Eye, Copy, Check, Pencil, Trash2, X, Save,
  CreditCard, DollarSign, UserX, UserCheck, RotateCcw, Shield, MessageSquare,
} from "lucide-react";
import DriverTripTimingPanel from "@/components/DriverTripTimingPanel";
import { isParcelServiceType, parseParcelRequirements } from "@/lib/parcel";
import { displayServiceTypeLabel } from "@/lib/invoice-format";

const STATUS_OPTIONS = [
  "ALL",
  "PENDING",
  "ON THE WAY",
  "ARRIVED",
  "CIC",
  "STOP",
  "DONE",
  "CANCELLED",
  "NO_SHOW",
];
const SERVICE_FILTER_OPTIONS = [
  { id: "ALL", label: "All services" },
  { id: "RIDES", label: "Rides" },
  { id: "PARCEL", label: "Parcel" },
] as const;

const STATUS_COLORS: Record<string, { bg: string; text: string; dot: string }> = {
  PENDING: { bg: "bg-gray-100", text: "text-gray-700", dot: "bg-gray-400" },
  "ON THE WAY": { bg: "bg-blue-50", text: "text-blue-700", dot: "bg-blue-500" },
  ARRIVED: { bg: "bg-yellow-50", text: "text-yellow-700", dot: "bg-yellow-500" },
  CIC: { bg: "bg-purple-50", text: "text-purple-700", dot: "bg-purple-500" },
  STOP: { bg: "bg-red-50", text: "text-red-800", dot: "bg-red-500" },
  DONE: { bg: "bg-green-50", text: "text-green-700", dot: "bg-green-500" },
  CANCELLED: { bg: "bg-slate-100", text: "text-slate-700", dot: "bg-slate-400" },
  NO_SHOW: { bg: "bg-rose-50", text: "text-rose-800", dot: "bg-rose-500" },
};

interface AssignedDriver {
  id: string;
  name: string;
  phone: string;
  vehicle: string;
  vehiclePlate: string;
}

interface Reservation {
  bookingId: string;
  dateSubmitted: string;
  status: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  serviceType: string;
  vehicle: string;
  passengers: number;
  childSeats: number;
  childSeatType: string;
  etr407: string;
  serviceDate: string;
  serviceTime: string;
  pickupLocation: string;
  stops: string;
  dropoffLocation: string;
  distance: string;
  duration: string;
  airline: string;
  flightNumber: string;
  flightNote: string;
  rideFare: number;
  stopCharge: number;
  childSeatCharge: number;
  subtotal: number;
  discountAmount?: number;
  promoCode?: string | null;
  hst: number;
  gratuity: number;
  total: number;
  specialRequirements: string;
  driverLink: string;
  trackLink: string;
  stripeCustomerId?: string;
  stripePaymentMethodId?: string;
  stripePaymentIntentId?: string | null;
  stripeCheckoutSessionId?: string | null;
  stripeCheckoutUrl?: string | null;
  cardType?: string;
  cardLast4?: string;
  paymentStatus?: string;
  assignedDriver?: AssignedDriver | null;
  assignedDriverId?: string | null;
  driverResponse?: string | null;
  driverRespondedAt?: string | null;
  rejectedDriverIds?: string | null;
  /** How booking was dispatched: "app" | "web" */
  assignmentChannel?: string | null;
  /** CUSTOM | WEB | APP — who created the booking (admin-only display). */
  bookingSource?: string | null;
  /** PERSONAL | BUSINESS */
  tripPurpose?: string | null;
  companyName?: string | null;
  /** ISO — trip timer starts when driver reaches On The Way */
  driverOnTheWayAt?: string | null;
  /** JSON [{ start, end? }] mid-trip Stop → Continue */
  driverStopPeriodsJson?: string | null;
  completedAt?: string | null;
  isLongDistance?: boolean;
  actualLandingAt?: string | null;
  mgWaitMinutesBilled?: number;
  mgWaitChargeAmount?: number;
  noShowMarkedAt?: string | null;
  noShowMarkedBy?: string | null;
}

export default function ReservationsPage() {
  const searchParams = useSearchParams();
  const qFromUrl = searchParams.get("q")?.trim() || "";
  const statusFromUrl = searchParams.get("status")?.trim().toUpperCase() || "";
  const [reservations, setReservations] = useState<Reservation[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [searchQuery, setSearchQuery] = useState(qFromUrl);
  const [statusFilter, setStatusFilter] = useState(
    statusFromUrl && STATUS_OPTIONS.includes(statusFromUrl) ? statusFromUrl : "ALL"
  );
  const [serviceFilter, setServiceFilter] = useState<"ALL" | "RIDES" | "PARCEL">("ALL");
  const [expandedRow, setExpandedRow] = useState<string | null>(qFromUrl || null);

  useEffect(() => {
    if (!qFromUrl) return;
    setSearchQuery(qFromUrl);
    setExpandedRow(qFromUrl);
  }, [qFromUrl]);

  useEffect(() => {
    if (!statusFromUrl || !STATUS_OPTIONS.includes(statusFromUrl)) return;
    setStatusFilter(statusFromUrl);
  }, [statusFromUrl]);
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null);
  const [editingReservation, setEditingReservation] = useState<Reservation | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkDeleteConfirm, setBulkDeleteConfirm] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [chargingId, setChargingId] = useState<string | null>(null);
  const [chargeResult, setChargeResult] = useState<{ id: string; success: boolean; message: string } | null>(null);
  const [editingChargeId, setEditingChargeId] = useState<string | null>(null);
  const [chargeAmounts, setChargeAmounts] = useState<Record<string, number>>({});
  const [reassignBookingId, setReassignBookingId] = useState<string | null>(null);
  const [assignChannel, setAssignChannel] = useState<"app" | "web">("app");
  const [availableDrivers, setAvailableDrivers] = useState<{id: string; name: string; phone: string; vehicle: string; vehiclePlate: string; isActive: boolean}[]>([]);
  const [loadingDrivers, setLoadingDrivers] = useState(false);
  const [assigningDriver, setAssigningDriver] = useState<string | null>(null);
  const [chatBookingId, setChatBookingId] = useState<string | null>(null);
  const [chatLoading, setChatLoading] = useState(false);
  const [chatError, setChatError] = useState("");
  const [chatMessages, setChatMessages] = useState<
    { id: string; senderType: string; body: string; createdAt: string }[]
  >([]);
  const [chatMeta, setChatMeta] = useState<{ canSend: boolean; status: string } | null>(null);
  const [policyBusyId, setPolicyBusyId] = useState<string | null>(null);
  const [payLinkBusyId, setPayLinkBusyId] = useState<string | null>(null);
  const [payLinkMessage, setPayLinkMessage] = useState<{
    id: string;
    ok: boolean;
    text: string;
  } | null>(null);

  const runMgOps = async (
    bookingId: string,
    action: string,
    extra: Record<string, unknown> = {}
  ) => {
    setPolicyBusyId(bookingId);
    setChargeResult(null);
    try {
      const res = await fetch("/api/admin/reservations/mg-ops", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bookingId, action, ...extra }),
      });
      const data = await res.json();
      if (!data.success) {
        setChargeResult({
          id: bookingId,
          success: false,
          message: data.error || `${action} failed`,
        });
        return;
      }
      const msg =
        action === "mark_no_show"
          ? "Marked no-show — prepaid fare retained"
          : action === "charge_mg_wait"
            ? data.result?.billed
              ? `M&G wait charged (${data.mgWaitMinutesBilled || 0} min)`
              : `M&G wait recorded — no billable minutes`
            : action === "set_landing"
              ? "Landing time saved"
              : action === "set_long_distance"
                ? `Long distance: ${data.isLongDistance ? "Yes" : "No"}`
                : "Updated";
      setChargeResult({ id: bookingId, success: true, message: msg });
      await fetchReservations();
    } catch {
      setChargeResult({ id: bookingId, success: false, message: "Policy action failed" });
    } finally {
      setPolicyBusyId(null);
    }
  };

  async function generateOrRefreshPaymentLink(bookingId: string) {
    setPayLinkBusyId(bookingId);
    setPayLinkMessage(null);
    try {
      const res = await fetch("/api/admin/reservations/checkout", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bookingId,
          returnBaseUrl:
            typeof window !== "undefined" ? window.location.origin : undefined,
        }),
      });
      const json = await res.json();
      if (!json.success || !json.url) {
        setPayLinkMessage({
          id: bookingId,
          ok: false,
          text: json.error || "Could not create payment link",
        });
        return;
      }
      const url = String(json.url);
      const sessionId = String(json.sessionId || "");
      setReservations((rows) =>
        rows.map((row) =>
          row.bookingId === bookingId
            ? {
                ...row,
                stripeCheckoutUrl: url,
                stripeCheckoutSessionId: sessionId || row.stripeCheckoutSessionId,
              }
            : row
        )
      );
      setPayLinkMessage({
        id: bookingId,
        ok: true,
        text: "Payment link ready — copy or open below",
      });
    } catch {
      setPayLinkMessage({
        id: bookingId,
        ok: false,
        text: "Network error creating payment link",
      });
    } finally {
      setPayLinkBusyId(null);
    }
  }

  const copyToClipboard = async (url: string, type: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedUrl(type);
      setTimeout(() => setCopiedUrl(null), 2000);
    } catch (err) {
      console.error("Failed to copy:", err);
    }
  };
  const [refreshing, setRefreshing] = useState(false);

  const fetchReservations = useCallback(async (showRefresh = false) => {
    if (showRefresh) setRefreshing(true);
    try {
      const res = await fetch("/api/admin/reservations");
      const data = await res.json();
      if (data.success) {
        const rows: Reservation[] = data.reservations || [];
        setReservations(rows);
        const alive = new Set(rows.map((r) => r.bookingId));
        setSelectedIds((prev) => prev.filter((id) => alive.has(id)));
        setError("");
      } else {
        setError(data.error || "Failed to fetch");
      }
    } catch {
      setError("Failed to connect to server");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchReservations();
    const interval = setInterval(() => fetchReservations(), 30000);
    return () => clearInterval(interval);
  }, [fetchReservations]);

  const chargeCustomer = async (reservation: Reservation) => {
    if (!reservation.stripeCustomerId || !reservation.stripePaymentMethodId) {
      setChargeResult({ id: reservation.bookingId, success: false, message: "No payment method on file" });
      return;
    }
    
    setChargingId(reservation.bookingId);
    setChargeResult(null);
    
    try {
      const res = await fetch("/api/stripe/charge", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customerId: reservation.stripeCustomerId,
          paymentMethodId: reservation.stripePaymentMethodId,
          amount: reservation.total,
          currency: "cad",
          description: `Chauffeur Service - ${reservation.serviceType} - ${reservation.serviceDate}`,
          reservationId: reservation.bookingId,
        }),
      });
      
      const data = await res.json();
      
      if (data.success) {
        setChargeResult({ id: reservation.bookingId, success: true, message: `Payment successful! $${data.amount} charged` });
        fetchReservations();
      } else {
        setChargeResult({ id: reservation.bookingId, success: false, message: data.message || data.error || "Payment failed" });
      }
    } catch (err) {
      console.error("Charge error:", err);
      setChargeResult({ id: reservation.bookingId, success: false, message: "Failed to process payment" });
    } finally {
      setChargingId(null);
    }
  };

  const filtered = reservations.filter((r) => {
    const matchesStatus = statusFilter === "ALL" || r.status === statusFilter;
    const isParcel = isParcelServiceType(r.serviceType);
    const matchesService =
      serviceFilter === "ALL" ||
      (serviceFilter === "PARCEL" && isParcel) ||
      (serviceFilter === "RIDES" && !isParcel);
    const query = searchQuery.toLowerCase();
    const matchesSearch =
      !query ||
      r.bookingId?.toLowerCase().includes(query) ||
      r.firstName?.toLowerCase().includes(query) ||
      r.lastName?.toLowerCase().includes(query) ||
      r.phone?.toLowerCase().includes(query) ||
      r.email?.toLowerCase().includes(query) ||
      r.pickupLocation?.toLowerCase().includes(query) ||
      r.dropoffLocation?.toLowerCase().includes(query) ||
      r.serviceType?.toLowerCase().includes(query);
    return matchesStatus && matchesService && matchesSearch;
  });

  const parcelCount = reservations.filter((r) => isParcelServiceType(r.serviceType)).length;

  const statusCounts = STATUS_OPTIONS.reduce((acc, s) => {
    acc[s] = s === "ALL" ? reservations.length : reservations.filter((r) => r.status === s).length;
    return acc;
  }, {} as Record<string, number>);

  const filteredIds = filtered.map((r) => r.bookingId);
  const selectedVisibleCount = filteredIds.filter((id) => selectedIds.includes(id)).length;
  const allVisibleSelected =
    filteredIds.length > 0 && selectedVisibleCount === filteredIds.length;
  const someVisibleSelected =
    selectedVisibleCount > 0 && selectedVisibleCount < filteredIds.length;

  const toggleSelectAllVisible = () => {
    if (allVisibleSelected) {
      setSelectedIds((prev) => prev.filter((id) => !filteredIds.includes(id)));
      return;
    }
    setSelectedIds((prev) => [...new Set([...prev, ...filteredIds])]);
  };

  const handleDelete = async (bookingId: string) => {
    setActionLoading(true);
    try {
      const res = await fetch(`/api/admin/reservations/${bookingId}`, { method: "DELETE" });
      const data = await res.json();
      if (data.success) {
        setReservations(prev => prev.filter(r => r.bookingId !== bookingId));
        setSelectedIds((prev) => prev.filter((id) => id !== bookingId));
        setDeleteConfirm(null);
        setExpandedRow(null);
      } else {
        alert("Failed to delete reservation");
      }
    } catch (err) {
      alert("Error deleting reservation");
    } finally {
      setActionLoading(false);
    }
  };

  const handleBulkDelete = async () => {
    const ids = selectedIds.filter(Boolean);
    if (!ids.length) return;
    if (ids.length > 100) {
      alert("You can delete at most 100 reservations at a time. Deselect some and try again.");
      return;
    }
    setActionLoading(true);
    try {
      const res = await fetch("/api/admin/reservations/bulk-delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ bookingIds: ids }),
      });
      const data = await res.json();
      const deleted: string[] = Array.isArray(data.deleted) ? data.deleted : [];
      if (deleted.length) {
        const gone = new Set(deleted);
        setReservations((prev) => prev.filter((r) => !gone.has(r.bookingId)));
        setSelectedIds((prev) => prev.filter((id) => !gone.has(id)));
        if (expandedRow && gone.has(expandedRow)) setExpandedRow(null);
      }
      setBulkDeleteConfirm(false);
      if (data.failedCount > 0) {
        alert(
          `Deleted ${data.deletedCount || deleted.length}. Failed: ${(data.failed || []).join(", ") || data.failedCount}`
        );
      } else if (!data.success && !deleted.length) {
        alert(data.error || "Failed to delete reservations");
      }
    } catch {
      alert("Error deleting reservations");
    } finally {
      setActionLoading(false);
    }
  };

  const toggleSelect = (bookingId: string) => {
    setSelectedIds((prev) =>
      prev.includes(bookingId) ? prev.filter((id) => id !== bookingId) : [...prev, bookingId]
    );
  };

  const handleUpdate = async (bookingId: string, updates: Partial<Reservation>) => {
    setActionLoading(true);
    try {
      const res = await fetch(`/api/admin/reservations/${bookingId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(updates),
      });
      const data = await res.json();
      if (data.success) {
        setReservations(prev => prev.map(r => r.bookingId === bookingId ? { ...r, ...updates } : r));
        setEditingReservation(null);
      } else {
        alert("Failed to update reservation");
      }
    } catch (err) {
      alert("Error updating reservation");
    } finally {
      setActionLoading(false);
    }
  };

  // Open reassign modal — previously rejected drivers can be sent the request again
  const openReassignModal = async (bookingId: string, rejectedDriverIds?: string | null) => {
    setReassignBookingId(bookingId);
    setAssignChannel("app");
    setLoadingDrivers(true);
    try {
      const res = await fetch("/api/admin/drivers");
      const data = await res.json();
      if (data.success) {
        const rejectedSet = new Set((rejectedDriverIds || "").split(",").filter(Boolean));
        const drivers = (data.drivers || []).map((d: { id: string; name: string; phone: string; vehicle: string; vehiclePlate: string; isActive: boolean }) => ({
          ...d,
          wasRejected: rejectedSet.has(d.id),
        }));
        setAvailableDrivers(drivers);
      }
    } catch {
      setError("Failed to load drivers");
    } finally {
      setLoadingDrivers(false);
    }
  };

  const openChatModal = async (bookingId: string) => {
    setChatBookingId(bookingId);
    setChatLoading(true);
    setChatError("");
    setChatMessages([]);
    setChatMeta(null);
    try {
      const res = await fetch(`/api/admin/reservations/${bookingId}/chat`);
      const data = await res.json();
      if (data.success) {
        setChatMessages(data.messages || []);
        setChatMeta({ canSend: !!data.canSend, status: data.status || "" });
      } else {
        setChatError(data.error || "Failed to load chat");
      }
    } catch {
      setChatError("Failed to connect to server");
    } finally {
      setChatLoading(false);
    }
  };

  const handleReassign = async (driverId: string) => {
    if (!reassignBookingId) return;
    setAssigningDriver(driverId);
    try {
      const res = await fetch("/api/admin/reservations/assign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bookingId: reassignBookingId,
          driverId,
          channel: assignChannel,
        }),
      });
      const data = await res.json();
      if (data.success) {
        setReassignBookingId(null);
        await fetchReservations();
      } else {
        alert(data.error || "Failed to assign driver");
      }
    } catch {
      alert("Failed to assign driver");
    } finally {
      setAssigningDriver(null);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <Loader2 className="w-8 h-8 animate-spin text-[#C9A063] mx-auto mb-3" />
          <p className="text-gray-500 text-sm">Loading reservations...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 lg:p-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl lg:text-3xl font-bold text-gray-900">Reservations</h1>
          <p className="text-gray-500 mt-1">Manage all bookings and trips</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {selectedIds.length > 0 ? (
            <>
              <button
                type="button"
                onClick={() => setSelectedIds([])}
                disabled={actionLoading}
                className="flex items-center gap-2 px-4 py-2.5 bg-white border border-gray-200 text-gray-700 rounded-xl text-sm font-medium hover:bg-gray-50 transition-all disabled:opacity-50"
              >
                Clear ({selectedIds.length})
              </button>
              <button
                type="button"
                onClick={() => setBulkDeleteConfirm(true)}
                disabled={actionLoading}
                className="flex items-center gap-2 px-4 py-2.5 bg-red-500 text-white rounded-xl text-sm font-medium hover:bg-red-600 transition-all disabled:opacity-50"
              >
                <Trash2 className="w-4 h-4" />
                Delete selected ({selectedIds.length})
              </button>
            </>
          ) : null}
          <button
            type="button"
            onClick={() => fetchReservations(true)}
            disabled={refreshing}
            className="flex items-center gap-2 px-4 py-2.5 bg-[#1C1C1E] text-white rounded-xl text-sm font-medium hover:bg-[#2C2C2E] transition-all"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* Status Filter Tabs */}
      <div className="flex flex-wrap gap-2 mb-3">
        {STATUS_OPTIONS.map((s) => {
          const colors = s === "ALL" ? { bg: "bg-gray-100", text: "text-gray-700", dot: "bg-gray-500" } : STATUS_COLORS[s] || STATUS_COLORS.PENDING;
          const isActive = statusFilter === s;
          return (
            <button
              key={s}
              onClick={() => setStatusFilter(s)}
              className={`flex items-center gap-2 px-4 py-2 rounded-full text-sm font-medium transition-all ${
                isActive
                  ? `${colors.bg} ${colors.text} ring-2 ring-offset-1 ring-[#C9A063]`
                  : "bg-white text-gray-500 hover:bg-gray-50 border border-gray-200"
              }`}
            >
              <span className={`w-2 h-2 rounded-full ${colors.dot}`} />
              {s} ({statusCounts[s]})
            </button>
          );
        })}
      </div>

      {/* Service type filter */}
      <div className="flex flex-wrap gap-2 mb-5">
        {SERVICE_FILTER_OPTIONS.map((opt) => {
          const count =
            opt.id === "ALL"
              ? reservations.length
              : opt.id === "PARCEL"
                ? parcelCount
                : reservations.length - parcelCount;
          const isActive = serviceFilter === opt.id;
          return (
            <button
              key={opt.id}
              onClick={() => setServiceFilter(opt.id)}
              className={`flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                isActive
                  ? "bg-[#1C1C1E] text-white"
                  : "bg-white text-gray-600 hover:bg-gray-50 border border-gray-200"
              }`}
            >
              {opt.id === "PARCEL" ? <Filter className="w-3.5 h-3.5" /> : null}
              {opt.label} ({count})
            </button>
          );
        })}
      </div>

      {/* Search Bar */}
      <div className="relative mb-5">
        <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
        <input
          type="text"
          placeholder="Search by booking ID, name, phone, email, or location..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="w-full pl-12 pr-4 py-3 bg-white rounded-xl border border-gray-200 text-sm text-gray-900 placeholder-gray-400 focus:outline-none focus:border-[#C9A063] focus:ring-2 focus:ring-[#C9A063]/10 transition-all"
        />
      </div>

      {error && (
        <div className="mb-5 p-4 bg-red-50 border border-red-200 rounded-xl flex items-center gap-3">
          <AlertCircle className="w-5 h-5 text-red-500" />
          <p className="text-red-700 text-sm">{error}</p>
        </div>
      )}

      {/* Reservations Table */}
      <div className="bg-white rounded-2xl border border-gray-200 overflow-hidden shadow-sm">
        {/* Mobile select-all (desktop header is lg-only) */}
        <div className="lg:hidden flex items-center justify-between gap-3 px-4 py-3 bg-gray-50 border-b border-gray-200">
          <label className="inline-flex items-center gap-2 text-sm font-medium text-gray-700 cursor-pointer">
            <input
              type="checkbox"
              checked={allVisibleSelected}
              ref={(el) => {
                if (el) el.indeterminate = someVisibleSelected;
              }}
              onChange={toggleSelectAllVisible}
              disabled={filteredIds.length === 0}
              className="w-4 h-4 rounded border-gray-300 text-[#C9A063] focus:ring-[#C9A063] cursor-pointer disabled:opacity-40"
              aria-label="Select all visible reservations"
            />
            Select all visible
          </label>
          <span className="text-xs text-gray-500">{selectedVisibleCount} selected</span>
        </div>

        {/* Table Header */}
        <div className="hidden lg:grid grid-cols-[44px_180px_1fr_1fr_140px_120px_100px_90px] gap-4 px-5 py-3 bg-gray-50 border-b border-gray-200 text-xs font-semibold text-gray-500 uppercase tracking-wider items-center">
          <span className="flex items-center justify-center">
            <input
              type="checkbox"
              checked={allVisibleSelected}
              ref={(el) => {
                if (el) el.indeterminate = someVisibleSelected;
              }}
              onChange={toggleSelectAllVisible}
              disabled={filteredIds.length === 0}
              className="w-4 h-4 rounded border-gray-300 text-[#C9A063] focus:ring-[#C9A063] cursor-pointer disabled:opacity-40"
              title={allVisibleSelected ? "Deselect all visible" : "Select all visible"}
              aria-label="Select all visible reservations"
            />
          </span>
          <span>Booking ID</span>
          <span>Passenger</span>
          <span>Route</span>
          <span>Date & Time</span>
          <span>Vehicle</span>
          <span>Total</span>
          <span>Status</span>
        </div>

        {filtered.length === 0 ? (
          <div className="py-16 text-center">
            <Filter className="w-10 h-10 text-gray-300 mx-auto mb-3" />
            <p className="text-gray-500 text-sm">No reservations found</p>
            <p className="text-gray-400 text-xs mt-1">Try adjusting your search or filter</p>
          </div>
        ) : (
          <div className="divide-y divide-gray-100">
            {filtered.map((r) => {
              const isExpanded = expandedRow === r.bookingId;
              const isSelected = selectedIds.includes(r.bookingId);
              const statusStyle = STATUS_COLORS[r.status] || STATUS_COLORS.PENDING;
              const isParcel = isParcelServiceType(r.serviceType);
              const parcelInfo = parseParcelRequirements(r.specialRequirements);
              return (
                <div key={r.bookingId} className={isSelected ? "bg-[#C9A063]/5" : undefined}>
                  {/* Row */}
                  <div
                    onClick={() => setExpandedRow(isExpanded ? null : r.bookingId)}
                    className="grid grid-cols-1 lg:grid-cols-[44px_180px_1fr_1fr_140px_120px_100px_90px] gap-2 lg:gap-4 px-5 py-4 hover:bg-gray-50 cursor-pointer transition-colors items-center"
                  >
                    {/* Select */}
                    <div
                      className="flex items-center justify-start lg:justify-center"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggleSelect(r.bookingId)}
                        className="w-4 h-4 rounded border-gray-300 text-[#C9A063] focus:ring-[#C9A063] cursor-pointer"
                        aria-label={`Select ${r.bookingId}`}
                      />
                    </div>
                    {/* Booking ID */}
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-sm font-bold text-[#C9A063]">{r.bookingId}</span>
                      <button
                        type="button"
                        title="Copy booking ID"
                        aria-label={`Copy ${r.bookingId}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          void copyToClipboard(r.bookingId, `id-${r.bookingId}`);
                        }}
                        className="inline-flex items-center justify-center p-1 rounded-md text-gray-400 hover:text-[#8B6914] hover:bg-[#C9A063]/15 transition-colors"
                      >
                        {copiedUrl === `id-${r.bookingId}` ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                      {isParcel ? (
                        <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold tracking-wide uppercase bg-[#C9A063]/15 text-[#8B6914] border border-[#C9A063]/35">
                          Parcel
                        </span>
                      ) : null}
                      {r.tripPurpose === "BUSINESS" ? (
                        <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold tracking-wide uppercase bg-amber-50 text-amber-800 border border-amber-200">
                          Business
                        </span>
                      ) : null}
                      {(() => {
                        const src = String(r.bookingSource || "")
                          .trim()
                          .toUpperCase();
                        if (src === "CUSTOM") {
                          return (
                            <span
                              title="Created via Custom Reservation (admin)"
                              className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold tracking-wide uppercase bg-violet-50 text-violet-800 border border-violet-200"
                            >
                              Custom
                            </span>
                          );
                        }
                        if (src === "WEB" || src === "APP" || src === "CLIENT") {
                          return (
                            <span
                              title={
                                src === "APP"
                                  ? "Booked by client in the app"
                                  : "Booked by client on the website"
                              }
                              className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold tracking-wide uppercase bg-sky-50 text-sky-800 border border-sky-200"
                            >
                              Client
                            </span>
                          );
                        }
                        return null;
                      })()}
                      {isExpanded ? <ChevronUp className="w-4 h-4 text-gray-400" /> : <ChevronDown className="w-4 h-4 text-gray-400" />}
                    </div>

                    {/* Passenger */}
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 bg-gray-100 rounded-full flex items-center justify-center flex-shrink-0">
                        <Users className="w-4 h-4 text-gray-500" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-gray-900 truncate">{r.firstName} {r.lastName}</p>
                        <p className="text-xs text-gray-500 truncate">{r.phone}</p>
                      </div>
                    </div>

                    {/* Route */}
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <MapPin className="w-3 h-3 text-green-500 flex-shrink-0" />
                        <p className="text-xs text-gray-600 truncate">{r.pickupLocation}</p>
                      </div>
                      <div className="flex items-center gap-1.5 mt-0.5">
                        <MapPin className="w-3 h-3 text-red-500 flex-shrink-0" />
                        <p className="text-xs text-gray-600 truncate">{r.dropoffLocation}</p>
                      </div>
                    </div>

                    {/* Date */}
                    <div>
                      <p className="text-sm text-gray-900">{r.serviceDate}</p>
                      <p className="text-xs text-gray-500">{r.serviceTime}</p>
                    </div>

                    {/* Vehicle */}
                    <p className="text-sm text-gray-700 truncate">{r.vehicle}</p>

                    {/* Total */}
                    <p className="text-sm font-bold text-gray-900">
                      {typeof r.total === "number" && r.total > 0 ? `$${r.total.toFixed(2)}` : "--"}
                    </p>

                    {/* Status */}
                    <div className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold ${statusStyle.bg} ${statusStyle.text} w-fit`}>
                      <span className={`w-1.5 h-1.5 rounded-full ${statusStyle.dot} ${r.status !== "DONE" ? "animate-pulse" : ""}`} />
                      {r.status}
                    </div>
                  </div>

                  {/* Expanded Details */}
                  {isExpanded && (
                    <div className="px-5 pb-5 bg-gray-50/50 border-t border-gray-100">
                      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 pt-4">
                        {/* Contact */}
                        <div className="space-y-2">
                          <h4 className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Contact</h4>
                          <div className="space-y-1.5">
                            <a href={`mailto:${r.email}`} className="flex items-center gap-2 text-sm text-[#C9A063] hover:underline">
                              <Mail className="w-3.5 h-3.5" /> {r.email}
                            </a>
                            <a href={`tel:${r.phone}`} className="flex items-center gap-2 text-sm text-[#C9A063] hover:underline">
                              <Phone className="w-3.5 h-3.5" /> {r.phone}
                            </a>
                          </div>
                        </div>

                        {/* Assigned Driver */}
                        <div className="space-y-2">
                          <h4 className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Assigned Driver</h4>
                          {r.assignedDriver ? (
                            <div className="text-sm text-gray-700 space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <p className="font-semibold text-[#C9A063]">{r.assignedDriver.name}</p>
                                {r.assignmentChannel === "web" ? (
                                  <span className="inline-flex items-center px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-sky-100 text-sky-800">
                                    Web
                                  </span>
                                ) : r.assignmentChannel === "app" ? (
                                  <span className="inline-flex items-center px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-violet-100 text-violet-800">
                                    App
                                  </span>
                                ) : null}
                              </div>
                              <a href={`tel:${r.assignedDriver.phone}`} className="flex items-center gap-2 text-sm text-gray-600 hover:text-[#C9A063]">
                                <Phone className="w-3.5 h-3.5" /> {r.assignedDriver.phone}
                              </a>
                              <p className="flex items-center gap-2">
                                <Car className="w-3.5 h-3.5 text-gray-400" />
                                <span>{r.assignedDriver.vehicle} • {r.assignedDriver.vehiclePlate}</span>
                              </p>
                              {/* Driver Response Badge */}
                              {r.driverResponse === "ACCEPTED" ? (
                                <div className="flex items-center gap-1.5 mt-1">
                                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-green-100 text-green-700">
                                    <UserCheck className="w-3 h-3" /> Accepted
                                  </span>
                                  {r.driverRespondedAt && (
                                    <span className="text-xs text-gray-400">{new Date(r.driverRespondedAt).toLocaleString()}</span>
                                  )}
                                </div>
                              ) : r.driverResponse === null && r.assignedDriverId ? (
                                <div className="flex items-center gap-1.5 mt-1">
                                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-100 text-amber-700 animate-pulse">
                                    <Clock className="w-3 h-3" /> Awaiting Response
                                  </span>
                                </div>
                              ) : null}
                              {/* Reassign button */}
                              <button
                                onClick={(e) => { e.stopPropagation(); openReassignModal(r.bookingId, r.rejectedDriverIds); }}
                                className="mt-2 flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-gray-600 bg-gray-100 hover:bg-gray-200 rounded-lg transition-colors"
                              >
                                <RotateCcw className="w-3 h-3" /> Reassign Driver
                              </button>
                            </div>
                          ) : r.driverResponse === "REJECTED" ? (
                            <div className="space-y-2">
                              <div className="flex items-center gap-1.5">
                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-red-100 text-red-700">
                                  <UserX className="w-3 h-3" /> Rejected by Driver
                                </span>
                                {r.driverRespondedAt && (
                                  <span className="text-xs text-gray-400">{new Date(r.driverRespondedAt).toLocaleString()}</span>
                                )}
                              </div>
                              {r.rejectedDriverIds && (
                                <p className="text-xs text-gray-400">
                                  {r.rejectedDriverIds.split(",").filter(Boolean).length} driver(s) rejected
                                </p>
                              )}
                              <button
                                onClick={(e) => { e.stopPropagation(); openReassignModal(r.bookingId, r.rejectedDriverIds); }}
                                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#C9A063] hover:bg-[#B8904F] rounded-lg transition-colors"
                              >
                                <RotateCcw className="w-3 h-3" /> Reassign to Another Driver
                              </button>
                            </div>
                          ) : (
                            <div className="space-y-2">
                              <p className="text-sm text-gray-400 italic">No driver assigned</p>
                              <button
                                onClick={(e) => { e.stopPropagation(); openReassignModal(r.bookingId, r.rejectedDriverIds); }}
                                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#1C1C1E] hover:bg-[#2C2C2E] rounded-lg transition-colors"
                              >
                                <UserCheck className="w-3 h-3" /> Assign Driver
                              </button>
                            </div>
                          )}
                        </div>

                        {/* Trip Info */}
                        <div className="space-y-2">
                          <h4 className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Trip Details</h4>
                          <div className="text-sm text-gray-700 space-y-1">
                            {r.serviceType && (
                              <p>
                                <span className="text-gray-500">Service:</span>{" "}
                                {displayServiceTypeLabel(r.serviceType)}
                              </p>
                            )}
                            {tripPurposeLabel(r.tripPurpose) ? (
                              <p><span className="text-gray-500">Trip purpose:</span> {tripPurposeLabel(r.tripPurpose)}</p>
                            ) : null}
                            {r.companyName ? (
                              <p><span className="text-gray-500">Company:</span> {r.companyName}</p>
                            ) : null}
                            {(() => {
                              const src = String(r.bookingSource || "")
                                .trim()
                                .toUpperCase();
                              if (!src) return null;
                              const label =
                                src === "CUSTOM"
                                  ? "Custom Reservation"
                                  : src === "APP"
                                    ? "Client (app)"
                                    : "Client (website)";
                              return (
                                <p>
                                  <span className="text-gray-500">Booked via:</span>{" "}
                                  {label}
                                </p>
                              );
                            })()}
                            {!isParcel && <p><span className="text-gray-500">Passengers:</span> {r.passengers}</p>}
                            {!isParcel && r.childSeats > 0 && <p><span className="text-gray-500">Child Seats:</span> {r.childSeats} {r.childSeatType ? `(${r.childSeatType})` : ""}</p>}
                            {isParcel && parcelInfo?.recipientName ? (
                              <p><span className="text-gray-500">Recipient:</span> {parcelInfo.recipientName}</p>
                            ) : null}
                            {isParcel && parcelInfo?.recipientPhone ? (
                              <p><span className="text-gray-500">Recipient phone:</span> {parcelInfo.recipientPhone}</p>
                            ) : null}
                            {isParcel && parcelInfo?.parcelWeight ? (
                              <p><span className="text-gray-500">Weight:</span> {parcelInfo.parcelWeight}</p>
                            ) : null}
                            {isParcel && parcelInfo?.parcelNote ? (
                              <p><span className="text-gray-500">Package note:</span> {parcelInfo.parcelNote}</p>
                            ) : null}
                            {r.etr407 === "Yes" && <p><span className="text-gray-500">407 ETR:</span> <span className="text-[#C9A063] font-semibold">Yes</span></p>}
                            {r.distance && <p><span className="text-gray-500">Distance:</span> {r.distance}</p>}
                            {r.duration && <p><span className="text-gray-500">Duration:</span> {r.duration}</p>}
                            {r.stops
                              ? (r.stops.includes("|")
                                  ? r.stops.split("|").map((s) => s.trim()).filter((s) => s.length >= 3)
                                  : [r.stops.trim()].filter((s) => s.length >= 3)
                                ).map((addr, i, arr) => (
                                  <p key={`stop-${i}`}>
                                    <span className="text-gray-500">
                                      {arr.length > 1 ? `Stop ${i + 1}:` : "Stop:"}
                                    </span>{" "}
                                    {addr}
                                  </p>
                                ))
                              : null}
                          </div>
                        </div>

                        {/* Actual driver trip timing (from driver app) */}
                        <div className="lg:col-span-3">
                          <DriverTripTimingPanel
                            status={r.status}
                            driverOnTheWayAt={r.driverOnTheWayAt}
                            driverStopPeriodsJson={r.driverStopPeriodsJson}
                            completedAt={r.completedAt}
                          />
                        </div>

                        {/* Trip chat (read-only) */}
                        <div className="lg:col-span-3 space-y-2">
                          <h4 className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Trip chat</h4>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openChatModal(r.bookingId);
                            }}
                            className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium text-gray-700 bg-white border border-gray-200 hover:border-[#C9A063] hover:text-[#C9A063] rounded-lg transition-colors"
                          >
                            <MessageSquare className="w-3.5 h-3.5" />
                            View chat
                          </button>
                        </div>

                        {/* Billing */}
                        <div className="space-y-2">
                          <h4 className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Billing</h4>
                          <div className="text-sm text-gray-700 space-y-1">
                            <p><span className="text-gray-500">Ride Fare:</span> ${Number(r.rideFare || 0).toFixed(2)}</p>
                            {r.stopCharge > 0 && <p><span className="text-gray-500">Stops:</span> ${Number(r.stopCharge).toFixed(2)}</p>}
                            {r.childSeatCharge > 0 && <p><span className="text-gray-500">Child Seats:</span> ${Number(r.childSeatCharge).toFixed(2)}</p>}
                            <p><span className="text-gray-500">Subtotal:</span> ${Number(r.subtotal || 0).toFixed(2)}</p>
                            {Number(r.discountAmount || 0) > 0 ? (
                              <p>
                                <span className="text-gray-500">
                                  Discount{r.promoCode ? ` (${r.promoCode})` : ""}:
                                </span>{" "}
                                −${Number(r.discountAmount || 0).toFixed(2)}
                              </p>
                            ) : null}
                            <p><span className="text-gray-500">Admin, Fuel &amp; Grat:</span> ${Number(r.gratuity || 0).toFixed(2)}</p>
                            <p><span className="text-gray-500">HST (13%):</span> ${Number(r.hst || 0).toFixed(2)}</p>
                            <p className="font-bold text-[#C9A063] text-base pt-1 border-t border-gray-200">
                              Total: ${Number(r.total || 0).toFixed(2)} CAD
                            </p>
                          </div>
                        </div>

                        {/* Flight Info */}
                        {(r.airline || r.flightNumber) && (
                          <div className="space-y-2">
                            <h4 className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Flight Info</h4>
                            <div className="text-sm text-gray-700 space-y-1">
                              {r.airline && <p><span className="text-gray-500">Airline:</span> {r.airline}</p>}
                              {r.flightNumber && <p><span className="text-gray-500">Flight #:</span> {r.flightNumber}</p>}
                              {r.flightNote && <p><span className="text-gray-500">Note:</span> {r.flightNote}</p>}
                            </div>
                          </div>
                        )}

                        {/* Special Requirements */}
                        {r.specialRequirements && (
                          <div className="space-y-2">
                            <h4 className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Special Requirements</h4>
                            <p className="text-sm text-gray-700">{r.specialRequirements}</p>
                          </div>
                        )}

                        {/* Submitted */}
                        <div className="space-y-2">
                          <h4 className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Submitted</h4>
                          <p className="text-sm text-gray-700">{r.dateSubmitted}</p>
                        </div>

                        {/* Payment Info — admin/billing only (this page is staff-gated) */}
                        <div className="space-y-2">
                          <h4 className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Payment</h4>
                          <div className="text-sm text-gray-700 space-y-1.5">
                            {r.cardType === "Cash on Delivery" ? (
                              <p className="flex items-center gap-2 text-amber-700">
                                <span className="font-medium">Cash on Delivery</span>
                              </p>
                            ) : r.cardType && r.cardLast4 ? (
                              <>
                                <p className="flex items-center gap-2">
                                  <CreditCard className="w-4 h-4 text-gray-400" />
                                  <span>{r.cardType} ****{r.cardLast4}</span>
                                </p>
                                <p className="text-xs text-green-600">✓ Card on file</p>
                              </>
                            ) : (
                              <p className="text-gray-400 italic">No card on file</p>
                            )}
                            {r.paymentStatus && (
                              <p className={`text-xs font-medium ${r.paymentStatus === 'PAID' ? 'text-green-600' : 'text-amber-600'}`}>
                                Status: {r.paymentStatus.replace(/_/g, " ")}
                              </p>
                            )}
                            {(() => {
                              const ps = String(r.paymentStatus || "")
                                .trim()
                                .toUpperCase();
                              const unpaid =
                                ps !== "PAID" &&
                                ps !== "CANCELLED" &&
                                ps !== "CANCELED";
                              const totalOk = Number(r.total) >= 0.5;
                              if (!unpaid || !totalOk) return null;

                              const payUrl = String(r.stripeCheckoutUrl || "").trim();
                              const busy = payLinkBusyId === r.bookingId;
                              const msg =
                                payLinkMessage?.id === r.bookingId
                                  ? payLinkMessage
                                  : null;

                              return (
                                <div
                                  className="mt-2 rounded-lg border border-amber-200 bg-amber-50/70 p-2.5 space-y-2"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <p className="text-[11px] font-semibold text-amber-900 uppercase tracking-wide">
                                    Stripe payment link
                                  </p>
                                  {payUrl ? (
                                    <>
                                      <input
                                        readOnly
                                        value={payUrl}
                                        className="w-full rounded-md border border-amber-200 bg-white px-2 py-1.5 text-[11px] font-mono text-gray-700"
                                      />
                                      <div className="flex flex-wrap gap-1.5">
                                        <button
                                          type="button"
                                          onClick={() =>
                                            void copyToClipboard(
                                              payUrl,
                                              `pay-${r.bookingId}`
                                            )
                                          }
                                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-[11px] font-semibold bg-white text-gray-800 ring-1 ring-gray-200 hover:bg-gray-50"
                                        >
                                          {copiedUrl === `pay-${r.bookingId}` ? (
                                            <Check className="w-3 h-3 text-emerald-600" />
                                          ) : (
                                            <Copy className="w-3 h-3" />
                                          )}
                                          Copy
                                        </button>
                                        <a
                                          href={payUrl}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-[11px] font-semibold bg-white text-gray-800 ring-1 ring-gray-200 hover:bg-gray-50"
                                        >
                                          <ExternalLink className="w-3 h-3" />
                                          Open
                                        </a>
                                        <button
                                          type="button"
                                          disabled={busy}
                                          onClick={() =>
                                            void generateOrRefreshPaymentLink(
                                              r.bookingId
                                            )
                                          }
                                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-[11px] font-semibold bg-[#C9A063]/20 text-[#8B6914] ring-1 ring-[#C9A063]/40 hover:bg-[#C9A063]/30 disabled:opacity-40"
                                        >
                                          {busy ? (
                                            <Loader2 className="w-3 h-3 animate-spin" />
                                          ) : null}
                                          Refresh link
                                        </button>
                                      </div>
                                      <p className="text-[10px] text-amber-800/80">
                                        Link may expire — use Refresh if Open fails.
                                      </p>
                                    </>
                                  ) : (
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() =>
                                        void generateOrRefreshPaymentLink(
                                          r.bookingId
                                        )
                                      }
                                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-[11px] font-semibold bg-gray-900 text-white hover:bg-gray-800 disabled:opacity-40"
                                    >
                                      {busy ? (
                                        <Loader2 className="w-3 h-3 animate-spin" />
                                      ) : (
                                        <DollarSign className="w-3 h-3" />
                                      )}
                                      {busy
                                        ? "Creating…"
                                        : "Generate payment link"}
                                    </button>
                                  )}
                                  {msg ? (
                                    <p
                                      className={`text-[11px] ${
                                        msg.ok ? "text-emerald-700" : "text-rose-700"
                                      }`}
                                    >
                                      {msg.text}
                                    </p>
                                  ) : null}
                                </div>
                              );
                            })()}
                          </div>
                        </div>
                      </div>

                      {/* Action Links */}
                      <div className="flex flex-wrap gap-3 mt-5 pt-4 border-t border-gray-200">
                        {r.driverLink && (
                          <div className="flex items-center gap-1">
                            {r.assignedDriver ? (
                              <>
                                <a
                                  href={r.driverLink}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="flex items-center gap-2 px-4 py-2 bg-[#C9A063] text-white rounded-l-lg text-sm font-medium hover:bg-[#B8904F] transition-colors"
                                >
                                  <Car className="w-4 h-4" /> Driver Page
                                  <ExternalLink className="w-3 h-3" />
                                </a>
                                <button
                                  onClick={(e) => { e.stopPropagation(); copyToClipboard(r.driverLink, `driver-${r.bookingId}`); }}
                                  className={`flex items-center gap-1 px-3 py-2 rounded-r-lg text-sm font-medium transition-all ${
                                    copiedUrl === `driver-${r.bookingId}` 
                                      ? "bg-green-500 text-white" 
                                      : "bg-[#B8904F] text-white hover:bg-[#A07F3F]"
                                  }`}
                                  title="Copy Driver URL"
                                >
                                  {copiedUrl === `driver-${r.bookingId}` ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                                </button>
                              </>
                            ) : (
                              <>
                                <span className="flex items-center gap-2 px-4 py-2 bg-gray-300 text-gray-500 rounded-l-lg text-sm font-medium cursor-not-allowed">
                                  <Car className="w-4 h-4" /> Driver Page
                                  <ExternalLink className="w-3 h-3" />
                                </span>
                                <span className="flex items-center gap-1 px-3 py-2 rounded-r-lg text-sm font-medium bg-gray-200 text-gray-400 cursor-not-allowed">
                                  <Copy className="w-4 h-4" />
                                </span>
                              </>
                            )}
                          </div>
                        )}
                        {r.trackLink && (
                          <div className="flex items-center gap-1">
                            {r.assignedDriver ? (
                              <>
                                <a
                                  href={r.trackLink}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="flex items-center gap-2 px-4 py-2 bg-[#1C1C1E] text-white rounded-l-lg text-sm font-medium hover:bg-[#333] transition-colors"
                                >
                                  <Eye className="w-4 h-4" /> Customer Track
                                  <ExternalLink className="w-3 h-3" />
                                </a>
                                <button
                                  onClick={(e) => { e.stopPropagation(); copyToClipboard(r.trackLink, `track-${r.bookingId}`); }}
                                  className={`flex items-center gap-1 px-3 py-2 rounded-r-lg text-sm font-medium transition-all ${
                                    copiedUrl === `track-${r.bookingId}` 
                                      ? "bg-green-500 text-white" 
                                      : "bg-[#333] text-white hover:bg-[#444]"
                                  }`}
                                  title="Copy Track URL"
                                >
                                  {copiedUrl === `track-${r.bookingId}` ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                                </button>
                              </>
                            ) : (
                              <>
                                <span className="flex items-center gap-2 px-4 py-2 bg-gray-300 text-gray-500 rounded-l-lg text-sm font-medium cursor-not-allowed">
                                  <Eye className="w-4 h-4" /> Customer Track
                                  <ExternalLink className="w-3 h-3" />
                                </span>
                                <span className="flex items-center gap-1 px-3 py-2 rounded-r-lg text-sm font-medium bg-gray-200 text-gray-400 cursor-not-allowed">
                                  <Copy className="w-4 h-4" />
                                </span>
                              </>
                            )}
                          </div>
                        )}

                        {/* Policy ops: M&G wait, landing, no-show, long distance */}
                        <div className="w-full flex flex-wrap items-center gap-2 p-3 rounded-xl bg-amber-50/80 border border-amber-100">
                          <span className="text-xs font-semibold uppercase tracking-wide text-amber-800 mr-1">
                            Policy money
                          </span>
                          {r.isLongDistance ? (
                            <span className="text-xs px-2 py-1 rounded-full bg-amber-200/80 text-amber-900">
                              Long distance
                            </span>
                          ) : null}
                          {r.noShowMarkedAt ? (
                            <span className="text-xs px-2 py-1 rounded-full bg-rose-200 text-rose-900">
                              No-show
                            </span>
                          ) : null}
                          {typeof r.mgWaitChargeAmount === "number" && r.mgWaitChargeAmount > 0 ? (
                            <span className="text-xs px-2 py-1 rounded-full bg-white text-amber-900 border border-amber-200">
                              M&G wait ${Number(r.mgWaitChargeAmount).toFixed(2)}
                            </span>
                          ) : null}
                          <button
                            type="button"
                            disabled={policyBusyId === r.bookingId}
                            onClick={(e) => {
                              e.stopPropagation();
                              const raw = window.prompt(
                                "Actual landing time (local). Leave blank for now.",
                                ""
                              );
                              if (raw === null) return;
                              const dt = raw.trim()
                                ? new Date(raw)
                                : new Date();
                              if (Number.isNaN(dt.getTime())) {
                                setChargeResult({
                                  id: r.bookingId,
                                  success: false,
                                  message: "Invalid landing datetime",
                                });
                                return;
                              }
                              void runMgOps(r.bookingId, "set_landing", {
                                actualLandingAt: dt.toISOString(),
                              });
                            }}
                            className="px-3 py-1.5 text-xs font-medium rounded-lg bg-white border border-amber-200 text-amber-900 hover:bg-amber-100 disabled:opacity-50"
                          >
                            Set landing
                          </button>
                          <button
                            type="button"
                            disabled={policyBusyId === r.bookingId}
                            onClick={(e) => {
                              e.stopPropagation();
                              if (
                                !window.confirm(
                                  "Charge Meet & Greet extra wait ($110/hr after 60 free min)?"
                                )
                              ) {
                                return;
                              }
                              void runMgOps(r.bookingId, "charge_mg_wait", { force: true });
                            }}
                            className="px-3 py-1.5 text-xs font-medium rounded-lg bg-[#C9A063] text-white hover:bg-[#B89552] disabled:opacity-50"
                          >
                            Charge M&G wait
                          </button>
                          <button
                            type="button"
                            disabled={policyBusyId === r.bookingId || !!r.noShowMarkedAt}
                            onClick={(e) => {
                              e.stopPropagation();
                              if (
                                !window.confirm(
                                  "Mark NO-SHOW? Prepaid fare will be retained (no refund)."
                                )
                              ) {
                                return;
                              }
                              const notes = window.prompt("Optional notes (contact attempts, etc.)") || "";
                              void runMgOps(r.bookingId, "mark_no_show", { notes });
                            }}
                            className="px-3 py-1.5 text-xs font-medium rounded-lg bg-rose-600 text-white hover:bg-rose-700 disabled:opacity-50"
                          >
                            Mark no-show
                          </button>
                          <button
                            type="button"
                            disabled={policyBusyId === r.bookingId}
                            onClick={(e) => {
                              e.stopPropagation();
                              void runMgOps(r.bookingId, "set_long_distance", {
                                isLongDistance: !r.isLongDistance,
                              });
                            }}
                            className="px-3 py-1.5 text-xs font-medium rounded-lg bg-white border border-amber-200 text-amber-900 hover:bg-amber-100 disabled:opacity-50"
                          >
                            {r.isLongDistance ? "Clear long distance" : "Mark long distance"}
                          </button>
                          <button
                            type="button"
                            disabled={policyBusyId === r.bookingId}
                            onClick={(e) => {
                              e.stopPropagation();
                              const amountRaw = window.prompt(
                                "Fare adjustment amount (CAD, before HST):",
                                ""
                              );
                              if (amountRaw === null) return;
                              const amount = parseFloat(amountRaw);
                              if (!Number.isFinite(amount) || amount <= 0) {
                                setChargeResult({
                                  id: r.bookingId,
                                  success: false,
                                  message: "Enter a positive amount",
                                });
                                return;
                              }
                              const type =
                                window.prompt(
                                  "Type: EXTRA_STOP | CAPACITY | MG_WAIT | OTHER",
                                  "OTHER"
                                ) || "OTHER";
                              const description =
                                window.prompt("Description for receipt:", `${type} adjustment`) ||
                                `${type} adjustment`;
                              setPolicyBusyId(r.bookingId);
                              void (async () => {
                                try {
                                  const res = await fetch(
                                    "/api/admin/reservations/fare-adjustment",
                                    {
                                      method: "POST",
                                      headers: { "Content-Type": "application/json" },
                                      body: JSON.stringify({
                                        bookingId: r.bookingId,
                                        type,
                                        description,
                                        amount,
                                      }),
                                    }
                                  );
                                  const data = await res.json();
                                  if (!data.success) {
                                    setChargeResult({
                                      id: r.bookingId,
                                      success: false,
                                      message: data.error || "Adjustment failed",
                                    });
                                    return;
                                  }
                                  setChargeResult({
                                    id: r.bookingId,
                                    success: true,
                                    message: `Adjustment ${data.status}: $${Number(data.total || 0).toFixed(2)}`,
                                  });
                                  await fetchReservations();
                                } catch {
                                  setChargeResult({
                                    id: r.bookingId,
                                    success: false,
                                    message: "Adjustment failed",
                                  });
                                } finally {
                                  setPolicyBusyId(null);
                                }
                              })();
                            }}
                            className="px-3 py-1.5 text-xs font-medium rounded-lg bg-white border border-amber-200 text-amber-900 hover:bg-amber-100 disabled:opacity-50"
                          >
                            Add fare adjustment
                          </button>
                        </div>

                        {/* Charge Button with Editable Amount */}
                        {r.stripeCustomerId && r.stripePaymentMethodId && r.paymentStatus !== 'PAID' && (
                          <div className="flex items-center gap-2">
                            {editingChargeId === r.bookingId ? (
                              <div className="flex items-center gap-2">
                                <div className="relative">
                                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500 text-sm">$</span>
                                  <input
                                    type="number"
                                    step="0.01"
                                    min="0"
                                    value={chargeAmounts[r.bookingId] ?? r.total ?? 0}
                                    onChange={(e) => {
                                      e.stopPropagation();
                                      setChargeAmounts(prev => ({ ...prev, [r.bookingId]: parseFloat(e.target.value) || 0 }));
                                    }}
                                    onClick={(e) => e.stopPropagation()}
                                    className="w-28 pl-7 pr-3 py-2 border border-gray-300 rounded-lg text-sm text-gray-900 font-medium focus:outline-none focus:ring-2 focus:ring-green-500 focus:border-transparent"
                                  />
                                </div>
                                <button
                                  onClick={(e) => { 
                                    e.stopPropagation(); 
                                    const amount = chargeAmounts[r.bookingId] ?? r.total ?? 0;
                                    chargeCustomer({ ...r, total: amount }); 
                                    setEditingChargeId(null);
                                  }}
                                  disabled={chargingId === r.bookingId}
                                  className="flex items-center gap-1 px-3 py-2 bg-green-600 text-white rounded-lg text-sm font-medium hover:bg-green-700 transition-colors disabled:opacity-50"
                                >
                                  {chargingId === r.bookingId ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                                </button>
                                <button
                                  onClick={(e) => { e.stopPropagation(); setEditingChargeId(null); }}
                                  className="flex items-center gap-1 px-3 py-2 bg-gray-200 text-gray-700 rounded-lg text-sm font-medium hover:bg-gray-300 transition-colors"
                                >
                                  <X className="w-4 h-4" />
                                </button>
                              </div>
                            ) : (
                              <button
                                onClick={(e) => { 
                                  e.stopPropagation(); 
                                  setEditingChargeId(r.bookingId);
                                  setChargeAmounts(prev => ({ ...prev, [r.bookingId]: r.total ?? 0 }));
                                }}
                                disabled={chargingId === r.bookingId}
                                className="flex items-center gap-2 px-4 py-2 bg-green-600 text-white rounded-lg text-sm font-medium hover:bg-green-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                              >
                                {chargingId === r.bookingId ? (
                                  <>
                                    <Loader2 className="w-4 h-4 animate-spin" /> Charging...
                                  </>
                                ) : (
                                  <>
                                    <DollarSign className="w-4 h-4" /> Charge ${Number(chargeAmounts[r.bookingId] ?? r.total ?? 0).toFixed(2)}
                                  </>
                                )}
                              </button>
                            )}
                          </div>
                        )}

                        {/* Charge Result Message */}
                        {chargeResult && chargeResult.id === r.bookingId && (
                          <div className={`flex items-center gap-2 px-3 py-2 rounded-lg text-sm ${
                            chargeResult.success ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'
                          }`}>
                            {chargeResult.success ? <Check className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
                            {chargeResult.message}
                          </div>
                        )}

                        {/* Edit / Delete — always available for admin (incl. PAID / ACCEPTED) */}
                        <div className="flex items-center gap-2 ml-auto">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setEditingReservation({ ...r });
                            }}
                            className="flex items-center gap-2 px-4 py-2 bg-[#1C1C1E] text-white rounded-lg text-sm font-medium hover:bg-[#2C2C2E] transition-colors"
                          >
                            <Pencil className="w-4 h-4" /> Edit
                          </button>
                          <button
                            type="button"
                            onClick={(e) => { e.stopPropagation(); setDeleteConfirm(r.bookingId); }}
                            className="flex items-center gap-2 px-4 py-2 bg-red-500 text-white rounded-lg text-sm font-medium hover:bg-red-600 transition-colors"
                          >
                            <Trash2 className="w-4 h-4" /> Delete
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="text-center mt-6">
        <p className="text-gray-400 text-xs">
          Auto-refreshes every 30 seconds • {filtered.length} of {reservations.length} reservations
          shown
          {selectedIds.length > 0 ? ` • ${selectedIds.length} selected` : ""}
        </p>
      </div>

      {/* Delete Confirmation Modal */}
      {deleteConfirm && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full p-6">
            <div className="text-center">
              <div className="w-16 h-16 bg-red-100 rounded-full flex items-center justify-center mx-auto mb-4">
                <Trash2 className="w-8 h-8 text-red-500" />
              </div>
              <h3 className="text-xl font-bold text-gray-900 mb-2">Delete Reservation?</h3>
              <p className="text-gray-500 text-sm mb-1">Are you sure you want to delete this reservation?</p>
              <p className="text-[#C9A063] font-semibold text-sm mb-6">{deleteConfirm}</p>
              <div className="flex gap-3">
                <button
                  onClick={() => setDeleteConfirm(null)}
                  className="flex-1 px-4 py-3 border border-gray-200 text-gray-700 rounded-xl font-medium hover:bg-gray-50 transition-colors"
                  disabled={actionLoading}
                >
                  Cancel
                </button>
                <button
                  onClick={() => handleDelete(deleteConfirm)}
                  className="flex-1 px-4 py-3 bg-red-500 text-white rounded-xl font-medium hover:bg-red-600 transition-colors flex items-center justify-center gap-2"
                  disabled={actionLoading}
                >
                  {actionLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                  Delete
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Bulk Delete Confirmation */}
      {bulkDeleteConfirm && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full p-6">
            <div className="text-center">
              <div className="w-16 h-16 bg-red-100 rounded-full flex items-center justify-center mx-auto mb-4">
                <Trash2 className="w-8 h-8 text-red-500" />
              </div>
              <h3 className="text-xl font-bold text-gray-900 mb-2">Delete selected?</h3>
              <p className="text-gray-500 text-sm mb-1">
                This will permanently delete{" "}
                <span className="font-semibold text-gray-800">{selectedIds.length}</span>{" "}
                reservation{selectedIds.length === 1 ? "" : "s"}.
              </p>
              {selectedIds.length > 100 ? (
                <p className="text-amber-700 text-xs bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 mb-3">
                  Max 100 at a time — clear some selections first.
                </p>
              ) : null}
              <p className="text-[11px] text-gray-400 mb-6 max-h-24 overflow-y-auto px-2">
                {selectedIds.slice(0, 12).join(", ")}
                {selectedIds.length > 12 ? ` +${selectedIds.length - 12} more` : ""}
              </p>
              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => setBulkDeleteConfirm(false)}
                  className="flex-1 px-4 py-3 border border-gray-200 text-gray-700 rounded-xl font-medium hover:bg-gray-50 transition-colors"
                  disabled={actionLoading}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => void handleBulkDelete()}
                  className="flex-1 px-4 py-3 bg-red-500 text-white rounded-xl font-medium hover:bg-red-600 transition-colors flex items-center justify-center gap-2"
                  disabled={
                    actionLoading || selectedIds.length === 0 || selectedIds.length > 100
                  }
                >
                  {actionLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                  Delete {selectedIds.length}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Edit Reservation Modal */}
      {editingReservation && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-2xl max-w-2xl w-full my-8">
            <div className="flex items-center justify-between p-6 border-b border-gray-100">
              <div>
                <h3 className="text-xl font-bold text-gray-900">Edit Reservation</h3>
                <p className="text-[#C9A063] text-sm font-medium">{editingReservation.bookingId}</p>
              </div>
              <button
                type="button"
                onClick={() => setEditingReservation(null)}
                className="p-2 hover:bg-gray-100 rounded-lg transition-colors"
              >
                <X className="w-5 h-5 text-gray-500" />
              </button>
            </div>
            {editingReservation.paymentStatus === "PAID" ? (
              <div className="mx-6 mt-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[12px] text-amber-900">
                Payment is PAID — editing updates trip/contact details only (does not change the Stripe charge).
              </div>
            ) : null}
            <div className="p-6 space-y-5 max-h-[60vh] overflow-y-auto">
              {/* Status */}
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-2">Status</label>
                <select
                  value={editingReservation.status}
                  onChange={(e) => setEditingReservation({ ...editingReservation, status: e.target.value })}
                  className="w-full px-4 py-3 border border-gray-200 rounded-xl focus:ring-2 focus:ring-[#C9A063] focus:border-transparent"
                >
                  {STATUS_OPTIONS.filter(s => s !== "ALL").map(status => (
                    <option key={status} value={status}>{status}</option>
                  ))}
                </select>
              </div>

              {/* Customer Info */}
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-2">First Name</label>
                  <input
                    type="text"
                    value={editingReservation.firstName}
                    onChange={(e) => setEditingReservation({ ...editingReservation, firstName: e.target.value })}
                    className="w-full px-4 py-3 border border-gray-200 rounded-xl focus:ring-2 focus:ring-[#C9A063] focus:border-transparent"
                  />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-2">Last Name</label>
                  <input
                    type="text"
                    value={editingReservation.lastName}
                    onChange={(e) => setEditingReservation({ ...editingReservation, lastName: e.target.value })}
                    className="w-full px-4 py-3 border border-gray-200 rounded-xl focus:ring-2 focus:ring-[#C9A063] focus:border-transparent"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-2">Email</label>
                  <input
                    type="email"
                    value={editingReservation.email}
                    onChange={(e) => setEditingReservation({ ...editingReservation, email: e.target.value })}
                    className="w-full px-4 py-3 border border-gray-200 rounded-xl focus:ring-2 focus:ring-[#C9A063] focus:border-transparent"
                  />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-2">Phone</label>
                  <input
                    type="tel"
                    value={editingReservation.phone}
                    onChange={(e) => setEditingReservation({ ...editingReservation, phone: e.target.value })}
                    className="w-full px-4 py-3 border border-gray-200 rounded-xl focus:ring-2 focus:ring-[#C9A063] focus:border-transparent"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-2">Trip Purpose</label>
                <TripPurposeToggle
                  value={editingReservation.tripPurpose}
                  onChange={(tripPurpose) => setEditingReservation({ ...editingReservation, tripPurpose })}
                />
                {editingReservation.tripPurpose === "BUSINESS" && (
                  <input
                    type="text"
                    aria-label="Company name"
                    placeholder="Company name *"
                    maxLength={120}
                    value={editingReservation.companyName || ""}
                    onChange={(e) => setEditingReservation({ ...editingReservation, companyName: e.target.value })}
                    className="mt-2 w-full px-4 py-3 border border-gray-200 rounded-xl focus:ring-2 focus:ring-[#C9A063] focus:border-transparent"
                  />
                )}
              </div>

              {/* Trip Details */}
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-2">Service Date</label>
                  <input
                    type="text"
                    value={editingReservation.serviceDate}
                    onChange={(e) => setEditingReservation({ ...editingReservation, serviceDate: e.target.value })}
                    className="w-full px-4 py-3 border border-gray-200 rounded-xl focus:ring-2 focus:ring-[#C9A063] focus:border-transparent"
                  />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-2">Service Time</label>
                  <input
                    type="text"
                    value={editingReservation.serviceTime}
                    onChange={(e) => setEditingReservation({ ...editingReservation, serviceTime: e.target.value })}
                    className="w-full px-4 py-3 border border-gray-200 rounded-xl focus:ring-2 focus:ring-[#C9A063] focus:border-transparent"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-2">Pickup Location</label>
                <input
                  type="text"
                  value={editingReservation.pickupLocation}
                  onChange={(e) => setEditingReservation({ ...editingReservation, pickupLocation: e.target.value })}
                  className="w-full px-4 py-3 border border-gray-200 rounded-xl focus:ring-2 focus:ring-[#C9A063] focus:border-transparent"
                />
              </div>

              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-2">Dropoff Location</label>
                <input
                  type="text"
                  value={editingReservation.dropoffLocation}
                  onChange={(e) => setEditingReservation({ ...editingReservation, dropoffLocation: e.target.value })}
                  className="w-full px-4 py-3 border border-gray-200 rounded-xl focus:ring-2 focus:ring-[#C9A063] focus:border-transparent"
                />
              </div>

              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-2">Special Requirements</label>
                <textarea
                  value={editingReservation.specialRequirements || ""}
                  onChange={(e) => setEditingReservation({ ...editingReservation, specialRequirements: e.target.value })}
                  rows={3}
                  className="w-full px-4 py-3 border border-gray-200 rounded-xl focus:ring-2 focus:ring-[#C9A063] focus:border-transparent resize-none"
                />
              </div>
            </div>
            <div className="flex gap-3 p-6 border-t border-gray-100">
              <button
                onClick={() => setEditingReservation(null)}
                className="flex-1 px-4 py-3 border border-gray-200 text-gray-700 rounded-xl font-medium hover:bg-gray-50 transition-colors"
                disabled={actionLoading}
              >
                Cancel
              </button>
              <button
                onClick={() => handleUpdate(editingReservation.bookingId, {
                  status: editingReservation.status,
                  firstName: editingReservation.firstName,
                  lastName: editingReservation.lastName,
                  email: editingReservation.email,
                  phone: editingReservation.phone,
                  serviceDate: editingReservation.serviceDate,
                  serviceTime: editingReservation.serviceTime,
                  pickupLocation: editingReservation.pickupLocation,
                  dropoffLocation: editingReservation.dropoffLocation,
                  specialRequirements: editingReservation.specialRequirements,
                  tripPurpose: editingReservation.tripPurpose,
                  companyName: editingReservation.companyName,
                })}
                className="flex-1 px-4 py-3 bg-[#C9A063] text-white rounded-xl font-medium hover:bg-[#B8904F] transition-colors flex items-center justify-center gap-2"
                disabled={actionLoading || (editingReservation.tripPurpose === "BUSINESS" && !editingReservation.companyName?.trim())}
              >
                {actionLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                Save Changes
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reassign Driver Modal */}
      {reassignBookingId && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-lg w-full max-h-[80vh] flex flex-col">
            <div className="flex items-center justify-between p-6 border-b border-gray-100">
              <div>
                <h3 className="text-xl font-bold text-gray-900">Assign Driver</h3>
                <p className="text-sm text-gray-500 mt-1">Booking: <span className="text-[#C9A063] font-semibold">{reassignBookingId}</span></p>
              </div>
              <button
                onClick={() => setReassignBookingId(null)}
                className="p-2 hover:bg-gray-100 rounded-lg transition-colors"
              >
                <X className="w-5 h-5 text-gray-500" />
              </button>
            </div>
            <div className="px-6 pt-4">
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Dispatch method</p>
              <div className="inline-flex rounded-xl p-1 bg-gray-100 border border-gray-200 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={() => setAssignChannel("app")}
                  className={`flex-1 sm:flex-none px-4 py-2 rounded-lg text-sm font-semibold transition-colors ${
                    assignChannel === "app"
                      ? "bg-[#1C1C1E] text-white shadow-sm"
                      : "text-gray-600 hover:text-gray-900"
                  }`}
                >
                  App
                </button>
                <button
                  type="button"
                  onClick={() => setAssignChannel("web")}
                  className={`flex-1 sm:flex-none px-4 py-2 rounded-lg text-sm font-semibold transition-colors ${
                    assignChannel === "web"
                      ? "bg-[#1C1C1E] text-white shadow-sm"
                      : "text-gray-600 hover:text-gray-900"
                  }`}
                >
                  Web URLs
                </button>
              </div>
              <p className="text-xs text-gray-500 mt-2 leading-relaxed">
                {assignChannel === "web"
                  ? "Driver gets web link; customer gets track link (email/SMS). No app notification."
                  : "Driver is notified in the app (push/SMS) to Accept or Reject."}
              </p>
            </div>
            <div className="p-6 overflow-y-auto flex-1">
              {loadingDrivers ? (
                <div className="flex items-center justify-center py-12">
                  <Loader2 className="w-6 h-6 animate-spin text-[#C9A063]" />
                </div>
              ) : availableDrivers.length === 0 ? (
                <div className="text-center py-12">
                  <UserX className="w-10 h-10 text-gray-300 mx-auto mb-3" />
                  <p className="text-gray-500 text-sm">No drivers available</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {availableDrivers.map((d: any) => (
                    <div
                      key={d.id}
                      className={`flex items-center justify-between p-4 rounded-xl border transition-all ${
                        d.wasRejected
                          ? "border-red-200 bg-red-50/50"
                          : "border-gray-200 hover:border-[#C9A063] hover:bg-amber-50/30"
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className={`w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0 ${
                          d.isActive ? "bg-green-100" : "bg-gray-100"
                        }`}>
                          <Users className={`w-4 h-4 ${d.isActive ? "text-green-600" : "text-gray-400"}`} />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <p className="text-sm font-semibold text-gray-900 truncate">{d.name}</p>
                            {d.isActive ? (
                              <span className="inline-flex items-center px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-green-100 text-green-700">Online</span>
                            ) : (
                              <span className="inline-flex items-center px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-gray-100 text-gray-500">Offline</span>
                            )}
                            {d.wasRejected && (
                              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-red-100 text-red-600">
                                <UserX className="w-2.5 h-2.5" /> Rejected
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-gray-500 truncate">{d.vehicle} • {d.vehiclePlate}</p>
                          <p className="text-xs text-gray-400">{d.phone}</p>
                        </div>
                      </div>
                      <button
                        onClick={() => handleReassign(d.id)}
                        disabled={assigningDriver === d.id}
                        title={d.wasRejected ? "Send this reservation to this driver again" : "Assign driver"}
                        className={`flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-medium transition-colors flex-shrink-0 ${
                          assigningDriver === d.id
                            ? "bg-[#C9A063] text-white opacity-70"
                            : d.wasRejected
                            ? "bg-amber-700 text-white hover:bg-amber-800"
                            : "bg-[#1C1C1E] text-white hover:bg-[#2C2C2E]"
                        }`}
                      >
                        {assigningDriver === d.id ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <UserCheck className="w-3 h-3" />
                        )}
                        {d.wasRejected ? "Send again" : "Assign"}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Trip chat transcript (read-only) */}
      {chatBookingId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-lg max-h-[85vh] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
              <div>
                <h3 className="text-base font-semibold text-gray-900">Trip chat</h3>
                <p className="text-xs text-gray-500 mt-0.5">
                  {chatBookingId}
                  {chatMeta?.status ? ` · ${chatMeta.status}` : ""}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setChatBookingId(null)}
                className="p-2 rounded-lg hover:bg-gray-100 text-gray-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3 min-h-[200px]">
              {chatLoading ? (
                <div className="flex items-center justify-center py-16">
                  <Loader2 className="w-6 h-6 animate-spin text-[#C9A063]" />
                </div>
              ) : chatError ? (
                <p className="text-sm text-red-600 text-center py-12">{chatError}</p>
              ) : chatMessages.length === 0 ? (
                <p className="text-sm text-gray-400 text-center py-12">No messages yet for this trip.</p>
              ) : (
                chatMessages.map((m) => {
                  const isDriver = m.senderType === "DRIVER";
                  const isCustomer = m.senderType === "CUSTOMER";
                  return (
                    <div
                      key={m.id}
                      className={`rounded-xl border px-3 py-2.5 ${
                        isDriver
                          ? "border-amber-100 bg-amber-50/60"
                          : isCustomer
                            ? "border-slate-200 bg-slate-50"
                            : "border-gray-200 bg-white"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span className="text-[11px] font-semibold uppercase tracking-wide text-gray-500">
                          {m.senderType}
                        </span>
                        <span className="text-[11px] text-gray-400">
                          {new Date(m.createdAt).toLocaleString()}
                        </span>
                      </div>
                      <p className="text-sm text-gray-800 whitespace-pre-wrap break-words">{m.body}</p>
                    </div>
                  );
                })
              )}
            </div>
            <div className="px-5 py-3 border-t border-gray-100 bg-gray-50 text-[11px] text-gray-500">
              Admin view is read-only. Messaging is available to driver and customer while the ride is active.
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
