export type Preset = 'low' | 'medium' | 'high';

export interface Quality {
  preset: Preset;
  cascades: number;
  shadowMap: number;
  shadowFar: number;
  msaa: boolean;
  gtao: boolean;
  aoSamples: number;
  bloom: boolean;
  sparkle: boolean;
  /** Finest terrain patch level: 0 is 12.5 cm triangles, 2 is 50 cm. */
  minLevel: number;
  stampRes: number;
  stampSpan: number;
  farRes: number;
  treeNear: number;
  treeMesh: number;
  lampShadows: number;
  shafts: boolean;
  maxPixelRatio: number;
}

export const QUALITY: Record<Preset, Quality> = {
  low: { preset: 'low', cascades: 1, shadowMap: 1024, shadowFar: 70, msaa: false, gtao: false, aoSamples: 0, bloom: false, sparkle: false, minLevel: 2, stampRes: 512, stampSpan: 64, farRes: 1024, treeNear: 13, treeMesh: 50, lampShadows: 1, shafts: false, maxPixelRatio: 1 },
  medium: { preset: 'medium', cascades: 2, shadowMap: 1536, shadowFar: 130, msaa: true, gtao: true, aoSamples: 8, bloom: true, sparkle: true, minLevel: 1, stampRes: 1024, stampSpan: 80, farRes: 2048, treeNear: 18, treeMesh: 60, lampShadows: 2, shafts: false, maxPixelRatio: 1.5 },
  high: { preset: 'high', cascades: 3, shadowMap: 2048, shadowFar: 200, msaa: true, gtao: true, aoSamples: 16, bloom: true, sparkle: true, minLevel: 0, stampRes: 1536, stampSpan: 96, farRes: 2048, treeNear: 26, treeMesh: 78, lampShadows: 4, shafts: true, maxPixelRatio: 2 },
};
