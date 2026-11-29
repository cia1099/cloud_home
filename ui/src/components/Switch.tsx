/** An on/off switch inside a list row (design/collections-spec.md section 9): `role=switch`, named by its row's label. */
export function Switch({ checked, onChange, labelledBy, describedBy, disabled = false }: { checked: boolean; onChange: (next: boolean) => void; labelledBy: string; describedBy?: string; disabled?: boolean }) {
  return <button type="button" role="switch" className="sw" aria-checked={checked} aria-labelledby={labelledBy} aria-describedby={describedBy} disabled={disabled} onClick={() => onChange(!checked)} />
}
