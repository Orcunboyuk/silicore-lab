import { CATALOG_MAP } from '../catalog';
import type { PlacedComponent, ProjectFile } from '../types/simulator';

const ROOT_SKETCH_RE = /^(sketch\.ino|main\.(cpp|ino|c|py|s|asm))$/i;

/**
 * Remove sketch/firmware files belonging to deleted MCU boards.
 * - Deleting non-MCU parts leaves files untouched.
 * - Deleting an MCU removes its `<id>/...` and `<id>_...` files.
 * - If all MCUs are removed, root sketch files (`sketch.ino`, `main.cpp`, `main.py`, `main.S`) are also removed.
 * - If the primary (first) MCU is deleted and every remaining MCU already has its own scoped file,
 *   root sketch files that belonged to the deleted primary MCU are also removed.
 */
export function pruneFilesForDeletedMcus(
  prevParts: PlacedComponent[],
  deletedPartIds: Set<string>,
  prevFiles: ProjectFile[],
): ProjectFile[] {
  const prevMcus = prevParts.filter((p) => Boolean(CATALOG_MAP[p.type]?.mcu));
  const deletedMcuIds = prevMcus.filter((m) => deletedPartIds.has(m.id)).map((m) => m.id);
  if (deletedMcuIds.length === 0) return prevFiles;

  const remainingMcus = prevMcus.filter((m) => !deletedPartIds.has(m.id));
  const primaryMcuId = prevMcus[0]?.id;
  const deletedPrimary = Boolean(primaryMcuId && deletedPartIds.has(primaryMcuId));

  // First strip files explicitly scoped to deleted MCUs
  let nextFiles = prevFiles.filter(
    (f) => !deletedMcuIds.some((id) => f.name.startsWith(`${id}/`) || f.name.startsWith(`${id}_`)),
  );

  // If no MCUs remain on the workbench, remove root MCU sketch files too
  if (remainingMcus.length === 0) {
    nextFiles = nextFiles.filter((f) => !ROOT_SKETCH_RE.test(f.name));
    return nextFiles;
  }

  // If primary MCU was deleted and all remaining MCUs already have dedicated scoped files, drop orphaned root sketch
  if (deletedPrimary) {
    const allRemainingHaveScopedFiles = remainingMcus.every((m) =>
      nextFiles.some((f) => f.name.startsWith(`${m.id}/`) || f.name.startsWith(`${m.id}_`)),
    );
    if (allRemainingHaveScopedFiles) {
      nextFiles = nextFiles.filter((f) => !ROOT_SKETCH_RE.test(f.name));
    }
  }

  return nextFiles;
}
