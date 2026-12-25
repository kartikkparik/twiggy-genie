import fs from 'node:fs';
import path from 'node:path';
import type { Db } from './index';

interface RawRestaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
}

interface RawDish {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: string;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
}

function readDataset<T>(file: string): T[] {
  const full = path.join(process.cwd(), 'data', file);
  return JSON.parse(fs.readFileSync(full, 'utf8')) as T[];
}

/** Insert the 120 restaurants and 3,000 dishes from data/*.json. Idempotent. */
export async function seedDatabase(db: Db): Promise<{ restaurants: number; dishes: number }> {
  const restaurants = readDataset<RawRestaurant>('restaurants.json');
  const dishes = readDataset<RawDish>('dishes.json');

  // 120 restaurants x 11 columns = 1320 params, safe for both drivers.
  const rPlaceholders: string[] = [];
  const rParams: unknown[] = [];
  restaurants.forEach((r, i) => {
    const b = i * 11;
    rPlaceholders.push(
      `($${b + 1},$${b + 2},$${b + 3},$${b + 4},$${b + 5},$${b + 6},$${b + 7},$${b + 8},$${b + 9},$${b + 10},$${b + 11})`,
    );
    rParams.push(
      r.id,
      r.name,
      r.city,
      r.cuisine,
      r.description,
      r.lat,
      r.lng,
      r.rating,
      r.open_hours,
      r.is_open,
      r.price_band,
    );
  });
  await db.query(
    `INSERT INTO restaurants (id,name,city,cuisine,description,lat,lng,rating,open_hours,is_open,price_band)
     VALUES ${rPlaceholders.join(',')} ON CONFLICT (id) DO NOTHING`,
    rParams,
  );

  // Insert dishes in chunks of 500 (500 x 10 = 5000 params).
  const chunkSize = 500;
  for (let start = 0; start < dishes.length; start += chunkSize) {
    const chunk = dishes.slice(start, start + chunkSize);
    const dPlaceholders: string[] = [];
    const dParams: unknown[] = [];
    chunk.forEach((d, i) => {
      const b = i * 10;
      dPlaceholders.push(
        `($${b + 1},$${b + 2},$${b + 3},$${b + 4},$${b + 5},$${b + 6},$${b + 7},$${b + 8},$${b + 9},$${b + 10})`,
      );
      dParams.push(
        d.id,
        d.restaurant_id,
        d.name,
        d.veg_type,
        d.jain_friendly,
        d.spice_level,
        d.allergens,
        d.price,
        d.prep_minutes,
        d.rating,
      );
    });
    await db.query(
      `INSERT INTO dishes (id,restaurant_id,name,veg_type,jain_friendly,spice_level,allergens,price,prep_minutes,rating)
       VALUES ${dPlaceholders.join(',')} ON CONFLICT (id) DO NOTHING`,
      dParams,
    );
  }

  return { restaurants: restaurants.length, dishes: dishes.length };
}
