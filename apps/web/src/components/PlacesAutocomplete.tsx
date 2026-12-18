"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { createPortal } from "react-dom";
import { useGoogleMaps } from "./GoogleMapsProvider";
import { MapPin, Navigation, Plane, Building2, Loader2 } from "lucide-react";
import {
  getDefaultPlacesLocationBias,
  getPlacesCountryCodes,
} from "@/lib/places-countries";
import {
  composePlaceDisplayAddress,
  formatPredictionSecondary,
} from "@/lib/places-display";

interface PlacesAutocompleteProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
}

interface Prediction {
  place_id: string;
  description: string;
  structured_formatting: {
    main_text: string;
    secondary_text: string;
  };
  types: string[];
}

type DropdownLayout = {
  top?: number;
  bottom?: number;
  left: number;
  width: number;
  maxHeight: number;
  caretLeft: number;
  placement: "above" | "below" | "sheet";
};

const DEBOUNCE_MS = 220;
const MIN_INPUT_LENGTH = 2;
const PLACES_OPEN_EVENT = "sarj:places-open";
const PLACES_CLOSE_EVENT = "sarj:places-close";

function HighlightMatch({ text, query }: { text: string; query: string }) {
  if (!query.trim()) return <>{text}</>;
  const lowerText = text.toLowerCase();
  const lowerQuery = query.trim().toLowerCase();
  const idx = lowerText.indexOf(lowerQuery);
  if (idx === -1) return <>{text}</>;
  return (
    <>
      {text.slice(0, idx)}
      <span className="font-semibold text-gray-900">{text.slice(idx, idx + query.trim().length)}</span>
      {text.slice(idx + query.trim().length)}
    </>
  );
}

function notifyPlacesOpen(open: boolean) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(open ? PLACES_OPEN_EVENT : PLACES_CLOSE_EVENT));
  document.body.classList.toggle("places-autocomplete-open", open);
}

export default function PlacesAutocomplete({
  value,
  onChange,
  placeholder = "Enter address",
  className = "",
}: PlacesAutocompleteProps) {
  const [predictions, setPredictions] = useState<Prediction[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [inputValue, setInputValue] = useState(value);
  const [isUserTyping, setIsUserTyping] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const [layout, setLayout] = useState<DropdownLayout>({
    top: 0,
    left: 12,
    width: 300,
    maxHeight: 280,
    caretLeft: 24,
    placement: "below",
  });
  const [mounted, setMounted] = useState(false);

  const autocompleteService = useRef<google.maps.places.AutocompleteService | null>(null);
  const placesService = useRef<google.maps.places.PlacesService | null>(null);
  const sessionTokenRef = useRef<google.maps.places.AutocompleteSessionToken | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const debounceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const requestIdRef = useRef(0);
  const [resolvingPlaceId, setResolvingPlaceId] = useState<string | null>(null);

  const { isLoaded } = useGoogleMaps();

  useEffect(() => {
    setMounted(true);
  }, []);

  const refreshSessionToken = useCallback(() => {
    if (window.google?.maps?.places) {
      sessionTokenRef.current = new window.google.maps.places.AutocompleteSessionToken();
    }
  }, []);

  const closeDropdown = useCallback(() => {
    setIsOpen(false);
    setIsUserTyping(false);
    setHighlightedIndex(-1);
    notifyPlacesOpen(false);
  }, []);

  const updatePosition = useCallback(() => {
    if (!inputRef.current || typeof window === "undefined") return;

    const rect = inputRef.current.getBoundingClientRect();
    const vv = window.visualViewport;
    const vvTop = vv?.offsetTop ?? 0;
    const vvHeight = vv?.height ?? window.innerHeight;
    const vvWidth = vv?.width ?? window.innerWidth;
    const vvBottom = vvTop + vvHeight;
    const isMobile = window.innerWidth < 640;

    if (isMobile) {
      // Sheet sits above the soft keyboard / Safari chrome using visualViewport.
      const gapBelowViewport = Math.max(0, window.innerHeight - vvBottom);
      const sheetMax = Math.min(320, Math.max(180, vvHeight * 0.42));
      setLayout({
        bottom: gapBelowViewport + 10,
        left: 12,
        width: Math.max(0, vvWidth - 24),
        maxHeight: sheetMax,
        caretLeft: 24,
        placement: "sheet",
      });
      return;
    }

    const dropdownWidth = Math.min(vvWidth - 24, Math.max(rect.width + 56, 360));
    const left = Math.max(12, Math.min(rect.left - 28, vvWidth - dropdownWidth - 12));
    const caretLeft = Math.min(
      Math.max(rect.left + rect.width / 2 - left - 8, 20),
      dropdownWidth - 28
    );

    const spaceBelow = vvBottom - rect.bottom - 16;
    const spaceAbove = rect.top - vvTop - 16;
    const preferBelow = spaceBelow >= 200 || spaceBelow >= spaceAbove;
    const maxHeight = Math.min(320, Math.max(160, preferBelow ? spaceBelow : spaceAbove));

    if (preferBelow) {
      setLayout({
        top: rect.bottom + 10,
        left,
        width: dropdownWidth,
        maxHeight,
        caretLeft,
        placement: "below",
      });
    } else {
      setLayout({
        top: Math.max(vvTop + 8, rect.top - 10 - maxHeight),
        left,
        width: dropdownWidth,
        maxHeight,
        caretLeft,
        placement: "above",
      });
    }
  }, []);

  useEffect(() => {
    if (!isUserTyping) {
      setInputValue(value);
    }
  }, [value, isUserTyping]);

  useEffect(() => {
    if (isLoaded && window.google?.maps?.places) {
      if (!autocompleteService.current) {
        autocompleteService.current = new google.maps.places.AutocompleteService();
      }
      if (!placesService.current) {
        // Attribution container required by PlacesService (not shown in UI)
        const attribution = document.createElement("div");
        placesService.current = new google.maps.places.PlacesService(attribution);
      }
      if (!sessionTokenRef.current) refreshSessionToken();
    }
  }, [isLoaded, refreshSessionToken]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent | TouchEvent) => {
      const target = event.target as Node;
      if (
        inputRef.current &&
        !inputRef.current.contains(target) &&
        dropdownRef.current &&
        !dropdownRef.current.contains(target)
      ) {
        closeDropdown();
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("touchstart", handleClickOutside, { passive: true });
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("touchstart", handleClickOutside);
    };
  }, [closeDropdown]);

  useEffect(() => {
    if (!isOpen) {
      notifyPlacesOpen(false);
      return;
    }

    notifyPlacesOpen(true);
    updatePosition();

    const onViewportChange = () => updatePosition();
    window.addEventListener("scroll", onViewportChange, true);
    window.addEventListener("resize", onViewportChange);
    window.visualViewport?.addEventListener("resize", onViewportChange);
    window.visualViewport?.addEventListener("scroll", onViewportChange);

    return () => {
      window.removeEventListener("scroll", onViewportChange, true);
      window.removeEventListener("resize", onViewportChange);
      window.visualViewport?.removeEventListener("resize", onViewportChange);
      window.visualViewport?.removeEventListener("scroll", onViewportChange);
    };
  }, [isOpen, updatePosition]);

  useEffect(() => {
    return () => notifyPlacesOpen(false);
  }, []);

  const fetchPredictions = useCallback(
    (input: string) => {
      const trimmed = input.trim();

      if (!autocompleteService.current || trimmed.length < MIN_INPUT_LENGTH) {
        setPredictions([]);
        setIsOpen(false);
        setIsLoading(false);
        setHighlightedIndex(-1);
        notifyPlacesOpen(false);
        return;
      }

      const requestId = ++requestIdRef.current;
      setIsLoading(true);
      setIsOpen(true);
      updatePosition();

      const countries = getPlacesCountryCodes();
      const bias = getDefaultPlacesLocationBias();
      autocompleteService.current.getPlacePredictions(
        {
          input: trimmed,
          ...(countries && countries.length > 0
            ? {
                componentRestrictions: {
                  country: countries.length === 1 ? countries[0] : countries,
                },
              }
            : {}),
          // Soft bias so partial CA/PK/US street names rank locally
          // (full paste-from-Google already works without this).
          location: new google.maps.LatLng(bias.lat, bias.lng),
          radius: bias.radiusMeters,
          sessionToken: sessionTokenRef.current ?? undefined,
        },
        (results, status) => {
          if (requestId !== requestIdRef.current) return;

          setIsLoading(false);

          if (status === google.maps.places.PlacesServiceStatus.OK && results?.length) {
            setPredictions(results as unknown as Prediction[]);
            setIsOpen(true);
            setHighlightedIndex(0);
            updatePosition();
            return;
          }

          setPredictions([]);
          setHighlightedIndex(-1);
          setIsOpen(
            trimmed.length >= MIN_INPUT_LENGTH &&
              status === google.maps.places.PlacesServiceStatus.ZERO_RESULTS
          );
        }
      );
    },
    [updatePosition]
  );

  const scheduleFetch = useCallback(
    (nextValue: string) => {
      if (debounceTimer.current) {
        clearTimeout(debounceTimer.current);
      }
      debounceTimer.current = setTimeout(() => {
        fetchPredictions(nextValue);
      }, DEBOUNCE_MS);
    },
    [fetchPredictions]
  );

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const newValue = e.target.value;
    setInputValue(newValue);
    setIsUserTyping(true);
    onChange(newValue);

    if (newValue.trim().length >= MIN_INPUT_LENGTH) {
      setIsOpen(true);
      setIsLoading(true);
      updatePosition();
    } else {
      setIsOpen(false);
      setIsLoading(false);
      setPredictions([]);
      notifyPlacesOpen(false);
    }

    scheduleFetch(newValue);
  };

  /** Resolve place_id → customer label (keeps airport/POI name + postal address). */
  const resolveDisplayAddress = useCallback(
    (prediction: Prediction): Promise<string | null> => {
      return new Promise((resolve) => {
        if (!placesService.current) {
          resolve(null);
          return;
        }
        placesService.current.getDetails(
          {
            placeId: prediction.place_id,
            fields: ["formatted_address", "name", "types", "address_component"],
            sessionToken: sessionTokenRef.current ?? undefined,
          },
          (place, status) => {
            if (status !== google.maps.places.PlacesServiceStatus.OK || !place) {
              resolve(null);
              return;
            }
            const composed = composePlaceDisplayAddress({
              name: place.name,
              formattedAddress: place.formatted_address,
              types: place.types?.length ? place.types : prediction.types,
              predictionMainText: prediction.structured_formatting.main_text,
              predictionDescription: prediction.description,
            });
            resolve(composed.trim() || null);
          }
        );
      });
    },
    []
  );

  const handleSelect = async (prediction: Prediction) => {
    setResolvingPlaceId(prediction.place_id);
    setIsLoading(true);

    // Optimistic: show prediction while details load
    const optimistic = composePlaceDisplayAddress({
      name: prediction.structured_formatting.main_text,
      formattedAddress: prediction.description,
      types: prediction.types,
      predictionMainText: prediction.structured_formatting.main_text,
      predictionDescription: prediction.description,
    });
    setInputValue(optimistic);

    let address = optimistic;
    try {
      const detailed = await resolveDisplayAddress(prediction);
      if (detailed?.trim()) {
        address = detailed.trim();
      }
    } catch {
      // keep optimistic / prediction label
    }

    setInputValue(address);
    onChange(address);
    setPredictions([]);
    setIsOpen(false);
    setIsLoading(false);
    setResolvingPlaceId(null);
    setIsUserTyping(false);
    setHighlightedIndex(-1);
    notifyPlacesOpen(false);
    refreshSessionToken();
    inputRef.current?.blur();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!isOpen && e.key !== "ArrowDown") return;

    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (!isOpen && inputValue.trim().length >= MIN_INPUT_LENGTH) {
        fetchPredictions(inputValue);
        return;
      }
      if (predictions.length > 0) {
        setHighlightedIndex((prev) => (prev + 1) % predictions.length);
      }
      return;
    }

    if (e.key === "ArrowUp") {
      e.preventDefault();
      if (predictions.length > 0) {
        setHighlightedIndex((prev) =>
          prev <= 0 ? predictions.length - 1 : prev - 1
        );
      }
      return;
    }

    if (e.key === "Enter" && highlightedIndex >= 0 && predictions[highlightedIndex]) {
      e.preventDefault();
      handleSelect(predictions[highlightedIndex]);
      return;
    }

    if (e.key === "Escape") {
      closeDropdown();
    }
  };

  const getIcon = (types: string[]) => {
    if (types.includes("airport")) {
      return <Plane className="w-4 h-4 text-[#C9A063]" strokeWidth={2} />;
    }
    if (types.includes("transit_station") || types.includes("train_station")) {
      return <Navigation className="w-4 h-4 text-blue-500" strokeWidth={2} />;
    }
    if (types.includes("establishment") || types.includes("point_of_interest")) {
      return <Building2 className="w-4 h-4 text-purple-500" strokeWidth={2} />;
    }
    return <MapPin className="w-4 h-4 text-gray-400" strokeWidth={2} />;
  };

  const showDropdown =
    mounted && isOpen && (isLoading || predictions.length > 0);

  const isSheet = layout.placement === "sheet";

  return (
    <>
      <input
        ref={inputRef}
        type="text"
        value={inputValue}
        onChange={handleInputChange}
        onKeyDown={handleKeyDown}
        onFocus={() => {
          window.setTimeout(() => {
            inputRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
            updatePosition();
          }, 250);
          if (inputValue.trim().length >= MIN_INPUT_LENGTH) {
            fetchPredictions(inputValue);
          }
        }}
        placeholder={placeholder}
        className={className}
        autoComplete="off"
        enterKeyHint="search"
        aria-autocomplete="list"
        aria-expanded={showDropdown}
        role="combobox"
      />

      {showDropdown &&
        createPortal(
          <div
            ref={dropdownRef}
            style={{
              position: "fixed",
              top: layout.top,
              bottom: layout.bottom,
              left: layout.left,
              width: layout.width,
              maxHeight: layout.maxHeight,
              zIndex: 100000,
            }}
            className={`places-autocomplete-dropdown ${isSheet ? "places-autocomplete-sheet" : ""}`}
            role="listbox"
          >
            {!isSheet ? (
              <div
                className={`absolute w-3 h-3 bg-white border-l border-t border-gray-200/90 rotate-45 ${
                  layout.placement === "above"
                    ? "-bottom-[6px] border-l-0 border-t-0 border-r border-b"
                    : "-top-[6px]"
                }`}
                style={{ left: layout.caretLeft }}
                aria-hidden
              />
            ) : null}

            <div className="relative flex flex-col h-full max-h-[inherit] bg-white rounded-2xl shadow-[0_12px_40px_rgba(0,0,0,0.18)] border border-gray-200/90 overflow-hidden">
              {isSheet ? (
                <div className="shrink-0 flex items-center justify-between gap-3 px-4 pt-3 pb-2 border-b border-gray-100">
                  <p className="text-[13px] font-semibold text-gray-800 truncate">
                    Choose a location
                  </p>
                  <button
                    type="button"
                    onClick={closeDropdown}
                    className="min-h-11 px-3 rounded-lg text-[13px] font-semibold text-gray-600 bg-gray-100 active:bg-gray-200"
                  >
                    Done
                  </button>
                </div>
              ) : null}

              <div
                className="places-autocomplete-list flex-1 overflow-y-auto overscroll-contain py-1 divide-y divide-gray-100/80"
                style={{ maxHeight: isSheet ? undefined : layout.maxHeight - 40 }}
              >
                {isLoading && predictions.length === 0 ? (
                  <div className="flex items-center gap-2.5 px-4 py-3.5 text-[13px] text-gray-500">
                    <Loader2 className="w-4 h-4 animate-spin text-[#C9A063]" />
                    Searching locations...
                  </div>
                ) : predictions.length === 0 ? (
                  <div className="px-4 py-3.5 text-[13px] text-gray-500">
                    No matching places. Try a fuller address.
                  </div>
                ) : (
                  predictions.map((prediction, index) => {
                    const isHighlighted = index === highlightedIndex;
                    return (
                      <button
                        key={prediction.place_id}
                        type="button"
                        role="option"
                        aria-selected={isHighlighted}
                        onMouseEnter={() => setHighlightedIndex(index)}
                        onClick={() => handleSelect(prediction)}
                        className={`w-full flex items-center gap-3 px-4 min-h-14 py-3 text-left transition-colors duration-100 ${
                          isHighlighted
                            ? "bg-[#C9A063]/8"
                            : "hover:bg-gray-50 active:bg-[#C9A063]/10"
                        }`}
                      >
                        <div
                          className={`w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0 transition-colors ${
                            isHighlighted ? "bg-[#C9A063]/15" : "bg-gray-100"
                          }`}
                        >
                          {getIcon(prediction.types)}
                        </div>
                        <div className="flex-1 min-w-0 pr-1">
                          <div className="text-[15px] font-medium text-gray-900 leading-snug break-words">
                            <HighlightMatch
                              text={prediction.structured_formatting.main_text}
                              query={inputValue}
                            />
                            {resolvingPlaceId === prediction.place_id ? (
                              <Loader2 className="inline-block ml-2 w-3.5 h-3.5 animate-spin text-[#C9A063] align-[-2px]" />
                            ) : null}
                          </div>
                          <div className="text-[12px] text-gray-500 leading-snug mt-0.5 break-words">
                            {formatPredictionSecondary({
                              mainText: prediction.structured_formatting.main_text,
                              secondaryText:
                                prediction.structured_formatting.secondary_text,
                              description: prediction.description,
                              types: prediction.types,
                            })}
                          </div>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>

              <div className="shrink-0 px-4 py-2 bg-gray-50/95 border-t border-gray-100">
                <img
                  src="https://maps.gstatic.com/mapfiles/api-3/images/powered-by-google-on-white3.png"
                  alt="Powered by Google"
                  className="h-3 opacity-80"
                />
              </div>
            </div>
          </div>,
          document.body
        )}

      <style jsx global>{`
        .places-autocomplete-list {
          scrollbar-width: thin;
          scrollbar-color: #d1d5db transparent;
          -webkit-overflow-scrolling: touch;
        }
        .places-autocomplete-list::-webkit-scrollbar {
          width: 6px;
        }
        .places-autocomplete-list::-webkit-scrollbar-track {
          background: transparent;
        }
        .places-autocomplete-list::-webkit-scrollbar-thumb {
          background: #d1d5db;
          border-radius: 999px;
        }
        .places-autocomplete-sheet {
          padding-bottom: env(safe-area-inset-bottom, 0px);
        }
        body.places-autocomplete-open {
          overflow: hidden;
        }
      `}</style>
    </>
  );
}

export { PLACES_OPEN_EVENT, PLACES_CLOSE_EVENT };
