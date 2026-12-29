import type { Decision, Provenance } from "../shared/model.ts";
export function verifyProvenance(options?: {directory?:string;entire?:string}): Omit<Decision,"source"|"proof"> & Provenance;
