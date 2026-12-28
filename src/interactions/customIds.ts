export const CUSTOM_ID_PREFIX = 'cad';

export type ButtonAction =
  | 'prev'
  | 'pause'
  | 'resume'
  | 'skip'
  | 'stop'
  | 'shuffle'
  | 'loop'
  | 'queue'
  | 'qpage'
  | 'lpage'
  | 'hpage'
  | 'fpage';

export type SelectAction =
  | 'search'
  | 'loop'
  | 'radio'
  | 'help';

export interface ParsedCustomId {
  kind: 'btn' | 'sel';
  action: string;
  arg?: string;
}

export function makeButtonId(action: ButtonAction, arg?: string): string {
  const base = arg !== undefined ? `${CUSTOM_ID_PREFIX}:btn:${action}:${arg}` : `${CUSTOM_ID_PREFIX}:btn:${action}`;
  return base.slice(0, 100);
}

export function makeSelectId(action: SelectAction, arg?: string): string {
  const base = arg !== undefined ? `${CUSTOM_ID_PREFIX}:sel:${action}:${arg}` : `${CUSTOM_ID_PREFIX}:sel:${action}`;
  return base.slice(0, 100);
}

export function parseCustomId(customId: string): ParsedCustomId | null {
  const parts = customId.split(':');
  if (parts.length < 3 || parts[0] !== CUSTOM_ID_PREFIX) return null;
  const kind = parts[1];
  if (kind !== 'btn' && kind !== 'sel') return null;
  const action = parts[2];
  if (!action) return null;
  const arg = parts.length > 3 ? parts.slice(3).join(':') : undefined;
  return { kind, action, arg };
}
