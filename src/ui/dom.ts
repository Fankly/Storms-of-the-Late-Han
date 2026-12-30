type Control<T> = T extends 'modal' ? HTMLDialogElement :
  T extends 'import-file' ? HTMLInputElement :
  T extends 'home-select' | 'march-commander' | 'lead-officer' | 'cui-visitor' | 'home' ? HTMLSelectElement :
  T extends `${string}-form` ? HTMLFormElement :
  T extends `${string}-btn` | 'battle-undo' | 'view-mode' | 'lead-confirm' | 'help' | 'restart' | 'reset' | 'undo' | 'execute' | 'month' | 'end-turn' | 'siege-end' | 'siege-retreat' | 'siege-settle' ? HTMLButtonElement :
  HTMLElement;

/** Static shell IDs and dynamically mounted form controls. Check optional IDs before use. */
export function byId<T extends string>(id:T) {
  return document.getElementById(id) as Control<T>;
}

export function eventButton(event: Event, selector = 'button') {
  return event.target instanceof Element ? event.target.closest<HTMLButtonElement>(selector) : null;
}

const entities:Record<string,string> = {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'};
export const escapeHtml = (value:unknown) => String(value ?? '').replace(/[&<>"']/g,ch=>entities[ch]);
