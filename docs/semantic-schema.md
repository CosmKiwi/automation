# Unified CosmKiwi Semantic Schema Contract

`CosmSchemaField` is the shared column metadata contract across `kea` YAML templates, published `schema_<hash>.json` artifacts, `wellies`, `@cosmkiwi/prism`, and `@cosmkiwi/automation` tools.

By attaching explicit `unit`, `description`, `role`, `additive`, and `parentRef` metadata once, both engineers and cheap `$0.002` LLMs understand every column without guessing from column name suffixes.

---

## Interface (`CosmSchemaField`)

```ts
export interface CosmSchemaField {
  column: string;
  label?: string;
  type: "string" | "uint8" | "uint16" | "uint32" | "uint64" | "int32" | "float32" | "float64" | "boolean" | "date";
  unit?: "mm" | "m" | "km" | "km2" | "m3s" | "mm3" | "nzd" | "years" | "pct" | "count" | string;
  description?: string;
  required?: boolean;
  role?: "id" | "dimension" | "metric" | "time" | "geometry" | "node_ref";
  aliases?: string[];
  /** Prevents OLAP double-counting on nested hierarchies (e.g. nz-weather catchments). */
  additive?: "inclusive" | "exclusive" | "non_additive";
  parentRef?: string;
  unitDetection?: { meterMax?: number };
  transformHint?: string;
  transformSources?: string[];
  mapFile?: string;
  lookupPath?: string;
  gate?: string;
  rules?: Record<string, unknown>;
}
```

---

## Normalizing `kea` `snake_case` YAML & Canonical `camelCase` JSON

`normalizeCosmSchemaField(raw)` accepts both canonical `camelCase` JSON (`schema_<hash>.json`) and existing `kea` YAML `snake_case` keys (`transform_hint`, `transform_sources`, `map_file`, `lookup_path`, `parent_ref`, `unit_detection.meter_max`):

```ts
import { normalizeCosmSchemaField } from "@cosmkiwi/automation-core";

const field = normalizeCosmSchemaField({
  column: "diameter_mm",
  type: "uint16",
  unit: "mm",
  description: "Nominal internal pipe diameter",
  unit_detection: { meter_max: 5 },
  transform_hint: "lookup",
  map_file: "01KPX6TP3DHZ738Y9CWCTPFAA0",
  lookup_path: "category",
});
// → { column: "diameter_mm", unitDetection: { meterMax: 5 }, transformHint: "lookup", ... }
```

---

## Prompt Formatting (`formatSchemaForPrompt`)

Render a token-efficient schema summary straight into your LLM system prompt or `get_schema` tool output:

```ts
import { formatSchemaForPrompt } from "@cosmkiwi/automation-core";

const summary = formatSchemaForPrompt([
  {
    column: "exclusive_area_km2",
    type: "float64",
    unit: "km2",
    role: "metric",
    additive: "exclusive",
    parentRef: "parent_id",
    description: "Incremental non-overlapping catchment area",
  },
]);
// - exclusive_area_km2 (float64, unit=km2, role=metric, additive=exclusive, parent=parent_id) — Incremental non-overlapping catchment area
```
