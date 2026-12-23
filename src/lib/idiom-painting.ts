import { isApiInstant, isApiRecord } from "@/lib/api-response";

/**
 * A student's own painting of an idiom (22 December 2026, Dan: "it's more
 * that the students themselves can paint it"): the strokes of their brush on
 * a sheet 1000 wide and 750 tall. The strokes are the painting: drawn again,
 * they give the same picture at any size.
 */
export const PAINT_NAMES = ["navy", "coral", "brick", "lilac", "grape", "cream"] as const;
export type PaintName = (typeof PAINT_NAMES)[number];
/** The thin brush, or the thick one. */
export type BrushSize = 1 | 2;
/** `points` is x, y, x, y, in whole numbers. */
export type IdiomStroke = { colour: PaintName; size: BrushSize; points: number[] };
export type IdiomPainting = { strokes: IdiomStroke[] };
/** A kept painting, with the idiom it is of. */
export type KeptPainting = { id: string; expression: string; painting: IdiomPainting; paintedAt: string };

export const SHEET = { width: 1000, height: 750 };
/** As much as a painting holds, and as many as are shown together. The Worker keeps no more. */
export const MOST = { strokes: 300, strokeNumbers: 1000, numbers: 16000, paintings: 24 };

const isStroke = (value: unknown): value is IdiomStroke => isApiRecord(value) &&
  PAINT_NAMES.includes(value.colour as PaintName) && (value.size === 1 || value.size === 2) &&
  Array.isArray(value.points) && value.points.length >= 2 && value.points.length % 2 === 0 && value.points.every(Number.isFinite);

/** A painting from a reply, or null: an older Worker has none, and one that can't be drawn is no reason to lose the reading. */
export function readPainting(value: unknown): IdiomPainting | null {
  return isApiRecord(value) && Array.isArray(value.strokes) && value.strokes.length && value.strokes.every(isStroke) ? { strokes: value.strokes } : null;
}

/** The paintings in a reply, newest first as they were sent. */
export function readPaintings(value: unknown): KeptPainting[] {
  return (Array.isArray(value) ? value : []).filter((each: unknown): each is KeptPainting => isApiRecord(each) &&
    typeof each.id === "string" && typeof each.expression === "string" && isApiInstant(each.paintedAt) && readPainting(each.painting) !== null);
}
