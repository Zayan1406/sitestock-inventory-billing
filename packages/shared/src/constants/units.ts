export const MEASUREMENT_UNITS = [
  'kg',
  'metric_tonne',
  'bag',
  'cft',
  'm3',
  'piece',
  'litre',
  'sq_ft',
  'sq_m',
] as const;

export type MeasurementUnit = (typeof MEASUREMENT_UNITS)[number];

export const UNIT_DIMENSIONS = ['mass', 'volume', 'area', 'count', 'pack'] as const;

export type UnitDimension = (typeof UNIT_DIMENSIONS)[number];

export interface UnitDefinition {
  readonly code: MeasurementUnit;
  readonly label: string;
  readonly symbol: string;
  readonly dimension: UnitDimension;
  /**
   * True only when conversion requires material-specific factors (never assumed universally).
   * In particular, no universal density-based conversion exists between mass and volume units.
   */
  readonly allowUniversalWeightVolumeConversion: false;
}

export const UNIT_DEFINITIONS: Readonly<Record<MeasurementUnit, UnitDefinition>> = {
  kg: {
    code: 'kg',
    label: 'Kilogram',
    symbol: 'kg',
    dimension: 'mass',
    allowUniversalWeightVolumeConversion: false,
  },
  metric_tonne: {
    code: 'metric_tonne',
    label: 'Metric Tonne',
    symbol: 'MT',
    dimension: 'mass',
    allowUniversalWeightVolumeConversion: false,
  },
  bag: {
    code: 'bag',
    label: 'Bag',
    symbol: 'bag',
    dimension: 'pack',
    allowUniversalWeightVolumeConversion: false,
  },
  cft: {
    code: 'cft',
    label: 'Cubic Feet',
    symbol: 'CFT',
    dimension: 'volume',
    allowUniversalWeightVolumeConversion: false,
  },
  m3: {
    code: 'm3',
    label: 'Cubic Metre',
    symbol: 'm³',
    dimension: 'volume',
    allowUniversalWeightVolumeConversion: false,
  },
  piece: {
    code: 'piece',
    label: 'Piece',
    symbol: 'pcs',
    dimension: 'count',
    allowUniversalWeightVolumeConversion: false,
  },
  litre: {
    code: 'litre',
    label: 'Litre',
    symbol: 'L',
    dimension: 'volume',
    allowUniversalWeightVolumeConversion: false,
  },
  sq_ft: {
    code: 'sq_ft',
    label: 'Square Feet',
    symbol: 'sq ft',
    dimension: 'area',
    allowUniversalWeightVolumeConversion: false,
  },
  sq_m: {
    code: 'sq_m',
    label: 'Square Metre',
    symbol: 'sq m',
    dimension: 'area',
    allowUniversalWeightVolumeConversion: false,
  },
};

export const LOCATION_TYPES = ['WAREHOUSE', 'SITE'] as const;

export type LocationType = (typeof LOCATION_TYPES)[number];
