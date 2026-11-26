import type { ExplainInputResolution, ExplainScopeChoice } from '../../shared/explain-input';

/**
 * Chooses what Explain sends. "Automatic" follows the rules: a selection wins, then the text in the box, then the
 * active file. Every choice is still previewed before anything is sent, and the draft is never changed here.
 */
export default function ExplainScopePicker({ resolution, value, onChange, disabled }: { resolution: ExplainInputResolution; value: ExplainScopeChoice; onChange: (value: ExplainScopeChoice) => void; disabled: boolean }) {
 const automatic = resolution.scope === null ? 'Automatic' : `Automatic — ${resolution.options.find((option) => option.scope === resolution.scope)!.label.toLowerCase()}`;
 return <div className="observer-multi-file-request explain-scope-picker">
  <label><span>What to explain</span>
   <select aria-label="Explanation scope" value={value} disabled={disabled} onChange={(event) => onChange(event.target.value as ExplainScopeChoice)}>
    <option value="auto">{automatic}</option>
    {resolution.options.map((option) => <option key={option.scope} value={option.scope} disabled={!option.enabled}>{option.label}{option.enabled ? '' : ' — unavailable'}</option>)}
   </select>
  </label>
  <small aria-live="polite">{resolution.summary} You will preview exactly this before anything is sent.</small>
  {resolution.fellBack && <small>Your chosen scope is no longer available, so the automatic choice is shown.</small>}
  {value !== 'auto' && resolution.options.filter((option) => option.scope === value && !option.enabled).map((option) => <small key={option.scope}>{option.reason}</small>)}
 </div>;
}
