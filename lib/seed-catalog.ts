import type { Db } from "mongodb";
import { z } from "zod";
import rawRestaurants from "@/data/restaurants.json";
import { ensureIndexes } from "./db";
import { RestaurantSeedSchema, type DishDoc, type RestaurantDoc } from "./types";

const globalForSeed = globalThis as typeof globalThis & {
  __twiggySeedPromise?: Promise<void>;
};

async function seedIfEmpty(db: Db): Promise<void> {
  const count = await db.collection("restaurants").estimatedDocumentCount();
  if (count > 0) return;

  const parsed = z.array(RestaurantSeedSchema).parse(rawRestaurants);
  await ensureIndexes(db);

  const restaurantsCol = db.collection<RestaurantDoc>("restaurants");
  const dishesCol = db.collection<DishDoc>("dishes");

  const restaurantOps = parsed.map((r) => ({
    updateOne: {
      filter: { id: r.id },
      update: {
        $set: {
          id: r.id,
          name: r.name,
          city: r.city,
          area: r.area,
          cuisines: r.cuisines,
          rating: r.rating,
          priceForTwo: r.priceForTwo,
          isPureVeg: r.isPureVeg,
          prepTimeMinutes: r.prepTimeMinutes,
          distanceKm: r.distanceKm,
          isOpen: r.isOpen,
          openHourIst: r.openHourIst,
          closeHourIst: r.closeHourIst,
          description: r.description,
        },
      },
      upsert: true,
    },
  }));

  const dishOps = parsed.flatMap((r) =>
    r.menu.map((d) => ({
      updateOne: {
        filter: { id: d.id },
        update: {
          $set: {
            id: d.id,
            restaurantId: r.id,
            name: d.name,
            category: d.category,
            price: d.price,
            diet: d.diet,
            allergens: d.allergens,
            description: d.description,
          },
        },
        upsert: true,
      },
    }))
  );

  if (restaurantOps.length > 0) await restaurantsCol.bulkWrite(restaurantOps);
  if (dishOps.length > 0) await dishesCol.bulkWrite(dishOps);
}

// Ensures the restaurant/dish catalog exists even on a fresh Vercel DB.
export async function ensureCatalogSeeded(db: Db): Promise<void> {
  if (!globalForSeed.__twiggySeedPromise) {
    globalForSeed.__twiggySeedPromise = seedIfEmpty(db).catch((err) => {
      globalForSeed.__twiggySeedPromise = undefined;
      throw err;
    });
  }
  return globalForSeed.__twiggySeedPromise;
}
