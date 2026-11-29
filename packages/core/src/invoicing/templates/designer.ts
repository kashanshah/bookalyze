import {
  BLOCK_TYPES,
  type BlockType,
  DEFAULT_BLOCKS,
  DESIGN_LIMITS,
  type DesignBlock,
  type DocumentDesign,
} from "./design";

/**
 * The template designer's edits, as pure functions on a design: move, add and remove blocks
 * under the same rules `parseDesign` enforces (the lines and totals always stay; every block but
 * "Your own text" appears once; at most 24 blocks). The designer calls these, so what it shows is
 * always a design that saves.
 */

/** Blocks a design must keep. */
export const REQUIRED_BLOCKS: readonly BlockType[] = ["lines", "totals"];

export function canRemoveBlock(design: DocumentDesign, index: number): boolean {
  const block = design.blocks[index];
  return Boolean(block) && !REQUIRED_BLOCKS.includes(block?.type as BlockType);
}

/** Block types the "Add block" menu offers: those not already there, and custom text. */
export function addableBlocks(design: DocumentDesign): BlockType[] {
  if (design.blocks.length >= DESIGN_LIMITS.blocks) return [];
  const present = new Set(design.blocks.map((b) => b.type));
  return BLOCK_TYPES.filter((t) => t === "custom_text" || !present.has(t));
}

/** The design with the block at `from` moved to `to` (clamped). */
export function moveBlock(design: DocumentDesign, from: number, to: number): DocumentDesign {
  const blocks = [...design.blocks];
  if (from < 0 || from >= blocks.length) return design;
  const target = Math.max(0, Math.min(blocks.length - 1, to));
  if (target === from) return design;
  const [moved] = blocks.splice(from, 1);
  if (!moved) return design;
  blocks.splice(target, 0, moved);
  return { ...design, blocks };
}

/**
 * The design with a new block of `type` (its default options), placed after `after` or before
 * the footer. Unchanged when the type is already there (and isn't custom text) or the design is full.
 */
export function addBlock(
  design: DocumentDesign,
  type: BlockType,
  after?: number,
): { design: DocumentDesign; index: number } {
  if (!addableBlocks(design).includes(type)) return { design, index: -1 };
  const block = structuredClone(DEFAULT_BLOCKS[type]) as DesignBlock;
  if (block.type === "custom_text") block.title = "A note for your customers";
  const blocks = [...design.blocks];
  const footer = blocks.findIndex((b) => b.type === "footer");
  const index =
    after !== undefined && after >= 0 && after < blocks.length
      ? after + 1
      : footer === -1
        ? blocks.length
        : footer;
  blocks.splice(index, 0, block);
  return { design: { ...design, blocks }, index };
}

/** The design without the block at `index`; the lines and totals can't be removed. */
export function removeBlock(design: DocumentDesign, index: number): DocumentDesign {
  if (!canRemoveBlock(design, index)) return design;
  return { ...design, blocks: design.blocks.filter((_, i) => i !== index) };
}

/** The design with the block at `index` changed. The block keeps its type. */
export function updateBlock<T extends DesignBlock>(
  design: DocumentDesign,
  index: number,
  patch: Partial<Omit<T, "type">>,
): DocumentDesign {
  const current = design.blocks[index];
  if (!current) return design;
  const blocks = [...design.blocks];
  blocks[index] = { ...current, ...patch, type: current.type } as DesignBlock;
  return { ...design, blocks };
}
