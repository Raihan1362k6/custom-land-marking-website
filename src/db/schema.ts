import {
  doublePrecision,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
} from "drizzle-orm/pg-core";

export const layers = pgTable("layers", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  color: text("color").notNull().default("#58a6ff"),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const features = pgTable("features", {
  id: serial("id").primaryKey(),
  layerId: integer("layer_id").references(() => layers.id, {
    onDelete: "set null",
  }),
  // point | line | polygon
  kind: text("kind").notNull(),
  name: text("name").notNull().default(""),
  notes: text("notes").notNull().default(""),
  color: text("color").notNull().default("#58a6ff"),
  // Land record details (all optional)
  plotNo: text("plot_no").notNull().default(""),
  khatianNo: text("khatian_no").notNull().default(""),
  mouza: text("mouza").notNull().default(""),
  owner: text("owner").notNull().default(""),
  // GeoJSON geometry (Point | LineString | Polygon)
  geometry: jsonb("geometry").notNull(),
  // cached measurements: area in m² (polygons) or length in m (lines)
  measure: doublePrecision("measure").notNull().default(0),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export type LayerRow = typeof layers.$inferSelect;
export type FeatureRow = typeof features.$inferSelect;
