import { useEffect, useState } from 'react'
import { Button } from '../../components/Button'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import type { Project } from '../project/project'
import { AssemblyScreen } from './AssemblyScreen'
import { useAnalyses } from './useAnalyses'

interface AssemblyDialogProps {
  project: Project
  onValidate: (project: Project) => void
  onCancel: () => void
}

/** Assemblage en plein écran, sur une copie : rien ne change avant « Valider ». */
export function AssemblyDialog({ project: initial, onValidate, onCancel }: AssemblyDialogProps) {
  const [project, setProject] = useState(initial)
  const [leaving, setLeaving] = useState(false)
  const analyses = useAnalyses()

  useEffect(() => {
    const { overflow } = document.body.style
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = overflow
    }
  }, [])

  return (
    <div role="dialog" aria-modal="true" aria-label="Assemblage" className="fixed inset-0 z-50 flex flex-col bg-stone-50">
      <header className="flex items-center gap-3 border-b border-stone-200 bg-white px-4 py-2">
        <Button variant="secondary" autoFocus onClick={() => (project === initial ? onCancel() : setLeaving(true))}>
          Annuler
        </Button>
        <h2 className="min-w-0 flex-1 truncate text-center text-lg font-semibold">Assemblage</h2>
        <Button onClick={() => onValidate(project)}>Valider</Button>
      </header>
      <AssemblyScreen project={project} analyze={analyses} onChange={setProject} />
      <ConfirmDialog
        open={leaving}
        title="Abandonner l’assemblage ?"
        message="Ce que tu viens de placer sera perdu."
        confirmLabel="Abandonner"
        danger
        onConfirm={onCancel}
        onCancel={() => setLeaving(false)}
      />
    </div>
  )
}
