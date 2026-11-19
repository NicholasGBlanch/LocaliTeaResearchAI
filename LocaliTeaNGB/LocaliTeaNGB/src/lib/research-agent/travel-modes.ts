import type { Mode } from './journey-types';
export type AllowedModes = Record<Mode, boolean>;
export const MODE_KEYS: Mode[] = ['air','train','bus','public','car','walk'];
export const ALL_MODES: AllowedModes = {air:true,train:true,bus:true,public:true,car:true,walk:true};
export function sameModes(a?:AllowedModes,b?:AllowedModes):boolean {return MODE_KEYS.every(key=>(a??ALL_MODES)[key]===(b??ALL_MODES)[key]);}
