import { readFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { ensureIndexes, getDb, getMongoClient } from "../lib/db";
import { RestaurantSeedSchema, type DishDoc, type RestaurantDoc } from "../lib/types";

function loadEnvLocalIfNeeded(): void {
  if (process.env.MONGODB_URI) return;
  try {
    const envPath = path.resolve(process.cwd(), ".env.local");
    const raw = readFileSync(envPath, "utf8");
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const eq = trimmed.indexOf("=");
      if (eq === -1) continue;
      const key = trimmed.slice(0, eq).trim();
      const val = trimmed.slice(eq + 1).trim();
      if (!(key in process.env)) {
        process.env[key] = val;
      }
    }
  } catch {
    // .env.local may not exist if env vars are provided directly.
  }
}

async function seed(): Promise<void> {
  loadEnvLocalIfNeeded();

  const filePath = path.resolve(process.cwd(), "data/restaurants.json");
  const raw = JSON.parse(readFileSync(filePath, "utf8"));
  const parsed = z.array(RestaurantSeedSchema).parse(raw);

  const db = await getDb();
  await ensureIndexes(db);

  const restaurantsCol = db.collection<RestaurantDoc>("restaurants");
  const dishesCol = db.collection<DishDoc>("dishes");

  let dishCount = 0;
  for (const r of parsed) {
    const restaurantDoc: RestaurantDoc = {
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
    };

    await restaurantsCol.updateOne(
      { id: restaurantDoc.id },
      { $set: restaurantDoc },
      { upsert: true }
    );

    for (const d of r.menu) {
      const dishDoc: DishDoc = {
        id: d.id,
        restaurantId: r.id,
        name: d.name,
        category: d.category,
        price: d.price,
        diet: d.diet,
        allergens: d.allergens,
        description: d.description,
      };

      await dishesCol.updateOne(
        { id: dishDoc.id },
        { $set: dishDoc },
        { upsert: true }
      );
      dishCount += 1;
    }
  }

  console.log(`Seeded ${parsed.length} restaurants and ${dishCount} dishes.`);
  const client = await getMongoClient();
  await client.close();
}

seed().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
