"use client";
import { MapPin, Clock, Plus, ChevronDown, HelpCircle, LocateFixed, Loader2 } from 'lucide-react';
import { useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import Image from 'next/image';
import PlacesAutocomplete from '@/components/PlacesAutocomplete';
import { useGoogleMaps } from '@/components/GoogleMapsProvider';
import DatePicker from 'react-datepicker';
import 'react-datepicker/dist/react-datepicker.css';
import { APP_HOURLY_DURATIONS, APP_MIN_HOURLY_HOURS } from '@/lib/reservation-pricing';
import HeroSnowfall from '@/components/HeroSnowfall';

const heroServices = [
  { title: "Airport Transfers", href: "/services/airport-transfers", image: "/heropics/airport2.png" },
  { title: "Corporate Travel", href: "/services/corporate-travel", image: "/corporate-section-1.jpg" },
  { title: "Wedding & Events", href: "/services/wedding-events", image: "/wedding-section-1.jpg" },
  { title: "Hourly Chauffeur", href: "/services/hourly-chauffeur", image: "/hourly-section-1.jpg" },
];

const HeroSection = () => {
  const router = useRouter();
  const { isLoaded: mapsLoaded } = useGoogleMaps();
  const [bookingMode, setBookingMode] = useState<"distance" | "hourly">("distance");
  const [pickup, setPickup] = useState("");
  const [dropoff, setDropoff] = useState("");
  const [pickupDateTime, setPickupDateTime] = useState<Date | null>(null);
  const [duration, setDuration] = useState(APP_MIN_HOURLY_HOURS);
  const [durationDropdownOpen, setDurationDropdownOpen] = useState(false);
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
            setPickup(`${latitude.toFixed(5)}, ${longitude.toFixed(5)}`);
            setLocating(false);
            return;
          }

          const geocoder = new window.google.maps.Geocoder();
          const address = await new Promise<string>((resolve, reject) => {
            geocoder.geocode(
              { location: { lat: latitude, lng: longitude } },
              (results, status) => {
                if (status === "OK" && results?.[0]?.formatted_address) {
                  resolve(results[0].formatted_address);
                } else {
                  reject(new Error(String(status)));
                }
              }
            );
          });
          setPickup(address);
        } catch {
          setPickup(`${latitude.toFixed(5)}, ${longitude.toFixed(5)}`);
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

  const handleNext = () => {
    const params = new URLSearchParams();
    params.set("mode", bookingMode);
    if (pickup.trim()) params.set("pickup", pickup.trim());
    if (bookingMode === "distance" && dropoff.trim()) {
      params.set("dropoff", dropoff.trim());
    }
    if (pickupDateTime) {
      params.set("date", pickupDateTime.toISOString());
    }
    if (bookingMode === "hourly") {
      params.set("duration", duration.toString());
    }
    router.push(`/reservation${params.toString() ? "?" + params.toString() : ""}`);
  };

  return (
    <section className="relative min-h-screen w-full">

      <video
        autoPlay
        loop
        muted
        playsInline
        preload="auto"
        className="absolute inset-0 w-full h-full object-cover"
        style={{
          willChange: 'opacity'
        }}
      >
        <source src="/cover.mp4" type="video/mp4" />
      </video>
      <div className="absolute inset-0 bg-black/60"></div>
      <HeroSnowfall />

      <div className="relative z-10 flex flex-col min-h-screen pt-[100px] sm:pt-[110px]">
        <div className="max-w-[1600px] mx-auto w-full px-8">
          <div className="text-left mb-3 sm:mb-4 md:mb-5 mt-6 sm:mt-8 md:mt-12 lg:mt-16 max-w-[800px] lg:ml-[240px]">
            <p className="text-white/90 text-sm sm:text-base md:text-lg mb-3 sm:mb-4 font-normal tracking-wide">
              Reserve Your Chauffeur in Seconds
            </p>
            <h1 className="text-white text-2xl sm:text-3xl md:text-4xl lg:text-4xl xl:text-5xl font-bold leading-tight max-w-[800px]">
              Luxury Chauffeur & Airport Limo Service in Canada
            </h1>
            <p className="text-white text-sm sm:text-base md:text-lg mt-4 max-w-[700px] leading-relaxed">
              SARJ Worldwide provides luxury chauffeur services for airport transfers, corporate travel, and private occasions across 15+ Canadian cities. Enjoy professional chauffeurs, premium vehicles, and seamless journeys with comfort and discretion.
            </p>
          </div>
        </div>

        <div id="book" className="w-full max-w-[900px] mt-1 sm:mt-2 md:mt-3 lg:mt-4 mb-8 sm:mb-10 mx-auto px-4 sm:px-6 md:px-8">
          {/* Booking Mode Toggle */}
          <div className="flex justify-center mb-4">
            <div className="inline-flex rounded-full p-1 bg-gradient-to-r from-[#1a1a2e]/90 to-[#16213e]/90 backdrop-blur-md border border-[#C9A063]/30 shadow-xl">
              <button
                type="button"
                onClick={() => setBookingMode("distance")}
                className={`relative px-6 sm:px-8 py-2.5 rounded-full text-[12px] sm:text-[13px] font-semibold tracking-wide transition-all duration-300 ${bookingMode === "distance"
                  ? "bg-gradient-to-r from-[#C9A063] to-[#D4AF6F] text-white shadow-lg"
                  : "text-white/90 hover:text-white hover:bg-white/10"
                  }`}
              >
                DISTANCE
              </button>
              <button
                type="button"
                onClick={() => {
                  setBookingMode("hourly");
                  setDropoff("");
                }}
                className={`relative px-6 sm:px-8 py-2.5 rounded-full text-[12px] sm:text-[13px] font-semibold tracking-wide transition-all duration-300 ${bookingMode === "hourly"
                  ? "bg-gradient-to-r from-[#C9A063] to-[#D4AF6F] text-white shadow-lg"
                  : "text-white/90 hover:text-white hover:bg-white/10"
                  }`}
              >
                HOURLY
              </button>
            </div>
          </div>

          {/* Stack below lg so tablet/phone don't squeeze the pill bar */}
          <div className="bg-white rounded-3xl lg:rounded-full shadow-2xl px-4 py-4 sm:px-5 sm:py-4 lg:px-6 lg:py-4 relative z-30">
            <div className="flex flex-col lg:flex-row lg:items-center gap-3 lg:gap-0">
              {/* Pickup Location */}
              <div className="flex items-center gap-2.5 flex-1 min-w-0 lg:px-2">
                <div className="w-8 h-8 rounded-full bg-[#C9A063]/10 flex items-center justify-center flex-shrink-0">
                  <MapPin className="w-4 h-4 text-[#C9A063]" strokeWidth={2} />
                </div>
                <div className="flex flex-col flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2 mb-0.5">
                    <label className="text-[11px] sm:text-[12px] font-semibold text-gray-500 uppercase tracking-wide">
                      Pickup
                    </label>
                    <button
                      type="button"
                      onClick={handleGetMyLocation}
                      disabled={locating}
                      className="inline-flex items-center gap-1 text-[10px] sm:text-[11px] font-semibold text-[#7A5A22] hover:text-[#5E4418] disabled:opacity-60 transition-colors whitespace-nowrap"
                      title="Use your current location"
                    >
                      {locating ? (
                        <Loader2 className="w-3 h-3 animate-spin" strokeWidth={2.5} />
                      ) : (
                        <LocateFixed className="w-3 h-3" strokeWidth={2.5} />
                      )}
                      {locating ? "Locating…" : "Get my location"}
                    </button>
                  </div>
                  <PlacesAutocomplete
                    value={pickup}
                    onChange={(v) => {
                      setPickup(v);
                      if (locationError) setLocationError(null);
                    }}
                    placeholder="Enter pickup location"
                    className="text-base lg:text-[15px] text-gray-900 placeholder:text-gray-400 outline-none bg-transparent w-full min-h-11 lg:min-h-0 py-1.5 lg:py-0.5 border-0 focus:ring-0"
                  />
                  {locationError && (
                    <p className="text-[10px] text-red-500 mt-0.5 leading-tight">{locationError}</p>
                  )}
                </div>
              </div>

              {bookingMode === "distance" && (
                <>
                  <div className="hidden lg:block w-px self-stretch bg-gray-200 flex-shrink-0 mx-2"></div>
                  <div className="lg:hidden h-px w-full bg-gray-200 flex-shrink-0"></div>

                  {/* Drop-off Location */}
                  <div className="flex items-center gap-2.5 flex-1 min-w-0 lg:px-2">
                    <div className="w-8 h-8 rounded-full bg-[#C9A063]/10 flex items-center justify-center flex-shrink-0">
                      <MapPin className="w-4 h-4 text-[#C9A063]" strokeWidth={2} />
                    </div>
                    <div className="flex flex-col flex-1 min-w-0">
                      <label className="text-[11px] sm:text-[12px] font-semibold text-gray-500 uppercase tracking-wide mb-0.5">Drop-off</label>
                      <PlacesAutocomplete
                        value={dropoff}
                        onChange={setDropoff}
                        placeholder="Enter drop-off location"
                        className="text-base lg:text-[15px] text-gray-900 placeholder:text-gray-400 outline-none bg-transparent w-full min-h-11 lg:min-h-0 py-1.5 lg:py-0.5 border-0 focus:ring-0"
                      />
                    </div>
                  </div>
                </>
              )}

              <div className="hidden lg:block w-px self-stretch bg-gray-200 flex-shrink-0 mx-2"></div>
              <div className="lg:hidden h-px w-full bg-gray-200 flex-shrink-0"></div>

              {/* Pick-up Time */}
              <div className="flex items-center gap-2.5 flex-1 min-w-0 lg:px-2 hero-datepicker">
                <div className="w-8 h-8 rounded-full bg-[#C9A063]/10 flex items-center justify-center flex-shrink-0">
                  <Clock className="w-4 h-4 text-[#C9A063]" strokeWidth={2} />
                </div>
                <div className="flex flex-col flex-1 min-w-0">
                  <label className="text-[11px] sm:text-[12px] font-semibold text-gray-500 uppercase tracking-wide mb-0.5">Pick-up Time</label>
                  <DatePicker
                    selected={pickupDateTime}
                    onChange={(date: Date | null) => setPickupDateTime(date)}
                    showTimeSelect
                    timeIntervals={15}
                    timeCaption="Time"
                    dateFormat="MMM d, h:mm aa"
                    timeFormat="h:mm aa"
                    minDate={new Date()}
                    placeholderText="Select date & time"
                    withPortal
                    className="text-base lg:text-[15px] text-gray-900 placeholder:text-gray-400 outline-none bg-transparent w-full min-h-11 lg:min-h-0 py-1.5 lg:py-0.5 border-0 focus:ring-0 cursor-pointer"
                  />
                </div>
              </div>

              {/* Duration Field - Only shows for Hourly mode */}
              {bookingMode === "hourly" && (
                <>
                  <div className="hidden lg:block w-px self-stretch bg-gray-200 flex-shrink-0 mx-2"></div>
                  <div className="lg:hidden h-px w-full bg-gray-200 flex-shrink-0"></div>

                  <div className="flex items-center gap-2.5 flex-1 min-w-0 lg:px-2 relative">
                    <div className="w-8 h-8 rounded-full bg-[#C9A063]/10 flex items-center justify-center flex-shrink-0">
                      <HelpCircle className="w-4 h-4 text-[#C9A063]" strokeWidth={2} />
                    </div>
                    <div className="flex flex-col flex-1 min-w-0 relative">
                      <label className="text-[11px] sm:text-[12px] font-semibold text-gray-500 uppercase tracking-wide mb-0.5 flex items-center gap-1">
                        Duration (in hours)
                        <span
                          className="text-[#C9A063] cursor-help"
                          title="Minimum 3 hours required for hourly booking"
                        >
                          <HelpCircle className="w-3 h-3" />
                        </span>
                      </label>
                      <div className="relative">
                        <button
                          type="button"
                          onClick={() => setDurationDropdownOpen(!durationDropdownOpen)}
                          className="w-full flex items-center justify-between text-base lg:text-[15px] text-gray-900 outline-none bg-transparent min-h-11 lg:min-h-0 py-1.5 lg:py-0.5"
                        >
                          <span>{duration} hours</span>
                          <ChevronDown className={`w-4 h-4 text-gray-400 transition-transform duration-200 ${durationDropdownOpen ? 'rotate-180' : ''}`} />
                        </button>

                        {durationDropdownOpen && (
                          <div className="absolute top-full left-0 mt-2 w-full bg-white rounded-xl shadow-xl border border-gray-100 z-50 max-h-[200px] overflow-y-auto">
                            {APP_HOURLY_DURATIONS.map((hours) => (
                              <button
                                key={hours}
                                type="button"
                                onClick={() => {
                                  setDuration(hours);
                                  setDurationDropdownOpen(false);
                                }}
                                className={`w-full px-4 py-2.5 text-left text-[14px] hover:bg-[#C9A063]/10 transition-colors ${duration === hours ? 'bg-[#C9A063]/10 text-[#C9A063] font-semibold' : 'text-gray-700'
                                  }`}
                              >
                                {hours} hours
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </>
              )}

              {/* Next Button */}
              <div className="flex-shrink-0 mt-3 lg:mt-0 lg:ml-3">
                <button
                  type="button"
                  onClick={handleNext}
                  className="w-full lg:w-auto bg-gradient-to-r from-black via-gray-900 to-black text-white px-6 py-3 sm:px-7 sm:py-3.5 rounded-full text-[13px] sm:text-[14px] font-semibold hover:from-gray-900 hover:via-black hover:to-gray-900 hover:scale-105 hover:shadow-[0_8px_30px_rgba(0,0,0,0.4)] transition-all duration-300 backdrop-blur-sm border border-white/10 whitespace-nowrap"
                >
                  Reserve
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Service Cards - Right Side Vertical */}
        <div className="hidden lg:flex absolute right-6 xl:right-10 top-[55%] -translate-y-1/2 z-20 flex-col gap-5">
          {heroServices.map((service, index) => (
            <Link
              key={index}
              href={service.href}
              className="group relative w-[100px] h-[100px] xl:w-[115px] xl:h-[115px] overflow-hidden rounded-xl bg-white/10 backdrop-blur-sm border border-white/10 hover:border-[#C9A063]/40 transition-all duration-500 shadow-md hover:shadow-lg opacity-80 hover:opacity-100"
            >
              <Image
                src={service.image}
                alt={service.title}
                fill
                sizes="115px"
                className="object-cover opacity-80 group-hover:opacity-100 group-hover:scale-110 transition-all duration-500"
              />
              <div className="absolute bottom-0 left-0 right-0 h-8 bg-gradient-to-t from-black/40 to-transparent" />

              {/* Plus Icon - appears on hover */}
              <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-all duration-300">
                <div className="w-10 h-10 rounded-full bg-[#C9A063] flex items-center justify-center shadow-lg transform scale-50 group-hover:scale-100 transition-transform duration-300">
                  <Plus className="w-5 h-5 text-white" strokeWidth={2.5} />
                </div>
              </div>

              {/* Title */}
              <div className="absolute bottom-0 left-0 right-0 p-2">
                <h3 className="text-white text-[10px] xl:text-xs font-semibold tracking-wide uppercase text-center group-hover:text-[#C9A063] transition-colors duration-300 leading-tight">
                  {service.title}
                </h3>
              </div>
            </Link>
          ))}
        </div>

        {/* Mobile Service Cards - Bottom */}
        <div className="lg:hidden w-full px-4 pb-8">
          <div className="grid grid-cols-2 gap-3 sm:gap-4">
            {heroServices.map((service, index) => (
              <Link
                key={index}
                href={service.href}
                className="group relative aspect-[4/3] sm:aspect-[16/9] overflow-hidden rounded-xl bg-black/40 backdrop-blur-md border border-white/10 shadow-lg"
              >
                <Image
                  src={service.image}
                  alt={service.title}
                  fill
                  sizes="(max-width: 640px) 50vw, 30vw"
                  className="object-cover opacity-80 group-hover:opacity-100 transition-all duration-300"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/30 to-transparent" />
                <div className="absolute bottom-0 left-0 right-0 p-3 sm:p-4 flex items-end">
                  <h3 className="text-white text-[11px] sm:text-[13px] font-bold tracking-wide uppercase leading-tight group-hover:text-[#C9A063] transition-colors">
                    {service.title}
                  </h3>
                </div>
              </Link>
            ))}
          </div>
        </div>
      </div>

      <style jsx global>{`
        .hero-datepicker .react-datepicker-wrapper {
          width: 100%;
        }
        .hero-datepicker .react-datepicker__input-container input {
          width: 100%;
        }
        .hero-datepicker .react-datepicker-popper {
          z-index: 50;
        }
      `}</style>
    </section>
  );
};

export default HeroSection;
