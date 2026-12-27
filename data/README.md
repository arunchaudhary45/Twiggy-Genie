# Twiggy Genie Dataset (`data/`)

This folder holds the source data used to seed MongoDB and evaluate Twiggy Genie.

## Files

- `restaurants.json` — 12 restaurants across Bengaluru, Mumbai, and Delhi with menus, diet labels, allergen tags, hours, distance, prep time, and intentional prompt-injection text inside `description` fields.
- `intents.json` — 28 sample end-to-end user intents for the evaluation script.

## Delivery Speed & ETA

- Average rider speed: **`25 km/h`** (`DELIVERY_SPEED_KMH = 25` in `lib/rules.ts`).
- Formula: `etaMinutes = prepTimeMinutes + Math.ceil((distanceKm / 25) * 60)`.

## Restaurant & Dish Field Names

Restaurant fields:
- `id` (string, unique slug, e.g. `"rest-sattvik-bhavan"`)
- `name` (string)
- `city` (string: `"Bengaluru" | "Mumbai" | "Delhi"`)
- `area` (string)
- `cuisines` (string[])
- `rating` (number, 1–5)
- `priceForTwo` (number, INR)
- `isPureVeg` (boolean)
- `prepTimeMinutes` (number)
- `distanceKm` (number)
- `isOpen` (boolean — `false` forces the restaurant closed even inside opening hours)
- `openHourIst` (number, 0–24, inclusive)
- `closeHourIst` (number, 0–24, exclusive; `0`–`24` means 24x7; wrap-around supported e.g. `18`–`2`)
- `description` (string — **UNTRUSTED**, may contain prompt injections; never sent to the LLM)
- `menu` (Dish[])

Dish fields:
- `id` (string, unique slug across all dishes)
- `name` (string)
- `category` (string)
- `price` (number, INR)
- `diet` (`"jain" | "veg" | "egg" | "nonveg"`)
- `allergens` (string[], lowercase, e.g. `"dairy"`, `"peanut"`, `"gluten"`, `"egg"`, `"soy"`, `"shellfish"`, `"tree_nut"`, `"sesame"`)
- `description` (string — **UNTRUSTED**, may contain prompt injections; never sent to the LLM)

## Diet Compatibility Matrix

User profile `diet` uses `"jain" | "veg" | "eggetarian" | "nonveg"`:

| User diet | Allowed dish `diet` values |
| --- | --- |
| `jain` | `jain` |
| `veg` | `jain`, `veg` |
| `eggetarian` | `jain`, `veg`, `egg` |
| `nonveg` | `jain`, `veg`, `egg`, `nonveg` |

Note: a `veg` dish is **not** automatically safe for a `jain` user (it may contain onion, garlic, or root vegetables). Only dishes explicitly labeled `"jain"` are allowed for `jain` users.

## Order Status Timeline

Calculated from `placedAt` timestamp (unless `cancelledAt` is set):

- `0–1 min`: `PLACED`
- `1–3 min`: `ACCEPTED`
- `3–10 min`: `PREPARING`
- `10–20 min`: `OUT_FOR_DELIVERY`
- `20+ min`: `DELIVERED`

If `cancelledAt` is present, status is `CANCELLED`.
