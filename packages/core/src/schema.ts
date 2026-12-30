export type CosmSchemaFieldType =
  | "string"
  | "uint8"
  | "uint16"
  | "uint32"
  | "uint64"
  | "int32"
  | "float32"
  | "float64"
  | "boolean"
  | "date";

export type CosmSchemaFieldRole =
  | "id"
  | "dimension"
  | "metric"
  | "time"
  | "geometry"
  | "node_ref";

export type CosmSchemaAdditive = "inclusive" | "exclusive" | "non_additive";

/**
 * Unified CosmKiwi Semantic Schema Contract shared across `kea` templates,
 * published `schema_<hash>.json` artifacts, `wellies`, `prism`, and `@cosmkiwi/automation`.
 */
export interface CosmSchemaField {
  column: string;
  label?: string;
  type: CosmSchemaFieldType;
  unit?: "mm" | "m" | "km" | "km2" | "m3s" | "mm3" | "nzd" | "years" | "pct" | "count" | string;
  description?: string;
  required?: boolean;
  role?: CosmSchemaFieldRole;
  aliases?: string[];
  /** Prevents OLAP double-counting on nested hierarchies (e.g. nz-weather catchments). */
  additive?: CosmSchemaAdditive;
  parentRef?: string;
  unitDetection?: { meterMax?: number };
  transformHint?: string;
  transformSources?: string[];
  mapFile?: string;
  lookupPath?: string;
  gate?: string;
  rules?: Record<string, unknown>;
}

export interface CosmSchemaDocument {
  name: string;
  version?: string;
  description?: string;
  fields: CosmSchemaField[];
}

/**
 * Normalize a raw schema field object from either canonical camelCase JSON
 * (`schema_<hash>.json`) or snake_case `kea` YAML templates (`transform_hint`,
 * `transform_sources`, `map_file`, `lookup_path`, `parent_ref`, `unit_detection.meter_max`).
 */
export function normalizeCosmSchemaField(raw: Record<string, unknown>): CosmSchemaField {
  const column = typeof raw.column === "string" ? raw.column.trim() : "";
  if (!column) {
    throw new Error("CosmSchemaField requires a non-empty `column` string.");
  }

  const type = (typeof raw.type === "string" ? raw.type : "string") as CosmSchemaFieldType;

  const rawUnitDetection = (raw.unitDetection ?? raw.unit_detection) as
    | Record<string, unknown>
    | undefined;
  const meterMaxRaw = rawUnitDetection?.meterMax ?? rawUnitDetection?.meter_max;
  const unitDetection =
    typeof meterMaxRaw === "number" && Number.isFinite(meterMaxRaw)
      ? { meterMax: meterMaxRaw }
      : undefined;

  const parentRef = (raw.parentRef ?? raw.parent_ref) as string | undefined;
  const transformHint = (raw.transformHint ?? raw.transform_hint) as string | undefined;
  const transformSources = (raw.transformSources ?? raw.transform_sources) as string[] | undefined;
  const mapFile = (raw.mapFile ?? raw.map_file) as string | undefined;
  const lookupPath = (raw.lookupPath ?? raw.lookup_path) as string | undefined;

  return {
    column,
    type,
    ...(typeof raw.label === "string" ? { label: raw.label } : {}),
    ...(typeof raw.unit === "string" ? { unit: raw.unit } : {}),
    ...(typeof raw.description === "string" ? { description: raw.description } : {}),
    ...(typeof raw.required === "boolean" ? { required: raw.required } : {}),
    ...(typeof raw.role === "string" ? { role: raw.role as CosmSchemaFieldRole } : {}),
    ...(Array.isArray(raw.aliases)
      ? { aliases: raw.aliases.filter((a): a is string => typeof a === "string") }
      : {}),
    ...(typeof raw.additive === "string" ? { additive: raw.additive as CosmSchemaAdditive } : {}),
    ...(typeof parentRef === "string" ? { parentRef } : {}),
    ...(unitDetection ? { unitDetection } : {}),
    ...(typeof transformHint === "string" ? { transformHint } : {}),
    ...(Array.isArray(transformSources)
      ? { transformSources: transformSources.filter((s): s is string => typeof s === "string") }
      : {}),
    ...(typeof mapFile === "string" ? { mapFile } : {}),
    ...(typeof lookupPath === "string" ? { lookupPath } : {}),
    ...(typeof raw.gate === "string" ? { gate: raw.gate } : {}),
    ...(raw.rules && typeof raw.rules === "object"
      ? { rules: raw.rules as Record<string, unknown> }
      : {}),
  };
}

/**
 * Format `CosmSchemaField[]` into a compact, token-efficient summary for LLM prompts
 * so cheap models ($0.002/call) understand units, roles, and hierarchy additivity without guessing.
 */
export function formatSchemaForPrompt(fields: readonly CosmSchemaField[]): string {
  return fields
    .map((f) => {
      const tags: string[] = [f.type];
      if (f.unit) tags.push(`unit=${f.unit}`);
      if (f.role) tags.push(`role=${f.role}`);
      if (f.additive) tags.push(`additive=${f.additive}`);
      if (f.parentRef) tags.push(`parent=${f.parentRef}`);
      if (f.required === false) tags.push("optional");
      const desc = f.description ? ` — ${f.description}` : "";
      return `- ${f.column} (${tags.join(", ")})${desc}`;
    })
    .join("\n");
}
