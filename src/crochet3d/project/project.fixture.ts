import { createSettings, DEFAULT_STITCH_WIDTH_MM, newId, type Piece, type Project } from './project'

// Projets d'exemple pour les tests.

export const createPiece = (name: string, source = 'R1 : 6 ms', settings: Partial<Piece> = {}): Piece => ({
  ...createSettings(),
  id: newId(),
  name,
  source,
  ...settings,
})

export const createProject = (name: string, source?: string): Project & { name: string } => ({
  name,
  stitchWidthMm: DEFAULT_STITCH_WIDTH_MM,
  pieces: [createPiece('Pièce 1', source)],
  eyes: [],
})

export const addPiece = <T extends Project>(project: T): T => ({
  ...project,
  pieces: [...project.pieces, createPiece(`Pièce ${project.pieces.length + 1}`)],
})
