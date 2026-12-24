// =============================================================
// components/ui/LocationAutocomplete.tsx
// =============================================================
// Google Places-powered location autocomplete for Trustia.gr.
//
// WHY Google Places?
//   Greece has hundreds of duplicate place names (e.g. 100+ villages
//   all called "Αγγελοχώρι"). Google Places Autocomplete returns a
//   fully-disambiguated path:
//   "Αγγελοχώρι, Δήμος Θερμαϊκού, Θεσσαλονίκη"
//   so the user can pick the exact one they mean.
//
//   After selection we store:
//     - placeId    → unique Google identifier, stable across renames
//     - displayName → full human-readable path shown in the UI
//     - lat / lng  → for radius-based proximity matching (PRD §74)
//     - municipality → Δήμος, extracted from address_components
//
// Architecture overview:
//   1. User types → debounce 150 ms → fetch /api/villages?q=…: our own
//      areas and every village of Greece. Their placeId is "own-…" for an
//      area and "gn-…" for a village.
//
//   2. Only when that finds nothing, fetch /api/places?input=… (Google,
//      through our server, which keeps the key off the browser). Without
//      billing at Google the answer is empty and the typed text counts.
//
//   3. User clicks / keyboards a suggestion. For one of Google's → fetch
//      /api/places?placeId=… to get geometry + address components.
//
//   4. onSelect() is called with the resolved LocationResult.
//
// Keyboard navigation:
//   ↓ / ↑  — move highlighted index
//   Enter  — select highlighted item (or submit parent form if closed)
//   Escape — close dropdown without selecting
//
// ARIA pattern: combobox (role="combobox") + listbox (role="listbox")
//   per WAI-ARIA 1.2 combobox pattern.
//
// "Near me" (nearMe): the browser asks for permission when it is pressed,
//   never before. The position is rounded to about 1 km, turned into the name
//   of the closest place, and forgotten.
//
// Styling: matches Input.tsx / globals.css ".ui-field-*" classes so
//   this component drops in wherever a regular <Input> would go.
// =============================================================

"use client";

import { useSay } from "@/lib/say";
import React, {
  useState,
  useEffect,
  useRef,
  useCallback,
  useId,
} from "react";
import { useLocale } from "next-intl";
import { LocateFixed, MapPin, Loader2, X } from "lucide-react";
import { placeName } from "@/lib/places";
import { sureOf, type FoundPlace } from "@/lib/area-choice";

/** The open list at its longest, in pixels: about four and a half places */
const LIST_HEIGHT = 280;

// ── Types ──────────────────────────────────────────────────────

/**
 * The resolved location object passed to onSelect().
 * Store all four fields in your database / URL params.
 */
export interface LocationResult {
  /** Google's stable unique identifier for this place */
  placeId:      string;
  /** Fully-disambiguated display string, e.g. "Αγγελοχώρι, Δήμος Θερμαϊκού, Θεσσαλονίκη" */
  displayName:  string;
  /** WGS-84 latitude — used for radius-based proximity matching */
  lat:          number;
  /** WGS-84 longitude */
  lng:          number;
  /** Greek municipality (Δήμος), extracted from address_components */
  municipality: string;
}

/** A single row in the autocomplete dropdown */
interface Prediction {
  place_id:    string;
  description: string; // already fully-disambiguated by Google
  structured_formatting: {
    main_text:      string; // the local place name
    secondary_text: string; // parent context (municipality, region)
  };
  /** From our own list (lib/regions.ts), when Google has nothing to say */
  own?: FoundPlace;
}

export interface LocationAutocompleteProps {
  /** Called when the user selects a location from the list */
  onSelect:      (location: LocationResult) => void;
  /** Called with the raw text on every keystroke and on clear. Lets a form use
      what was typed when no suggestion was picked, and drop an outdated pick. */
  onTextChange?: (text: string) => void;
  placeholder?:  string;
  /** Pre-fill the text field (display string only, not a full LocationResult) */
  defaultValue?: string;
  /** Red border + error message below the field */
  error?:        string;
  /** Offers "Near me" under the field, with the position of the device.
   *  "keeps-place": gone from sight while something is typed, but the button below it does not move under the finger */
  nearMe?:       boolean | "keeps-place";
  /** Only places we have an id for: our areas and the villages, never Google's */
  ownOnly?:      boolean;
  /** Extra CSS class on the root element */
  className?:    string;
}

// ── Module-level state for script loading ─────────────────────
// We load the Google Maps JS API only once per page, even if
// multiple <LocationAutocomplete> components mount simultaneously.
// The script is used only as a fallback for PlacesService.getDetails()
// when our server proxy is unavailable.
let gmScriptState: "idle" | "loading" | "ready" | "error" = "idle";
const gmReadyCallbacks: Array<() => void> = [];

/**
 * Append the Google Maps JS API script to <head> exactly once.
 * Returns a Promise that resolves when `window.google.maps` is ready.
 *
 * API key: reads NEXT_PUBLIC_GOOGLE_MAPS_API_KEY, falling back to
 * NEXT_PUBLIC_GOOGLE_PLACES_KEY (our legacy name).
 */
function loadGoogleMapsScript(): Promise<void> {
  return new Promise((resolve, reject) => {
    // Already loaded
    if (gmScriptState === "ready") { resolve(); return; }

    // Queue up this resolver; it will be called once the script fires
    gmReadyCallbacks.push(resolve);

    // Already loading — just wait for the existing script
    if (gmScriptState === "loading") return;

    gmScriptState = "loading";

    const apiKey =
      process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY ??
      process.env.NEXT_PUBLIC_GOOGLE_PLACES_KEY ??
      "";

    if (!apiKey) {
      gmScriptState = "error";
      reject(
        new Error(
          "Missing NEXT_PUBLIC_GOOGLE_MAPS_API_KEY — " +
          "add it to .env.local to enable location autocomplete.",
        ),
      );
      return;
    }

    // Global callback invoked by the Maps script once it's parsed
    (window as Window & { __gmInit__?: () => void }).__gmInit__ = () => {
      gmScriptState = "ready";
      gmReadyCallbacks.forEach((cb) => cb());
      gmReadyCallbacks.length = 0;
    };

    const script    = document.createElement("script");
    script.src      = `https://maps.googleapis.com/maps/api/js?key=${apiKey}&libraries=places&language=el&callback=__gmInit__`;
    script.async    = true;
    script.defer    = true;
    script.onerror  = () => {
      gmScriptState = "error";
      reject(new Error("Failed to load Google Maps JS API"));
    };
    document.head.appendChild(script);
  });
}

// ── Helpers ────────────────────────────────────────────────────

/**
 * Extract the Greek municipality (Δήμος) from a place's address_components.
 *
 * Google returns Greek admin levels as:
 *   administrative_area_level_3 → municipality (most specific, preferred)
 *   administrative_area_level_4 → community (sometimes present)
 *   locality                    → city / town (fallback)
 */
function extractMunicipality(
  components: google.maps.GeocoderAddressComponent[],
): string {
  const preferred = [
    "administrative_area_level_3",
    "administrative_area_level_4",
    "locality",
    "administrative_area_level_2",
  ];

  for (const type of preferred) {
    const comp = components.find((c) => c.types.includes(type));
    if (comp) return comp.long_name;
  }

  return "";
}

/** "Λακκιά, Δήμος Θέρμης". A city stands alone: "Λάρισα", not "Λάρισα, Ελλάδα" */
export const wholeName = (own: FoundPlace) => (own.where && own.where !== "Ελλάδα" ? `${own.name}, ${own.where}` : own.name);

/** A place of our own list as a row of suggestions */
function asPrediction(own: FoundPlace, locale: string): Prediction {
  return {
    place_id: own.id, description: placeName(wholeName(own), locale), own,
    structured_formatting: { main_text: placeName(own.name, locale), secondary_text: placeName(own.where, locale) },
  };
}

// ── Component ──────────────────────────────────────────────────
export default function LocationAutocomplete({
  onSelect,
  onTextChange,
  placeholder,
  defaultValue = "",
  error,
  nearMe = false,
  ownOnly = false,
  className,
}: LocationAutocompleteProps) {
  const say = useSay();
  const locale = useLocale();
  // ── State ───────────────────────────────────────────────────
  const [query,       setQuery]       = useState(defaultValue);
  const [suggestions, setSuggestions] = useState<Prediction[]>([]);
  const [isLoading,   setIsLoading]   = useState(false);
  const [isOpen,      setIsOpen]      = useState(false);
  const [highlighted, setHighlighted] = useState(-1);
  /** True once the user has committed to a selection */
  const [hasSelection, setHasSelection] = useState(!!defaultValue);
  const [locating,    setLocating]    = useState(false);
  /** Why "near me" did not work, and what to do instead */
  const [notFound,    setNotFound]    = useState("");

  // ── Refs ────────────────────────────────────────────────────
  const inputRef      = useRef<HTMLInputElement>(null);
  const listRef       = useRef<HTMLUListElement>(null);
  const debounceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const abortRef      = useRef<AbortController | null>(null);
  /** selectPrediction as it is now, for an answer that arrives late */
  const pick          = useRef<(prediction: Prediction) => Promise<void>>(async () => {});

  // ── Stable IDs for ARIA ─────────────────────────────────────
  const uid        = useId();
  const inputId    = `location-input-${uid}`;
  const listboxId  = `location-list-${uid}`;

  // ── Autocomplete fetch (via server proxy) ───────────────────
  /**
   * Calls our /api/places proxy endpoint to fetch autocomplete predictions.
   * The proxy keeps the API key server-side.
   *
   * Cancelled immediately when:
   *   - the query changes (debounce restart)
   *   - the component unmounts
   */
  const fetchSuggestions = useCallback(async (input: string) => {
    if (input.trim().length < 2) {
      setSuggestions([]);
      setIsOpen(false);
      return;
    }

    // Cancel any in-flight request from the previous keystroke
    abortRef.current?.abort();
    abortRef.current = new AbortController();

    setIsLoading(true);
    const { signal } = abortRef.current;
    /** The answer of one of our addresses; nothing when it fails, so that the other can still answer */
    const ask = async <T,>(url: string): Promise<T | null> => {
      try {
        const res = await fetch(url, { signal });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return await res.json();
      } catch (err) {
        if (!signal.aborted) console.warn("[LocationAutocomplete] fetch error:", err);
        return null;
      }
    };
    // Our own list knows every town and village and answers at once. Google is
    // asked only for what it does not know, such as a street, so that no letter
    // waits for Google
    const text = encodeURIComponent(input);
    const places = (await ask<{ places: FoundPlace[] }>(`/api/villages?q=${text}`))?.places ?? [];
    const google = places.length > 0 || ownOnly || signal.aborted ? null : await ask<{ predictions?: Prediction[] }>(`/api/places?input=${text}&language=el`);
    if (signal.aborted) return; // a newer request is on its way

    setIsLoading(false);
    // The answer can come after the person has left the field: then no list
    // opens over what they do now, and a name typed in full is still chosen
    const here = document.activeElement === inputRef.current, sure = here ? null : sureOf(places, input);
    if (sure) return void pick.current(asPrediction(sure, locale));
    const preds: Prediction[] = places.length > 0 ? places.map((own) => asPrediction(own, locale)) : google?.predictions ?? [];
    setSuggestions(preds);
    setIsOpen(here && preds.length > 0);
    setHighlighted(-1);
  }, [locale, ownOnly]);

  // ── Debounce input changes ──────────────────────────────────
  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setQuery(val);
    setNotFound("");
    setHasSelection(false); // user is typing again — clear the previous selection
    onTextChange?.(val);

    if (debounceTimer.current) clearTimeout(debounceTimer.current);
    debounceTimer.current = setTimeout(() => fetchSuggestions(val), 150);
  };

  // ── Select a suggestion ─────────────────────────────────────
  /**
   * Called when the user clicks or keyboards-selects a prediction.
   *
   * Flow:
   *   1. Show the prediction's description in the input immediately (fast UX)
   *   2. Fetch place details from /api/places?placeId=… to get lat/lng
   *   3. Call onSelect() with the fully-resolved LocationResult
   *
   * If the details fetch fails (network error, quota) we still call
   * onSelect() with lat/lng = 0 so the form can proceed.
   */
  const selectPrediction = useCallback(
    async (prediction: Prediction) => {
      // Immediately close dropdown + show the display name
      setQuery(prediction.description);
      setSuggestions([]);
      setIsOpen(false);
      setHasSelection(true);

      if (prediction.own) {
        // The Greek name goes on, because profiles are saved and compared in Greek
        const { id, where, lat, lng } = prediction.own;
        onSelect({ placeId: id, displayName: wholeName(prediction.own), lat, lng, municipality: where.startsWith("Δήμος ") ? where.slice(6) : "" });
        return;
      }
      setIsLoading(true);

      try {
        const res = await fetch(
          `/api/places?placeId=${encodeURIComponent(prediction.place_id)}&language=el`,
        );

        if (!res.ok) throw new Error(`HTTP ${res.status}`);

        const data = await res.json();
        const result: google.maps.places.PlaceResult = data.result;

        const lat = result.geometry?.location?.lat ?? 0;
        const lng = result.geometry?.location?.lng ?? 0;

        // lat/lng may be returned as numbers or as LatLng objects depending
        // on whether the Maps JS API is loaded. The proxy returns raw JSON
        // so they arrive as plain numbers — no .lat() function call needed.
        const latNum = typeof lat === "function" ? (lat as () => number)() : (lat as number);
        const lngNum = typeof lng === "function" ? (lng as () => number)() : (lng as number);

        const municipality = extractMunicipality(
          result.address_components ?? [],
        );

        onSelect({
          placeId:     prediction.place_id,
          displayName: prediction.description,
          lat:         latNum,
          lng:         lngNum,
          municipality,
        });
      } catch (err) {
        console.warn("[LocationAutocomplete] details fetch error:", err);
        // Graceful degradation — still notify with coordinates = 0
        onSelect({
          placeId:     prediction.place_id,
          displayName: prediction.description,
          lat:         0,
          lng:         0,
          municipality: "",
        });
      } finally {
        setIsLoading(false);
      }
    },
    [onSelect],
  );

  useEffect(() => { pick.current = selectPrediction; }, [selectPrediction]);

  // ── Near me ─────────────────────────────────────────────────
  function findMe() {
    setNotFound("");
    const failed = (refused: boolean) => {
      setLocating(false);
      setNotFound(refused
        ? say("Δεν δόθηκε άδεια για την τοποθεσία. Γράψε το χωριό ή την περιοχή σου.", "Location was not allowed. Type your village or area.")
        : say("Δεν βρήκαμε πού είσαι. Γράψε το χωριό ή την περιοχή σου.", "We could not find where you are. Type your village or area."));
      inputRef.current?.focus();
    };
    if (!navigator.geolocation) return failed(false);
    setLocating(true);
    navigator.geolocation.getCurrentPosition(async ({ coords }) => {
      // Two decimals are about 1 km: enough to name the village
      const [lat, lng] = [coords.latitude, coords.longitude].map((n) => Math.round(n * 100) / 100);
      const answer = await fetch(`/api/villages?lat=${lat}&lng=${lng}`).then((r) => r.json()).catch(() => null) as { places: FoundPlace[] } | null;
      const own = answer?.places[0];
      if (!own) return failed(false);
      setLocating(false);
      await selectPrediction(asPrediction(own, locale));
    }, (err) => failed(err.code === err.PERMISSION_DENIED), { timeout: 10_000, maximumAge: 600_000 });
  }

  // ── Keyboard navigation ─────────────────────────────────────
  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!isOpen || suggestions.length === 0) return;

    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        setHighlighted((h) => Math.min(h + 1, suggestions.length - 1));
        break;

      case "ArrowUp":
        e.preventDefault();
        setHighlighted((h) => Math.max(h - 1, 0));
        break;

      case "Enter":
        // With nothing highlighted Enter belongs to the form: search for what was typed
        if (highlighted < 0 && e.currentTarget.form) { setIsOpen(false); break; }
        e.preventDefault();
        // Without a form (the filters) Enter can only mean the first one
        selectPrediction(suggestions[Math.max(highlighted, 0)]);
        break;

      case "Escape":
        setIsOpen(false);
        setHighlighted(-1);
        inputRef.current?.blur();
        break;
    }
  };

  // ── Scroll highlighted item into view ──────────────────────
  useEffect(() => {
    if (highlighted < 0 || !listRef.current) return;
    const items = listRef.current.querySelectorAll<HTMLLIElement>("[role='option']");
    items[highlighted]?.scrollIntoView({ block: "nearest" });
  }, [highlighted]);

  // ── Keep the open list in sight ─────────────────────────────
  // On a phone the field often stands low, with the keyboard or a bar of
  // buttons under it: the list was open and nobody could see it. When it does
  // not fit, the field goes to the top of the screen, right under the header.
  useEffect(() => {
    if (!isOpen) return;
    const screen = window.visualViewport; // without the keyboard, unlike innerHeight
    // What scrolls: a window over the page, such as the booking form, or the page
    let box = inputRef.current?.parentElement ?? null;
    while (box && !/auto|scroll/.test(getComputedStyle(box).overflowY)) box = box.parentElement;
    if (box === document.body || box === document.documentElement) box = null;
    // The page can still be gliding to the field that was just pressed. The browser adds
    // the rest of that glide to our move, and the field ended up under the header. So for
    // the next few frames, and no longer, the field is put back where it belongs
    let frame = 0;
    const settle = (goal: number, frames: number) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const off = (inputRef.current?.getBoundingClientRect().top ?? goal) - goal;
        if (off < -1) (box ?? window).scrollBy({ top: off, behavior: "instant" });
        if (frames > 1) settle(goal, frames - 1);
      });
    };
    const show = () => {
      const input = inputRef.current?.getBoundingClientRect(), list = listRef.current;
      if (!input || !list) return;
      list.style.maxHeight = `${LIST_HEIGHT}px`;
      const edge = box?.getBoundingClientRect(), top = Math.max(screen?.offsetTop ?? 0, edge?.top ?? 0);
      const bottom = Math.min((screen?.offsetTop ?? 0) + (screen?.height ?? innerHeight), edge?.bottom ?? Infinity);
      const header = (box ?? document).querySelector(box ? "[data-stays-on-top]" : "header")?.getBoundingClientRect().bottom ?? 0;
      const goal = Math.max(header, top) + 8, isUnder = input.top < goal - 8;
      if (!isUnder && list.getBoundingClientRect().bottom <= bottom) return;
      if (isUnder || input.top > goal) {
        (box ?? window).scrollBy({ top: input.top - goal, behavior: "instant" });
        settle(goal, 10);
      }
      // Still too long, with the keyboard open: shorter, and it scrolls inside
      const room = bottom - list.getBoundingClientRect().top - 8;
      list.style.maxHeight = `${Math.min(LIST_HEIGHT, Math.max(room, 120))}px`;
    };
    show();
    screen?.addEventListener("resize", show); // the keyboard opens after the field is pressed
    return () => { cancelAnimationFrame(frame); screen?.removeEventListener("resize", show); };
  }, [isOpen, suggestions]);

  // ── Close on outside click ──────────────────────────────────
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      const root = inputRef.current?.closest("[data-location-autocomplete]");
      if (root && !root.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  // ── Cleanup on unmount ──────────────────────────────────────
  useEffect(() => {
    return () => {
      if (debounceTimer.current) clearTimeout(debounceTimer.current);
      abortRef.current?.abort();
    };
  }, []);

  // ── Clear button ────────────────────────────────────────────
  const handleClear = () => {
    setQuery("");
    onTextChange?.("");
    setHasSelection(false);
    setSuggestions([]);
    setIsOpen(false);
    inputRef.current?.focus();
  };

  // ── Render ──────────────────────────────────────────────────
  return (
    <div
      data-location-autocomplete
      className={className}
      style={{ position: "relative", flex: "1 1 180px" }}
    >
      {/* Input wrapper — mirrors Input.tsx structure */}
      <div className="ui-field-wrap">
        {/* MapPin icon on the left */}
        <span className="ui-field-icon" aria-hidden="true">
          {isLoading
            ? <Loader2 size={18} style={{ animation: "ui-spin 0.75s linear infinite" }} />
            : <MapPin  size={18} />
          }
        </span>

        {/* Text input (ARIA combobox) */}
        <input
          ref={inputRef}
          id={inputId}
          type="text"
          role="combobox"
          aria-label={say("Τοποθεσία", "Location")}
          aria-autocomplete="list"
          aria-expanded={isOpen}
          aria-controls={listboxId}
          aria-activedescendant={
            highlighted >= 0 ? `${listboxId}-opt-${highlighted}` : undefined
          }
          placeholder={placeholder ?? say("π.χ. Θεσσαλονίκη", "e.g. Thessaloniki")}
          value={query}
          onChange={handleInputChange}
          onKeyDown={handleKeyDown}
          onFocus={() => {
            if (suggestions.length > 0) setIsOpen(true);
          }}
          // Typed in full and left without a pick: when it can only mean one place
          // that one is chosen, so that it is saved with its position
          onBlur={() => {
            if (hasSelection) return;
            const sure = sureOf(suggestions.flatMap((p) => p.own ?? []), query);
            if (sure) void selectPrediction(asPrediction(sure, locale));
          }}
          autoComplete="off"
          spellCheck={false}
          className={[
            "ui-field-input",
            "ui-field-input-icon",  // left padding for MapPin icon
            error ? "ui-field-input-error" : "",
          ]
            .filter(Boolean)
            .join(" ")}
          // Right padding for the clear button
          style={{ paddingRight: query ? "2.25rem" : undefined }}
        />

        {/* Clear (×) button — only shown when there's text */}
        {query && (
          <button
            type="button"
            aria-label={say("Καθαρισμός τοποθεσίας", "Clear location")}
            onClick={handleClear}
            style={{
              position:        "absolute",
              right:           "0.25rem",
              background:      "none",
              border:          "none",
              cursor:          "pointer",
              color:           "var(--color-text-muted)",
              display:         "flex",
              alignItems:      "center",
              padding:         "0.625rem",
              borderRadius:    "4px",
            }}
          >
            <X size={16} />
          </button>
        )}
      </div>

      {nearMe && (!query || nearMe === "keeps-place") && (
        <button
          type="button"
          onClick={findMe}
          disabled={locating}
          aria-busy={locating}
          style={{
            display: "inline-flex", visibility: query ? "hidden" : "visible", alignItems: "center", gap: "0.375rem", minHeight: "44px", padding: 0, border: 0, background: "none",
            font: "inherit", fontSize: "0.9375rem", fontWeight: 600, color: "var(--color-primary-text)", cursor: "pointer",
          }}
        >
          {locating ? <Loader2 size={17} aria-hidden="true" style={{ animation: "ui-spin 0.75s linear infinite" }} /> : <LocateFixed size={17} aria-hidden="true" />}
          {locating ? say("Βρίσκω πού είσαι…", "Finding where you are…") : say("Κοντά μου", "Near me")}
        </button>
      )}
      {notFound && <p className="ui-field-error-msg" role="alert">{notFound}</p>}

      {/* Error message */}
      {error && (
        <p className="ui-field-error-msg" role="alert">
          {error}
        </p>
      )}

      {/* ── Dropdown listbox ── */}
      {isOpen && suggestions.length > 0 && (
        <ul
          ref={listRef}
          id={listboxId}
          role="listbox"
          aria-label={say("Προτάσεις τοποθεσιών", "Location suggestions")}
          style={{
            position:        "absolute",
            top:             "calc(100% + 6px)",
            left:            0,
            right:           0,
            zIndex:          110, // above the tabs at the bottom of the dashboard (100)
            background:      "var(--color-bg-elevated)",
            border:          "1.5px solid var(--color-border)",
            borderRadius:    "12px",
            boxShadow:       "0 8px 32px rgba(0,0,0,0.12)",
            listStyle:       "none",
            margin:          0,
            padding:         "0.375rem",
            maxHeight:       `${LIST_HEIGHT}px`,
            overflowY:       "auto",
          }}
        >
          {suggestions.map((pred, idx) => {
            const isHighlighted = idx === highlighted;
            return (
              <li
                key={pred.place_id}
                id={`${listboxId}-opt-${idx}`}
                role="option"
                aria-selected={isHighlighted}
                // Only a mouse that moves: a list that opens under a still one must
                // not change what Enter does
                onMouseMove={() => { if (!isHighlighted) setHighlighted(idx); }}
                onMouseDown={(e) => {
                  // Prevent input blur before click registers
                  e.preventDefault();
                  selectPrediction(pred);
                }}
                style={{
                  display:       "flex",
                  alignItems:    "flex-start",
                  gap:           "0.625rem",
                  padding:       "0.625rem 0.75rem",
                  borderRadius:  "8px",
                  cursor:        "pointer",
                  backgroundColor: isHighlighted
                    ? "var(--color-primary-bg)"
                    : "transparent",
                  transition:    "background-color 0.1s",
                }}
              >
                {/* Pin icon per row */}
                <MapPin
                  size={16}
                  style={{
                    color:      "var(--color-primary-text)",
                    flexShrink: 0,
                    marginTop:  "2px",
                  }}
                />

                {/* Two-line layout: main text + secondary context */}
                <span style={{ minWidth: 0 }}>
                  <span
                    style={{
                      display:    "block",
                      fontWeight: 600,
                      fontSize:   "0.9rem",
                      color:      "var(--color-text)",
                      whiteSpace: "nowrap",
                      overflow:   "hidden",
                      textOverflow: "ellipsis",
                    }}
                  >
                    {pred.structured_formatting.main_text}
                  </span>
                  {pred.structured_formatting.secondary_text && (
                    <span
                      style={{
                        display:    "block",
                        fontSize:   "0.8rem",
                        color:      "var(--color-text-muted)",
                        whiteSpace: "nowrap",
                        overflow:   "hidden",
                        textOverflow: "ellipsis",
                      }}
                    >
                      {pred.structured_formatting.secondary_text}
                    </span>
                  )}
                </span>
              </li>
            );
          })}

          {/* Attribution — required by Google's Terms of Service, for Google's own suggestions */}
          {!suggestions[0]?.own && (
          <li
            aria-hidden="true"
            style={{
              padding:    "0.375rem 0.75rem 0.25rem",
              textAlign:  "right",
            }}
          >
            <img
              src="https://maps.gstatic.com/mapfiles/api-3/images/powered-by-google-on-white3.png"
              alt="Powered by Google"
              style={{ height: "14px", opacity: 0.7 }}
            />
          </li>
          )}
        </ul>
      )}
    </div>
  );
}
