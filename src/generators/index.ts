import { prismBand } from './prismBand';
import { pathOrnaments } from './pathOrnaments';
import { seamlessTile } from './seamlessTile';
import { foldStencil } from './foldStencil';
import { overprint } from './overprint';
import { dimensionLabel } from './dimensionLabel';
import { GeneratorDefinition } from '../core/types';
import { archBadgeGenerator } from './archBadge';
import { artTypeGenerator } from './artType';
import { barcodeGenerator } from './barcode';
import { bauhausGridGenerator } from './bauhausGrid';
import { comicFrameGenerator } from './comicFrame';
import { concentricCircleGenerator } from './concentricCircle';
import { contourGenerator } from './contour';
import { dashLineGenerator } from './dashLine';
import { dotMatrixGenerator } from './dotMatrix';
import { extruded3dGenerator } from './extruded3d';
import { fakeCodeGenerator } from './fakeCode';
import { focusBurstGenerator } from './focusBurst';
import { freeDrawGenerator } from './freeDraw';
import { globeSphereGenerator } from './globeSphere';
import { guillocheGenerator } from './guilloche';
import { halftoneGenerator } from './halftone';
import { hudLinesGenerator } from './hudLines';
import { hudPlayerGenerator } from './hudPlayer';
import { linePatternGenerator } from './linePattern';
import { liveryRibbonGenerator } from './liveryRibbon';
import { metaballFluidGenerator } from './metaballFluid';
import { nestedPolygonsGenerator } from './nestedPolygons';
import { normalShapeGenerator } from './normalShape';
import { opMoireGenerator } from './opMoire';
import { panelSeamGenerator } from './panelSeam';
import { particleDriftGenerator } from './particleDrift';
import { patternShatterGenerator } from './patternShatter';
import { pixelIconGenerator } from './pixelIcon';
import { plumpCharmGenerator } from './plumpCharm';
import { polygonGridGenerator } from './polygonGrid';
import { polyShardGenerator } from './polyShard';
import { popStarClusterGenerator } from './popStarCluster';
import { popTypographyGenerator } from './popTypography';
import { racingPlateGenerator } from './racingPlate';
import { raysGenerator } from './rays';
import { ribbonSweepGenerator } from './ribbonSweep';
import { ringArrayGenerator } from './ringArray';
import { scaleCircleGenerator } from './scaleCircle';
import { shootingStarGenerator } from './shootingStar';
import { silhouetteRigGenerator } from './silhouetteRig';
import { slicedShapeGenerator } from './slicedShape';
import { sprayBrushGenerator } from './sprayBrush';
import { squareGridGenerator } from './squareGrid';
import { tacticalLabelGenerator } from './tacticalLabel';
import { warpedCheckerGenerator } from './warpedChecker';
import { waveTextureGenerator } from './waveTexture';
import { y2kRingGenerator } from './y2kRing';
import { popStickerGenerator } from './popSticker';
import { pixelStickerGenerator } from './pixelSticker';
import { pixelTypeGenerator } from './pixelType';

/**
 * Pure Frontend Parametric & Interactive Vector Asset Generators
 */
const frequent = [
  halftoneGenerator,
  popStickerGenerator,
  pixelStickerGenerator,
  pixelTypeGenerator,
  dashLineGenerator,
  prismBand,
  pixelIconGenerator,
  dotMatrixGenerator,
  fakeCodeGenerator,
];
const frequentIds = new Set(frequent.map(generator => generator.id));

export const GENERATORS: GeneratorDefinition[] = [
  ...frequent,
  seamlessTile,
  foldStencil,
  overprint,
  dimensionLabel,
  sprayBrushGenerator,
  polyShardGenerator,
  focusBurstGenerator,
  popStarClusterGenerator,
  pathOrnaments,
  popTypographyGenerator,
  comicFrameGenerator,
  racingPlateGenerator,
  ribbonSweepGenerator,
  metaballFluidGenerator,
  warpedCheckerGenerator,
  tacticalLabelGenerator,
  opMoireGenerator,
  guillocheGenerator,
  liveryRibbonGenerator,
  hudPlayerGenerator,
  patternShatterGenerator,
  shootingStarGenerator,
  plumpCharmGenerator,
  silhouetteRigGenerator,
  panelSeamGenerator,
  particleDriftGenerator,
  artTypeGenerator,
  archBadgeGenerator,
  extruded3dGenerator,
  slicedShapeGenerator,
  bauhausGridGenerator,
  freeDrawGenerator,
  concentricCircleGenerator,
  hudLinesGenerator,
  scaleCircleGenerator,
  barcodeGenerator,
  waveTextureGenerator,
  linePatternGenerator,
  polygonGridGenerator,
  contourGenerator,
  normalShapeGenerator,
  nestedPolygonsGenerator,
  globeSphereGenerator,
  squareGridGenerator,
  raysGenerator,
  y2kRingGenerator,
  ringArrayGenerator,
];

export const GENERATOR_MAP = new Map<string, GeneratorDefinition>(
  GENERATORS.map((g) => [g.id, g])
);

export function displayCategory(generator: GeneratorDefinition) {
  return frequentIds.has(generator.id) ? 'frequent' : generator.category;
}
